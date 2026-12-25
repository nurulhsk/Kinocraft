/**
 * KinoAgent — local editing agent core for Kinocraft (owner
 * 2026-12-24: build a local agent, "Qwen কে intelligent বানাও").
 *
 * The agent runs LOCALLY on her Ryzen 5 / Vega 8 / 8GB machine via
 * Ollama Qwen3 4B (same endpoint/model preference as the
 * PulseCut model module) — never cloud, never a
 * bigger model (Qwen3 4B is already slow there). Intelligence
 * therefore lives mostly in THIS deterministic shell around the
 * small model: compact observation, typed actions, hard validation
 * of every owner rule, immutable apply, check/repair loop, undo.
 * The model only proposes; this code disposes. A bad/slow/absent
 * model can never break a project: command parsing works with no
 * model at all, and every model action passes the same validator.
 *
 * Loop: observe -> decide -> validate -> act -> check -> repair
 * (max N rounds, issues fed back to the injected model function).
 *
 * Coupling: deliberately NO imports. Scene/element shapes are
 * structural subsets of src/types/studio.ts (Scene/CanvasElement),
 * so this file compiles and tests while neighbouring files are
 * mid-edit, and real Scene[] values satisfy AgentScene[] as-is.
 * Host wiring (built 2026-12-24): KinoAgentBar command input
 * (direct, no ON/OFF) -> App runAgent -> runAgentLoop with the
 * Ollama model + decision cache; art fill + BGM apply in
 * kinoAgentHost.ts; commit is one undoable history step, Undo
 * visible beside the input. A rebuild command runs PulseCut
 * itself in App (direction + bridge, requested scene spliced
 * back) — she is never sent to press Build Scenes herself.
 * 60fps default untouched — nothing here renders.
 */

// ------------------------------------------------------------------
// Structural shapes (subsets of studio.ts Scene / CanvasElement)
// ------------------------------------------------------------------

export interface AgentElement {
  id: string;
  type: string;               // ElementType
  label: string;              // e.g. 'Director headline', 'Director backdrop: poster'
  x: number; y: number;       // % of stage
  width: number; height: number;
  rotation?: number;          // degrees about the centre
  flipX?: boolean;            // mirror horizontally about the centre
  flipY?: boolean;            // mirror vertically about the centre
  text?: string;
  color: string;
  bgColor?: string;           // surface fill (Inspector, when present)
  secondaryColor?: string;    // graphic secondary colour (Inspector)
  fontFamily?: string;
  fontWeight?: number;       // typography weight override 300-900
  textCase?: string;         // typography case override uppercase/lowercase/title
  letterSpacing?: number;    // typography tracking override in em (-0.05-0.30)
  lineHeight?: number;       // typography line-height override (0.9-2.0)
  badgeStyle?: string;        // card/outline/minimal/solid (Inspector)
  graphicKind?: string;       // animated-graphic channel (secondary colour)
  fontSize: number;
  opacity: number;
  animation: string;          // EntranceAnimation
  easing?: string;
  animDuration?: number;
  delay: number;              // seconds within scene (word-timed)
  loopAnimation?: string;     // LoopAnimation
  loopSpeed?: number;         // multiplier, renderer honours 0.25-2.5
  exitAnimation?: string;     // ExitAnimation
  exitDuration?: number;
  zIndex: number;
  hidden?: boolean;
  locked?: boolean;
  clipWindow?: { start: number; end: number };
  layerLink?: { parentId: string; anchorX: number; anchorY: number;
    anchorRotation: number };
  fullBleed?: boolean;
  diagram?: boolean;
  /** Her hand-edited / hand-added layer: NEVER modified or deleted
   * by the agent (stricter than field-level manualFields on
   * purpose — the agent is not regeneration). */
  manualEdit?: boolean;
  manualAdded?: boolean;
  manualFields?: string[];
  manualOrigin?: string;
  /** Manual marks the agent itself set on her command: preserved
   * across Build Scenes regeneration like hand edits (probe
   * 2026-12-24: unmarked agent work — moved boat, added
   * lighthouse, removed tree, background, transition, duration —
   * was ALL undone by the next regeneration), but the agent may
   * still revise its own work. A hand patch clears this. */
  agentEdited?: boolean;
  soundFx?: {
    enabled: boolean; preset: string; trigger: string;
    physicsCoupling: boolean; volume: number; pitchShift: number;
    brightness: number; spatialPan: number | 'auto'; delayOffsetMs: number;
    [k: string]: unknown;
  };
  [k: string]: unknown;       // motionTracks/depthMotion/etc ride along untouched
}

export interface AgentScene {
  id: string;
  title: string;
  duration: number;           // seconds
  backgroundType: string;
  backgroundColor: string;
  backgroundGradient?: string;
  transition: string;
  transitionDuration?: number; // bridge seconds, renderer 0.2-1.5, cut 0
  caption: string;
  manualAdded?: boolean;      // whole scene is hers: no rebuild
  manualFields?: string[];
  /** Subset of manualFields the agent set: preserved across
   * regeneration, still revisable by a later agent command. */
  agentFields?: string[];
  manualDeleted?: string[];   // tombstones: regeneration must not resurrect
  transitionSource?: string;
  elements: AgentElement[];
  [k: string]: unknown;
}

// ------------------------------------------------------------------
// Layer classification (pulseBridge label conventions)
// ------------------------------------------------------------------

export const isManualLayer = (el: AgentElement): boolean =>
  !!(el.manualEdit || el.manualAdded) && !el.agentEdited;

/** Scene field she set by hand (not the agent on her command):
 * the agent must not override it, and the checker must not flag
 * it as a generation fault. Agent-set fields stay revisable. */
const herSceneField = (scene: AgentScene, field: string): boolean =>
  !!scene.manualFields?.includes(field) && !scene.agentFields?.includes(field);

/** Bridge tempo the renderer honours (transitions.ts, kept
 * local): a non-cut bridge plays 0.2-1.5s, slide defaults
 * 0.5s and dip-black 0.7s when no duration stands, cut is
 * always 0. The summary never showed it, so duration
 * proposals were blind — and "set the transition duration
 * to 1 second" shrank the whole scene to 1s instead. */
const TRANSITION_DURATION_MIN = 0.2;
const TRANSITION_DURATION_MAX = 1.5;
const TRANSITION_DEFAULT_DURATION: Record<string, number> = {
  slide: 0.5, 'dip-black': 0.7,
};
function standingTransitionDuration(scene: AgentScene): number {
  if (scene.transition === 'cut') return 0;
  return Number.isFinite(scene.transitionDuration)
    ? scene.transitionDuration!
    : TRANSITION_DEFAULT_DURATION[scene.transition] ?? 0.55;
}

/** Background plane: still by owner rule, never gets motion.
 * The separate 'Director background effect' pattern layer is an
 * effect OVER the background and may drift, so it is excluded. */
export function isBackgroundLayer(el: AgentElement): boolean {
  const label = el.label.toLowerCase();
  if (label.includes('background effect')) return false;
  if (/backdrop|background|scrim|grade overlay|song dim/.test(label)) return true;
  const fullFrame = el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98;
  return fullFrame && (!!el.fullBleed || el.zIndex < 0);
}

export const isTypographyLayer = (el: AgentElement): boolean =>
  el.type === 'heading' || el.type === 'body' ||
  /headline|eyebrow/.test(el.label.toLowerCase());

export const isObjectLayer = (el: AgentElement): boolean =>
  !isBackgroundLayer(el) && !isTypographyLayer(el) && !el.hidden;

// ------------------------------------------------------------------
// Observe: compact summary a 4B model can actually read.
// Never dump whole project JSON (context + prefill cost on CPU).
// ------------------------------------------------------------------

export interface SceneSummary {
  i: number; title: string; caption: string; duration: number; transition: string;
  transitionDuration: number;
  layers: { id: string; label: string; kind: string; box: [number, number, number, number];
            rotation: number; visual: [number, number, number, number] | null;
            opacity: number; zIndex: number;
            fontSize: number | null;
            fontFamily: string | null;
            fontWeight: number | null;
            textCase: string | null;
            letterSpacing: number | null;
            lineHeight: number | null;
            badge: string | null;
            color: string | null;
            surface: string | null;
            secondary: string | null;
            flipX: boolean; flipY: boolean;
            clip: [number, number] | null;
            motion: string | null;
            hidden: boolean; locked: boolean;
            manual: boolean; background: boolean; delay: number }[];
  moreLayers: number;
}

const r0 = (n: number) => Math.round(n);
const r2 = (n: number) => Number.isFinite(n) ? Math.round(n * 100) / 100 : n;

export function observeScenes(scenes: AgentScene[], maxLayersPerScene = 12,
                              aspect?: number): SceneSummary[] {
  return scenes.map((s, i) => ({
    i,
    // Standing scene title was invisible, so a retitle
    // proposal was blind and could re-set the title already
    // showing. Shown quoted after the scene index.
    title: (typeof s.title === 'string' ? s.title : '')
      .replace(/\s+/g, ' ').trim().slice(0, 48),
    caption: s.caption.replace(/\s+/g, ' ').trim().slice(0, 90),
    duration: Math.round(s.duration * 10) / 10,
    transition: s.transition,
    transitionDuration: standingTransitionDuration(s),
    layers: s.elements.slice(0, maxLayersPerScene).map(el => {
      // A rotated layer's raw box is not what she sees: a 40x10
      // bar at 90° reads 40 wide in the summary while standing
      // ~6 wide and ~71 tall on stage, so the model planned
      // moves for a horizontal bar that is not there. Carry the
      // rotation and the visual box beside the raw one (move
      // x/y still address the raw box, as validation expects).
      const rotation = el.rotation ?? 0;
      const v = rotation ? visualBox(el.x, el.y, el.width, el.height, rotation, aspect) : null;
      const clip: [number, number] | null = el.clipWindow &&
          Number.isFinite(el.clipWindow.start) &&
          Number.isFinite(el.clipWindow.end) &&
          (el.clipWindow.start > 0 || el.clipWindow.end < s.duration)
        ? [r2(el.clipWindow.start), r2(el.clipWindow.end)] : null;
      return {
        id: el.id, label: el.label.slice(0, 48), kind: el.type,
        box: [r0(el.x), r0(el.y), r0(el.width), r0(el.height)] as [number, number, number, number],
        rotation,
        visual: v ? [r0(v.x), r0(v.y), r0(v.width), r0(v.height)] as [number, number, number, number] : null,
        // Current opacity, or a faded layer reads as solid in
        // the summary and the model cannot judge how much
        // stronger/weaker to make it. Shown only when not full
        // (compact prompt), as op<percent>.
        opacity: Number.isFinite(el.opacity) ? el.opacity : 1,
        // Paint order is invisible in array order alone (equal
        // z ties, negative-z backdrop): without z the model
        // cannot tell what covers what, so restack proposals
        // were blind. Shown as z<value> in the summary.
        zIndex: el.zIndex,
        // Typography size is invisible in the box alone: a 230px
        // question mark and a 10px rule can share a box shape, so
        // the model could not scale type relative to what she
        // sees. Carry fs for type layers only (compact prompt).
        fontSize: isTypographyLayer(el) && Number.isFinite(el.fontSize)
          ? Math.round(el.fontSize * 100) / 100 : null,
        // Standing font family was invisible beside fs, so
        // font proposals were blind and could re-set the
        // family already showing or invent a custom id.
        // Shown as font<family> only when an override stands;
        // a saved custom font reads fontcustom (its id is
        // hers, long, and not the model's to propose).
        fontFamily: isTypographyLayer(el) && el.fontFamily
          ? el.fontFamily.startsWith('custom-') ? 'custom'
            : el.fontFamily : null,
        // Standing weight override was invisible, so bold
        // proposals were blind. Shown as fw<weight> only
        // when an override stands (compact prompt); no fw
        // means the design weight (heading bold, body normal).
        fontWeight: isTypographyLayer(el) &&
            FONT_WEIGHTS.includes(el.fontWeight as number)
          ? el.fontWeight! : null,
        // Standing case override was invisible, so uppercase
        // proposals were blind. Shown as case<value> only
        // when an override stands (compact prompt); no case
        // means the words paint as written.
        textCase: isTypographyLayer(el) &&
            TEXT_CASES.includes(el.textCase as string)
          ? el.textCase! : null,
        // Standing tracking override was invisible, so
        // letter-spacing proposals were blind. Shown as
        // track<em>em only when an override stands; no
        // track means heading tight / body normal.
        letterSpacing: isTypographyLayer(el) &&
            validLetterSpacing(el.letterSpacing)
          ? el.letterSpacing! : null,
        // Standing line-height override was invisible, so
        // line-height proposals were blind. Shown as
        // lh<value> only when an override stands; no lh
        // means heading 1.15 / body 1.4.
        lineHeight: isTypographyLayer(el) &&
            validLineHeight(el.lineHeight)
          ? el.lineHeight! : null,
        // Badge dress was invisible, so a style copy onto a
        // badge layer was blind. Shown as badge<style> only
        // when the channel stands (compact prompt).
        badge: !isBackgroundLayer(el) && el.badgeStyle
          ? el.badgeStyle : null,
        // Current accent/text colour, or recolour proposals
        // were blind (summary never showed it) and could
        // propose the colour already standing. Shown as
        // col#rrggbb; background has set-background instead.
        color: isBackgroundLayer(el) ? null
          : /^#[0-9a-f]{6}$/i.test(el.color ?? '')
            ? el.color.toLowerCase() : null,
        // The other two hand colour channels were invisible
        // too: a card's surface fill and a graphic's
        // secondary colour read as absent, so "make the
        // surface red" silently recoloured the accent
        // instead. Shown as surf#rrggbb / sec#rrggbb only
        // when the channel stands on the layer (compact).
        surface: isBackgroundLayer(el) ? null
          : /^#[0-9a-f]{6}$/i.test(el.bgColor ?? '')
            ? el.bgColor!.toLowerCase() : null,
        secondary: isBackgroundLayer(el) ? null
          : /^#[0-9a-f]{6}$/i.test(el.secondaryColor ?? '')
            ? el.secondaryColor!.toLowerCase() : null,
        // Mirrored state is invisible in box/rotation alone:
        // a boat already facing left read as facing right, so
        // flip proposals were blind. Shown as flipX/flipY
        // only when set (compact prompt).
        flipX: !!el.flipX, flipY: !!el.flipY,
        // Visibility window is invisible in delay/motion
        // alone: a lighthouse trimmed to 1-4s read as present
        // for the whole scene, so clip proposals were blind
        // and could re-trim a window already standing. Shown
        // as clip<start>-<end>s only when not the full scene.
        clip,
        // Current motion + tempo, or the model plans tempo blind:
        // it could not see entrance/loop/exit or in/ls/out timing,
        // so "same motion every scene" was unfixable by proposal
        // and relative slower/faster had no starting point.
        // Defaults are what the renderer plays when unset.
        motion: isBackgroundLayer(el) ? null :
          `${el.animation ?? 'none'}/${el.loopAnimation ?? 'none'}/${el.exitAnimation ?? 'none'}` +
          ` in${r2(el.animDuration ?? 0.55)} ls${r2(el.loopSpeed ?? 1)} out${r2(el.exitDuration ?? 0.45)}` +
          // Standing easing curve was invisible, so easing
          // proposals were blind and could re-set the curve
          // already playing. Shown as ez<curve> only when it
          // is not the resolved ease-out default (compact).
          `${resolvedEasing(el) !== 'ease-out' ? ` ez${resolvedEasing(el)}` : ''}`,
        // Hidden/locked state is invisible in box/motion alone:
        // a hidden jar read as present and a locked tree as
        // editable, so show/unlock proposals were blind and
        // edits to locked layers were proposed just to be
        // refused. Shown as HIDDEN/LOCKED only when set.
        hidden: !!el.hidden, locked: !!el.locked,
        manual: isManualLayer(el), background: isBackgroundLayer(el),
        delay: Math.round((el.delay ?? 0) * 100) / 100,
      };
    }),
    moreLayers: Math.max(0, s.elements.length - maxLayersPerScene),
  }));
}

/** One line per scene — the whole prompt payload for planning. */
export function summaryText(scenes: AgentScene[], only?: number[], aspect?: number): string {
  return observeScenes(scenes, 12, aspect)
    .filter(s => !only || only.includes(s.i))
    .map(s => {
      const layers = s.layers.map(l =>
        `${l.id} "${l.label}" ${l.kind} [${l.box.join(',')}]` +
        `${l.visual ? ` rot${r0(l.rotation)} vis[${l.visual.join(',')}]` : ''}` +
        `${l.opacity !== 1 ? ` op${Math.round(l.opacity * 100)}` : ''} z${r2(l.zIndex)}` +
        `${l.fontSize !== null ? ` fs${l.fontSize}` : ''}` +
        `${l.fontFamily ? ` font${l.fontFamily}` : ''}` +
        `${l.fontWeight ? ` fw${l.fontWeight}` : ''}` +
        `${l.textCase ? ` case${l.textCase}` : ''}` +
        `${l.letterSpacing !== null ? ` track${l.letterSpacing}em` : ''}` +
        `${l.lineHeight !== null ? ` lh${l.lineHeight}` : ''}` +
        `${l.badge ? ` badge${l.badge}` : ''}` +
        `${l.color ? ` col${l.color}` : ''}` +
        `${l.surface ? ` surf${l.surface}` : ''}` +
        `${l.secondary ? ` sec${l.secondary}` : ''}` +
        `${l.flipX ? ' flipX' : ''}${l.flipY ? ' flipY' : ''}` +
        `${l.clip ? ` clip${l.clip[0]}-${l.clip[1]}s` : ''}` +
        `${l.motion ? ` ${l.motion}` : ''}` +
        `${l.background ? ' BG' : ''}${l.manual ? ' MANUAL' : ''}` +
        `${l.hidden ? ' HIDDEN' : ''}${l.locked ? ' LOCKED' : ''} @${l.delay}s`).join('; ');
      return `scene ${s.i} title"${s.title}" (${s.duration}s, ${s.transition}` +
        `${s.transition !== 'cut' ? ` ${r2(s.transitionDuration)}s` : ''}) ` +
        `"${s.caption}" :: ${layers}` +
        (s.moreLayers ? `; +${s.moreLayers} more` : '');
    }).join('\n');
}

// ------------------------------------------------------------------
// Actions
// ------------------------------------------------------------------

export type AgentAction =
  | { kind: 'add-layer'; scene: number; label: string; type?: string; text?: string;
      x?: number; y?: number; width?: number; height?: number; delay?: number; color?: string }
  | { kind: 'remove-layer'; scene: number; layer: string }
  | { kind: 'duplicate-layer'; scene: number; layer: string;
      toScene?: number; x?: number; y?: number; zIndex?: number;
      delay?: number; clipWindow?: { start: number; end: number } }
  | { kind: 'copy-style'; scene: number; layer: string; toLayer: string;
      style?: Record<string, string | number | null> }
  | { kind: 'move-layer'; scene: number; layer: string; x?: number; y?: number; dx?: number; dy?: number }
  | { kind: 'align-layer'; scene: number; layer: string;
      mode: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom' | 'center' | string;
      x?: number; y?: number }
  | { kind: 'distribute-layers'; scene: number;
      axis: 'horizontal' | 'vertical'; layers?: string[];
      moves?: { layer: string; x: number; y: number }[] }
  | { kind: 'restack-layer'; scene: number; layer: string;
      direction: 'up' | 'down' | 'front' | 'back'; relativeTo?: string;
      order?: string[]; zIndexes?: { layer: string; zIndex: number }[] }
  | { kind: 'resize-layer'; scene: number; layer: string; width?: number; height?: number; scale?: number;
      x?: number; y?: number }
  | { kind: 'set-transform'; scene: number; layer: string; rotation?: number; opacity?: number;
      x?: number; y?: number; width?: number; height?: number }
  | { kind: 'set-typography'; scene: number; layer?: string; text?: string;
      fontSize?: number; color?: string; fontFamily?: string | null;
      fontWeight?: number | null; textCase?: string | null;
      letterSpacing?: number | null; lineHeight?: number | null }
  | { kind: 'set-motion'; scene: number; layer: string; entrance?: string; loop?: string;
      exit?: string; delay?: number; animDuration?: number; loopSpeed?: number;
      exitDuration?: number; easing?: string }
  | { kind: 'set-layer-state'; scene: number; layer: string;
      hidden?: boolean; locked?: boolean }
  | { kind: 'rename-layer'; scene: number; layer: string; label: string }
  | { kind: 'set-color'; scene: number; layer: string; color: string;
      target?: 'accent' | 'surface' | 'secondary' }
  | { kind: 'flip-layer'; scene: number; layer: string;
      axis: 'horizontal' | 'vertical' | 'both'; flipped?: boolean }
  | { kind: 'set-clip-window'; scene: number; layer: string;
      start?: number | null; end?: number | null }
  | { kind: 'set-sfx'; scene: number; layer: string; preset: string | null; volume?: number }
  | { kind: 'set-background'; scene: number; color?: string; gradient?: string }
  | { kind: 'set-transition'; scene: number; transition?: string;
      duration?: number }
  | { kind: 'set-duration'; scene: number; duration: number }
  | { kind: 'set-scene-title'; scene: number; title: string }
  | { kind: 'set-bgm'; mood?: string; volume?: number; enabled?: boolean }
  | { kind: 'set-captions'; enabled: boolean }
  | { kind: 'stagger-layers'; scene: number;
      patches?: { layer: string; clipWindow: { start: number; end: number };
        animation: string; exitAnimation: string }[] }
  | { kind: 'rebuild-scene'; scene: number; reason?: string };

export interface RejectedAction { action: unknown; reason: string }
export interface DecideResult { actions: AgentAction[]; rejected: RejectedAction[]; note?: string }

const ENTRANCES = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right',
  'pop', 'zoom-in', 'rotate-in', 'bounce-in', 'typewriter', 'blur-in'];
const LOOPS = ['none', 'float', 'pulse', 'bob', 'sway', 'spin-slow', 'heartbeat', 'shimmer'];
const EXITS = ['none', 'fade-out', 'slide-down-out', 'slide-up-out', 'slide-left-out',
  'rotate-out', 'zoom-out', 'slide-right-out'];
/** Easing curves her Inspector Motion Presets menu offers
 * (kept local: no imports). set-motion carried an easing
 * field the validator never checked — a model proposal of
 * "wobbly" landed on the layer and rendered by accident —
 * and no command could set one at all, though the curve is
 * half of how an entrance feels. Fallback entrance mirrors
 * the preset menu: a curve on a layer with no entrance is
 * invisible, so the preset brings its entrance with it.
 * The preset's recommended duration is NOT mirrored: naming
 * a curve is not naming a tempo, and retiming every layer
 * to the preset clock would undo directed tempo. */
const EASINGS = ['ease-out', 'ease-in', 'ease-in-out', 'elastic',
  'bounce', 'spring', 'linear'];
const EASING_FALLBACK: Record<string, string> = {
  'ease-out': 'slide-up', 'ease-in': 'slide-up',
  'ease-in-out': 'slide-up', elastic: 'pop', bounce: 'bounce-in',
  spring: 'pop', linear: 'slide-left',
};
/** Curve actually playing, Inspector judgement: unset
 * easing resolves from the entrance (pop springs,
 * bounce-in bounces, everything else eases out). */
function resolvedEasing(el: AgentElement): string {
  return el.easing ??
    (el.animation === 'pop' ? 'spring'
      : el.animation === 'bounce-in' ? 'bounce' : 'ease-out');
}
/** Font families her Inspector LayerFontControls offers
 * (kept local: no imports). set-typography carried a
 * fontFamily field the validator never checked — any
 * string, including an invented custom id, landed on the
 * layer and rendered by fallback accident — the summary
 * never showed the standing family, and no command could
 * set one though the hand control sits beside font size.
 * Null is her "Original layer font" choice. A saved
 * custom-<id> font is hers to pick in the Inspector; the
 * agent may clear or replace one she commanded, never
 * invent the id. */
const FONT_FAMILIES = ['display', 'sans', 'mono', 'serif'];
const FONT_FAMILY_ALIASES: Record<string, string | null> = {
  display: 'display', 'plus jakarta sans': 'display',
  'plus jakarta': 'display', sans: 'sans',
  'sans-serif': 'sans', 'sans serif': 'sans', 'dm sans': 'sans',
  mono: 'mono', monospace: 'mono', 'jetbrains mono': 'mono',
  serif: 'serif', georgia: 'serif',
  original: null, default: null, none: null, '': null,
};
function normalizeFontFamily(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const key = raw.toLowerCase().trim().replace(/[\s_]+/g, ' ');
  return key in FONT_FAMILY_ALIASES ? FONT_FAMILY_ALIASES[key] : undefined;
}
const isStandingCustomFont = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('custom-') &&
  value.length > 'custom-'.length;
/** Typography weights her Inspector Font Weight select
 * offers (kept local: no imports). "make the headline
 * bold" was not understood and a model fontWeight was
 * silently dropped, though family/size beside it already
 * worked. Null is her "Original weight" choice; absent
 * renders heading 700 / body 400, so an ask equal to the
 * resolved weight is already standing, never a silent
 * explicit re-set. */
const FONT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
const FONT_WEIGHT_ALIASES: Record<string, number | null> = {
  light: 300, normal: 400, regular: 400, medium: 500,
  semibold: 600, 'semi-bold': 600, 'semi bold': 600,
  bold: 700, extrabold: 800, 'extra-bold': 800,
  'extra bold': 800, black: 900, heavy: 900,
  original: null, default: null, none: null, '': null,
};
function normalizeFontWeight(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw === 'number')
    return FONT_WEIGHTS.includes(raw) ? raw : undefined;
  if (typeof raw !== 'string') return undefined;
  const key = raw.toLowerCase().trim().replace(/[\s_]+/g, ' ');
  if (/^\d+$/.test(key)) {
    const n = Number(key);
    return FONT_WEIGHTS.includes(n) ? n : undefined;
  }
  return key in FONT_WEIGHT_ALIASES ? FONT_WEIGHT_ALIASES[key] : undefined;
}
const resolvedFontWeight = (el: AgentElement): number =>
  FONT_WEIGHTS.includes(el.fontWeight as number)
    ? el.fontWeight! : el.type === 'heading' ? 700 : 400;
const fontWeightName = (w: number): string =>
  ({ 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold',
     700: 'bold', 800: 'extra bold', 900: 'black' } as Record<number, string>)[w] ?? String(w);
/** Typography case her Inspector Text Case select offers
 * (kept local: no imports). "make the headline uppercase"
 * was not understood and a model textCase was silently
 * dropped to an empty action, though family/weight beside
 * it already worked. Case is dress, not content: stored
 * words never change. Null is her "Original case" choice. */
const TEXT_CASES = ['uppercase', 'lowercase', 'title'];
const TEXT_CASE_ALIASES: Record<string, string | null> = {
  uppercase: 'uppercase', 'upper case': 'uppercase',
  'all caps': 'uppercase', caps: 'uppercase', upper: 'uppercase',
  lowercase: 'lowercase', 'lower case': 'lowercase',
  'small caps': 'lowercase', lower: 'lowercase',
  title: 'title', 'title case': 'title', capitalize: 'title',
  capitalise: 'title', capitalized: 'title', capitalised: 'title',
  original: null, default: null, none: null, normal: null, '': null,
};
function normalizeTextCase(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const key = raw.toLowerCase().trim().replace(/[\s_-]+/g, ' ');
  return key in TEXT_CASE_ALIASES ? TEXT_CASE_ALIASES[key] : undefined;
}
/** Typography tracking her Inspector Letter Spacing select
 * offers (kept local: no imports). "headline letter
 * spacing wide" was not understood and a model
 * letterSpacing was silently dropped to an empty action,
 * though family/weight/case beside it already worked.
 * The value is em, so it scales with the letters; null is
 * her "Original spacing" choice (heading tight, body
 * normal). */
const LETTER_SPACING_MIN = -0.05;
const LETTER_SPACING_MAX = 0.30;
const LETTER_SPACING_ALIASES: Record<string, number | null> = {
  tight: -0.025, normal: 0, slight: 0.02, wide: 0.05,
  wider: 0.1, 'extra wide': 0.15, 'very wide': 0.15,
  display: 0.2, original: null, default: null, none: null, '': null,
};
const validLetterSpacing = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) &&
  value >= LETTER_SPACING_MIN && value <= LETTER_SPACING_MAX;
const roundLetterSpacing = (value: number): number =>
  Math.round(value * 1000) / 1000;
function normalizeLetterSpacing(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw === 'number')
    return validLetterSpacing(raw) ? roundLetterSpacing(raw) : undefined;
  if (typeof raw !== 'string') return undefined;
  const key = raw.toLowerCase().trim().replace(/[\s_]+/g, ' ');
  const numeric = key.match(/^(-?\d+(?:\.\d+)?)(?:\s*em)?$/);
  if (numeric) {
    const value = Number(numeric[1]);
    return validLetterSpacing(value) ? roundLetterSpacing(value) : undefined;
  }
  return key in LETTER_SPACING_ALIASES
    ? LETTER_SPACING_ALIASES[key] : undefined;
}
const resolvedLetterSpacing = (el: AgentElement): number =>
  validLetterSpacing(el.letterSpacing)
    ? el.letterSpacing : el.type === 'heading' ? -0.025 : 0;
/** Typography line height her Inspector Line Height select
 * offers (kept local: no imports). "headline line height
 * loose" was not understood and a model lineHeight was
 * silently dropped to an empty action, though
 * family/weight/case/tracking beside it already worked.
 * Null is her "Original line height" choice (heading
 * 1.15, body 1.4). */
const LINE_HEIGHT_MIN = 0.9;
const LINE_HEIGHT_MAX = 2.0;
const LINE_HEIGHT_ALIASES: Record<string, number | null> = {
  tight: 1, compact: 1.15, normal: 1.3, relaxed: 1.5,
  loose: 1.75, 'extra loose': 2, 'very loose': 2,
  original: null, default: null, none: null, '': null,
};
const validLineHeight = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) &&
  value >= LINE_HEIGHT_MIN && value <= LINE_HEIGHT_MAX;
const roundLineHeight = (value: number): number =>
  Math.round(value * 1000) / 1000;
function normalizeLineHeight(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw === 'number')
    return validLineHeight(raw) ? roundLineHeight(raw) : undefined;
  if (typeof raw !== 'string') return undefined;
  const key = raw.toLowerCase().trim().replace(/[\s_]+/g, ' ');
  const numeric = key.match(/^(\d+(?:\.\d+)?)$/);
  if (numeric) {
    const value = Number(numeric[1]);
    return validLineHeight(value) ? roundLineHeight(value) : undefined;
  }
  return key in LINE_HEIGHT_ALIASES
    ? LINE_HEIGHT_ALIASES[key] : undefined;
}
const resolvedLineHeight = (el: AgentElement): number =>
  validLineHeight(el.lineHeight)
    ? el.lineHeight : el.type === 'heading' ? 1.15 : 1.4;
/** Owner rule: dissolve/blur/wipe/zoom are not fit; cut default,
 * slide for comparison/journey, dip-black for chapter change. */
const TRANSITIONS = ['cut', 'slide', 'dip-black'];
const SFX_PRESETS = ['silk-whoosh', 'kinetic-snap', 'sub-riser', 'glass-pop', 'elastic-boing',
  'rubber-bounce', 'sub-thud', 'mechanical-tick', 'data-chime', 'digital-glitch',
  'warm-bell', 'vinyl-shimmer'];
const HEX = /^#[0-9a-f]{6}$/i;
const STOPWORDS = new Set(('the a an and or of to in on at is are was were it its this that ' +
  'there here with for as by be have has had not no yes').split(' '));

const findLayer = (scene: AgentScene, ref: string): AgentElement | undefined =>
  scene.elements.find(el => el.id === ref) ??
  scene.elements.find(el => el.label.toLowerCase() === ref.toLowerCase()) ??
  scene.elements.find(el => el.label.toLowerCase().includes(ref.toLowerCase()));

/** Style a copy-style carries: the standing visual dress
 * only — accent/surface/secondary colour channels, opacity,
 * badge dress, and (typography to typography) font family,
 * weight, case, tracking + size. Never artwork, words, box, timing or motion: "copy
 * the boat style to the lighthouse" used to duplicate BOTH
 * layers and change no style at all. A channel copies only
 * when it stands on either layer (surface/badge/secondary
 * are not invented on a layer that never had them, the
 * set-color judgement); a source without the channel clears
 * the target's, so the dress actually matches. Only fields
 * that would change are returned. */
const BADGE_STYLES = ['card', 'outline', 'minimal', 'solid'];
function styleChanges(source: AgentElement,
                      target: AgentElement): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  const hex = (v: unknown) => typeof v === 'string' && HEX.test(v)
    ? v.toLowerCase() : null;
  const put = (field: string, value: string | number | null,
               standing: string | number | null) => {
    if (value !== standing) out[field] = value;
  };
  if (hex(source.color)) put('color', hex(source.color), hex(target.color));
  if (source.bgColor || target.bgColor)
    put('bgColor', hex(source.bgColor), hex(target.bgColor));
  if (source.secondaryColor || target.secondaryColor || target.graphicKind)
    put('secondaryColor', hex(source.secondaryColor),
        hex(target.secondaryColor));
  if (Number.isFinite(source.opacity))
    put('opacity', Math.max(0, Math.min(1, source.opacity)),
        Number.isFinite(target.opacity) ? target.opacity : 1);
  if (source.badgeStyle || target.badgeStyle)
    put('badgeStyle',
        BADGE_STYLES.includes(source.badgeStyle ?? '')
          ? source.badgeStyle! : 'card',
        BADGE_STYLES.includes(target.badgeStyle ?? '')
          ? target.badgeStyle! : 'card');
  if (isTypographyLayer(source) && isTypographyLayer(target)) {
    if (Number.isFinite(source.fontSize))
      put('fontSize', Math.max(8, Math.min(240, source.fontSize)),
          target.fontSize);
    const family = source.fontFamily &&
        (FONT_FAMILIES.includes(source.fontFamily) ||
         isStandingCustomFont(source.fontFamily))
      ? source.fontFamily : null;
    put('fontFamily', family, target.fontFamily ?? null);
    put('fontWeight',
        FONT_WEIGHTS.includes(source.fontWeight as number)
          ? source.fontWeight! : null,
        FONT_WEIGHTS.includes(target.fontWeight as number)
          ? target.fontWeight! : null);
    put('textCase',
        TEXT_CASES.includes(source.textCase as string)
          ? source.textCase! : null,
        TEXT_CASES.includes(target.textCase as string)
          ? target.textCase! : null);
    put('letterSpacing',
        validLetterSpacing(source.letterSpacing)
          ? source.letterSpacing : null,
        validLetterSpacing(target.letterSpacing)
          ? target.letterSpacing : null);
    put('lineHeight',
        validLineHeight(source.lineHeight)
          ? source.lineHeight : null,
        validLineHeight(target.lineHeight)
          ? target.lineHeight : null);
  }
  return out;
}

/** Stagger judgement mirroring layerClips.staggerLayerInOut
 * (kept local: no imports), the Inspector "Stagger in/out
 * layer by layer" button: visible layers come in
 * back-to-front and go out front-to-back by moving each
 * layer's own clip window inside its standing bounds, a
 * minimum hold kept, chosen animations never replaced (a
 * layer with none gains a fade). "stagger the layers" was
 * not understood and a model stagger-layers proposal was
 * an unknown kind, though the hand button sits in the
 * Inspector. Agent judgement differs from the button in
 * one place: her manual layers and the background/setting
 * ground are never staggered (the button is her own press;
 * the agent must not retime her timing or make the
 * background leave early). Only patches that change
 * something are returned. */
function staggerPatches(scene: AgentScene):
    { layer: string; clipWindow: { start: number; end: number };
      animation: string; exitAnimation: string }[] {
  const duration = Number.isFinite(scene.duration) ? scene.duration : 0;
  const setting = (el: AgentElement): boolean => {
    if (isBackgroundLayer(el)) return true;
    if (el.manualAdded) return false;
    return /^Director (background|backdrop|grade overlay|text scrim|song dim|particles|letterbox)/.test(el.label) ||
      el.label === 'Scene Template / colour-block ground' ||
      el.label === 'Vector Forge / pattern ground' ||
      /(^|\/ )(Setting (background|midground)|Environment\b|Paper grain|Foreground frame\b)/.test(el.label) ||
      (!!el.fullBleed && el.x <= 1 && el.y <= 1 &&
       el.width >= 98 && el.height >= 98);
  };
  const eligible = scene.elements
    .filter(el => !el.hidden && !el.locked &&
      !isManualLayer(el) && !setting(el))
    .sort((a, b) => a.zIndex - b.zIndex);
  if (eligible.length < 2 || duration < 1.2) return [];
  const step = Math.min(0.18, (duration * 0.25) / (eligible.length - 1));
  const minHold = Math.min(1, duration * 0.35);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const patches: ReturnType<typeof staggerPatches> = [];
  eligible.forEach((el, i) => {
    const baseStart = Math.max(0, Math.min(duration,
      Number.isFinite(el.clipWindow?.start) ? el.clipWindow!.start : 0));
    const baseEnd = Math.max(baseStart, Math.min(duration,
      Number.isFinite(el.clipWindow?.end) ? el.clipWindow!.end : duration));
    const start = Math.min(baseStart + i * step,
      Math.max(baseStart, baseEnd - minHold));
    const end = Math.max(baseEnd - i * step,
      Math.min(baseEnd, start + minHold));
    const window = { start: round(start),
      end: round(Math.max(end, start)) };
    if (window.end <= window.start) return;
    const patch = { layer: el.id, clipWindow: window,
      animation: el.animation === 'none' ? 'fade' : el.animation,
      exitAnimation: !el.exitAnimation || el.exitAnimation === 'none'
        ? 'fade-out' : el.exitAnimation };
    const standing = el.clipWindow ?? { start: 0, end: duration };
    if (patch.clipWindow.start !== standing.start ||
        patch.clipWindow.end !== standing.end ||
        patch.animation !== el.animation ||
        patch.exitAnimation !== (el.exitAnimation ?? 'none'))
      patches.push(patch);
  });
  return patches;
}

/** Box she sees: axis-aligned bounds around the rotated layer.
 * Same pixel-space math as timeline.elementVisualSize, kept
 * local because this file deliberately has no imports. The
 * agent used to validate the UNROTATED box while every hand
 * tool (drag/align/nudge/snap) reads the visual one, so it
 * accepted moves that parked a 90° bar mostly off-frame and
 * rejected moves that kept it fully visible. */
const visualBox = (x: number, y: number, w: number, h: number,
                   rotation = 0, aspect = 16 / 9) => {
  if (!rotation) return { x, y, width: w, height: h };
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const width = (w * a * cos + h * sin) / a;
  const height = w * a * sin + h * cos;
  return { x: x + w / 2 - width / 2, y: y + h / 2 - height / 2, width, height };
};

/** Object boxes keep margin — never full-screen (owner rule).
 * Judged on the visual box, so a rotated layer is measured by
 * the edges she sees, exactly like the hand tools. */
/** Visible text-scale range, mirroring timeline FONT_SIZE_MIN/MAX
 * (kept local: this file deliberately has no imports). Generation
 * itself makes 10px rules, 76-128px headlines, 110px counters and
 * a 230px question mark, and her typed Inspector field accepts
 * 8-240 — the agent validator used to reject everything outside
 * 14-160, so it could not even keep, let alone set, the size of
 * the typography already on stage. */
const FONT_SIZE_MIN = 8;
const FONT_SIZE_MAX = 240;
const clampFontSize = (n: number) =>
  Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, Math.round(n * 100) / 100));

/** Visible motion-timing ranges, mirroring timeline
 * ANIM_DURATION/LOOP_SPEED/EXIT_DURATION (kept local: no
 * imports). Her typed Inspector fields accept exactly these —
 * the ranges the renderer honours — but set-motion carried no
 * loopSpeed/exitDuration field at all and animDuration was
 * unvalidated, so the agent could not change tempo and a
 * negative/NaN duration passed straight onto the layer. */
const ANIM_DURATION_MIN = 0.18;
const ANIM_DURATION_MAX = 2.5;
const LOOP_SPEED_MIN = 0.25;
const LOOP_SPEED_MAX = 2.5;
const EXIT_DURATION_MIN = 0.2;
const clampTiming = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(n * 1000) / 1000));
const exitDurationMax = (sceneDuration: number) =>
  Math.max(EXIT_DURATION_MIN, sceneDuration * 0.4);

/** Visible rotation/opacity ranges, mirroring timeline
 * typedRotationPatch/typedOpacityPatch (kept local: no
 * imports). Her typed Inspector fields wrap an angle into
 * -180..180 (270 turns to -90, the orientation asked for)
 * and accept opacity anywhere in 0-100%, but the agent had
 * no rotation/opacity action at all: "rotate the boat 15
 * degrees" and "make the boat opacity 50%" were both "not
 * understood", a model set-rotation proposal was an unknown
 * kind, and the summary showed rot with no way to change it. */
const wrapRotation = (value: number): number => {
  let rotation = Number(value.toFixed(2));
  if (rotation > 180 || rotation < -180) {
    rotation = Number((((rotation + 180) % 360 + 360) % 360 - 180).toFixed(2));
    if (rotation === -180 && value > 0) rotation = 180;
  }
  return rotation === 0 ? 0 : rotation; // never store -0
};

/** Rotate judgement mirroring timeline.rotateElementPatch:
 * centre held unless the new visual box would cross an edge
 * it did not already cross (bleed she placed is kept), and a
 * frame-covering layer scales up about its centre by exactly
 * the factor its corners need, so a turned effect layer
 * never bares the frame. Background layers themselves are
 * rejected before this — background never moves. */
const rotatePatch = (el: AgentElement, rotation: number, aspect?: number):
  { x: number; y: number; rotation: number; width?: number; height?: number } => {
  const a = Number.isFinite(aspect) && (aspect as number) > 0 ? aspect as number : 16 / 9;
  if (el.width >= 100 && el.height >= 100) {
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.cos(rad); const sin = Math.sin(rad);
    const dx = ((el.x + el.width / 2) / 100 - 0.5) * a;
    const dy = (el.y + el.height / 2) / 100 - 0.5;
    const p = dx * cos + dy * sin;
    const q = -dx * sin + dy * cos;
    const U = (a * Math.abs(cos) + Math.abs(sin)) / 2;
    const V = (a * Math.abs(sin) + Math.abs(cos)) / 2;
    const scale = Math.max(1,
      (2 * (U + Math.abs(p))) / ((el.width / 100) * a),
      (2 * (V + Math.abs(q))) / (el.height / 100));
    if (scale > 1.0001) {
      const width = Math.ceil(el.width * scale * 100) / 100;
      const height = Math.ceil(el.height * scale * 100) / 100;
      return { x: Number((el.x + el.width / 2 - width / 2).toFixed(2)),
        y: Number((el.y + el.height / 2 - height / 2).toFixed(2)),
        rotation, width, height };
    }
  }
  const axis = (pos: number, size: number, oldVisual: number, newVisual: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos));
    const centre = pos + size / 2;
    const oldStart = centre - oldVisual / 2;
    const bleedStart = Math.max(0, -oldStart);
    const bleedEnd = Math.max(0, oldStart + oldVisual - 100);
    const lo = Math.min(0, 100 - newVisual) - bleedStart;
    const hi = Math.max(0, 100 - newVisual) + bleedEnd;
    const visualStart = Math.max(lo, Math.min(hi, centre - newVisual / 2));
    return visualStart + newVisual / 2 - size / 2;
  };
  const oldV = visualBox(el.x, el.y, el.width, el.height, el.rotation ?? 0, a);
  const newV = visualBox(el.x, el.y, el.width, el.height, rotation, a);
  return {
    x: Number(axis(el.x, el.width, oldV.width, newV.width).toFixed(2)),
    y: Number(axis(el.y, el.height, oldV.height, newV.height).toFixed(2)),
    rotation,
  };
};

/** Align judgement mirroring timeline.alignElementPosition
 * (kept local: no imports). Her Inspector align buttons land
 * the VISUAL edge on the 6/94 margin (a 60x10 bar at 90°
 * aligns by its thin strip, not its unrotated box), centre
 * modes centre the visual box, and a frame-covering axis only
 * moves within its overscan — a rotated covering effect rests
 * rather than baring a corner. The agent had none of this:
 * "align the boat left" was not understood, a model
 * align-layer proposal was an unknown kind, and the one
 * centre command it did know centred the raw box. */
type AlignMode = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom' | 'center';
const ALIGN_MODES: AlignMode[] = ['left', 'center-h', 'right', 'top', 'center-v', 'bottom', 'center'];
const normalizeAlignMode = (raw: unknown): string | null => {
  const one = (part: string): AlignMode | null => {
    const mode = part.toLowerCase().trim()
      .replace(/[\s_]+/g, '-')
      .replace('centre', 'center')
      .replace('horizontal-center', 'center-h')
      .replace('center-horizontal', 'center-h')
      .replace('vertical-center', 'center-v')
      .replace('center-vertical', 'center-v');
    return (ALIGN_MODES as string[]).includes(mode) ? mode as AlignMode : null;
  };
  const parts = String(raw ?? '').split('+').map(one);
  if (!parts.length || parts.some(part => !part)) return null;
  if (parts.length === 1) return parts[0];
  // A corner ("left+top") is one horizontal + one vertical
  // component; two of the same axis contradict each other.
  if (parts.length !== 2 || parts.includes('center')) return null;
  const horizontal = parts.find(part =>
    part === 'left' || part === 'right' || part === 'center-h');
  const vertical = parts.find(part =>
    part === 'top' || part === 'bottom' || part === 'center-v');
  return horizontal && vertical ? `${horizontal}+${vertical}` : null;
};

const alignPatch = (el: AgentElement, mode: string, aspect?: number):
  { x: number; y: number } => {
  const a = Number.isFinite(aspect) && (aspect as number) > 0 ? aspect as number : 16 / 9;
  const rotation = el.rotation ?? 0;
  const visual = visualBox(el.x, el.y, el.width, el.height, rotation, a);
  // Single-axis coverage clamp for a rotated covering layer:
  // only the aligned axis moves, and only while every frame
  // corner stays covered (timeline.clampCoveringAxis).
  const coveringAxis = (axis: 'x' | 'y', target: number): number | null => {
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.cos(rad); const sin = Math.sin(rad);
    const dx = ((el.x + el.width / 2) / 100 - 0.5) * a;
    const dy = (el.y + el.height / 2) / 100 - 0.5;
    const U = (a * Math.abs(cos) + Math.abs(sin)) / 2;
    const V = (a * Math.abs(sin) + Math.abs(cos)) / 2;
    const pBound = (el.width / 100) * a / 2 - U;
    const qBound = el.height / 200 - V;
    if (pBound < 0 || qBound < 0) return null;
    let lo = -Infinity; let hi = Infinity;
    const constrain = (coef: number, rest: number, bound: number) => {
      if (Math.abs(coef) < 1e-12) return;
      const p = (-bound - rest) / coef;
      const q = (bound - rest) / coef;
      lo = Math.max(lo, Math.min(p, q));
      hi = Math.min(hi, Math.max(p, q));
    };
    if (axis === 'x') {
      constrain(cos, dy * sin, pBound);
      constrain(-sin, dy * cos, qBound);
      const wanted = ((target + el.width / 2) / 100 - 0.5) * a;
      const clamped = Math.max(lo, Math.min(hi, wanted));
      return Number((((clamped / a + 0.5) * 100) - el.width / 2).toFixed(2));
    }
    constrain(sin, dx * cos, pBound);
    constrain(cos, -dx * sin, qBound);
    const wanted = (target + el.height / 2) / 100 - 0.5;
    const clamped = Math.max(lo, Math.min(hi, wanted));
    return Number((((clamped + 0.5) * 100) - el.height / 2).toFixed(2));
  };
  const clampAxis = (pos: number, size: number, visualSize: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos));
    if (!rotation) return Math.max(0, Math.min(100 - size, pos));
    const offset = (size - visualSize) / 2;
    const lo = visualSize >= 100 ? 100 - visualSize : 0;
    const hi = visualSize >= 100 ? 0 : 100 - visualSize;
    return Math.max(lo, Math.min(hi, pos + offset)) - offset;
  };
  const alignOne = (one: Exclude<AlignMode, 'center'>): { x: number; y: number } => {
    const horizontal = one === 'left' || one === 'right' || one === 'center-h';
    if (rotation && el.width >= 100 && el.height >= 100) {
      const target = one === 'left' ? 6
        : one === 'right' ? 94 - el.width
        : one === 'center-h' ? (100 - el.width) / 2
        : one === 'top' ? 6
        : one === 'bottom' ? 94 - el.height
        : (100 - el.height) / 2;
      const clamped = coveringAxis(horizontal ? 'x' : 'y', target);
      if (clamped !== null)
        return horizontal ? { x: clamped, y: el.y } : { x: el.x, y: clamped };
    }
    if (one === 'top' || one === 'bottom') {
      if (rotation && el.height < 100) {
        const visualTop = one === 'top'
          ? Math.max(0, Math.min(6, 100 - visual.height))
          : Math.min(100, Math.max(94, visual.height)) - visual.height;
        return { x: el.x,
          y: Number((visualTop + visual.height / 2 - el.height / 2).toFixed(2)) };
      }
      const targetY = one === 'top' ? 6 : 94 - el.height;
      return { x: el.x,
        y: Number(clampAxis(targetY, el.height, visual.height).toFixed(2)) };
    }
    if (one === 'center-v')
      return { x: el.x, y: Number(clampAxis((100 - el.height) / 2,
        el.height, visual.height).toFixed(2)) };
    if (rotation && el.width < 100 && one !== 'center-h') {
      const visualLeft = one === 'left'
        ? Math.max(0, Math.min(6, 100 - visual.width))
        : Math.min(100, Math.max(94, visual.width)) - visual.width;
      return { x: Number((visualLeft + visual.width / 2 - el.width / 2).toFixed(2)),
        y: el.y };
    }
    const targetX = one === 'left' ? 6
      : one === 'right' ? 94 - el.width
      : (100 - el.width) / 2;
    return { x: Number(clampAxis(targetX, el.width, visual.width).toFixed(2)),
      y: el.y };
  };
  if (mode.includes('+')) {
    // Corner: settle one axis, then the other on the moved
    // layer, so neither direction is silently dropped.
    const [first, second] = mode.split('+') as Exclude<AlignMode, 'center'>[];
    const moved = { ...el, ...alignOne(first) };
    return alignPatch(moved, second, a);
  }
  if (mode !== 'center') return alignOne(mode as Exclude<AlignMode, 'center'>);
  // Centre both axes: each axis keeps its own judgement, so a
  // rotated covering layer centres only as far as coverage
  // allows on either axis.
  const cx = alignOne('center-h');
  const cy = alignOne('center-v');
  return { x: cx.x, y: cy.y };
};

/** Still setting / decorative planes are background architecture,
 * not objects to spread: the ground band, river band, paper
 * grain and pattern ground stay where the composition put them
 * (mirrors stageSelection.isDecorativeOverlay +
 * storyMotion.isStillSettingLabel, kept local: no imports).
 * Atmosphere and living midground pieces (sun, train, people)
 * remain object layers she can grab. */
const isSettingLayer = (el: AgentElement): boolean => {
  const label = el.label;
  if (/^Director (background effect|grade overlay|text scrim|song dim|particles|letterbox)/.test(label))
    return true;
  if (label === 'Scene Template / colour-block ground' ||
      label === 'Vector Forge / pattern ground') return true;
  if (/^Vector Forge \/ Background( effect)?\b/.test(label)) return true;
  if (/^Sentence illustration \/ .+ \/ (Paper grain|Foreground frame\b.*)( \(\d+\))?$/.test(label))
    return true;
  const fullFrame = el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98;
  if (fullFrame && (label.startsWith('Sentence illustration /') ||
      el.type === 'pattern-visual')) return true;
  if (!label.startsWith('Sentence illustration /')) return false;
  const setting = label.match(/(?:^|\/ )Setting (background|midground)(?: \/ (.+))?$/);
  if (setting) {
    const part = setting[2] ?? '';
    if (!part) return true;
    return setting[1] === 'background'
      ? !/\b(sun|cloud|birds|moon|stars?)\b/i.test(part)
      : !/\b(teller|pupil|teacher|people|person|children|visitor|witness|farmer|train|boat|ferry|bus|bicycle|ripple|clothes|birds|fish|dog|cat|horse|goat)\b/i.test(part);
  }
  const foreground = label.match(/(?:^|\/ )Foreground and people(?: \d+)? \/ (.+)$/);
  if (foreground) {
    if (/\b(foreground|reed|grass|stone|dirt|clay|sawdust|floor|ground|pavement|road|platform|mat|rug|carpet|seam|stepping)\b/i.test(foreground[1]))
      return true;
    return el.width >= 80 && /\b(lamp|fence|near|far)\b/i.test(foreground[1]);
  }
  const part = label.split('/').pop() ?? '';
  return el.width >= 85 && /\b(grass|foreground)\b/i.test(part);
};

/** Distribute judgement: equal gaps between the VISUAL boxes
 * she sees, outer visual edges held where they stand (the
 * standard editor meaning), other axis untouched, order kept.
 * "Spread the objects evenly" was not understood at all and a
 * model distribute proposal was an unknown kind, so evening a
 * row meant hand-dragging every object. Objects too wide/tall
 * for their span are refused — never overlapped or shrunk. */
const distributePatch = (scene: AgentScene, axis: 'horizontal' | 'vertical',
                         refs: string[] | undefined, aspect?: number):
  { moves: { layer: string; x: number; y: number }[] } | { error: string } => {
  const eligible = (el: AgentElement) => isObjectLayer(el) &&
    !isSettingLayer(el) && !isManualLayer(el) && !el.locked;
  let chosen: AgentElement[];
  if (refs?.length) {
    chosen = [];
    for (const ref of refs) {
      const el = findLayer(scene, String(ref));
      if (!el) return { error: `layer "${ref}" not found in this scene` };
      if (chosen.some(c => c.id === el.id)) continue;
      if (isManualLayer(el))
        return { error: `layer "${el.label}" is her manual edit — never modified` };
      if (el.locked) return { error: `layer "${el.label}" is locked` };
      if (isBackgroundLayer(el) || isTypographyLayer(el) || isSettingLayer(el) || el.hidden)
        return { error: `layer "${el.label}" is background/typography/setting — distribute is for object layers` };
      chosen.push(el);
    }
  } else {
    chosen = scene.elements.filter(eligible);
  }
  if (chosen.length < 3)
    return { error: `distribute needs at least 3 object layers (found ${chosen.length}) — name them or add objects first` };
  const horizontal = axis === 'horizontal';
  const boxes = chosen.map(el => ({
    el, v: visualBox(el.x, el.y, el.width, el.height, el.rotation ?? 0, aspect),
  })).sort((a, b) => horizontal ? a.v.x - b.v.x : a.v.y - b.v.y);
  const start = horizontal ? boxes[0].v.x : boxes[0].v.y;
  const last = boxes[boxes.length - 1].v;
  const end = horizontal ? last.x + last.width : last.y + last.height;
  const sizes = boxes.map(b => horizontal ? b.v.width : b.v.height);
  const gap = (end - start - sizes.reduce((sum, s) => sum + s, 0)) /
    (boxes.length - 1);
  if (gap < -0.001)
    return { error: `objects are too ${horizontal ? 'wide' : 'tall'} for their span — distributing would overlap them; resize or move the outer objects first` };
  let cursor = start;
  const moves = boxes.map((b, i) => {
    const delta = cursor - (horizontal ? b.v.x : b.v.y);
    cursor += sizes[i] + gap;
    return { layer: b.el.id,
      x: Number((b.el.x + (horizontal ? delta : 0)).toFixed(2)),
      y: Number((b.el.y + (horizontal ? 0 : delta)).toFixed(2)) };
  });
  return { moves };
};

/** Restack judgement: paint order is zIndex, ties by array
 * order — the same definition her [/] keys and Layers panel
 * use (layerOrder.ts, mirrored here because this file has no
 * imports). "Bring the boat forward / send the headline to
 * back / put the boat behind the headline" were not understood
 * at all and a model restack proposal was an unknown kind, so
 * covering order could only be fixed by hand. One step crosses
 * exactly one neighbour; front/back cross everything on that
 * side; relativeTo lands just in front of / behind that layer.
 * A locked or her-manual layer is never crossed (crossing it
 * would restack hers under/over the moved layer), and send-to-
 * back stops above the background — behind the backdrop the
 * object would simply vanish. Validation settles the final
 * paint order plus the z assignments that encode it: normally
 * only the moved layer's z changes (midpoint of its new
 * neighbours, so regeneration keeps the order and the crossed
 * neighbour is untouched); inside an equal-z group the whole
 * group gets tiny fractional ranks in the desired order, like
 * the hand move, unless a group member is locked/hers. */
const restackPatch = (scene: AgentScene, el: AgentElement,
                      direction: 'up' | 'down' | 'front' | 'back',
                      relativeTo?: AgentElement):
  { order: string[]; zIndexes: { layer: string; zIndex: number }[] } |
  { error: string } => {
  if (scene.elements.some(e => e.id !== el.id && !Number.isFinite(e.zIndex)))
    return { error: 'another layer here has a broken zIndex — restack that layer first' };
  // A broken-z target reads as bottom of the stack, so the
  // checker repair loop can restack it back to a finite z.
  const zOf = (e: AgentElement) => Number.isFinite(e.zIndex)
    ? e.zIndex
    : Math.min(0, ...scene.elements.map(o => o.zIndex).filter(Number.isFinite)) - 1;
  const order = scene.elements
    .map((e, index) => ({ e, index }))
    .sort((a, b) => zOf(a.e) - zOf(b.e) || a.index - b.index)
    .map(({ e }) => e);
  const pos = order.findIndex(e => e.id === el.id);
  const without = order.filter(e => e.id !== el.id);
  let insertAt: number;
  if (relativeTo) {
    if (relativeTo.id === el.id)
      return { error: 'a layer cannot be restacked relative to itself' };
    const relPos = order.findIndex(e => e.id === relativeTo.id);
    const inFront = direction === 'front' || direction === 'up';
    if (inFront && pos > relPos)
      return { error: `"${el.label}" is already in front of "${relativeTo.label}"` };
    if (!inFront && pos < relPos)
      return { error: `"${el.label}" is already behind "${relativeTo.label}"` };
    if (!inFront && isBackgroundLayer(relativeTo))
      return { error: 'background stays behind everything — a layer behind it would vanish' };
    insertAt = without.findIndex(e => e.id === relativeTo.id) + (inFront ? 1 : 0);
  } else if (direction === 'up') {
    if (pos >= order.length - 1)
      return { error: `"${el.label}" is already at the front` };
    insertAt = pos + 1;
  } else if (direction === 'down') {
    if (pos <= 0 || isBackgroundLayer(order[pos - 1]))
      return { error: `"${el.label}" is already at the back, above the background` };
    insertAt = pos - 1;
  } else if (direction === 'front') {
    if (pos >= order.length - 1)
      return { error: `"${el.label}" is already at the front` };
    insertAt = without.length;
  } else {
    // Back: just above the background layers, never behind them.
    insertAt = without.findIndex(e => !isBackgroundLayer(e));
    if (insertAt < 0) insertAt = without.length;
    if (insertAt >= pos)
      return { error: `"${el.label}" is already at the back, above the background` };
  }
  const desired = [...without.slice(0, insertAt), el, ...without.slice(insertAt)];
  const crossed = order.filter(e => e.id !== el.id &&
    (order.indexOf(e) - pos) * (desired.indexOf(e) - insertAt) < 0);
  const blocker = crossed.find(e => e.locked || isManualLayer(e));
  if (blocker)
    return { error: `restacking "${el.label}" would cross ${blocker.locked ? 'locked' : 'her manual'} layer "${blocker.label}" — never crossed` };
  const pred = desired[insertAt - 1];
  const succ = desired[insertAt + 1];
  const orderIds = desired.map(e => e.id);
  if (!pred || !succ || pred.zIndex < succ.zIndex) {
    const zIndex = !pred ? succ.zIndex - 1
      : !succ ? pred.zIndex + 1
      : (pred.zIndex + succ.zIndex) / 2;
    if (!(zIndex > (pred?.zIndex ?? -Infinity)) ||
        !(zIndex < (succ?.zIndex ?? Infinity)))
      return { error: 'no z room between the neighbouring layers to restack into' };
    return { order: orderIds, zIndexes: [{ layer: el.id, zIndex }] };
  }
  // Equal-z neighbours: rank the whole shared-z group in the
  // desired order, inside the gap to the nearest distinct z.
  const shared = pred.zIndex;
  // The moved layer ranks inside the group even when its own
  // old z was elsewhere — leaving it unchanged would paint it
  // back where it came from despite the new array order.
  const group = desired.filter(e => e.zIndex === shared || e.id === el.id);
  const groupBlocker = group.find(e => e.id !== el.id &&
    (e.locked || isManualLayer(e)));
  if (groupBlocker)
    return { error: `equal-z group holds ${groupBlocker.locked ? 'locked' : 'her manual'} layer "${groupBlocker.label}" — its rank is never rewritten` };
  const groupStart = desired.findIndex(e => e.zIndex === shared);
  const groupEnd = groupStart + group.length - 1;
  const gapBelow = groupStart > 0 ? shared - desired[groupStart - 1].zIndex : 1;
  const gapAbove = groupEnd < desired.length - 1
    ? desired[groupEnd + 1].zIndex - shared : 1;
  const halfSpan = Math.min(0.001, gapBelow / 2, gapAbove / 2);
  if (!(halfSpan > 0))
    return { error: 'no z room between the neighbouring layers to restack into' };
  return { order: orderIds, zIndexes: group.map((e, rank) => ({
    layer: e.id,
    zIndex: shared - halfSpan + (2 * halfSpan * (rank + 1)) / (group.length + 1),
  })) };
};

const boxProblem = (x: number, y: number, w: number, h: number,
                    rotation = 0, aspect?: number): string | null => {
  if (![x, y, w, h, rotation].every(Number.isFinite)) return 'box is not numeric';
  if (w < 4 || h < 4) return 'box too small (min 4%)';
  const v = visualBox(x, y, w, h, rotation, aspect);
  if (v.width > 92 || v.height > 92) return 'object box must keep margin, not full-screen (max 92%)';
  if (v.x < 2 || v.y < 2 || v.x + v.width > 98 || v.y + v.height > 98)
    return 'box must stay inside frame with margin';
  return null;
};

/** Copy landing spot, mirroring timeline.duplicateElementPosition
 * (kept local: no imports): step down-right while the visual
 * edge stays inside the frame, else step back up-left without
 * pushing the visual start past where the original sat, so a
 * copy never lands exactly under its original; a covering
 * axis only moves within its overscan. */
const duplicatePosition = (el: AgentElement, aspect?: number) => {
  const v = visualBox(el.x, el.y, el.width, el.height, el.rotation ?? 0, aspect);
  const axis = (pos: number, size: number, visualSize: number, visualStart: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos + 4));
    const offset = (size - visualSize) / 2;
    if (visualStart + visualSize + 4 <= 100) return pos + 4;
    const floor = Math.min(0, visualStart);
    return Math.max(floor, visualStart - 4) - offset;
  };
  return {
    x: Number(axis(el.x, el.width, v.width, v.x).toFixed(2)),
    y: Number(axis(el.y, el.height, v.height, v.y).toFixed(2)),
  };
};

/** Typography only when needed: 1-3 meaningful words, never the
 * whole caption, never stopwords; new type over a composed object
 * scene must name something the line actually says. */
function typographyProblem(scene: AgentScene, text: string, isNew: boolean, commanded = false): string | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'typography text is empty';
  if (words.length > 3) return 'typography is 1-3 words, never a sentence';
  const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const captionWords = norm(scene.caption);
  const textWords = norm(text);
  if (textWords.length >= 2 && textWords.length >= captionWords.length - 1 &&
      textWords.every(w => captionWords.includes(w)))
    return 'typography must not repeat the whole caption';
  if (textWords.every(w => STOPWORDS.has(w))) return 'typography carries no meaning (stopwords only)';
  // She explicitly commanded this headline: that IS the need.
  // Model-proposed type over an object scene stays guarded.
  if (!commanded && isNew && scene.elements.some(isObjectLayer) &&
      !textWords.some(w => captionWords.includes(w) || /\d/.test(w)))
    return 'objects already carry this scene; new typography must name a word/number from the line';
  return null;
}

/** Validate raw proposed actions against the current scenes.
 * Unknown/invalid/manual-touching/background-motion actions are
 * rejected with reasons — never silently applied, never thrown. */
export function validateActions(scenes: AgentScene[], raw: unknown,
                                opts: { commanded?: boolean; aspect?: number; showCaptions?: boolean } = {}): DecideResult {
  const list: unknown[] = Array.isArray(raw) ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as any).actions) ? (raw as any).actions
    : [];
  const actions: AgentAction[] = [];
  const rejected: RejectedAction[] = [];
  const reject = (action: unknown, reason: string) => rejected.push({ action, reason });
  // Restack steps in one batch validate against the evolving
  // stack, not the original: "boat and lighthouse forward"
  // validated independently left the boat under the lighthouse
  // it was told to cross. Relative restacks stay independent
  // (both landing just in front of the headline is the point).
  let working = scenes;

  for (const item of list) {
    if (!item || typeof item !== 'object') { reject(item, 'not an action object'); continue; }
    const a = item as Record<string, any>;
    const rawKind = String(a.kind ?? a.type ?? '');
    // Natural aliases a small model proposes for the one
    // transform action; same validation either way.
    const kind = rawKind === 'set-rotation' || rawKind === 'set-opacity'
      ? 'set-transform'
      : rawKind === 'align' || rawKind === 'set-alignment'
        ? 'align-layer'
        : rawKind === 'distribute' || rawKind === 'spread-layers'
          ? 'distribute-layers'
          : rawKind === 'restack' || rawKind === 'bring-forward' ||
            rawKind === 'send-back' || rawKind === 'set-order'
            ? 'restack-layer'
            : rawKind === 'hide-layer' || rawKind === 'show-layer' ||
              rawKind === 'lock-layer' || rawKind === 'unlock-layer' ||
              rawKind === 'set-visibility' || rawKind === 'set-lock'
              ? 'set-layer-state'
              : rawKind === 'duplicate' || rawKind === 'copy-layer' ||
                rawKind === 'clone-layer'
                ? 'duplicate-layer'
                : rawKind === 'apply-style' || rawKind === 'paste-style' ||
                  rawKind === 'style-copy' || rawKind === 'copy-layer-style'
                  ? 'copy-style'
                : rawKind === 'rename-scene' || rawKind === 'set-title' ||
                  rawKind === 'scene-title' || rawKind === 'retitle-scene' ||
                  ((rawKind === 'rename' || rawKind === 'set-name') &&
                   a.title !== undefined && a.layer === undefined)
                  ? 'set-scene-title'
                : rawKind === 'rename' || rawKind === 'set-label' ||
                  rawKind === 'set-name'
                  ? 'rename-layer'
                  : rawKind === 'set-colour' || rawKind === 'color-layer' ||
                    rawKind === 'colour-layer' || rawKind === 'set-accent' ||
                    rawKind === 'set-surface-color' ||
                    rawKind === 'set-surface-colour' ||
                    rawKind === 'set-fill' || rawKind === 'set-surface-fill' ||
                    rawKind === 'set-secondary-color' ||
                    rawKind === 'set-secondary-colour'
                    ? 'set-color'
                    : rawKind === 'flip' || rawKind === 'mirror-layer' ||
                      rawKind === 'set-flip'
                      ? 'flip-layer'
                      : rawKind === 'set-clip' || rawKind === 'trim-layer' ||
                        rawKind === 'set-layer-clip' || rawKind === 'clip-layer'
                        ? 'set-clip-window'
                        : rawKind === 'set-easing' || rawKind === 'easing' ||
                          rawKind === 'set-curve'
                          ? 'set-motion'
                          : rawKind === 'set-transition-duration' ||
                            rawKind === 'transition-duration' ||
                            rawKind === 'set-bridge-duration'
                            ? 'set-transition'
                            : rawKind === 'stagger' ||
                              rawKind === 'stagger-layer' ||
                              rawKind === 'layer-stagger' ||
                              rawKind === 'stagger-in-out'
                              ? 'stagger-layers'
                            : rawKind === 'set-caption' ||
                              rawKind === 'toggle-captions' ||
                              rawKind === 'show-captions' ||
                              rawKind === 'hide-captions'
                              ? 'set-captions' : rawKind;
    if (kind === 'set-captions') {
      // Project caption pill (showCaptions), not a layer:
      // "hide the caption" used to hide the first object.
      const enabled = typeof a.enabled === 'boolean' ? a.enabled
        : typeof a.visible === 'boolean' ? a.visible
        : rawKind === 'show-captions' ? true
        : rawKind === 'hide-captions' ? false : undefined;
      if (enabled === undefined) {
        reject(item, 'set-captions needs enabled true/false — captions are on or off, never guessed');
        continue;
      }
      if (opts.showCaptions !== undefined && opts.showCaptions === enabled) {
        reject(item, `captions are already ${enabled ? 'on' : 'off'}`);
        continue;
      }
      actions.push({ kind, enabled });
      continue;
    }
    if (kind === 'set-bgm') {
      if (a.volume !== undefined && !(a.volume >= 0 && a.volume <= 1)) { reject(item, 'bgm volume must be 0-1'); continue; }
      actions.push({ kind, mood: a.mood ? String(a.mood).slice(0, 32) : undefined,
        volume: a.volume, enabled: typeof a.enabled === 'boolean' ? a.enabled : undefined });
      continue;
    }
    const sceneIdx = Number(a.scene);
    const scene = scenes[sceneIdx];
    if (!Number.isInteger(sceneIdx) || !scene) { reject(item, `scene ${a.scene} does not exist`); continue; }

    // Layer-targeting kinds share target/manual/background guards.
    const target = (): AgentElement | null => {
      const el = typeof a.layer === 'string' ? findLayer(scene, a.layer) : undefined;
      if (!el) { reject(item, `layer "${a.layer}" not found in scene ${sceneIdx}`); return null; }
      if (isManualLayer(el)) { reject(item, `layer "${el.label}" is her manual edit — never modified/deleted`); return null; }
      if (el.locked) { reject(item, `layer "${el.label}" is locked`); return null; }
      return el;
    };

    switch (kind) {
      case 'add-layer': {
        const label = String(a.label ?? '').trim().slice(0, 64);
        if (!label) { reject(item, 'add-layer needs a label naming the object'); break; }
        if (scene.elements.some(el => el.label.toLowerCase() === label.toLowerCase())) {
          reject(item, `layer "${label}" already exists in scene ${sceneIdx} (no duplicates)`); break;
        }
        const type = String(a.type ?? 'image');
        // No box given: place in the freest slot, never stacked on
        // the existing object (proof 2026-12-24: added lighthouse
        // landed dead-centre on the boat). Explicit boxes are
        // honoured as given (still margin-checked below).
        let x = a.x ?? 24, y = a.y ?? 24;
        const w = a.width ?? 36, h = a.height ?? 40;
        if (a.x === undefined && a.y === undefined && type !== 'heading' && type !== 'body') {
          const objects = scene.elements.filter(isObjectLayer);
          const overlap = (cx: number, cy: number) => objects.reduce((sum, el) => {
            const ox = Math.max(0, Math.min(cx + w, el.x + el.width) - Math.max(cx, el.x));
            const oy = Math.max(0, Math.min(cy + h, el.y + el.height) - Math.max(cy, el.y));
            return sum + ox * oy;
          }, 0);
          const slots: [number, number][] = [[60, 16], [5, 16], [60, 50], [5, 50], [32, 12], [32, 52]];
          [x, y] = slots.reduce((best, slot) =>
            overlap(slot[0], slot[1]) < overlap(best[0], best[1]) ? slot : best, slots[0]);
        }
        const isType = type === 'heading' || type === 'body';
        if (!isType) { const p = boxProblem(x, y, w, h); if (p) { reject(item, p); break; } }
        if (isType) { const p = typographyProblem(scene, String(a.text ?? label), true);
          if (p) { reject(item, p); break; } }
        const delay = a.delay ?? 0;
        if (!(delay >= 0 && delay < scene.duration)) { reject(item, 'delay must land inside the scene'); break; }
        actions.push({ kind, scene: sceneIdx, label, type, text: a.text, x, y, width: w, height: h,
          delay, color: HEX.test(a.color ?? '') ? a.color : undefined });
        break;
      }
      case 'remove-layer': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) { reject(item, 'background layer is never removed by the agent'); break; }
        actions.push({ kind, scene: sceneIdx, layer: el.id });
        break;
      }
      case 'duplicate-layer': {
        // Her hand Duplicate (button / Ctrl+D path): copy lands
        // visibly offset on top, never under the original, and
        // a locked layer cannot be duplicated. It was not
        // understood at all and a model proposal was an unknown
        // kind. Background is refused like move/remove — a
        // second backdrop is not a copy she asked the agent
        // for; her manual layer is never touched (target()).
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background layer is never duplicated by the agent'); break;
        }
        // Cross-scene copy ("copy the boat to scene 2") lands
        // in the target scene, hand-paste judgement: exact
        // spot she composed (no offset — the original is not
        // under it there), top of the target stack, timing
        // pulled inside the target scene. It used to refuse
        // (target read as source, boat not found there) or
        // silently copy in place ignoring the target.
        const rawTo = a.toScene ?? a.targetScene ?? a.destinationScene;
        const toScene = rawTo === undefined ? sceneIdx : Number(rawTo);
        if (!Number.isInteger(toScene) || !scenes[toScene]) {
          reject(item, `target scene ${Number.isInteger(toScene) ? toScene + 1 : rawTo} does not exist`); break;
        }
        const dest = scenes[toScene];
        const cross = toScene !== sceneIdx;
        const pos = cross ? { x: el.x, y: el.y }
          : duplicatePosition(el, opts.aspect);
        const copies = actions.filter(x => x.kind === 'duplicate-layer' &&
          (x.toScene ?? x.scene) === toScene).length;
        const maxZ = dest.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
        const delay = cross
          ? Math.max(0, Math.min(el.delay ?? 0,
              dest.duration - (el.animDuration ?? 0.55)))
          : undefined;
        let clipWindow: { start: number; end: number } | undefined;
        if (cross && el.clipWindow) {
          const len = el.clipWindow.end - el.clipWindow.start;
          if (len > 0 && len < dest.duration) {
            const start = Math.max(0,
              Math.min(el.clipWindow.start, dest.duration - len));
            clipWindow = { start: Number(start.toFixed(2)),
              end: Number((start + len).toFixed(2)) };
          }
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id,
          ...(cross ? { toScene, delay, clipWindow } : {}),
          x: pos.x, y: pos.y, zIndex: maxZ + 1 + copies });
        break;
      }
      case 'copy-style': {
        // Dress only, never a duplicate: source is read, not
        // touched, so her manual/locked layer may lend its
        // style; the target takes the change, so hers/locked
        // and the background refuse like every other edit.
        const sourceRef = a.layer ?? a.source ?? a.fromLayer ?? a.from;
        const targetRef = a.toLayer ?? a.target ?? a.destinationLayer ?? a.to;
        const source = typeof sourceRef === 'string'
          ? findLayer(scene, sourceRef) : undefined;
        if (!source) {
          reject(item, `style source layer "${sourceRef}" not found in scene ${sceneIdx}`); break;
        }
        const dest = typeof targetRef === 'string'
          ? findLayer(scene, targetRef) : undefined;
        if (!dest) {
          reject(item, `copy-style needs the target layer — e.g. "copy the boat style to the lighthouse"`); break;
        }
        if (source.id === dest.id) {
          reject(item, `"${dest.label}" already wears its own style — name a different target`); break;
        }
        if (isBackgroundLayer(source) || isBackgroundLayer(dest)) {
          reject(item, 'background style is set-background, never copied to or from a layer'); break;
        }
        if (isManualLayer(dest)) {
          reject(item, `layer "${dest.label}" is her manual edit — never modified/deleted`); break;
        }
        if (dest.locked) {
          reject(item, `layer "${dest.label}" is locked`); break;
        }
        const style = styleChanges(source, dest);
        if (!Object.keys(style).length) {
          reject(item, `"${dest.label}" already matches the style of "${source.label}"`); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: source.id,
          toLayer: dest.id, style });
        break;
      }
      case 'rename-layer': {
        // "rename the boat to Ferry" was not understood and a
        // model proposal was an unknown kind — yet a duplicate
        // copy keeps the original's label, so name commands
        // kept landing on the first match and there was no way
        // to tell copies apart. The label is also identity:
        // background/typography role names carry their
        // classification, so those layers are never renamed,
        // and a new name may not reclassify an object into a
        // backdrop/headline or collide with another layer's
        // name (name commands would go ambiguous again).
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background layer is never renamed by the agent — its name carries the background role'); break;
        }
        if (isTypographyLayer(el)) {
          reject(item, 'typography layer is never renamed by the agent — its name carries the headline/eyebrow role; set-typography changes its words'); break;
        }
        const label = String(a.label ?? a.name ?? a.newLabel ?? '')
          .replace(/\s+/g, ' ').trim();
        if (!label) { reject(item, 'rename-layer needs the new name — e.g. "rename the boat to Ferry"'); break; }
        if (label.length > 64) { reject(item, 'layer name is too long (64 characters max)'); break; }
        if (label.toLowerCase() === el.label.toLowerCase()) {
          reject(item, `layer is already named "${el.label}"`); break;
        }
        if (/backdrop|background|scrim|grade overlay|headline|eyebrow/i.test(label)) {
          reject(item, `"${label}" would reclassify the layer as background/typography — pick a plain object name`); break;
        }
        const clash = scene.elements.find(e => e.id !== el.id &&
          (e.label.toLowerCase() === label.toLowerCase() ||
           objectNameOf(e) === label.toLowerCase()));
        if (clash) {
          reject(item, `another layer here is already named "${clash.label}" — names must stay distinct so commands land on the right layer`); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, label });
        break;
      }
      case 'set-color': {
        // Her Inspector has THREE hand colour channels —
        // Accent/Text swatches, Surface Fill (shown when the
        // layer carries bgColor) and a graphic's Secondary
        // color — but set-color only ever wrote the accent:
        // "make the boat surface red" silently recoloured
        // the accent and left the fill she named untouched,
        // and the summary never showed fill/secondary at
        // all. Same judgement as each hand control: exact
        // #rrggbb, field-level choice, channel must stand
        // on the layer (surface) or be the graphic channel
        // her Inspector offers (secondary, default #f3b866
        // when unset). Background is refused (its colour is
        // set-background), hers/locked never touched
        // (target()), already-standing refused per channel.
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background colour is set-background, not set-color'); break;
        }
        const rawTarget = String(a.target ?? a.channel ??
          (rawKind.includes('surface') || rawKind === 'set-fill' ? 'surface'
            : rawKind.includes('secondary') ? 'secondary'
            : a.bgColor !== undefined || a.surface !== undefined ||
              a.fill !== undefined ? 'surface'
            : a.secondaryColor !== undefined ? 'secondary' : 'accent'))
          .toLowerCase();
        const colorTarget = rawTarget === 'accent' || rawTarget === 'text'
            ? 'accent'
          : rawTarget === 'surface' || rawTarget === 'fill' ||
            rawTarget === 'surface-fill' || rawTarget === 'bg' ||
            rawTarget === 'bgcolor' ? 'surface'
          : rawTarget === 'secondary' || rawTarget === 'second'
            ? 'secondary' : null;
        if (!colorTarget) {
          reject(item, `set-color target "${rawTarget}" is not accent, surface or secondary`); break;
        }
        const color = String(a.color ?? a.colour ?? a.accent ??
          a.bgColor ?? a.surface ?? a.fill ?? a.secondaryColor ?? '');
        if (!HEX.test(color)) {
          reject(item, 'set-color needs a #rrggbb colour — e.g. "make the boat red"'); break;
        }
        if (colorTarget === 'surface' && el.bgColor === undefined) {
          reject(item, `layer "${el.label}" has no surface fill to recolour — its accent is set-color without target`); break;
        }
        if (colorTarget === 'secondary' &&
            el.secondaryColor === undefined &&
            el.type !== 'animated-graphic') {
          reject(item, `layer "${el.label}" has no secondary colour — that channel is for graphic layers`); break;
        }
        const standing = colorTarget === 'surface' ? el.bgColor
          : colorTarget === 'secondary'
            ? el.secondaryColor ?? '#f3b866' : el.color;
        if (color.toLowerCase() === (standing ?? '').toLowerCase()) {
          reject(item, `layer "${el.label}" ${colorTarget} is already ${color.toLowerCase()}`); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id,
          color: color.toLowerCase(),
          ...(colorTarget !== 'accent' ? { target: colorTarget } : {}) });
        break;
      }
      case 'flip-layer': {
        // Standard editor flip: mirror about the centre so
        // the object faces the other way. There was no flip
        // field in the renderer at all — "flip the boat"
        // was not understood, a model proposal was an
        // unknown kind, and her hand had no flip either.
        // Box/visual bounds/timing never change. Background
        // is refused like rotate (background never moves;
        // her Inspector flip can still mirror it by hand),
        // hers/locked never touched (target()). No flipped
        // value toggles; an explicit value already standing
        // is refused with the reason, never a silent no-op.
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background layer is never flipped by the agent — background stays still'); break;
        }
        const rawAxis = String(a.axis ?? a.direction ?? 'horizontal')
          .toLowerCase();
        const axis = rawAxis === 'horizontal' || rawAxis === 'h' ||
            rawAxis === 'x' ? 'horizontal'
          : rawAxis === 'vertical' || rawAxis === 'v' ||
            rawAxis === 'y' ? 'vertical'
          : rawAxis === 'both' ? 'both' : null;
        if (!axis) {
          reject(item, 'flip-layer axis must be horizontal, vertical or both — e.g. "flip the boat vertically"'); break;
        }
        const flipped = a.flipped ?? a.value;
        if (flipped !== undefined && typeof flipped !== 'boolean') {
          reject(item, 'flip-layer flipped must be true or false'); break;
        }
        if (flipped !== undefined) {
          const fields = axis === 'both' ? ['flipX', 'flipY']
            : axis === 'horizontal' ? ['flipX'] : ['flipY'];
          if (fields.every(f => !!(el as any)[f] === flipped)) {
            reject(item, `layer "${el.label}" is already ` +
              (flipped ? `flipped ${axis}` : `not flipped ${axis}`)); break;
          }
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, axis,
          ...(flipped !== undefined ? { flipped } : {}) });
        break;
      }
      case 'set-clip-window': {
        // Her Inspector Layer in/out timing sets a layer's
        // visibility window by hand, but "show the boat from
        // 1 to 4 seconds" shrank the whole SCENE to 4s (the
        // duration reading stole it), "hide the boat after 3
        // seconds" shrank it to 3s, a model proposal was an
        // unknown kind, and the summary never showed the
        // standing window. Same judgement as her typed
        // start/end fields (layerClips.editClip): edges clamp
        // inside the scene, the window keeps at least one
        // frame at 60fps, a full-scene window is no window
        // at all (her Restore full scene duration). An
        // omitted edge keeps where it stands; null clears
        // that edge back to the scene bound. Background and
        // setting ground hold the whole scene — the agent
        // may restore them to full, never trim them early.
        // Hers/locked never touched (target()).
        const el = target(); if (!el) break;
        const full = a.full === true;
        // Own-property reads: null is a real edge (clear to
        // the scene bound), and ?? would eat it as missing.
        const rawStart = full ? null
          : 'start' in a ? a.start
          : 'startSec' in a ? a.startSec
          : 'from' in a ? a.from : undefined;
        const rawEnd = full ? null
          : 'end' in a ? a.end
          : 'endSec' in a ? a.endSec
          : 'to' in a ? a.to
          : 'until' in a ? a.until : undefined;
        if (rawStart === undefined && rawEnd === undefined) {
          reject(item, 'set-clip-window needs start and/or end seconds ' +
            '(null clears an edge) — e.g. "show the boat from 1 to 4 seconds"'); break;
        }
        if ([rawStart, rawEnd].some(v =>
            v !== undefined && v !== null &&
            !(typeof v === 'number' && Number.isFinite(v)))) {
          reject(item, 'set-clip-window start/end must be seconds or null'); break;
        }
        if (typeof rawStart === 'number' && typeof rawEnd === 'number' &&
            rawEnd <= rawStart) {
          reject(item, `clip window ${rawStart}-${rawEnd}s is empty or reversed — ` +
            'end must come after start'); break;
        }
        const d = scene.duration;
        const min = Math.min(1 / 60, d);
        const clamp = (n: number, lo: number, hi: number) =>
          Math.min(hi, Math.max(lo, n));
        const curStart = el.clipWindow &&
            Number.isFinite(el.clipWindow.start)
          ? clamp(el.clipWindow.start, 0, d) : 0;
        const curEnd = el.clipWindow &&
            Number.isFinite(el.clipWindow.end)
          ? clamp(el.clipWindow.end, curStart, d) : d;
        let start = rawStart === undefined ? curStart
          : rawStart === null ? 0 : clamp(rawStart, 0, d);
        let end = rawEnd === undefined ? curEnd
          : rawEnd === null ? d : clamp(rawEnd, 0, d);
        // One frame minimum, moved edge yields like her
        // typed field: trimming the end before the start
        // rests it a frame after the start, and vice versa.
        if (end - start < min) {
          if (rawEnd !== undefined && rawStart === undefined)
            end = clamp(start + min, min, d);
          else start = clamp(end - min, 0, Math.max(0, d - min));
          if (end - start < min) end = clamp(start + min, min, d);
        }
        const round = (n: number) => Math.round(n * 1000) / 1000;
        start = round(start); end = round(end);
        if ((isBackgroundLayer(el) || isSettingLayer(el)) &&
            !(start <= 0 && end >= d)) {
          reject(item, 'background/setting holds the full scene — ' +
            'the agent may restore its clip window to full, never trim it'); break;
        }
        if (Math.abs(start - curStart) < 0.0005 &&
            Math.abs(end - curEnd) < 0.0005) {
          reject(item, curStart <= 0 && curEnd >= d
            ? `layer "${el.label}" already shows for the full scene`
            : `layer "${el.label}" already shows ${curStart}-${curEnd}s`); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id,
          start: start <= 0 ? null : start,
          end: end >= d ? null : end });
        break;
      }
      case 'move-layer': case 'resize-layer': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) { reject(item, 'background layer never moves'); break; }
        const w = kind === 'resize-layer' ? (a.width ?? el.width * (a.scale ?? 1)) : el.width;
        const h = kind === 'resize-layer' ? (a.height ?? el.height * (a.scale ?? 1)) : el.height;
        // Resize grows about the centre, like Alt-resize by hand:
        // top-left anchoring drifted the centre on every grow and
        // rejected a grow near the right/bottom edge that centred
        // growth fits easily. An explicit x/y still wins.
        const x = kind === 'move-layer' ? (a.x ?? el.x + (a.dx ?? 0))
          : (a.x ?? el.x + (el.width - w) / 2);
        const y = kind === 'move-layer' ? (a.y ?? el.y + (a.dy ?? 0))
          : (a.y ?? el.y + (el.height - h) / 2);
        if (!isTypographyLayer(el)) {
          const p = boxProblem(x, y, w, h, el.rotation ?? 0, opts.aspect);
          if (p) { reject(item, p); break; }
        } else {
          const v = visualBox(x, y, w, h, el.rotation ?? 0, opts.aspect);
          if (v.x < 0 || v.y < 0 || v.x + v.width > 100 || v.y + v.height > 100) {
            reject(item, 'box leaves the frame'); break;
          }
        }
        actions.push(kind === 'move-layer'
          ? { kind, scene: sceneIdx, layer: el.id, x, y }
          : { kind, scene: sceneIdx, layer: el.id, width: w, height: h, x, y });
        break;
      }
      case 'align-layer': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background layer never moves — align is for object/typography layers');
          break;
        }
        const mode = normalizeAlignMode(a.mode ?? a.align ?? a.alignment);
        if (!mode) {
          reject(item, 'align-layer mode must be left/center-h/right/top/center-v/bottom/center');
          break;
        }
        const patch = alignPatch(el, mode, opts.aspect);
        const components = mode === 'center'
          ? ['center-h', 'center-v'] : mode.split('+');
        const axes = new Set(components.map(component =>
          component === 'left' || component === 'right' || component === 'center-h'
            ? 'x' : 'y'));
        const covering = el.width >= 100 && el.height >= 100;
        const alignedCoveringAxis = [...axes].every(axis =>
          axis === 'x' ? el.width >= 100 : el.height >= 100);
        if (!covering && !alignedCoveringAxis) {
          const before = visualBox(el.x, el.y, el.width, el.height,
            el.rotation ?? 0, opts.aspect);
          const after = visualBox(patch.x, patch.y, el.width, el.height,
            el.rotation ?? 0, opts.aspect);
          if (isTypographyLayer(el)) {
            if (after.x < 0 || after.y < 0 ||
                after.x + after.width > 100 || after.y + after.height > 100) {
              reject(item, 'aligned box leaves the frame'); break;
            }
          } else if (after.width > 92 || after.height > 92) {
            reject(item, 'object box must keep margin, not full-screen (max 92%)'); break;
          } else if (!boxProblem(el.x, el.y, el.width, el.height,
              el.rotation ?? 0, opts.aspect)) {
            // A clean object must stay clean, like move/rotate.
            const p = boxProblem(patch.x, patch.y, el.width, el.height,
              el.rotation ?? 0, opts.aspect);
            if (p) { reject(item, p); break; }
          } else {
            // A bleed layer she placed: aligning one axis must
            // not be refused for the other axis's bleed, which
            // align does not touch — only the aligned axis has
            // to land inside the margin it was sent to.
            const axisOutside = [...axes].some(axis => axis === 'x'
              ? after.x < 2 || after.x + after.width > 98
              : after.y < 2 || after.y + after.height > 98);
            if (axisOutside ||
                after.x < Math.min(0, before.x) - 0.01 ||
                after.y < Math.min(0, before.y) - 0.01 ||
                after.x + after.width > Math.max(100, before.x + before.width) + 0.01 ||
                after.y + after.height > Math.max(100, before.y + before.height) + 0.01) {
              reject(item, 'align would push the layer further off-frame'); break;
            }
          }
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, mode,
          x: patch.x, y: patch.y });
        break;
      }
      case 'distribute-layers': {
        const rawAxis = String(a.axis ?? a.direction ?? 'horizontal')
          .toLowerCase().trim();
        const axis = ['horizontal', 'h', 'row', 'x'].includes(rawAxis)
          ? 'horizontal' as const
          : ['vertical', 'v', 'column', 'y'].includes(rawAxis)
            ? 'vertical' as const : null;
        if (!axis) {
          reject(item, 'distribute-layers axis must be horizontal or vertical');
          break;
        }
        const refs = Array.isArray(a.layers)
          ? a.layers.map((ref: unknown) => String(ref)) : undefined;
        const patch = distributePatch(scene, axis, refs, opts.aspect);
        if ('error' in patch) { reject(item, patch.error); break; }
        actions.push({ kind, scene: sceneIdx, axis,
          layers: patch.moves.map(move => move.layer), moves: patch.moves });
        break;
      }
      case 'restack-layer': {
        const relativeRef = a.relativeTo ?? a.relative ?? a.above ?? a.below;
        const baseScene = relativeRef !== undefined ? scene : working[sceneIdx];
        const el = typeof a.layer === 'string'
          ? findLayer(baseScene, a.layer) : undefined;
        if (!el) { reject(item, `layer "${a.layer}" not found in scene ${sceneIdx}`); break; }
        if (isManualLayer(el)) { reject(item, `layer "${el.label}" is her manual edit — never modified/deleted`); break; }
        if (el.locked) { reject(item, `layer "${el.label}" is locked`); break; }
        if (isBackgroundLayer(el)) {
          reject(item, 'background stays behind everything — restack is for object/typography layers');
          break;
        }
        const rawDirection = String(a.direction ?? a.mode ?? '').toLowerCase().trim();
        const direction = ['up', 'forward', 'forwards'].includes(rawDirection)
          ? 'up' as const
          : ['down', 'backward', 'backwards'].includes(rawDirection)
            ? 'down' as const
            : ['front', 'top', 'frontmost'].includes(rawDirection)
              ? 'front' as const
              : ['back', 'bottom', 'backmost'].includes(rawDirection)
                ? 'back' as const : null;
        if (!direction) {
          reject(item, 'restack-layer direction must be up/down/front/back');
          break;
        }
        let relativeTo: AgentElement | undefined;
        if (relativeRef !== undefined) {
          relativeTo = typeof relativeRef === 'string'
            ? findLayer(scene, relativeRef) : undefined;
          if (!relativeTo) {
            reject(item, `layer "${relativeRef}" not found in scene ${sceneIdx}`); break;
          }
          // above/below name the relation directly.
          const patch = restackPatch(scene, el,
            a.above !== undefined ? 'front' : a.below !== undefined ? 'back' : direction,
            relativeTo);
          if ('error' in patch) { reject(item, patch.error); break; }
          actions.push({ kind, scene: sceneIdx, layer: el.id,
            direction: a.above !== undefined ? 'front'
              : a.below !== undefined ? 'back' : direction,
            relativeTo: relativeTo.id, order: patch.order,
            zIndexes: patch.zIndexes });
          break;
        }
        const patch = restackPatch(baseScene, el, direction);
        if ('error' in patch) { reject(item, patch.error); break; }
        actions.push({ kind, scene: sceneIdx, layer: el.id, direction,
          order: patch.order, zIndexes: patch.zIndexes });
        const zById = new Map(patch.zIndexes.map(z => [z.layer, z.zIndex]));
        working = working.map((s, i) => i !== sceneIdx ? s : { ...s,
          elements: patch.order.map(id => {
            const found = s.elements.find(e => e.id === id)!;
            return zById.has(id) ? { ...found, zIndex: zById.get(id)! } : found;
          }) });
        break;
      }
      case 'set-transform': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) {
          reject(item, 'background never moves — rotation/opacity is for object/typography layers');
          break;
        }
        if (a.rotation === undefined && a.opacity === undefined) {
          reject(item, 'set-transform needs rotation (degrees) and/or opacity (0-1)'); break;
        }
        if (a.rotation !== undefined && !Number.isFinite(a.rotation)) {
          reject(item, 'rotation must be degrees (wraps into -180..180)'); break;
        }
        if (a.opacity !== undefined &&
            !(Number.isFinite(a.opacity) && a.opacity >= 0 && a.opacity <= 1)) {
          reject(item, 'opacity out of range (0-1; 0.5 = 50%)'); break;
        }
        const patch = a.rotation !== undefined
          ? rotatePatch(el, wrapRotation(a.rotation), opts.aspect)
          : { x: el.x, y: el.y, rotation: el.rotation ?? 0 };
        // Only a rotation can move the box she sees, so only a
        // rotation is box-checked — fading a bleed object she
        // already placed must not be refused for its bleed.
        // A clean object must stay clean (margin rule); one
        // already bleeding may turn only while no edge bleeds
        // further than it already did, the hand judgement.
        if (a.rotation !== undefined && !(el.width >= 100 && el.height >= 100)) {
          const w = patch.width ?? el.width; const h = patch.height ?? el.height;
          const before = visualBox(el.x, el.y, el.width, el.height, el.rotation ?? 0, opts.aspect);
          const after = visualBox(patch.x, patch.y, w, h, patch.rotation, opts.aspect);
          const bleedWorse = after.x < Math.min(0, before.x) - 0.01 ||
            after.y < Math.min(0, before.y) - 0.01 ||
            after.x + after.width > Math.max(100, before.x + before.width) + 0.01 ||
            after.y + after.height > Math.max(100, before.y + before.height) + 0.01;
          if (isTypographyLayer(el)) {
            if (bleedWorse || after.width > 100 || after.height > 100) {
              reject(item, 'rotated box leaves the frame'); break;
            }
          } else if (!boxProblem(el.x, el.y, el.width, el.height, el.rotation ?? 0, opts.aspect)) {
            const p = boxProblem(patch.x, patch.y, w, h, patch.rotation, opts.aspect);
            if (p) { reject(item, p); break; }
          } else if (bleedWorse) {
            reject(item, 'rotation would push the layer further off-frame'); break;
          }
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id,
          rotation: a.rotation !== undefined ? patch.rotation : undefined,
          opacity: a.opacity !== undefined
            ? Number(a.opacity.toFixed(4)) : undefined,
          x: patch.x, y: patch.y, width: patch.width, height: patch.height });
        break;
      }
      case 'set-typography': {
        let el: AgentElement | undefined;
        if (a.layer) { el = target() ?? undefined; if (!el) break; }
        else el = scene.elements.find(e => isTypographyLayer(e) && !isManualLayer(e));
        if (a.text !== undefined) {
          const p = typographyProblem(scene, String(a.text), !el, opts.commanded);
          if (p) { reject(item, p); break; }
        }
        if (a.fontSize !== undefined &&
            !(Number.isFinite(a.fontSize) && a.fontSize >= FONT_SIZE_MIN && a.fontSize <= FONT_SIZE_MAX)) {
          reject(item, `fontSize out of range (${FONT_SIZE_MIN}-${FONT_SIZE_MAX})`); break;
        }
        if (a.color !== undefined && !HEX.test(a.color)) { reject(item, 'color must be #rrggbb'); break; }
        // Font family is her Inspector select beside font
        // size: display/sans/mono/serif, or null for the
        // original layer font. Anything else — a typo, an
        // invented custom id — used to land unchecked and
        // render by fallback. It is a typography choice:
        // on an object layer it changed nothing she could
        // see, so that is refused, not silently stored.
        let fontFamily: string | null | undefined;
        if (a.fontFamily !== undefined) {
          fontFamily = normalizeFontFamily(a.fontFamily);
          if (fontFamily === undefined) {
            reject(item, isStandingCustomFont(a.fontFamily)
              ? 'custom fonts are hers to pick in the Inspector — ' +
                'fontFamily display/sans/mono/serif, or null for original'
              : `unknown fontFamily "${a.fontFamily}" ` +
                `(${FONT_FAMILIES.join('/')}, or null for original)`);
            break;
          }
          if (el && !isTypographyLayer(el)) {
            reject(item, `font family is a typography choice — "${el.label}" ` +
              'is not a headline/eyebrow layer');
            break;
          }
          const standing = el?.fontFamily ?? null;
          if (el && standing === fontFamily) {
            const other = a.text !== undefined ||
              a.fontSize !== undefined || a.color !== undefined ||
              a.fontWeight !== undefined || a.textCase !== undefined ||
              a.letterSpacing !== undefined || a.lineHeight !== undefined;
            if (!other) {
              reject(item, `"${el.label}" already uses ` +
                `${fontFamily ?? 'the original'} font`);
              break;
            }
            fontFamily = undefined;
          }
        }
        // Font weight is the same Inspector select class:
        // 300-900 (or its name), null for original weight.
        // On an object it changed nothing she could see, so
        // refused, not silently stored; an ask equal to the
        // resolved design weight (heading bold, body normal)
        // already stands and is refused with the reason.
        let fontWeight: number | null | undefined;
        if (a.fontWeight !== undefined) {
          fontWeight = normalizeFontWeight(a.fontWeight);
          if (fontWeight === undefined) {
            reject(item, `unknown fontWeight "${a.fontWeight}" ` +
              `(300-900, light/normal/medium/semibold/bold/extra bold/black, or null for original)`);
            break;
          }
          if (el && !isTypographyLayer(el)) {
            reject(item, `font weight is a typography choice — "${el.label}" ` +
              'is not a headline/eyebrow layer');
            break;
          }
          if (el && (fontWeight === null
              ? el.fontWeight === undefined
              : resolvedFontWeight(el) === fontWeight)) {
            const other = a.text !== undefined ||
              a.fontSize !== undefined || a.color !== undefined ||
              fontFamily !== undefined || a.textCase !== undefined ||
              a.letterSpacing !== undefined || a.lineHeight !== undefined;
            if (!other) {
              reject(item, `"${el.label}" already uses ` +
                `${fontWeight === null ? 'the original' : `${fontWeightName(fontWeight)} (${fontWeight})`} weight` +
                `${fontWeight !== null && fontWeight < 900 ? ' — say bolder to step up' : ''}`);
              break;
            }
            fontWeight = undefined;
          }
        }
        // Text case is the same Inspector select class:
        // uppercase/lowercase/title (or its name), null for
        // original case. On an object it changed nothing
        // she could see, so refused, not silently stored;
        // the case already standing is refused with reason.
        let textCase: string | null | undefined;
        if (a.textCase !== undefined) {
          textCase = normalizeTextCase(a.textCase);
          if (textCase === undefined) {
            reject(item, `unknown textCase "${a.textCase}" ` +
              `(uppercase/lowercase/title, or null for original case)`);
            break;
          }
          if (el && !isTypographyLayer(el)) {
            reject(item, `text case is a typography choice — "${el.label}" ` +
              'is not a headline/eyebrow layer');
            break;
          }
          if (el && (el.textCase ?? null) === textCase) {
            const other = a.text !== undefined ||
              a.fontSize !== undefined || a.color !== undefined ||
              fontFamily !== undefined || fontWeight !== undefined ||
              a.letterSpacing !== undefined || a.lineHeight !== undefined;
            if (!other) {
              reject(item, `"${el.label}" already uses ` +
                `${textCase ?? 'the original'} case`);
              break;
            }
            textCase = undefined;
          }
        }
        // Letter spacing is the same Inspector select
        // class: em tracking, null for original spacing.
        // On an object it changed nothing she could see,
        // so refused, not silently stored; tracking already
        // resolved (heading tight, body normal) is refused
        // with the reason, never a silent explicit re-set.
        let letterSpacing: number | null | undefined;
        if (a.letterSpacing !== undefined) {
          letterSpacing = normalizeLetterSpacing(a.letterSpacing);
          if (letterSpacing === undefined) {
            reject(item, `unknown letterSpacing "${a.letterSpacing}" ` +
              `(${LETTER_SPACING_MIN}-${LETTER_SPACING_MAX}em, tight/normal/wide, or null for original spacing)`);
            break;
          }
          if (el && !isTypographyLayer(el)) {
            reject(item, `letter spacing is a typography choice — "${el.label}" ` +
              'is not a headline/eyebrow layer');
            break;
          }
          if (el && (letterSpacing === null
              ? el.letterSpacing === undefined
              : resolvedLetterSpacing(el) === letterSpacing)) {
            const other = a.text !== undefined ||
              a.fontSize !== undefined || a.color !== undefined ||
              fontFamily !== undefined || fontWeight !== undefined ||
              textCase !== undefined || a.lineHeight !== undefined;
            if (!other) {
              reject(item, `"${el.label}" already uses ` +
                `${letterSpacing === null ? 'the original' : `${letterSpacing}em`} letter spacing`);
              break;
            }
            letterSpacing = undefined;
          }
        }
        // Line height is the same Inspector select class:
        // unitless leading, null for original. On an
        // object it changed nothing she could see, so
        // refused, not silently stored; leading already
        // resolved (heading 1.15, body 1.4) is refused
        // with the reason, never a silent explicit re-set.
        let lineHeight: number | null | undefined;
        if (a.lineHeight !== undefined) {
          lineHeight = normalizeLineHeight(a.lineHeight);
          if (lineHeight === undefined) {
            reject(item, `unknown lineHeight "${a.lineHeight}" ` +
              `(${LINE_HEIGHT_MIN}-${LINE_HEIGHT_MAX}, tight/normal/loose, or null for original line height)`);
            break;
          }
          if (el && !isTypographyLayer(el)) {
            reject(item, `line height is a typography choice — "${el.label}" ` +
              'is not a headline/eyebrow layer');
            break;
          }
          if (el && (lineHeight === null
              ? el.lineHeight === undefined
              : resolvedLineHeight(el) === lineHeight)) {
            const other = a.text !== undefined ||
              a.fontSize !== undefined || a.color !== undefined ||
              fontFamily !== undefined || fontWeight !== undefined ||
              textCase !== undefined || letterSpacing !== undefined;
            if (!other) {
              reject(item, `"${el.label}" already uses ` +
                `${lineHeight === null ? 'the original' : `${lineHeight}`} line height`);
              break;
            }
            lineHeight = undefined;
          }
        }
        if (!el && a.text === undefined) { reject(item, 'no typography layer to change and no text given'); break; }
        actions.push({ kind, scene: sceneIdx, layer: el?.id,
          ...(a.text !== undefined ? { text: a.text } : {}),
          ...(a.fontSize !== undefined
            ? { fontSize: clampFontSize(a.fontSize) } : {}),
          ...(a.color !== undefined ? { color: a.color } : {}),
          ...(fontFamily !== undefined ? { fontFamily } : {}),
          ...(fontWeight !== undefined ? { fontWeight } : {}),
          ...(textCase !== undefined ? { textCase } : {}),
          ...(letterSpacing !== undefined ? { letterSpacing } : {}),
          ...(lineHeight !== undefined ? { lineHeight } : {}) });
        break;
      }
      case 'set-motion': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) { reject(item, 'background never gets motion (still background rule)'); break; }
        if (a.entrance !== undefined && !ENTRANCES.includes(a.entrance)) { reject(item, `unknown entrance "${a.entrance}"`); break; }
        if (a.loop !== undefined && !LOOPS.includes(a.loop)) { reject(item, `unknown loop "${a.loop}"`); break; }
        if (a.exit !== undefined && !EXITS.includes(a.exit)) { reject(item, `unknown exit "${a.exit}"`); break; }
        if (a.animDuration !== undefined &&
            !(Number.isFinite(a.animDuration) &&
              a.animDuration >= ANIM_DURATION_MIN && a.animDuration <= ANIM_DURATION_MAX)) {
          reject(item, `animDuration out of range (${ANIM_DURATION_MIN}-${ANIM_DURATION_MAX}s)`); break;
        }
        if (a.loopSpeed !== undefined &&
            !(Number.isFinite(a.loopSpeed) &&
              a.loopSpeed >= LOOP_SPEED_MIN && a.loopSpeed <= LOOP_SPEED_MAX)) {
          reject(item, `loopSpeed out of range (${LOOP_SPEED_MIN}-${LOOP_SPEED_MAX}x)`); break;
        }
        if (a.exitDuration !== undefined &&
            !(Number.isFinite(a.exitDuration) &&
              a.exitDuration >= EXIT_DURATION_MIN &&
              a.exitDuration <= exitDurationMax(scene.duration))) {
          reject(item, `exitDuration out of range (${EXIT_DURATION_MIN}-${exitDurationMax(scene.duration)}s)`); break;
        }
        // Easing was the one motion field never validated:
        // any string landed on the layer. Only her preset
        // curves land; a curve already playing, asked alone,
        // is refused with the reason, never silently re-set;
        // a curve on no entrance brings the preset fallback
        // entrance, and an explicit entrance "none" with a
        // curve is refused — the curve would be invisible.
        const easingRaw = a.easing ?? a.curve;
        const easing = easingRaw === undefined ? undefined
          : String(easingRaw).toLowerCase().trim()
              .replace(/[\s_]+/g, '-');
        if (easing !== undefined && !EASINGS.includes(easing)) {
          reject(item, `unknown easing "${easingRaw}" (${EASINGS.join('/')})`); break;
        }
        if (easing !== undefined && a.entrance === 'none') {
          reject(item, 'easing needs an entrance to shape — entrance "none" would hide the curve'); break;
        }
        const otherMotion = [a.entrance, a.loop, a.exit, a.delay,
          a.animDuration, a.loopSpeed, a.exitDuration]
          .some(v => v !== undefined);
        if (easing !== undefined && !otherMotion &&
            resolvedEasing(el) === easing &&
            (el.animation ?? 'none') !== 'none') {
          reject(item, `"${el.label}" already plays ${easing} easing`); break;
        }
        const entrance = a.entrance ??
          (easing !== undefined && (el.animation ?? 'none') === 'none'
            ? EASING_FALLBACK[easing] : undefined);
        const delay = a.delay ?? el.delay ?? 0;
        const dur = a.animDuration ?? el.animDuration ?? 0.55;
        if (!Number.isFinite(delay) || !Number.isFinite(dur) ||
            delay < 0 || delay + dur > scene.duration) {
          reject(item, 'word-timed delay + entrance must finish inside the scene'); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, entrance, loop: a.loop,
          exit: a.exit, delay: a.delay, animDuration: a.animDuration,
          loopSpeed: a.loopSpeed, exitDuration: a.exitDuration, easing });
        break;
      }
      case 'set-layer-state': {
        // Hide/show and lock/unlock are her Layers-panel eye
        // and lock toggles, field-level choices that survive
        // regeneration. They were not understood at all, and a
        // model proposal was an unknown kind. The locked guard
        // in target() must not apply here — unlocking a locked
        // layer, and hiding/showing one, is the point — but her
        // manual layer is still never touched, and hiding the
        // background would bare the frame, so that one state
        // is refused (showing/locking it is harmless).
        const el = typeof a.layer === 'string'
          ? findLayer(scene, a.layer) : undefined;
        if (!el) { reject(item, `layer "${a.layer}" not found in scene ${sceneIdx}`); break; }
        if (isManualLayer(el)) {
          reject(item, `layer "${el.label}" is her manual edit — never modified/deleted`);
          break;
        }
        let hidden = a.hidden;
        if (hidden === undefined && typeof a.visible === 'boolean')
          hidden = !a.visible;
        if (hidden === undefined && rawKind === 'hide-layer') hidden = true;
        if (hidden === undefined && rawKind === 'show-layer') hidden = false;
        let locked = a.locked;
        if (locked === undefined && rawKind === 'lock-layer') locked = true;
        if (locked === undefined && rawKind === 'unlock-layer') locked = false;
        if ((hidden !== undefined && typeof hidden !== 'boolean') ||
            (locked !== undefined && typeof locked !== 'boolean')) {
          reject(item, 'set-layer-state hidden/locked must be true or false');
          break;
        }
        if (hidden === undefined && locked === undefined) {
          reject(item, 'set-layer-state needs hidden and/or locked (true/false)');
          break;
        }
        if (hidden === true && isBackgroundLayer(el)) {
          reject(item, 'background is never hidden — the frame would bare');
          break;
        }
        // Only the fields that actually change ride along; a
        // layer already in the asked state is refused with the
        // reason, never silently re-set.
        const change: { hidden?: boolean; locked?: boolean } = {};
        if (hidden !== undefined && !!el.hidden !== hidden) change.hidden = hidden;
        if (locked !== undefined && !!el.locked !== locked) change.locked = locked;
        if (change.hidden === undefined && change.locked === undefined) {
          reject(item, `"${el.label}" is already ` +
            [hidden !== undefined ? (hidden ? 'hidden' : 'visible') : null,
             locked !== undefined ? (locked ? 'locked' : 'unlocked') : null]
              .filter(Boolean).join(' and '));
          break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, ...change });
        break;
      }
      case 'set-sfx': {
        const el = target(); if (!el) break;
        if (a.preset !== null && !SFX_PRESETS.includes(a.preset)) {
          reject(item, `unknown sfx preset "${a.preset}"`); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, preset: a.preset, volume: a.volume });
        break;
      }
      case 'set-background': {
        // Her background choice is not only a colour: an image or
        // gradient background she applied (manualFields, not
        // agentFields) was unprotected — an agent gradient
        // replaced her image background outright. Agent-set
        // colour/gradient stays revisable (herSceneField is false
        // for agentFields).
        if (['backgroundColor', 'backgroundGradient', 'backgroundType', 'backgroundImage']
          .some(field => herSceneField(scene, field))) {
          reject(item, 'background is her manual choice'); break;
        }
        if (a.color !== undefined && !HEX.test(a.color)) { reject(item, 'background color must be #rrggbb'); break; }
        if (a.color === undefined && !a.gradient) { reject(item, 'set-background needs color or gradient'); break; }
        actions.push({ kind, scene: sceneIdx, color: a.color, gradient: a.gradient });
        break;
      }
      case 'set-transition': {
        // Kind and bridge tempo are separate choices. The
        // duration half did not exist: a model duration was
        // dropped (or refused for a missing kind), the
        // summary never showed the standing tempo, and a
        // typed "transition duration 1 second" shrank the
        // scene itself. Either half may be proposed alone;
        // each is protected by its own field mark, so
        // retiming a generated bridge never revises a kind
        // she applied, and changing the kind never retimes
        // a duration she set.
        const wantsKind = a.transition !== undefined;
        const rawDuration = a.duration ?? a.transitionDuration ??
          a.bridgeDuration;
        const wantsDuration = rawDuration !== undefined;
        if (!wantsKind && !wantsDuration) {
          reject(item, 'set-transition needs transition ' +
            '(cut/slide/dip-black) and/or duration in seconds');
          break;
        }
        if (wantsKind && !TRANSITIONS.includes(a.transition)) {
          reject(item, `transition "${a.transition}" not allowed (cut/slide/dip-black only)`); break;
        }
        const targetTransition = wantsKind ? a.transition : scene.transition;
        let duration: number | undefined;
        if (wantsDuration) {
          duration = Number(rawDuration);
          if (!Number.isFinite(duration) ||
              (targetTransition === 'cut'
                ? duration !== 0
                : duration < TRANSITION_DURATION_MIN ||
                  duration > TRANSITION_DURATION_MAX)) {
            reject(item, targetTransition === 'cut'
              ? 'a cut has no transition duration — set slide/dip-black first, or duration 0 to clear it'
              : `transition duration must be ${TRANSITION_DURATION_MIN}-${TRANSITION_DURATION_MAX}s`);
            break;
          }
          duration = Math.round(duration * 100) / 100;
        }
        const kindChanges = wantsKind && a.transition !== scene.transition;
        const standing = standingTransitionDuration(scene);
        const rawStanding = scene.transitionDuration;
        const standingValid = scene.transition === 'cut'
          ? rawStanding === undefined || rawStanding === 0
          : rawStanding === undefined ||
            (Number.isFinite(rawStanding) &&
             rawStanding >= TRANSITION_DURATION_MIN &&
             rawStanding <= TRANSITION_DURATION_MAX);
        const durationChanges = wantsDuration &&
          (!standingValid || duration !== standing || kindChanges);
        if (!kindChanges && wantsDuration && !durationChanges) {
          reject(item, `transition duration is already ${standing}s`);
          break;
        }
        // A bridge she explicitly applied (smart/director) carries
        // manualFields transition with transitionSource 'smart',
        // not 'manual' — checking the source alone let the agent
        // revise her applied bridge. Agent-set transition
        // (manual source + agentFields) stays revisable.
        if (kindChanges &&
            ((scene.transitionSource === 'manual' &&
              !scene.agentFields?.includes('transition')) ||
             herSceneField(scene, 'transition'))) {
          reject(item, 'transition is her manual choice'); break;
        }
        if (durationChanges &&
            (herSceneField(scene, 'transitionDuration') ||
             (scene.transitionSource === 'manual' &&
              !scene.agentFields?.includes('transition') &&
              !scene.agentFields?.includes('transitionDuration')))) {
          reject(item, 'transition duration is her manual choice');
          break;
        }
        actions.push({ kind, scene: sceneIdx,
          ...(wantsKind ? { transition: a.transition } : {}),
          ...(wantsDuration ? { duration } : {}) });
        break;
      }
      case 'set-duration': {
        if (!(a.duration >= 1 && a.duration <= 12)) { reject(item, 'duration must be 1-12s'); break; }
        if (herSceneField(scene, 'duration')) { reject(item, 'duration is her manual choice'); break; }
        actions.push({ kind, scene: sceneIdx, duration: a.duration });
        break;
      }
      case 'set-scene-title': {
        // Her Inspector Scene Title field, agent judgement:
        // "rename scene 1 to Morning Ferry" was refused as a
        // layer rename and a model set-scene-title was an
        // unknown kind, though the title is a scene field
        // like duration. A title she typed by hand is hers
        // (manualFields title, agentFields cleared by her
        // hand patch); an agent-set title stays revisable.
        const title = typeof a.title === 'string'
          ? a.title.replace(/\s+/g, ' ').trim() : '';
        if (!title) { reject(item, 'set-scene-title needs the new title — e.g. "rename scene 1 to Morning Ferry"'); break; }
        if (title.length > 80) { reject(item, 'scene title must be 80 characters or fewer — it is a timeline name, not a caption'); break; }
        if (herSceneField(scene, 'title')) { reject(item, 'scene title is her manual choice'); break; }
        if (scene.title === title) { reject(item, `scene ${sceneIdx + 1} title is already "${title}"`); break; }
        actions.push({ kind, scene: sceneIdx, title });
        break;
      }
      case 'rebuild-scene': {
        if (scene.manualAdded) { reject(item, 'scene she added by hand is never rebuilt'); break; }
        actions.push({ kind, scene: sceneIdx, reason: a.reason ? String(a.reason).slice(0, 80) : undefined });
        break;
      }
      case 'stagger-layers': {
        // Her Inspector stagger button, agent judgement:
        // patches validation settles (back-to-front in,
        // front-to-back out); hers/locked/hidden and the
        // background/setting ground never move, and a
        // stagger that would change nothing is refused,
        // not a silent no-op.
        const patches = staggerPatches(scene);
        if (!patches.length) {
          reject(item, scene.duration < 1.2
            ? 'stagger needs a scene over 1.2s — this scene is too short to come in layer by layer'
            : 'stagger needs at least 2 visible unlocked layers that are not hers or the background/setting, and windows it can still move');
          break;
        }
        actions.push({ kind, scene: sceneIdx, patches });
        break;
      }
      default:
        reject(item, `unknown action kind "${kind || '(missing)'}"`);
    }
  }
  return { actions, rejected };
}

// ------------------------------------------------------------------
// Decide (1): deterministic command parsing. English first, simple
// Bengali/Hindi keywords. No model needed; ambiguous or destructive
// phrasing is rejected with a reason instead of guessed.
// ------------------------------------------------------------------

const COLORS: Record<string, string> = {
  black: '#101014', white: '#F7F3EA', red: '#B33A3A', blue: '#2B4C7E',
  'dark blue': '#16283F', 'deep blue': '#132A4A', green: '#2E5E3F',
  'dark green': '#173D27', teal: '#14555A', purple: '#3D2C5E',
  'deep purple': '#2A1D47', amber: '#C07A1E', orange: '#C45A1B',
  yellow: '#D9A62E', pink: '#C46A8A', brown: '#5A3A22', grey: '#4A4A52',
  gray: '#4A4A52', cream: '#F2E7CF', navy: '#16283F',
  // Her spoken colour names (Bengali/Hindi commands).
  'লাল': '#B33A3A', 'নীল': '#2B4C7E', 'সবুজ': '#2E5E3F',
  'হলুদ': '#D9A62E', 'কমলা': '#C45A1B', 'গোলাপি': '#C46A8A',
  'বেগুনি': '#3D2C5E', 'সাদা': '#F7F3EA', 'কালো': '#101014',
  'বাদামি': '#5A3A22', 'ধূসর': '#4A4A52', 'সোনালি': '#C07A1E',
  'लाल': '#B33A3A', 'नीला': '#2B4C7E', 'हरा': '#2E5E3F',
  'पीला': '#D9A62E', 'नारंगी': '#C45A1B', 'गुलाबी': '#C46A8A',
  'बैंगनी': '#3D2C5E', 'सफेद': '#F7F3EA', 'काला': '#101014',
  'भूरा': '#5A3A22',
};
const MOTION_WORDS: [RegExp, Partial<{ entrance: string; loop: string; exit: string }>][] = [
  [/(fade|ফেড)/, { entrance: 'fade' }],
  [/(pop|পপ)/, { entrance: 'pop' }],
  [/(bounce|লাফ)/, { entrance: 'bounce-in' }],
  [/\bslide up\b/, { entrance: 'slide-up' }],
  [/\bslide down\b/, { entrance: 'slide-down' }],
  [/\bslide (left|from left)\b/, { entrance: 'slide-left' }],
  [/\bslide (right|from right)\b/, { entrance: 'slide-right' }],
  [/(zoom|বড় হয়ে)/, { entrance: 'zoom-in' }],
  [/\b(float|ভাস)\w*/, { loop: 'float' }],
  [/\b(pulse|heartbeat)\b/, { loop: 'pulse' }],
  [/\b(sway|দুল)\w*/, { loop: 'sway' }],
  [/\b(spin|ঘুর)\w*/, { loop: 'spin-slow' }],
  [/(stop moving|no motion|still|থামাও|নড়বে না)/, { loop: 'none', entrance: 'fade' }],
];
const SFX_WORDS: [RegExp, string][] = [
  [/\bwhoosh\b/, 'silk-whoosh'], [/\bbell\b|ঘণ্টা/, 'warm-bell'],
  [/\bpop sound\b/, 'glass-pop'], [/\bchime\b/, 'data-chime'],
  [/\bthud\b/, 'sub-thud'], [/\btick\b/, 'mechanical-tick'],
];

function sceneIndexFrom(text: string, scenes: AgentScene[], fallback = 0): number {
  // Bengali/Hindi digits name scenes too ("২ নম্বর সিনে") —
  // unparsed, the mention was ignored and the command landed
  // on the current scene instead.
  const digits = text.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
  const m = digits.match(/scene\s*(\d+)|(\d+)\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*(\d+)/i);
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN;
  // Humans count scenes from 1; "scene 0" stays 0.
  if (Number.isFinite(n)) return n >= 1 && n <= scenes.length ? n - 1 : n;
  if (/(last|শেষ)/.test(text)) return scenes.length - 1;
  return Math.min(fallback, Math.max(0, scenes.length - 1));
}

/** Resolve a spoken target ("the boat", "headline", "background")
 * to a layer id in the scene, or null. */
function targetFrom(text: string, scene: AgentScene): string | null {
  if (/(background|backdrop|পেছনে|ব্যাকগ্রাউন্ড)/.test(text))
    return scene.elements.find(isBackgroundLayer)?.id ?? null;
  if (/(headline|heading|title|typography|text|লেখা|হেডলাইন)/.test(text))
    return scene.elements.find(e => /headline/.test(e.label.toLowerCase()))?.id ??
           scene.elements.find(isTypographyLayer)?.id ?? null;
  if (/\b(eyebrow|kicker)\b/.test(text))
    return scene.elements.find(e => /eyebrow/.test(e.label.toLowerCase()))?.id ?? null;
  const words = text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
    .filter(w => w.length >= 3 && !STOPWORDS.has(w));
  let best: AgentElement | null = null; let bestScore = 0;
  // Backdrop labels carry the subject name ("Director backdrop:
  // boat") — naming the boat must resolve to the boat OBJECT,
  // never its background (proof 2026-12-24: "move the boat left"
  // was refused as background-moves). Background is only a
  // target when she says background/backdrop, handled above.
  for (const el of scene.elements.filter(e => !isBackgroundLayer(e))) {
    const label = el.label.toLowerCase();
    const score = words.filter(w => label.includes(w)).length;
    if (score > bestScore) { best = el; bestScore = score; }
  }
  return bestScore > 0 ? best!.id : null;
}

/** Owner verdict 2026-12-24 live 9638a16: one illustration
 * repeating every scene, no animation/motion at all, faded
 * whiteish random background — "nothing is good". The checker
 * was blind to all three (probe: 12 identical static objects on
 * near-white returned zero issues), so neither the repair loop
 * nor a typed "fix it" could act and the slow model got summoned
 * instead. These helpers name that exact failure class; they are
 * function declarations so parseCommand (above checkScenes) and
 * the checker share one definition. */
function objectNameOf(el: AgentElement): string {
  return el.label.replace(/^director (subject visual|relation|extra[^:]*):\s*/i, '')
    .trim().toLowerCase();
}
function isStaticObject(el: AgentElement): boolean {
  // Still setting ground and locked layers are not static-object
  // faults: the band/effect must stay still, and a locked layer
  // is hers to unlock — repair used to propose motion for both
  // and get the locked one refused.
  if (!isObjectLayer(el) || isManualLayer(el) || isSettingLayer(el) ||
      el.locked) return false;
  const entrance = el.animation ?? 'none';
  const loop = el.loopAnimation ?? 'none';
  const tracks = (el as Record<string, unknown>).motionTracks;
  return (entrance === 'none' || entrance === 'fade') &&
    (loop === 'none' || !loop) &&
    !(Array.isArray(tracks) && tracks.length);
}
function isFadedHex(hex: string): boolean {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  // Near-white and washed out: bright with almost no colour.
  return max >= 235 && max - min <= 18;
}
function isFadedBackground(scene: AgentScene): boolean {
  if (herSceneField(scene, 'backgroundColor')) return false;
  const stops = (scene.backgroundGradient ?? '').match(/#[0-9a-f]{6}/gi) ?? [];
  if (scene.backgroundType === 'gradient' && stops.length)
    return stops.every(isFadedHex);
  return isFadedHex(scene.backgroundColor ?? '');
}
/** Same named object carrying scene after scene. One repeat can
 * be continuity; the same object in >=3 scenes and >=40% of the
 * video is the template failure she named. Manual layers are
 * her choice and never counted. */
function repeatedObjects(scenes: AgentScene[]): { name: string; scenes: number[] }[] {
  const byName = new Map<string, Set<number>>();
  scenes.forEach((scene, i) => {
    for (const el of scene.elements) {
      if (!isObjectLayer(el) || isManualLayer(el)) continue;
      const name = objectNameOf(el);
      if (!name) continue;
      if (!byName.has(name)) byName.set(name, new Set());
      byName.get(name)!.add(i);
    }
  });
  return [...byName.entries()]
    .map(([name, set]) => ({ name, scenes: [...set].sort((a, b) => a - b) }))
    .filter(r => r.scenes.length >= 3 && r.scenes.length >= scenes.length * 0.4);
}

/** Deterministic repair for the verdict class above — no model,
 * instant on her CPU: varied living motion on static objects
 * (never the same entrance/loop pair scene after scene), a
 * designed non-faded background colour rotation, and PulseCut
 * rebuild requests for the repeated scenes (host splices only
 * those). Background itself never moves; manual layers and
 * manual background choices are never touched. */
function repairActions(scenes: AgentScene[], scope: number[] | null,
                       want: { motion: boolean; background: boolean; repeat: boolean }): unknown[] {
  const proposed: unknown[] = [];
  const entrances = ['slide-up', 'slide-left', 'pop', 'slide-right', 'bounce-in', 'rotate-in'];
  const loops = ['float', 'bob', 'sway', 'shimmer', 'float', 'bob'];
  const palette = ['#BFE3DD', '#F6D8A8', '#D9CFF2', '#CDE7C5', '#F3C6C6', '#BFD7F2'];
  const inScope = (i: number) => !scope || scope.includes(i);
  scenes.forEach((scene, i) => {
    if (!inScope(i)) return;
    if (want.background && isFadedBackground(scene))
      proposed.push({ kind: 'set-background', scene: i, color: palette[i % palette.length] });
    if (want.motion)
      scene.elements.filter(isStaticObject).forEach((el, k) => {
        const at = (i + k) % entrances.length;
        proposed.push({ kind: 'set-motion', scene: i, layer: el.id,
          entrance: entrances[at], loop: loops[at] });
      });
  });
  if (want.repeat)
    for (const r of repeatedObjects(scenes))
      for (const i of r.scenes.slice(1))
        if (inScope(i) && !scenes[i].manualAdded)
          proposed.push({ kind: 'rebuild-scene', scene: i,
            reason: `"${r.name}" repeats in ${r.scenes.length} scenes` });
  return proposed;
}

/** One targeting judgement for every layer command. Align
 * learned it first ("align all objects" stacked the headline
 * and effect, proposed the band/locked layer to refuse them,
 * a named pair moved only the first) but move/resize/rotate/
 * remove/tempo still targeted one layer: "move the boat and
 * lighthouse left", "make all objects bigger" and "remove the
 * boat and lighthouse" each touched only the boat. "Objects"
 * means objects; typography joins only "everything/all
 * layers"; setting ground never joins; hers, locked and
 * hidden layers are left out of an all-command silently, not
 * proposed just to be refused. Naming two or more layers
 * targets each named one (headline/eyebrow by role word); a
 * single name, or the first object when unnamed, is the old
 * behaviour. */
function commandTargets(text: string, scene: AgentScene,
                        fallback = true): string[] {
  if (/\b(all|every|everything)\b|সব/.test(text)) {
    const objectsOnly = /\bobjects?\b|অবজেক্ট/.test(text);
    return scene.elements.filter(e => !isBackgroundLayer(e) &&
      !isSettingLayer(e) && !isManualLayer(e) && !e.hidden &&
      !e.locked && (!objectsOnly || isObjectLayer(e)))
      .map(e => e.id);
  }
  const words = new Set(text.replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/).filter(w => w.length >= 3));
  const named = scene.elements.filter(e => !isBackgroundLayer(e) &&
    (() => { const name = objectNameOf(e)
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .filter(w => w.length >= 3);
      return name.length > 0 && name.every(w => words.has(w)); })())
    .map(e => e.id);
  if (/(headline|heading|title|typography|লেখা|হেডলাইন)/.test(text)) {
    const head = scene.elements.find(e =>
      /headline/.test(e.label.toLowerCase())) ??
      scene.elements.find(isTypographyLayer);
    if (head && !named.includes(head.id)) named.push(head.id);
  }
  if (/\b(eyebrow|kicker)\b/.test(text)) {
    const brow = scene.elements.find(e =>
      /eyebrow/.test(e.label.toLowerCase()));
    if (brow && !named.includes(brow.id)) named.push(brow.id);
  }
  if (named.length >= 2) return named;
  const single = targetFrom(text, scene) ??
    (fallback
      ? scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id
      : undefined);
  return single ? [single] : [];
}

/** State-command targeting: the shared all-command judgement
 * excludes hidden and locked layers, which is exactly wrong
 * here — "show all objects" must reach the hidden ones and
 * "unlock all objects" the locked ones, while "hide all"
 * must not propose layers already hidden just to refuse them.
 * Objects means objects (hidden ones included), typography
 * joins only "everything", setting ground and hers never
 * join, background never joins an all-command. */
function stateTargets(text: string, scene: AgentScene,
                      field: 'hidden' | 'locked', value: boolean): string[] {
  if (/\b(all|every|everything)\b|সব/.test(text)) {
    const objectsOnly = /\bobjects?\b|অবজেক্ট/.test(text);
    return scene.elements.filter(e => !isBackgroundLayer(e) &&
      !isSettingLayer(e) && !isManualLayer(e) &&
      (!objectsOnly || !isTypographyLayer(e)) &&
      !!e[field] !== value)
      .map(e => e.id);
  }
  return commandTargets(text, scene);
}

// Selection is an explicit identity, never a guess from labels or layer order.
// Restrict the first supported selection command to resizing. Unrecognized
// selection requests fail closed rather than allowing the model or a broad
// command parser to edit a different layer.
export function isSelectionScopedCommand(command: string): boolean {
  const text = command.trim().normalize('NFC').toLowerCase();
  return /\b(?:selected|selection)\b|সিলেক্টেড|নির্বাচিত/.test(text) ||
    /^(?:ছোট|বড়|বড়) করো[।.!]?$/u.test(text) ||
    /^(?:make (?:it )?)?(?:smaller|bigger|larger)[.!]?$/i.test(text);
}
function selectedResizeScale(command: string): number | undefined {
  const text = command.trim().normalize('NFC').toLowerCase().replace(/[।.!]+$/, '').trim();
  const english = text.match(/^(?:please )?(?:make )?(?:(?:the )?selected (?:layer|object) |it )?(smaller|bigger|larger)(?: please)?$/);
  if (english) return english[1] === 'smaller' ? .8 : 1.2;
  const bengali = text.match(/^(?:(?:সিলেক্টেড|নির্বাচিত) (?:লেয়ার|লেয়ার|লেয়ারটা|লেয়ারটা|লেয়ারটি|লেয়ারটি|অবজেক্ট|অবজেক্টটা) )?(ছোট|বড়|বড়) করো$/u);
  if (bengali) return bengali[1] === 'ছোট' ? .8 : 1.2;
  return undefined;
}

export function parseCommand(command: string, scenes: AgentScene[],
                             opts: { currentScene?: number; aspect?: number; showCaptions?: boolean; selectedLayerId?: string | null } = {}): DecideResult {
  const raw = command.trim();
  const text = raw.toLowerCase();
  if (!raw || !scenes.length)
    return { actions: [], rejected: [{ action: command, reason: 'empty command or no scenes' }] };
  if (isSelectionScopedCommand(command)) {
    const fail = (reason: string): DecideResult => ({ actions: [], rejected: [{ action: command, reason }] });
    const scale = selectedResizeScale(command);
    if (scale === undefined) return fail('selection command is unsupported or ambiguous; use “make selected layer smaller”');
    const sceneIdx = opts.currentScene ?? 0;
    const selectedScene = scenes[sceneIdx];
    const matches = selectedScene?.elements.filter(e => opts.selectedLayerId && e.id === opts.selectedLayerId) ?? [];
    if (matches.length !== 1) return fail('select exactly one existing layer in the current scene');
    const el = matches[0];
    if (el.locked) return fail('selected layer is locked');
    if (isManualLayer(el)) return fail('selected layer is a protected manual edit');
    if (el.hidden || isBackgroundLayer(el)) return fail('selected layer is hidden or a protected background');
    const action = isTypographyLayer(el)
      ? { kind: 'set-typography', scene: sceneIdx, layer: el.id, fontSize: clampFontSize(el.fontSize * scale) }
      : { kind: 'resize-layer', scene: sceneIdx, layer: el.id, scale };
    return validateActions(scenes, [action], { commanded: true, aspect: opts.aspect, showCaptions: opts.showCaptions });
  }
  let sceneIdx = sceneIndexFrom(text, scenes, opts.currentScene ?? 0);
  // A copy command naming a missing TARGET scene ("copy the
  // boat to scene 9") is refused by the duplicate reading
  // with the target named, not here as a missing source.
  if (!scenes[sceneIdx] && /\b(duplicate|copy|clone)\b|কপি/.test(text))
    sceneIdx = Math.min(opts.currentScene ?? 0, scenes.length - 1);
  const scene = scenes[sceneIdx];
  if (!scene) return { actions: [], rejected: [{ action: command, reason: `scene ${sceneIdx + 1} does not exist` }] };
  const proposed: unknown[] = [];
  const quoted = raw.match(/["“]([^"”]{1,60})["”]/)?.[1]?.trim();

  // Scene title. "rename scene 1 to Morning Ferry" was
  // refused as a layer rename, "set scene 2 title to
  // Evening River" was not understood, though her
  // Inspector Scene Title field sets exactly this scene
  // field by hand. Read before rename-layer so the scene
  // is never mistaken for a layer; "rename the boat to
  // Ferry" and a quoted headline keep their readings.
  const cleanTitle = (s: string) => s.trim()
    .replace(/^["“]|["”]$/g, '').replace(/\s+please\s*$/i, '')
    .replace(/[.\s]+$/, '').trim();
  const sceneTitleMatch =
    // Bengali/Hindi verb-final forms first, or the generic
    // "scene title X" reading swallows রাখো/रखो into X.
    raw.match(/^(?:scene|সিন|सीन)(?:\s*\d+)?(?:-এর| এর|ের|র| का| की)?\s*(?:title|টাইটেল|टाइटल|নাম|नाम)\s+(.+?)\s+(?:রাখো|দাও|করো|रखो|करो)\s*$/i) ??
    raw.match(/^(?:rename|retitle)\s+(?:the\s+|this\s+)?scene(?:\s+\d+)?\s+(?:to|as)\s+(.+)$/i) ??
    raw.match(/^set\s+(?:the\s+)?scene(?:\s+\d+)?\s+title\s+(?:to\s+)?(.+)$/i) ??
    raw.match(/^set\s+(?:the\s+)?title\s+(?:to\s+)?(.+)$/i) ??
    raw.match(/^title\s+(?:the\s+|this\s+)?scene(?:\s+\d+)?\s+(.+)$/i) ??
    raw.match(/^scene(?:\s+\d+)?\s+title\s+(?:to\s+)?(.+)$/i);
  if (sceneTitleMatch || /^(?:rename|retitle)\s+(?:the\s+|this\s+)?scene\b/i.test(raw) ||
      /^set\s+(?:the\s+)?(?:scene(?:\s+\d+)?\s+)?title\s*$/i.test(raw)) {
    const title = sceneTitleMatch ? cleanTitle(sceneTitleMatch[1]) : '';
    if (!title) return { actions: [], rejected: [{ action: command,
      reason: 'scene title needs the new title — e.g. "rename scene 1 to Morning Ferry" or "scene title Morning Ferry রাখো"' }] };
    proposed.push({ kind: 'set-scene-title', scene: sceneIdx, title });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }

  // Rename. "rename the boat to Ferry", "call the boat
  // Ferry", "boat-এর নাম Ferry রাখো" were not understood at
  // all, though a duplicate copy keeps the original's label
  // and name commands then land on the first match — there
  // was no way to tell copies apart. The target is read
  // from the segment before the new name, so renaming the
  // boat to "Lighthouse" does not target the lighthouse.
  // No new name, or no named layer, is refused — never
  // guessed (duplicate judgement). One layer at a time:
  // one name cannot name a pair without colliding.
  const renameBody = raw.replace(/^\s*scene\s*\d+\s*[:,-]?\s*/i, '');
  const renameAsk = /^(rename|call|name)\b/i.test(renameBody) ||
    (/(নাম|नाम)/.test(renameBody) &&
     /(রাখো|দাও|করো|বদলে|रखो|बदल)/.test(renameBody));
  if (renameAsk) {
    const cleanName = (s: string) => s.trim()
      .replace(/^["“]|["”]$/g, '').replace(/\s+please\s*$/i, '')
      .replace(/[.\s]+$/, '').trim();
    let targetSeg = ''; let newName = '';
    const bn = renameBody.match(
        /^(.+?)(?:-এর| এর|র)?\s*নাম\s+(?:বদলে\s+)?(.+?)\s+(?:রাখো|দাও|করো|রাখ|দে)\s*$/) ??
      renameBody.match(/^(.+?)\s+का\s+नाम\s+(.+?)\s+(?:रखो|करो)\s*$/);
    const en = renameBody.match(/^rename\s+(.+?)\s+(?:to|as)\s+(.+)$/i);
    if (bn) { targetSeg = bn[1]; newName = cleanName(bn[2]); }
    else if (en) { targetSeg = en[1]; newName = cleanName(en[2]); }
    else if (quoted && /^rename\b/i.test(renameBody)) {
      targetSeg = renameBody.replace(/["“][^"”]*["”]/, ' ');
      newName = quoted;
    } else if (/^(call|name)\b/i.test(renameBody)) {
      const rest = renameBody.replace(/^(call|name)\s+(the\s+)?/i, '');
      const role = rest.match(/^(headline|eyebrow|background|backdrop)\s+(.+)$/i);
      if (role) { targetSeg = role[1]; newName = cleanName(role[2]); }
      else {
        const named = scene.elements.filter(e => !isBackgroundLayer(e))
          .map(e => ({ e, name: objectNameOf(e) }))
          .filter(x => x.name && rest.toLowerCase().startsWith(x.name))
          .sort((x, y) => y.name.length - x.name.length)[0];
        if (named) {
          targetSeg = named.name;
          newName = cleanName(rest.slice(named.name.length));
        }
      }
    }
    if (!newName) return { actions: [], rejected: [{ action: command,
      reason: 'rename needs the new name — e.g. "rename the boat to Ferry" or "boat-এর নাম Ferry রাখো"' }] };
    const layers = commandTargets(targetSeg.toLowerCase(), scene, false);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'rename needs a named layer — e.g. "rename the boat to Ferry" (scene rename is not a layer rename)' }] };
    if (layers.length > 1) return { actions: [], rejected: [{ action: command,
      reason: 'rename one layer at a time — one name cannot name two layers' }] };
    proposed.push({ kind: 'rename-layer', scene: sceneIdx,
      layer: layers[0], label: newName });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Captions (project level, her showCaptions toggle):
  // "hide the caption" hid the boat, "show the captions"
  // refused as already visible, "captions off" was not
  // understood — the caption pill is not a layer, so the
  // layer-state reading must never claim it. A caption
  // sign/board object and a quoted headline keep theirs.
  const captionWord = /\b(captions?|subtitles?)\b|ক্যাপশন|সাবটাইটেল|कैप्शन|सबटाइटल/.test(text) &&
    !/\b(caption|subtitle) (sign|board|card|layer)\b/.test(text) &&
    !(quoted && !/\b(captions?|subtitles?)\b|ক্যাপশন|সাবটাইটেল|कैप्शन|सबटाइटल/
      .test(text.replace(quoted.toLowerCase(), ' ')));
  if (captionWord) {
    const off = /\b(hide|off|disable|remove|turn off|switch off)\b|বন্ধ|লুকাও|ছিপাও|छिपाओ|बंद/.test(text);
    const on = /\b(show|on|enable|turn on|switch on)\b|চালু|দেখাও|दिखाओ|चालू/.test(text) ||
      /\badd (the )?(captions?|subtitles?)\s*(please)?\s*$/.test(text);
    if (off || on) {
      proposed.push({ kind: 'set-captions', enabled: on && !off });
      return validateActions(scenes, proposed,
        { commanded: true, aspect: opts.aspect, showCaptions: opts.showCaptions });
    }
    if (/\b(bigger|smaller|move|left|right|colou?r|font|bold|semibold|weight|uppercase|lowercase|all caps|title case|letter spacing|tracking|line height|line spacing|leading)\b/.test(text) &&
        !/\bheadline\b/.test(text))
      return { actions: [], rejected: [{ action: command,
        reason: 'captions are the project caption pill — I can turn them on/off ("captions off"); size/colour is the Caption Studio, not a layer' }] };
  }
  // Stagger. "stagger the layers" / "make the layers come
  // in one by one" / "layer গুলো একটা একটা করে আসুক" were
  // not understood, though her Inspector button staggers
  // in/out layer by layer by hand. Read before repair (an
  // animate-all reading would answer with repair motion)
  // and before delay (one-by-one is the whole cast's
  // windows, not one layer's arrival). A quoted "Stagger"
  // headline and a stagger sign object keep their readings;
  // one named layer alone cannot stagger and is refused,
  // never guessed into a scene stagger.
  const staggerUnquoted = quoted
    ? text.replace(/["“][^"”]*["”]/, ' ') : text;
  const staggerAsk = (/\bstagger\b|স্ট্যাগার|स्टैगर/.test(staggerUnquoted) &&
      !/^\s*add\b/.test(staggerUnquoted) &&
      !/\bstagger (sign|board|card)\b/.test(staggerUnquoted)) ||
    /\bone[ -]by[ -]one\b|\blayer by layer\b/.test(staggerUnquoted) ||
    /(একটা একটা করে|একে একে|एक-एक करके|एक एक करके)/.test(staggerUnquoted);
  if (staggerAsk) {
    const castWord = /\b(layers?|objects?|everything|all|scene)\b/.test(staggerUnquoted) ||
      /(একটা একটা করে|একে একে|एक-एक करके|एक एक करके|স্ট্যাগার|स्टैगर)/.test(staggerUnquoted) ||
      /\bone[ -]by[ -]one\b|\blayer by layer\b/.test(staggerUnquoted);
    if (!castWord) return { actions: [], rejected: [{ action: command,
      reason: 'stagger is the whole cast coming in layer by layer — e.g. "stagger the layers" or "scene 2 stagger করো"; one layer alone cannot stagger' }] };
    proposed.push({ kind: 'stagger-layers', scene: sceneIdx });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // BGM (project level)
  if (/(bgm|music|গান|মিউজিক|संगीत)/.test(text)) {
    if (/(off|mute|stop|বন্ধ|বন্ধ করো)/.test(text)) proposed.push({ kind: 'set-bgm', enabled: false });
    else {
      const mood = text.match(/(calm|sad|happy|joyful|tense|urgent|hopeful|dark|gentle|শান্ত|দুঃখ)/)?.[1];
      const vol = text.match(/volume\s*(\d{1,3})\s*%?/)?.[1];
      proposed.push({ kind: 'set-bgm', enabled: true, mood,
        volume: vol ? Math.min(1, Number(vol) / 100) : undefined });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Repair the verdict class deterministically (repeated object,
  // static objects, faded background) — "fix the video" must not
  // summon slow Qwen for what rules can fix instantly. A named
  // scene scopes motion/background to it; all/every/video = whole
  // timeline. Specific asks ("animate all objects", "background
  // is bad") repair only that part; a general fix does all three.
  // An explicit edit is not a repair ask: "move all objects
  // left", "remove all objects" (the "move" inside remove!),
  // "make all objects motion slower/bigger" were all swallowed
  // here and answered with repair motion on the band/effect
  // instead of the edit she asked for.
  const explicitEdit =
    /(remove|delete|slower|faster|slow down|speed up|bigger|larger|smaller|rotate|opacity|restack|hide|show|lock|unlock|duplicate|copy|duration|longer|shorter|delay|later|earlier|colou?r|flip|mirror|clip|trim|until|easing|elastic|transition|font|serif|monospace|stagger|one by one|বাদ দাও|মুছে|লুকাও|দেখাও|লক|আনলক|কপি|সেকেন্ড|দেরি|রঙ|উল্ট|পর্যন্ত|থাকুক|ট্রানজিশন|रंग|पलट)/.test(text) ||
    /\b(bring|send|move|put|place)\b.*\b(forward|backward|front|back)\b/.test(text) ||
    /\b(in front of|behind)\b/.test(text) ||
    /\b(move|shift)\b.*\b(left|right|up|down|center|centre)\b/.test(text) ||
    /সরাও/.test(text);
  const repairAsk = !explicitEdit && (
    // General fix only for the video/scene/object class — "fix
    // the headline" is a typography command, not a whole repair.
    /(fix|repair|improve|ঠিক করো|ঠিক করে|सुधार)/.test(text) &&
      /(video|scene|object|illustration|background|motion|animation|repeat|everything|সব|ভিডিও|সিন|\bit\b)/.test(text) ||
    /(animate|motion|\bmove\b|নড়|নাড়া|অ্যানিমেশন)/.test(text) &&
      /(all|every|objects|সব)/.test(text) ||
    /background/.test(text) && /(bad|white|faded|random|খারাপ|সাদা)/.test(text) ||
    /(same|one) (object|illustration)/.test(text) ||
    /repeat/.test(text));
  if (repairAsk) {
    // "fix the video / fix scene 2" = all three classes; a named
    // class ("background is bad, fix it") repairs only that class.
    const mentions = {
      motion: /(animate|motion|move|static|নড়|নাড়া|অ্যানিমেশন)/.test(text),
      background: /background|ব্যাকগ্রাউন্ড/.test(text),
      repeat: /repeat|same|one object|one illustration/.test(text),
    };
    const general = /(fix|repair|improve|ঠিক)/.test(text) &&
      /(video|scene|everything|সব|ভিডিও|সিন)/.test(text) &&
      !mentions.motion && !mentions.background && !mentions.repeat;
    const want = {
      motion: general || mentions.motion,
      background: general || mentions.background,
      repeat: general || mentions.repeat,
    };
    const namedScene = /scene\s*\d+|সিন\s*\d+/.test(text) &&
      !/(all|every|সব)/.test(text);
    const proposedRepair = repairActions(scenes,
      namedScene ? [sceneIdx] : null, want);
    if (proposedRepair.length)
      return { ...validateActions(scenes, proposedRepair, { commanded: true, aspect: opts.aspect }),
        note: 'deterministic repair, no model wait' };
    return { actions: [], rejected: [{ action: command,
      reason: 'checker found no static object, faded background or repeated object to repair' }] };
  }
  // Rebuild
  if (/(rebuild|regenerate|redo|আবার বানাও|নতুন করে বানাও|फिर से बनाओ)/.test(text)) {
    proposed.push({ kind: 'rebuild-scene', scene: sceneIdx, reason: raw.slice(0, 80) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Transition kind + bridge tempo, read before clip/delay/
  // scene-duration/tempo below: "set the transition duration
  // to 1 second" shrank the whole scene to 1s, "make the
  // transition slower" retimed the boat's loop, and
  // "transition slide 0.9 seconds" dropped the 0.9 — the
  // bridge duration her gallery slider sets by hand had no
  // agent reading at all. Exact seconds clamp to the
  // renderer range like her typed fields; slower/faster
  // scales the standing bridge (tempo factors), never a
  // layer. No kind, number or tempo is refused, not guessed.
  if ((/\btransition\b/.test(text) ||
       /(ট্রানজিশন|ट्रांज़िशन|ट्रांजिशन)/.test(text)) &&
      !/^\s*add\b/.test(text) &&
      !(quoted && /(headline|title)/.test(text))) {
    const trans = text.match(
        /\btransition\s*(?:to\s*)?(cut|slide|dip[- ]black|dissolve|fade|wipe|zoom)\b/) ??
      text.match(
        /\b(cut|slide|dip[- ]black|dissolve|fade|wipe|zoom)\s+transition\b/);
    const digits = text.replace(/[০-৯]/g,
        d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
      .replace(/scene\s*\d+|\d+\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*\d+/g, ' ');
    const num = digits.match(
        /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|সেকেন্ড|सेकंड)/) ??
      digits.match(/(?:duration|সময়)\D{0,12}?(\d+(?:\.\d+)?)/) ??
      (trans ? digits.match(/(\d+(?:\.\d+)?)\s*$/) : null);
    const slowerBridge = /(slower|slow down|ধীরে|আস্তে|धीरे)/.test(text);
    const fasterBridge = /(faster|speed up|দ্রুত|तेज़|तेज)/.test(text);
    if (!trans && !num && !slowerBridge && !fasterBridge)
      return { actions: [], rejected: [{ action: command,
        reason: 'transition needs a kind or tempo — e.g. "transition slide", ' +
          '"set the transition duration to 0.9 seconds" or "make the transition slower"' }] };
    if (!num && /\b(duration|seconds?|secs?)\b|সেকেন্ড|सेकंड/.test(text) &&
        !slowerBridge && !fasterBridge)
      return { actions: [], rejected: [{ action: command,
        reason: 'transition duration needs seconds — e.g. ' +
          '"set the transition duration to 0.9 seconds"' }] };
    const clampBridge = (v: number) => Math.round(
      Math.max(TRANSITION_DURATION_MIN,
        Math.min(TRANSITION_DURATION_MAX, v)) * 100) / 100;
    const duration = num ? clampBridge(Number(num[1]))
      : slowerBridge || fasterBridge
        ? clampBridge(standingTransitionDuration(scene) *
            (slowerBridge ? 1.3 : 0.75))
        : undefined;
    proposed.push({ kind: 'set-transition', scene: sceneIdx,
      ...(trans ? { transition: trans[1].replace(' ', '-') } : {}),
      ...(duration !== undefined ? { duration } : {}) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Clip window. "show the boat from 1 to 4 seconds", "boat
  // ১ থেকে ৪ সেকেন্ড পর্যন্ত থাকুক", "hide the boat after 3
  // seconds" all shrank the whole SCENE (the duration
  // reading below stole the number) instead of trimming the
  // layer's visibility window her Inspector in/out timing
  // sets by hand. Read before delay/duration/state: a range,
  // an until/পর্যন্ত end, a hide-after end, a show-from start
  // or a full-scene restore is a window; delay/appear-at/
  // later stays arrival delay, scene duration stays scene
  // duration, bare hide/show stays the eye toggle. A named
  // layer (or all objects) is required — an unnamed window
  // would trim whichever object happens to be first.
  const clipDigits = text.replace(/[০-৯]/g,
      d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/scene\s*\d+|\d+\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*\d+/g, ' ');
  const clipFull = /\b(full|whole|entire)\s+(scene|duration)\b|পুরো\s*(সিন|সময়)/.test(text) ||
    /\b(clear|remove|restore)\b.*\bclip\b/.test(text);
  const clipRange =
    clipDigits.match(/(?:from\s*)?(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|সেকেন্ড|सेकंड)?\s*(?:to|-|–|থেকে|से)\s*(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|সেকেন্ড|सेकंड)/) ??
    clipDigits.match(/(\d+(?:\.\d+)?)\s*থেকে\s*(\d+(?:\.\d+)?)/) ??
    clipDigits.match(/\bbetween\s+(\d+(?:\.\d+)?)\s+and\s+(\d+(?:\.\d+)?)/);
  const clipStartWord = clipDigits.match(
    /\bstart(?:s|ing)?\s*(?:at\s*)?(\d+(?:\.\d+)?)/);
  const clipEndWord = clipDigits.match(
    /\bend(?:s|ing)?\s*(?:at\s*)?(\d+(?:\.\d+)?)/);
  const clipUntil = clipDigits.match(
    /\b(?:until|till|up to)\s*(\d+(?:\.\d+)?)/) ??
    clipDigits.match(/(\d+(?:\.\d+)?)\s*(?:সেকেন্ড|सेकंड)?\s*(?:পর্যন্ত|तक)/);
  const clipHideAfter = /\b(hide|leave|go away|disappear)\b|চলে যাক|সরে যাক/.test(text)
    ? clipDigits.match(/(?:after|at|পর)\s*(\d+(?:\.\d+)?)/) ??
      clipDigits.match(/(\d+(?:\.\d+)?)\s*(?:সেকেন্ড|सेकंड)?\s*পর/)
    : null;
  const clipShowFrom = /\b(show|keep)\b|থাকুক|থাকবে/.test(text)
    ? clipDigits.match(/\bfrom\s*(\d+(?:\.\d+)?)/) ??
      clipDigits.match(/(\d+(?:\.\d+)?)\s*(?:সেকেন্ড|सेकंड)?\s*থেকে/)
    : null;
  const clipExplicit = /\b(clip|trim)\b/.test(text);
  // "set the boat clip window 1 to 4" names no seconds —
  // the explicit clip word carries the unit.
  const clipRangeLoose = clipExplicit && !clipRange
    ? clipDigits.match(/(\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(\d+(?:\.\d+)?)/)
    : null;
  if (clipFull || clipRange || clipRangeLoose || clipUntil || clipHideAfter ||
      clipShowFrom || (clipExplicit && (clipStartWord || clipEndWord)) ||
      (clipStartWord && clipEndWord)) {
    const layers = commandTargets(text, scene, false);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'clip window needs a named layer — e.g. "show the boat from 1 to 4 seconds" or "boat ৩ সেকেন্ড পর্যন্ত থাকুক"' }] };
    const edge = clipFull
      ? { start: null, end: null }
      : clipRange || clipRangeLoose
        ? { start: Number((clipRange ?? clipRangeLoose)![1]),
            end: Number((clipRange ?? clipRangeLoose)![2]) }
        : clipStartWord && clipEndWord
          ? { start: Number(clipStartWord[1]), end: Number(clipEndWord[1]) }
          : clipUntil || clipHideAfter || (clipExplicit && clipEndWord)
            ? { end: Number((clipUntil ?? clipHideAfter ?? clipEndWord)![1]) }
            : { start: Number((clipShowFrom ?? clipStartWord)![1]) };
    for (const layer of layers)
      proposed.push({ kind: 'set-clip-window', scene: sceneIdx, layer, ...edge });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Arrival delay. "boat delay 2 seconds" / "boat ২ সেকেন্ড
  // পরে আসুক" were read as scene duration below — the scene
  // itself shrank to 2s instead of the boat arriving at 2s,
  // and "make the boat come later" was not understood at
  // all, though set-motion already carried delay and her
  // Inspector Start Delay field sets it exactly. Absolute
  // forms (delay/at N seconds) land on that second; relative
  // forms (by N, N later/earlier, N সেকেন্ড পরে/আগে) shift
  // from where the layer stands, so a pair/all shift keeps
  // their spoken spacing. No number is refused, never
  // guessed. The landing clamps so delay + entrance still
  // finishes inside the scene, the validated judgement.
  const delayWord = /\b(delay|later|earlier)\b/.test(text) ||
    /(দেরি|পরে আস|আগে আস|देर से|बाद में आए|पहले आए)/.test(text);
  const arriveWord = /\b(arrive|appear|come in|enter)\b/.test(text) &&
    /(\d|later|earlier|সেকেন্ড|सेकंड)/.test(text);
  if (delayWord || arriveWord) {
    const digits = text.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/scene\s*\d+|\d+\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*\d+/g, ' ');
    const num = digits.match(/(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|সেকেন্ড|सेकंड)/) ??
      digits.match(/(?:delay|at|by)\D{0,12}?(\d+(?:\.\d+)?)/);
    if (!num) return { actions: [], rejected: [{ action: command,
      reason: 'delay needs seconds — e.g. "boat delay 2 seconds" or "delay the boat by 1 second"' }] };
    const layers = commandTargets(text, scene)
      .map(id => scene.elements.find(e => e.id === id)!)
      .filter(Boolean);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to delay here — name it (e.g. "boat delay 2 seconds")' }] };
    const value = Number(num[1]);
    const earlier = /\bearlier\b|আগে আস|पहले आए/.test(text);
    const relative = earlier || /\bby\b/.test(text) ||
      /\bseconds?\s+later\b/.test(digits) ||
      /(সেকেন্ড|सेकंड)\s*(পরে|দেরি)/.test(digits) ||
      /দেরি করে/.test(text);
    for (const el of layers) {
      const wanted = relative
        ? (el.delay ?? 0) + (earlier ? -value : value) : value;
      proposed.push({ kind: 'set-motion', scene: sceneIdx, layer: el.id,
        delay: clampTiming(wanted, 0,
          scene.duration - (el.animDuration ?? 0.55)) });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Scene duration. "scene 1 duration 8 seconds" / "shorten
  // scene 1 to 3 seconds" were not understood, though the
  // model action existed. Exact seconds only (Bengali digits
  // read too), clamped to the validated 1-12s like her typed
  // fields clamp; longer/shorter without a number is refused,
  // never guessed. The scene number is not the duration.
  const durationAsk = /\b(duration|longer|shorter|lengthen|shorten)\b/.test(text) ||
    /(সেকেন্ড|লম্বা করো|ছোট করো|सेकंड)/.test(text) ||
    /\b\d+(?:\.\d+)?\s*(?:seconds?|secs?)\b/.test(text);
  if (durationAsk && !/(entrance|exit|loop)/.test(text)) {
    const digits = text.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/scene\s*\d+|\d+\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*\d+/g, ' ');
    const num = digits.match(/(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|সেকেন্ড|सेकंड)/) ??
      digits.match(/(?:duration|to|by)\D{0,12}?(\d+(?:\.\d+)?)/) ??
      digits.match(/\d+(?:\.\d+)?/);
    if (!num) return { actions: [], rejected: [{ action: command,
      reason: 'duration needs seconds — e.g. "scene 1 duration 8 seconds"' }] };
    const value = Number(num[1] ?? num[0]);
    const relative = /\bby\b/.test(text) &&
      /\b(longer|shorter|lengthen|shorten)\b|লম্বা|ছোট/.test(text);
    const shorter = /\b(shorter|shorten)\b|ছোট/.test(text);
    const duration = relative
      ? scene.duration + (shorter ? -value : value) : value;
    proposed.push({ kind: 'set-duration', scene: sceneIdx,
      duration: Math.max(1, Math.min(12, Math.round(duration * 10) / 10)) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Copy style. "copy the boat style to the lighthouse"
  // duplicated BOTH named layers and changed no style;
  // "apply the boat style to the lighthouse" was not
  // understood. Read before duplicate: a style word with a
  // copy/apply verb is dress, never a new layer. Source is
  // the possessive/from layer, target the to/locative one;
  // plain order (source first) is the fallback. A quoted
  // "Style" headline keeps its words, and one named layer
  // alone is refused — never guessed, never duplicated.
  const unquoted = quoted ? text.replace(/["“][^"”]*["”]/, ' ') : text;
  const styleAsk = /\bstyle\b|স্টাইল|स्टाइल/.test(unquoted) &&
    (/\b(copy|apply|paste|match)\b/.test(unquoted) ||
     /(কপি|লাগাও|মেলাও|कॉपी|लगाओ)/.test(unquoted));
  if (styleAsk) {
    const named: { id: string; at: number; end: number }[] = [];
    for (const e of scene.elements) {
      if (isBackgroundLayer(e)) continue;
      const names = [objectNameOf(e),
        ...(/headline/.test(e.label.toLowerCase()) ? ['headline'] : []),
        ...(/eyebrow/.test(e.label.toLowerCase()) ? ['eyebrow'] : [])];
      for (const name of names) {
        if (name.length < 3) continue;
        const at = unquoted.indexOf(name);
        if (at >= 0 && !named.some(n => n.id === e.id))
          named.push({ id: e.id, at, end: at + name.length });
      }
    }
    named.sort((p, q) => p.at - q.at);
    const marked = (n: { at: number; end: number },
                    before: RegExp, after: RegExp) =>
      before.test(unquoted.slice(Math.max(0, n.at - 14), n.at)) ||
      after.test(unquoted.slice(n.end, n.end + 10));
    const source = named.find(n =>
        marked(n, /\bfrom\s+(the\s*)?$/, /^\s*(-|–)?\s*(এর|'s|’s)/)) ??
      named[0];
    const dest = named.find(n => n.id !== source?.id &&
        marked(n, /\b(to|onto|on)\s+(the\s*)?$/,
               /^\s*(-|–)?\s*(এ|তে|te\b)/)) ??
      named.find(n => n.id !== source?.id);
    if (!source || !dest) return { actions: [], rejected: [{ action: command,
      reason: 'copy style needs both layers — e.g. "copy the boat style to the lighthouse"' }] };
    proposed.push({ kind: 'copy-style', scene: sceneIdx,
      layer: source.id, toLayer: dest.id });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Duplicate. "duplicate the boat" / "boat কপি করো" were not
  // understood. Naming is required — an unnamed duplicate
  // would multiply whichever object happens to be first, and
  // "duplicate scene 1" is a scene copy, not a layer copy.
  const duplicateAsk = /\b(duplicate|copy|clone)\b/.test(text) ||
    /(কপি করো|কপি করে|কপি|আরেকটা বানাও|নকল করো)/.test(text);
  if (duplicateAsk) {
    // Cross-scene copy: "copy the boat to scene 2", "copy the
    // boat from scene 1 to scene 2", "boat ২ নম্বর সিনে কপি
    // করো", "copy the boat to the next scene". The first
    // scene mention used to be read as the source, so the
    // target scene was searched for the boat and refused —
    // or, in Bengali digits, ignored and copied in place.
    // A mention marked as destination (to/into before it,
    // locative -এ/-তে after it) is the target; an unmarked
    // mention is the source; no source mention means the
    // current scene.
    const digits = text.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
    const mentions: { idx: number; target: boolean }[] = [];
    for (const m of digits.matchAll(
        /scene\s*(\d+)|(\d+)\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*(\d+)/gi)) {
      const n = Number(m[1] ?? m[2] ?? m[3]);
      const before = digits.slice(Math.max(0, m.index - 16), m.index);
      const after = digits.slice(m.index + m[0].length,
        m.index + m[0].length + 8);
      mentions.push({ idx: n >= 1 ? n - 1 : n,
        target: /\b(to|into|in)\s*(the\s*)?$/.test(before) ||
          /^\s*(-|–)?\s*(ে|এ|তে|te\b)/.test(after) ||
          /সিনে/.test(m[0]) });
    }
    const relative = /\b(next|following) scene\b|পরের সিন/.test(digits)
      ? 1 : /\b(previous|last) scene\b|আগের সিন/.test(digits) ? -1 : 0;
    const sourceMention = mentions.find(m => !m.target);
    const targetMention = mentions.find(m => m.target) ??
      (mentions.length > 1 ? mentions[mentions.length - 1] : undefined);
    const sourceIdx = sourceMention?.idx ??
      Math.min(opts.currentScene ?? 0, scenes.length - 1);
    const source = scenes[sourceIdx];
    if (!source) return { actions: [], rejected: [{ action: command,
      reason: `scene ${sourceIdx + 1} does not exist` }] };
    const toScene = targetMention ? targetMention.idx
      : relative ? sourceIdx + relative : undefined;
    const layers = commandTargets(text, source, false);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'duplicate needs a named layer — e.g. "duplicate the boat" or "copy the boat to scene 2" (scene copy is not a layer duplicate)' }] };
    for (const layer of layers)
      proposed.push({ kind: 'duplicate-layer', scene: sourceIdx, layer,
        ...(toScene !== undefined && toScene !== sourceIdx
          ? { toScene } : {}) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Layer state. "hide the boat", "show the jar", "lock the
  // boat", "unlock the tree", "boat লুকাও" were not understood
  // at all — her Layers-panel eye/lock toggles had no agent
  // path. Unlock/unhide are read before lock/hide (they
  // contain them). A quoted headline is typography, not state.
  const stateAsk = !quoted && (
    /\b(unlock|unhide|hide|show|lock)\b/.test(text) ||
    /(লুকাও|লুকিয়ে|আড়াল করো|দেখাও|লক করো|আনলক|তালা দাও|তালা খোলো|छिपाओ|दिखाओ)/.test(text));
  if (stateAsk) {
    const field: 'hidden' | 'locked' =
      /\b(unlock|lock)\b|লক করো|আনলক|তালা (দাও|খোলো)/.test(text)
        ? 'locked' : 'hidden';
    const value = field === 'locked'
      ? !(/\bunlock\b|আনলক|তালা খোলো/.test(text))
      : !(/\b(show|unhide)\b|দেখাও|दिखाओ/.test(text));
    const layers = stateTargets(text, scene, field, value);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: /\b(all|every|everything)\b|সব/.test(text)
        ? `no layer here needs to become ${value
            ? (field === 'hidden' ? 'hidden' : 'locked')
            : (field === 'hidden' ? 'visible' : 'unlocked')}`
        : 'no layer to change here — name it (e.g. "hide the boat", "unlock the tree")' }] };
    for (const layer of layers)
      proposed.push({ kind: 'set-layer-state', scene: sceneIdx, layer,
        [field]: value });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Transform. "rotate the boat 15 degrees" / "make the boat
  // opacity 50%" were not understood at all — the agent had
  // no rotation/opacity action while her typed Inspector
  // fields set both exactly. Bare/to is the absolute angle
  // (typed-field judgement, wraps); by/left/right is a turn
  // from where it stands. No number is refused, never
  // guessed. Opacity past the end clamps like her typed
  // percent field; a plain number over 1 reads as percent.
  const straighten = /\b(straighten|unrotate)\b|সোজা করো/.test(text);
  const rotateAsk = straighten ||
    /\b(rotate|rotation|tilt|angle)\b|ঘুরিয়ে|কাত করো/.test(text);
  const opacityAsk = /\b(opacity|transparency|transparent)\b|স্বচ্ছতা/.test(text);
  if (rotateAsk || opacityAsk) {
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to rotate/fade here — name it (e.g. "rotate the boat 15 degrees")' }] };
    const stripped = text.replace(/scene\s*\d+|\d+\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*\d+/g, ' ');
    // Degrees/percent are read once; a relative turn is from
    // each layer's own standing angle.
    let rotation: ((el: AgentElement) => number) | undefined;
    if (rotateAsk) {
      if (straighten) rotation = () => 0;
      else {
        const deg = stripped.match(/(-?\d+(?:\.\d+)?)\s*(?:degrees?|deg|°)/) ??
          stripped.match(/-?\d+(?:\.\d+)?/);
        if (!deg) return { actions: [], rejected: [{ action: command,
          reason: 'rotate needs degrees — e.g. "rotate the boat 15 degrees" or "straighten the boat"' }] };
        const value = Number(deg[1] ?? deg[0]);
        const left = /\b(left|counter-?clockwise|anticlockwise)\b|বামে/.test(text);
        const right = /\b(right|clockwise)\b|ডানে/.test(text);
        rotation = el => left || right
          ? (el.rotation ?? 0) + (left ? -Math.abs(value) : Math.abs(value))
          : /\bby\b/.test(text) ? (el.rotation ?? 0) + value : value;
      }
    }
    let opacity: number | undefined;
    if (opacityAsk) {
      const num = stripped.match(
        /(?:opacity|transparency|স্বচ্ছতা)\D{0,16}?(-?\d+(?:\.\d+)?)\s*(%?)/) ??
        stripped.match(/(-?\d+(?:\.\d+)?)\s*(%)/);
      if (!num) return { actions: [], rejected: [{ action: command,
        reason: 'opacity needs a percent — e.g. "make the boat opacity 50%"' }] };
      const value = Number(num[1]);
      opacity = num[2] === '%' || value > 1 || value < 0
        ? Math.max(0, Math.min(100, value)) / 100 : value;
    }
    for (const layer of layers) {
      const el = scene.elements.find(e => e.id === layer)!;
      proposed.push({ kind: 'set-transform', scene: sceneIdx, layer,
        ...(rotation ? { rotation: rotation(el) } : {}),
        ...(opacity !== undefined ? { opacity } : {}) });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Distribute. "spread the objects evenly", "distribute them
  // vertically", "objects গুলো সমান দূরত্বে সাজাও" were not
  // understood (the Bengali form fell into align and was
  // refused for no direction). Equal gaps between visual
  // boxes, outer edges held, setting/typography/background
  // never spread. No axis word: the row/column the objects
  // already form decides. Naming two or more objects spreads
  // only those; naming one is refused by validation, not
  // silently widened to everything.
  const distributeAsk =
    /\b(distribute|spread|space)\b.*\b(evenly|equal|equally)\b/.test(text) ||
    /\b(evenly|equally)\b.*\b(distribute|spread|space|arrange)\b/.test(text) ||
    /\bdistribute\b/.test(text) ||
    /\bspread\b.*\b(objects|layers|them)\b/.test(text) ||
    /সমান (দূরত্বে|ভাবে)/.test(text);
  if (distributeAsk) {
    const eligible = scene.elements.filter(e => isObjectLayer(e) &&
      !isSettingLayer(e) && !isManualLayer(e) && !e.locked);
    const words = new Set(text.replace(/[^\p{L}\p{N} ]/gu, ' ')
      .split(/\s+/).filter(w => w.length >= 3));
    const named = eligible.filter(e =>
      objectNameOf(e).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .some(w => w.length >= 3 && words.has(w)));
    const layers = named.length >= 2 ? named.map(e => e.id)
      : named.length === 1 &&
          !/\b(all|every|everything|objects|layers)\b|সব/.test(text)
        ? [named[0].id] : undefined;
    const pool = layers
      ? eligible.filter(e => layers.includes(e.id)) : eligible;
    const centreRange = (axis: 'x' | 'y') => pool.length
      ? Math.max(...pool.map(e => e[axis] + (axis === 'x' ? e.width : e.height) / 2)) -
        Math.min(...pool.map(e => e[axis] + (axis === 'x' ? e.width : e.height) / 2))
      : 0;
    const axis = /\b(vertical|vertically|column|up and down)\b|উপর.?নিচে/.test(text)
      ? 'vertical'
      : /\b(horizontal|horizontally|row|side by side)\b|পাশাপাশি/.test(text)
        ? 'horizontal'
        : centreRange('y') > centreRange('x') ? 'vertical' : 'horizontal';
    proposed.push({ kind: 'distribute-layers', scene: sceneIdx, axis, layers });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Restack. "bring the boat forward", "send the headline to
  // back", "put the boat behind the headline", "boat সামনে
  // আনো" were not understood at all — covering order was
  // hand-only ([/] keys, Layers panel) while the agent could
  // align/distribute the same layers. Forward/backward is one
  // paint-order step; to front/to back crosses everything on
  // that side; in front of/behind lands beside the named layer.
  const restackRelative = text.match(/\b(in front of|behind)\b/);
  const restackAsk = !!restackRelative ||
    /\brestack\b/.test(text) ||
    /\b(bring|send|move|put|place)\b.*\b(forward|forwards|backward|backwards|front|back|frontmost|backmost)\b/.test(text) ||
    /(সামনে আনো|পেছনে পাঠাও|পিছনে পাঠাও|সামনে নাও|পেছনে নাও|পিছনে নাও)/.test(text);
  if (restackAsk) {
    if (restackRelative) {
      const at = text.indexOf(restackRelative[1]);
      const before = text.slice(0, at);
      const after = text.slice(at + restackRelative[1].length);
      const relativeTo = targetFrom(after, scene);
      if (!relativeTo) return { actions: [], rejected: [{ action: command,
        reason: 'restack needs the layer to go in front of/behind — e.g. "put the boat behind the headline"' }] };
      const layers = commandTargets(before, scene)
        .filter(layer => layer !== relativeTo);
      if (!layers.length) return { actions: [], rejected: [{ action: command,
        reason: 'no layer to restack here — name it (e.g. "put the boat behind the headline")' }] };
      for (const layer of layers)
        proposed.push({ kind: 'restack-layer', scene: sceneIdx, layer,
          direction: restackRelative[1] === 'behind' ? 'back' : 'front',
          relativeTo });
      return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
    }
    const direction = /\b(to (the )?front|frontmost)\b|\b(bring|put|place)\b.*\bfront\b|সামনে (আনো|নাও)/.test(text)
      ? 'front'
      : /\b(to (the )?back|backmost)\b|(পেছনে|পিছনে) (পাঠাও|নাও)/.test(text)
        ? 'back'
        : /\b(forward|forwards)\b/.test(text) ? 'up' : 'down';
    // Strip the direction words before targeting: পেছনে reads
    // as "background" to targetFrom and would steal the named
    // object, the backdrop-label trap in another form.
    const layers = commandTargets(
      text.replace(/সামনে|পেছনে|পিছনে/g, ' '), scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to restack here — name it (e.g. "bring the boat forward")' }] };
    // A pair/all restack moves as a block, relative order kept:
    // one step leads with the edge nearest the travel, front/
    // back ends with the layer that must finish outermost.
    const paintPos = new Map(scene.elements
      .map((e, index) => ({ e, index }))
      .sort((a, b) => a.e.zIndex - b.e.zIndex || a.index - b.index)
      .map(({ e }, pos) => [e.id, pos]));
    layers.sort((a, b) => direction === 'up' || direction === 'back'
      ? paintPos.get(b)! - paintPos.get(a)!
      : paintPos.get(a)! - paintPos.get(b)!);
    for (const layer of layers)
      proposed.push({ kind: 'restack-layer', scene: sceneIdx, layer, direction });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Align. "align the boat left", "center the headline
  // horizontally", "put the boat at the top" were not
  // understood at all — her Inspector align buttons land the
  // visual edge on the 6/94 margin, but the agent could only
  // step-move or centre the raw box. A corner ("top left")
  // settles both axes; no direction is refused, never guessed.
  const alignAsk = /\balign(?:ment)?\b|সাজাও/.test(text) ||
    /\b(put|place)\b.*\b(left|right|top|bottom|center|centre|edge)\b/.test(text) ||
    /\b(move|put|place)\b.*\bedge\b/.test(text) ||
    /রাখো/.test(text) && /(বামে|ডানে|উপরে|নিচে|মাঝে)/.test(text) ||
    (!quoted && /\b(center|centre)\b/.test(text));
  if (alignAsk) {
    const horizontal = /\bleft\b|বামে/.test(text) ? 'left'
      : /\bright\b|ডানে/.test(text) ? 'right'
      : /\bhorizontal(?:ly)?\b/.test(text) ? 'center-h' : null;
    const vertical = /\btop\b|উপরে/.test(text) ? 'top'
      : /\bbottom\b|নিচে/.test(text) ? 'bottom'
      : /\bvertical(?:ly)?\b/.test(text) ? 'center-v' : null;
    const centred = /\b(center|centre)\b|মাঝে/.test(text);
    // "center horizontally" centres ONE axis — the centre word
    // is that axis's own, not a second vertical centre. Only
    // an edge plus centre ("left and center") joins both.
    const mode = horizontal && vertical ? `${horizontal}+${vertical}`
      : horizontal && centred && horizontal !== 'center-h'
        ? `${horizontal}+center-v`
      : vertical && centred && vertical !== 'center-v'
        ? `center-h+${vertical}`
      : horizontal ?? vertical ?? (centred ? 'center' : null);
    if (!mode) return { actions: [], rejected: [{ action: command,
      reason: 'align needs a direction — e.g. "align the boat left", ' +
        '"center the headline horizontally", "put the boat at the top"' }] };
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to align here — name it (e.g. "align the boat left")' }] };
    for (const layer of layers)
      proposed.push({ kind: 'align-layer', scene: sceneIdx, layer, mode });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Flip. "flip the boat", "mirror the boat", "boat উল্টে
  // দাও" were not understood — there was no flip field in
  // the renderer at all, so a boat sailing the wrong way
  // could not be turned around by hand or agent. Bare flip
  // is horizontal (the standard editor default); vertical
  // and upside-down (both axes) say so; unflip clears.
  // A flip named as an animation/effect is motion, not a
  // mirror, and keeps its own reading below.
  const flipAsk = (/\b(unflip|flip|mirror)\b|উল্ট|पलट|उल्टा/.test(text)) &&
    !/\b(animation|motion|entrance|effect|loop)\b/.test(text);
  if (flipAsk) {
    if (/(background|backdrop|ব্যাকগ্রাউন্ড)/.test(text) &&
        !commandTargets(text, scene, false).length) {
      return { actions: [], rejected: [{ action: command,
        reason: 'background is never flipped by the agent — background stays still (her Inspector Flip can mirror it by hand)' }] };
    }
    const unflip = /\bunflip\b/.test(text);
    const axis = /\b(vertical|vertically)\b|উপর.?নিচে|ऊपर.?नीचे/.test(text)
      ? 'vertical'
      : /\bupside down\b/.test(text) || unflip ? 'both' : 'horizontal';
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to flip here — name it (e.g. "flip the boat")' }] };
    for (const layer of layers)
      proposed.push({ kind: 'flip-layer', scene: sceneIdx, layer, axis,
        ...(unflip ? { flipped: false } : {}) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Colour channel she named, if any: surface/fill is the
  // layer's bgColor, secondary its graphic colour — both
  // used to fall through to the accent and recolour the
  // wrong channel silently. An explicit channel also wins
  // over the scene-background reading below ("boat surface
  // fill red" is the boat's fill, not the scene).
  const colorTarget: 'surface' | 'secondary' | undefined =
    /\b(secondary|second)\b[^.]*\b(colou?r|accent)\b|\b(colou?r|accent)\b[^.]*\b(secondary|second)\b|দ্বিতীয় রঙ|दूसरा रंग/.test(text)
      ? 'secondary'
    : /\b(surface|fill)\b|ভেতরের রঙ|ভরাট|अंदर का रंग/.test(text)
      ? 'surface' : undefined;
  // Background colour
  if (!colorTarget && /(background|backdrop|ব্যাকগ্রাউন্ড)/.test(text) &&
      /(colou?r|make|set|change|করো|রঙ)/.test(text)) {
    const name = Object.keys(COLORS).sort((a, b) => b.length - a.length)
      .find(c => text.includes(c));
    const hex = text.match(/#[0-9a-f]{6}/i)?.[0];
    if (hex || name) {
      proposed.push({ kind: 'set-background', scene: sceneIdx, color: hex ?? COLORS[name!] });
      return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
    }
  }
  // Layer colour. "make the boat red", "boat-এর রঙ লাল
  // করো", "make the headline amber", "make all objects
  // teal" were not understood, though her Inspector colour
  // swatches recolour any layer by hand. A colour word
  // alone is not an ask ("move the red boat left", "add a
  // red lighthouse", "make the red kite bigger" keep their
  // own readings): explicit colour words, or make/set/
  // change/turn/paint with the colour as the predicate and
  // no competing edit verb. No colour named is refused,
  // never guessed. Background colour stays above.
  const colorHex = text.match(/#[0-9a-f]{6}\b/i)?.[0];
  const colorName = Object.keys(COLORS)
    .sort((a, b) => b.length - a.length)
    .find(c => /^[a-z ]+$/.test(c)
      ? new RegExp(`\\b${c}\\b`).test(text) : text.includes(c));
  const colorAsk = /(colou?r|accent|রঙ|रंग)/.test(text) ||
    ((colorHex || colorName) &&
     /\b(make|set|change|turn|paint|fill)\b|করো|करो/.test(text) &&
     !/\b(move|shift|add|remove|delete|bigger|larger|smaller|duplicate|copy|rename|align|hide|show|lock|unlock)\b|সরাও|বাদ দাও|লুকাও|দেখাও|কপি/.test(text));
  if (colorAsk &&
      (colorTarget || !/(background|backdrop|ব্যাকগ্রাউন্ড)/.test(text))) {
    if (!colorHex && !colorName) return { actions: [],
      rejected: [{ action: command,
        reason: 'colour needs the colour — e.g. "make the boat red" or "boat-এর রঙ লাল করো"' }] };
    // With an explicit channel, "background fill" names the
    // layer's fill — strip the scene-background word so
    // targeting lands on the named layer, not the backdrop.
    const layers = commandTargets(colorTarget
      ? text.replace(/background|backdrop|ব্যাকগ্রাউন্ড/g, ' ') : text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'no layer to recolour here — name it (e.g. "make the boat red")' }] };
    for (const layer of layers)
      proposed.push({ kind: 'set-color', scene: sceneIdx, layer,
        color: colorHex ?? COLORS[colorName!],
        ...(colorTarget ? { target: colorTarget } : {}) });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  const letterSpacingWord =
    /\b(letter[ -]?spacing|tracking)\b|অক্ষরের ফাঁক|অক্ষর ফাঁক|अक्षर अंतर|लेटर स्पेसिंग/.test(text);
  const lineHeightWord =
    /\b(line[ -]?height|line[ -]?spacing|leading)\b|লাইনের ফাঁক|লাইন ব্যবধান|लाइन अंतर|पंक्ति अंतर/.test(text);
  // Font family. "make the headline serif", "headline font
  // mono", "হেডলাইন ফন্ট সেরিফ করো" were not understood,
  // though her Inspector font select sits beside the font
  // size the agent could already set. A family name alone
  // is not an ask ("add a serif sign" is an object, a
  // quoted "Serif" is headline words, "serif headline
  // bigger" is resize): the font word, or a typography
  // target with the family as predicate, carries it.
  // Original/default needs the font word — bare "headline
  // original" could mean her words back. All typography
  // means typography only, never the objects beside it.
  const fontFamilyAsk: string | null | undefined =
    /\bsans(?:[-\s]serif)?\b|স্যান্স/.test(text) ? 'sans'
    : /\bserif\b|সেরিফ|सेरिफ/.test(text) ? 'serif'
    : /\b(mono|monospace)\b|মনো|मोनो/.test(text) ? 'mono'
    : (/\bfont\b|ফন্ট|फॉन्ट/.test(text) ||
       /\b(make|set|change|use)\b|করো|करो/.test(text)) &&
      (/\bdisplay\b|ডিসপ্লে/.test(text)) ? 'display'
    : /\b(original|default)\b[^.]*\bfont\b|\bfont\b[^.]*\b(original|default)\b|আসল ফন্ট|मूल फॉन्ट/.test(text)
      ? null : undefined;
  const fontWord = /\bfont\b|ফন্ট|फॉन्ट/.test(text);
  const typeWord =
    /\b(headline|heading|title|typography|text|eyebrow|kicker)\b|হেডলাইন|লেখা/.test(text);
  if (!quoted && fontFamilyAsk !== undefined &&
      !letterSpacingWord && !lineHeightWord && !/\bweight\b/.test(text) &&
      (fontWord || typeWord ||
       (/\b(make|set|change|use)\b|করো|करो/.test(text) &&
        !/\bmake\s+(a|an)\b/.test(text))) &&
      !/\b(add|remove|delete|bigger|larger|smaller|move|shift|hide|show|lock|unlock|duplicate|copy|rename|align|flip|mirror|rotate)\b|যোগ করো|বাদ দাও|লুকাও|দেখাও|কপি/.test(text)) {
    const layers = /\b(all|every)\b|সব/.test(text) && typeWord
      ? scene.elements.filter(e => isTypographyLayer(e) &&
          !isManualLayer(e) && !e.hidden && !e.locked).map(e => e.id)
      : commandTargets(text, scene, false);
    const targets = layers.length ? layers
      : fontWord
        ? [scene.elements.find(e => isTypographyLayer(e) &&
            !isManualLayer(e))?.id].filter(Boolean) as string[]
        : [];
    if (!targets.length) return { actions: [], rejected: [{ action: command,
      reason: 'font needs a headline/eyebrow layer here — e.g. "make the headline serif"' }] };
    for (const layer of targets)
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        fontFamily: fontFamilyAsk });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Font weight. "make the headline bold", "headline font
  // weight 900", "হেডলাইন বোল্ড করো" were not understood and
  // a model fontWeight was silently dropped, though her
  // Inspector Font Weight select sits with the family/size
  // the agent could already set. Bold/semibold/bolder are
  // weight words alone; light/normal/medium/black need the
  // font/weight word ("make the headline black" is colour,
  // read above). A quoted "Bold" is headline words, "add a
  // bold sign" is an object. Bolder/lighter step 200 from
  // the resolved weight (heading bold, body normal).
  const weightDigits = text
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
  const weightNum = weightDigits.match(
    /(?:font\s*)?weight\D{0,10}?([3-9]00)\b/)?.[1];
  const weightRelative = /\bbolder\b|আরও মোটা|और मोटा/.test(text) ? 200
    : /\blighter\b/.test(text) ? -200 : 0;
  const weightAsk: number | null | undefined =
    weightNum ? Number(weightNum)
    : /\b(extra[ -]?bold)\b/.test(text) ? 800
    : /\bsemi[ -]?bold\b/.test(text) ? 600
    : /\bbold\b|বোল্ড|बोल्ड/.test(text) ? 700
    : (fontWord || /\bweight\b/.test(text)) &&
        /\b(original|default)\b/.test(text) ? null
    : (fontWord || /\bweight\b/.test(text)) &&
        /\bblack\b|\bheavy\b/.test(text) ? 900
    : (fontWord || /\bweight\b/.test(text)) &&
        /\bmedium\b/.test(text) ? 500
    : (fontWord || /\bweight\b/.test(text)) &&
        /\blight\b/.test(text) ? 300
    : (fontWord || /\bweight\b/.test(text)) &&
        /\b(normal|regular)\b/.test(text) ? 400
    : (typeWord || /हेडलाइन/.test(text)) && /মোটা|मोटा/.test(text) ? 700
    : undefined;
  if (!quoted && !letterSpacingWord && !lineHeightWord &&
      (weightAsk !== undefined || weightRelative !== 0) &&
      (fontWord || typeWord || /हेडलाइन/.test(text) ||
       (/\b(make|set|change|use)\b|করো|करो/.test(text) &&
        !/\bmake\s+(a|an)\b/.test(text))) &&
      !/\b(add|remove|delete|bigger|larger|smaller|move|shift|hide|show|lock|unlock|duplicate|copy|rename|align|flip|mirror|rotate)\b|যোগ করো|বাদ দাও|লুকাও|দেখাও|কপি/.test(text)) {
    const layers = /\b(all|every)\b|সব/.test(text) && typeWord
      ? scene.elements.filter(e => isTypographyLayer(e) &&
          !isManualLayer(e) && !e.hidden && !e.locked).map(e => e.id)
      : commandTargets(text, scene, false);
    const targets = layers.length ? layers
      : fontWord || /\bweight\b/.test(text) || /हेडलाइन|हेडिंग/.test(text)
        ? [scene.elements.find(e => isTypographyLayer(e) &&
            !isManualLayer(e))?.id].filter(Boolean) as string[]
        : [];
    if (!targets.length) return { actions: [], rejected: [{ action: command,
      reason: 'font weight needs a headline/eyebrow layer here — e.g. "make the headline bold"' }] };
    for (const layer of targets) {
      const el = scene.elements.find(e => e.id === layer)!;
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        fontWeight: weightRelative !== 0 && weightAsk === undefined
          ? Math.max(300, Math.min(900,
              resolvedFontWeight(el) + weightRelative))
          : weightAsk });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  if (!quoted && /\bweight\b/.test(text) && (fontWord || typeWord))
    return { actions: [], rejected: [{ action: command,
      reason: 'font weight needs a weight — 300-900, light/normal/medium/semibold/bold/extra bold/black, or original weight' }] };
  // Text case. "make the headline uppercase", "headline
  // all caps", "হেডলাইন বড় হাতের করো" were not understood
  // and a model textCase was silently dropped, though her
  // Inspector Text Case select sits with family/weight.
  // Uppercase/all caps/lowercase are case words alone;
  // title needs the case word ("title the scene" is a
  // scene rename, read earlier), original needs case/font.
  // A quoted "Uppercase" is headline words, "add an
  // uppercase sign" is an object, caption case is Caption
  // Studio (guard above).
  const caseAsk: string | null | undefined =
    /\b(uppercase|upper[ -]?case|all caps)\b|বড় হাতের|বড় হাতের|बड़े अक्षर|बडे अक्षर/.test(text) ? 'uppercase'
    : /\b(lowercase|lower[ -]?case|small letters)\b|ছোট হাতের|छोटे अक्षर/.test(text) ? 'lowercase'
    : /\btitle[ -]?case\b|\b(capitalize|capitalise) (the )?(headline|heading|title|typography|text|eyebrow)\b/.test(text) ? 'title'
    : (fontWord || /\bcase\b/.test(text)) &&
        /\b(original|default|normal)\b/.test(text) ? null
    : undefined;
  if (!quoted && !letterSpacingWord && !lineHeightWord && caseAsk !== undefined &&
      (typeWord || /हेडलाइन/.test(text) ||
       (/\b(make|set|change|use)\b|করো|करो/.test(text) &&
        !/\bmake\s+(a|an)\b/.test(text))) &&
      !/\b(add|remove|delete|bigger|larger|smaller|move|shift|hide|show|lock|unlock|duplicate|copy|rename|align|flip|mirror|rotate)\b|যোগ করো|বাদ দাও|লুকাও|দেখাও|কপি/.test(text)) {
    // "all caps" is the case name, not all typography.
    const layers = /\b(all|every)\b|সব/.test(text.replace(/all caps/g, ' ')) && typeWord
      ? scene.elements.filter(e => isTypographyLayer(e) &&
          !isManualLayer(e) && !e.hidden && !e.locked).map(e => e.id)
      : commandTargets(text.replace(/all caps/g, 'uppercase'), scene, false);
    const targets = layers.length ? layers
      : /\bcase\b|हेडलाइन/.test(text)
        ? [scene.elements.find(e => isTypographyLayer(e) &&
            !isManualLayer(e))?.id].filter(Boolean) as string[]
        : [];
    if (!targets.length) return { actions: [], rejected: [{ action: command,
      reason: 'text case needs a headline/eyebrow layer here — e.g. "make the headline uppercase"' }] };
    for (const layer of targets)
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        textCase: caseAsk });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  if (!quoted && !letterSpacingWord && !lineHeightWord && /\bcase\b/.test(text) && typeWord)
    return { actions: [], rejected: [{ action: command,
      reason: 'text case needs a case — uppercase/lowercase/title, or original case' }] };
  // Letter spacing. "make the headline letter spacing
  // wide", "headline tracking 0.1em", "হেডলাইন অক্ষরের
  // ফাঁক বাড়াও" were not understood and a model
  // letterSpacing was silently dropped, though her
  // Inspector Letter Spacing select sits with
  // family/weight/case. The spacing/tracking word itself
  // is the ask; exact em/percent/px, named tight/wide,
  // relative wider/narrower and original all land. A
  // quoted "Letter Spacing" is headline words, "add a
  // wide letter spacing sign" is an object, caption
  // spacing is Caption Studio (guard above).
  if (!quoted && letterSpacingWord &&
      !/^\s*add\b/.test(text) &&
      !/\b(letter[ -]?spacing|tracking) (sign|board|card)\b/.test(text) &&
      !/\b(remove|delete|move|shift|hide|show|lock|unlock|duplicate|copy|rename|align|flip|mirror|rotate)\b|বাদ দাও|লুকাও|দেখাও|কপি/.test(text)) {
    const spacingDigits = text
      .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
    const exactEm = spacingDigits.match(
      /(-?\d+(?:\.\d+)?)\s*(?:em|ems)\b/)?.[1] ??
      spacingDigits.match(
        /(?:letter[ -]?spacing|tracking)\D{0,10}?(-?\d+(?:\.\d+)?)(?![\d.]|\s*(?:px|pixels?|percent|em|ems)\b|\s*%)/)?.[1];
    const exactPercent = spacingDigits.match(
      /(-?\d+(?:\.\d+)?)\s*(?:%|percent\b)/)?.[1];
    const exactPx = spacingDigits.match(
      /(-?\d+(?:\.\d+)?)\s*(?:px|pixels?)\b/)?.[1];
    const spacingRelative =
      /\b(wider|increase|increased|more spacing|spread (?:the )?letters)\b|ফাঁক বাড়াও|বাড়াও|अंतर बढ़ाओ|बढ़ाओ/.test(text) ? 0.025
      : /\b(narrower|tighter|decrease|decreased|less spacing|bring (?:the )?letters closer)\b|ফাঁক কমাও|কমাও|अंतर कम|कम करो/.test(text) ? -0.025
      : 0;
    const spacingAsk: number | null | undefined =
      exactEm !== undefined ? Number(exactEm)
      : exactPercent !== undefined ? Number(exactPercent) / 100
      : /\b(original|default)\b|আসল|मूल/.test(text) ? null
      : /\b(extra[ -]?wide|very wide)\b|অনেক বেশি ফাঁক/.test(text) ? 0.15
      : /\bdisplay\b/.test(text) ? 0.2
      : /\bwide\b|বেশি ফাঁক|ज्यादा अंतर/.test(text) ? 0.05
      : /\bslight(?:ly)?\b/.test(text) ? 0.02
      : /\btight\b|কম ফাঁক/.test(text) ? -0.025
      : /\bnormal\b/.test(text) ? 0
      : undefined;
    if (spacingAsk === undefined && exactPx === undefined &&
        spacingRelative === 0)
      return { actions: [], rejected: [{ action: command,
        reason: 'letter spacing needs a spacing — e.g. "headline letter spacing wide", "tracking 0.1em", wider/narrower, or original spacing' }] };
    const layers = /\b(all|every)\b|সব/.test(text) && typeWord
      ? scene.elements.filter(e => isTypographyLayer(e) &&
          !isManualLayer(e) && !e.hidden && !e.locked).map(e => e.id)
      : commandTargets(text, scene, false);
    const targets = layers.length ? layers
      : [scene.elements.find(e => isTypographyLayer(e) &&
          !isManualLayer(e))?.id].filter(Boolean) as string[];
    if (!targets.length) return { actions: [], rejected: [{ action: command,
      reason: 'letter spacing needs a headline/eyebrow layer here — e.g. "make the headline letter spacing wide"' }] };
    for (const layer of targets) {
      const el = scene.elements.find(e => e.id === layer)!;
      const value = exactPx !== undefined
        ? Number(exactPx) / Math.max(1, el.fontSize)
        : spacingRelative !== 0 && spacingAsk === undefined
          ? Math.max(LETTER_SPACING_MIN, Math.min(LETTER_SPACING_MAX,
              resolvedLetterSpacing(el) + spacingRelative))
          : spacingAsk;
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        letterSpacing: typeof value === 'number'
          ? roundLetterSpacing(value) : value });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Line height. "make the headline line height loose",
  // "headline line height 1.5", "হেডলাইন লাইনের ফাঁক
  // বাড়াও" were not understood and a model lineHeight
  // was silently dropped, though her Inspector Line
  // Height select sits with family/weight/case/tracking.
  // The line-height/leading word itself is the ask;
  // exact unitless/percent/px, named tight/loose,
  // relative increase/decrease and original all land. A
  // quoted "Line Height" is headline words, "add a loose
  // line height sign" is an object, caption leading is
  // Caption Studio (guard above).
  if (!quoted && lineHeightWord &&
      !/^\s*add\b/.test(text) &&
      !/\b(line[ -]?height|line[ -]?spacing|leading) (sign|board|card)\b/.test(text) &&
      !/\b(remove|delete|move|shift|hide|show|lock|unlock|duplicate|copy|rename|align|flip|mirror|rotate)\b|বাদ দাও|লুকাও|দেখাও|কপি/.test(text)) {
    const leadingDigits = text
      .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
    const exactLeading = leadingDigits.match(
      /(?:line[ -]?height|line[ -]?spacing|leading)\D{0,10}?(\d+(?:\.\d+)?)(?![\d.]|\s*(?:px|pixels?|percent)\b|\s*%)/)?.[1];
    const exactPercent = leadingDigits.match(
      /(\d+(?:\.\d+)?)\s*(?:%|percent\b)/)?.[1];
    const exactPx = leadingDigits.match(
      /(\d+(?:\.\d+)?)\s*(?:px|pixels?)\b/)?.[1];
    const leadingRelative =
      /\b(increase|increased|more spacing|looser|spread (?:the )?lines)\b|ফাঁক বাড়াও|বাড়াও|अंतर बढ़ाओ|बढ़ाओ/.test(text) ? 0.1
      : /\b(decrease|decreased|less spacing|tighter|bring (?:the )?lines closer)\b|ফাঁক কমাও|কমাও|अंतर कम|कम करो/.test(text) ? -0.1
      : 0;
    const leadingAsk: number | null | undefined =
      exactLeading !== undefined ? Number(exactLeading)
      : exactPercent !== undefined ? Number(exactPercent) / 100
      : /\b(original|default)\b|আসল|मूल/.test(text) ? null
      : /\b(extra[ -]?loose|very loose)\b|অনেক বেশি ফাঁক/.test(text) ? 2
      : /\bloose\b|বেশি ফাঁক|ज्यादा अंतर/.test(text) ? 1.75
      : /\brelaxed\b/.test(text) ? 1.5
      : /\bcompact\b/.test(text) ? 1.15
      : /\btight\b|কম ফাঁক/.test(text) ? 1
      : /\bnormal\b/.test(text) ? 1.3
      : undefined;
    if (leadingAsk === undefined && exactPx === undefined &&
        leadingRelative === 0)
      return { actions: [], rejected: [{ action: command,
        reason: 'line height needs a height — e.g. "headline line height loose", "line height 1.5", increase/decrease, or original line height' }] };
    const layers = /\b(all|every)\b|সব/.test(text) && typeWord
      ? scene.elements.filter(e => isTypographyLayer(e) &&
          !isManualLayer(e) && !e.hidden && !e.locked).map(e => e.id)
      : commandTargets(text, scene, false);
    const targets = layers.length ? layers
      : [scene.elements.find(e => isTypographyLayer(e) &&
          !isManualLayer(e))?.id].filter(Boolean) as string[];
    if (!targets.length) return { actions: [], rejected: [{ action: command,
      reason: 'line height needs a headline/eyebrow layer here — e.g. "make the headline line height loose"' }] };
    for (const layer of targets) {
      const el = scene.elements.find(e => e.id === layer)!;
      const value = exactPx !== undefined
        ? Number(exactPx) / Math.max(1, el.fontSize)
        : leadingRelative !== 0 && leadingAsk === undefined
          ? Math.max(LINE_HEIGHT_MIN, Math.min(LINE_HEIGHT_MAX,
              resolvedLineHeight(el) + leadingRelative))
          : leadingAsk;
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        lineHeight: typeof value === 'number'
          ? roundLineHeight(value) : value });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  if (!quoted && fontWord && typeWord &&
      !/\b(size|bigger|larger|smaller)\b|\d/.test(text))
    return { actions: [], rejected: [{ action: command,
      reason: `font needs a family — ${FONT_FAMILIES.join('/')}, or original font` }] };
  // Typography text
  if (quoted && /(headline|heading|title|text|typography|লেখা|হেডলাইন)/.test(text)) {
    proposed.push({ kind: 'set-typography', scene: sceneIdx, text: quoted });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Remove
  if (/(remove|delete|বাদ দাও|মুছে|हटाओ|मिटाओ)/.test(text)) {
    const layers = commandTargets(text, scene, false);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'could not tell which layer to remove — name it (e.g. "remove the boat")' }] };
    for (const layer of layers)
      proposed.push({ kind: 'remove-layer', scene: sceneIdx, layer });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Add object / layer
  const add = text.match(/\b(?:add|যোগ করো|দাও)\s+(?:a\s+|an\s+|the\s+)?([\p{L}\p{N} -]{2,32}?)(?:\s+layer|\s+object|\s+in scene|\s+to scene|$)/u);
  if (add && !/\b(music|bgm)\b/.test(text)) {
    const object = add[1].trim().replace(/\s+(please|plz)$/, '');
    if (object) {
      proposed.push({ kind: 'add-layer', scene: sceneIdx,
        label: `Director subject visual: ${object}`, type: 'image' });
      return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
    }
  }
  // Explicit typography size ("set the headline font size to
  // 200px", "make the text 48px"): her typed Inspector field
  // clamps into the visible range, so her command does too.
  if (/(headline|heading|title|typography|text|font|লেখা|হেডলাইন)/.test(text)) {
    const px = text.match(/(\d+(?:\.\d+)?)\s*(?:px|pixels?)\b/) ??
      text.match(/(?:font size|text size|size)\D{0,12}?(\d+(?:\.\d+)?)/);
    if (px) {
      const layer = targetFrom(text, scene) ??
        scene.elements.find(e => isTypographyLayer(e) && !isManualLayer(e))?.id;
      proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
        fontSize: clampFontSize(Number(px[1])) });
      return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
    }
  }
  // Easing. "make the boat entrance elastic", "boat-এর
  // easing spring করো", "make all objects easing smooth"
  // were not understood, and "set the boat easing to
  // bounce" silently changed the ENTRANCE to bounce-in —
  // the curve she named never landed. An explicit easing/
  // curve word, or a curve name as the predicate of make/
  // set/change or of entrance/motion, is the curve; bare
  // "make the boat bounce" keeps its bounce-in entrance
  // reading below, and a curve word alone is not an ask
  // ("add an elastic band" is an object). Smooth is her
  // word for the balanced ease-in-out glide. A named layer
  // (or all objects/headline) is required; no curve named
  // is refused with the list, never guessed.
  const easingName =
    /\bease[-\s]?in[-\s]?out\b/.test(text) ? 'ease-in-out'
    : /\bease[-\s]?in\b/.test(text) ? 'ease-in'
    : /\bease[-\s]?out\b/.test(text) ? 'ease-out'
    : /\belastic\b/.test(text) ? 'elastic'
    : /\bspringy?\b/.test(text) ? 'spring'
    : /\blinear\b/.test(text) ? 'linear'
    : /\bsmooth\b/.test(text) ? 'ease-in-out'
    : /\bbounc(?:e|y|ing)\b/.test(text) ? 'bounce' : null;
  const easingAsk = /\b(easing|curve)\b|ইজিং/.test(text) ||
    (easingName !== null && easingName !== 'bounce' &&
     !/\b(bigger|larger|smaller|slower|faster|left|right|remove|delete|hide|show|lock|unlock|duplicate|copy|flip|mirror|rotate)\b/.test(text) &&
     (/\b(entrance|motion|animation)\b/.test(text) ||
      /\b(make|set|change|give)\b/.test(text) ||
      /(করো|দাও|करो)/.test(text)));
  if (easingAsk) {
    if (!easingName) return { actions: [], rejected: [{ action: command,
      reason: `easing needs a curve — ${EASINGS.join('/')}, or smooth` }] };
    const layers = commandTargets(text, scene, false);
    if (!layers.length) return { actions: [], rejected: [{ action: command,
      reason: 'easing needs a named layer — e.g. "make the boat entrance elastic"' }] };
    for (const layer of layers)
      proposed.push({ kind: 'set-motion', scene: sceneIdx, layer,
        easing: easingName });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Tempo. "make the boat motion slower" was not understood at
  // all — set-motion had no loopSpeed/exitDuration to carry it.
  // Slower/faster scales the living loop when there is one,
  // else stretches/shortens the entrance; an explicit number
  // ("loop speed to 0.3", "entrance duration 1.2s") clamps to
  // the same visible range her typed Inspector fields accept.
  const tempoNum = text.match(
    /(loop speed|entrance duration|exit duration)\D*(\d+(?:\.\d+)?)/);
  const slower = /(slower|slow down|ধীরে|আস্তে|धीरे)/.test(text);
  const faster = /(faster|speed up|দ্রুত|तेज़|तेज)/.test(text);
  if (tempoNum || slower || faster) {
    const layers = commandTargets(text, scene)
      .map(id => scene.elements.find(e => e.id === id)!)
      .filter(Boolean);
    if (!layers.length)
      return { actions: [], rejected: [{ action: command, reason: 'no layer to retime here' }] };
    for (const el of layers) {
      if (tempoNum) {
        const value = Number(tempoNum[2]);
        proposed.push({ kind: 'set-motion', scene: sceneIdx, layer: el.id,
          ...(tempoNum[1] === 'loop speed'
            ? { loopSpeed: clampTiming(value, LOOP_SPEED_MIN, LOOP_SPEED_MAX) }
            : tempoNum[1] === 'entrance duration'
              ? { animDuration: clampTiming(value, ANIM_DURATION_MIN,
                  Math.min(ANIM_DURATION_MAX, Math.max(ANIM_DURATION_MIN,
                    scene.duration - (el.delay ?? 0)))) }
              : { exitDuration: clampTiming(value, EXIT_DURATION_MIN,
                  exitDurationMax(scene.duration)) }) });
      } else if (el.loopAnimation && el.loopAnimation !== 'none') {
        proposed.push({ kind: 'set-motion', scene: sceneIdx, layer: el.id,
          loopSpeed: clampTiming((el.loopSpeed ?? 1) * (slower ? 0.7 : 1.4),
            LOOP_SPEED_MIN, LOOP_SPEED_MAX) });
      } else {
        proposed.push({ kind: 'set-motion', scene: sceneIdx, layer: el.id,
          animDuration: clampTiming((el.animDuration ?? 0.55) * (slower ? 1.3 : 0.75),
            ANIM_DURATION_MIN,
            Math.min(ANIM_DURATION_MAX, Math.max(ANIM_DURATION_MIN,
              scene.duration - (el.delay ?? 0)))) });
      }
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Resize. On a typography layer bigger/smaller scales the
  // glyphs (fontSize), not just the box — box-only growth left
  // the letters exactly as they were.
  if (/(bigger|larger|smaller|বড় করো|ছোট করো|बड़ा|छोटा)/.test(text)) {
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command, reason: 'no object layer to resize here' }] };
    const scale = /(bigger|larger|বড়|बड़ा)/.test(text) ? 1.2 : 0.8;
    for (const layer of layers) {
      const el = scene.elements.find(e => e.id === layer);
      if (el && isTypographyLayer(el))
        proposed.push({ kind: 'set-typography', scene: sceneIdx, layer,
          fontSize: clampFontSize(el.fontSize * scale) });
      else
        proposed.push({ kind: 'resize-layer', scene: sceneIdx, layer, scale });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Move
  const dir = text.match(/\b(move|shift)\b.*\b(left|right|up|down|center|centre)\b/) ??
              text.match(/(সরাও|নাও).*(বামে|ডানে|উপরে|নিচে|মাঝে)/) ??
              text.match(/(বামে|ডানে|উপরে|নিচে|মাঝে).*(সরাও|নাও)/) ??
              text.match(/\b(left|right|up|down)\b/);
  if ((/\b(move|shift)\b/.test(text) || /সরাও|নাও/.test(text)) && dir) {
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command, reason: 'no movable layer found' }] };
    const step = Number(text.match(/(\d{1,2})\s*%/)?.[1] ?? 10);
    const d = [dir[1], dir[2]].find(w =>
      /^(left|right|up|down|center|centre|বামে|ডানে|উপরে|নিচে|মাঝে)$/.test(w ?? '')) ?? dir[1];
    const dx = d === 'left' || d === 'বামে' ? -step : d === 'right' || d === 'ডানে' ? step : 0;
    const dy = d === 'up' || d === 'উপরে' ? -step : d === 'down' || d === 'নিচে' ? step : 0;
    for (const layer of layers) {
      const el = scene.elements.find(e => e.id === layer)!;
      proposed.push(d === 'center' || d === 'centre' || d === 'মাঝে'
        ? { kind: 'move-layer', scene: sceneIdx, layer, x: (100 - el.width) / 2, y: (100 - el.height) / 2 }
        : { kind: 'move-layer', scene: sceneIdx, layer, dx, dy });
    }
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // SFX
  const sfx = SFX_WORDS.find(([re]) => re.test(text));
  if (sfx && /(sound|sfx|শব্দ)/.test(text)) {
    const layer = targetFrom(text, scene) ??
      scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id;
    if (!layer) return { actions: [], rejected: [{ action: command, reason: 'no layer to attach the sound to' }] };
    proposed.push({ kind: 'set-sfx', scene: sceneIdx, layer, preset: sfx[1] });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  // Motion (one target, or every movable layer when she says all)
  const motion = MOTION_WORDS.find(([re]) => re.test(text));
  if (motion && /(animate|motion|move|entrance|loop|নড়|অ্যানিমেশন)/.test(text) ||
      motion && targetFrom(text, scene)) {
    const layers = commandTargets(text, scene);
    if (!layers.length) return { actions: [], rejected: [{ action: command, reason: 'no layer to animate here' }] };
    for (const layer of layers)
      proposed.push({ kind: 'set-motion', scene: sceneIdx, layer, ...motion![1] });
    return validateActions(scenes, proposed, { commanded: true, aspect: opts.aspect });
  }
  return { actions: [], rejected: [{ action: command,
    reason: 'command not understood — try e.g. "scene 2: move the boat left", ' +
      '"make the headline \\"No Bridge\\"", "add a lighthouse", "rebuild scene 3", "calm music"' }] };
}

// ------------------------------------------------------------------
// Decide (2): Qwen plan JSON -> actions. Accepts the agent action
// schema ({actions:[...]}) and the PulseCut ModelPlanLine shape
// (lines[].layers/hero/transition/bg/sfx) so autonomous mode can
// reuse a plan without duplicating PulseCut composition logic.
// ------------------------------------------------------------------

export function actionsFromPlanJson(scenes: AgentScene[], plan: unknown, aspect?: number,
                                    showCaptions?: boolean): DecideResult {
  if (plan && typeof plan === 'object' && Array.isArray((plan as any).lines)) {
    const proposed: unknown[] = [];
    for (const line of (plan as any).lines) {
      const scene = scenes[line?.i];
      if (!scene) continue;
      if (line.transition || line.transitionDuration !== undefined)
        proposed.push({ kind: 'set-transition', scene: line.i,
          ...(line.transition ? { transition: line.transition } : {}),
          ...(line.transitionDuration !== undefined
            ? { duration: line.transitionDuration } : {}) });
      if (line.bg) proposed.push({ kind: 'set-background', scene: line.i, color: line.bg });
      const words = scene.caption.split(/\s+/).filter(Boolean);
      for (const layer of Array.isArray(line.layers) ? line.layers : []) {
        if (!layer?.object) continue;
        const cueAt = words.findIndex(w =>
          w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') ===
          String(layer.cueWord ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
        const delay = cueAt >= 0 && words.length
          ? Math.min(scene.duration - 0.6, (cueAt / words.length) * scene.duration) : 0;
        proposed.push({ kind: 'add-layer', scene: line.i,
          label: `Director subject visual: ${String(layer.object).slice(0, 40)}`,
          type: 'image', delay: Math.max(0, Math.round(delay * 100) / 100) });
      }
      if (line.hero) proposed.push({ kind: 'set-typography', scene: line.i, text: String(line.hero) });
    }
    if ((plan as any).bgmMood) proposed.push({ kind: 'set-bgm', mood: String((plan as any).bgmMood) });
    return validateActions(scenes, proposed, { aspect, showCaptions });
  }
  return validateActions(scenes, plan, { aspect, showCaptions });
}

/** Extract JSON from a small model's reply (fences/prose tolerant). */
export function extractAgentJson(content: string): unknown | null {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? content;
  const start = fenced.search(/[[{]/);
  if (start < 0) return null;
  for (let end = fenced.length; end > start; end--) {
    try { return JSON.parse(fenced.slice(start, end)); } catch { /* shrink */ }
  }
  return null;
}

// ------------------------------------------------------------------
// Act: immutable apply + change log. Input scenes are never mutated;
// untouched scenes/elements keep reference identity (cheap undo,
// cheap React diffing on 8GB).
// ------------------------------------------------------------------

export interface ApplyResult {
  scenes: AgentScene[];
  log: string[];
  bgm?: { mood?: string; volume?: number; enabled?: boolean };
  captions?: boolean;
  rebuildRequests: { scene: number; reason?: string }[];
}

/** Project control metadata is partial intent, not a replacement object. */
function mergeBgmIntent(previous: ApplyResult['bgm'], incoming: ApplyResult['bgm']): ApplyResult['bgm'] {
  if (!incoming) return previous;
  return {
    ...previous,
    ...(incoming.mood !== undefined ? { mood: incoming.mood } : {}),
    ...(incoming.volume !== undefined ? { volume: incoming.volume } : {}),
    ...(incoming.enabled !== undefined ? { enabled: incoming.enabled } : {}),
  };
}

let agentSeq = 0;

export function applyActions(scenes: AgentScene[], actions: AgentAction[],
  opts: { rebuildScene?: (scene: AgentScene, index: number) => AgentScene } = {}): ApplyResult {
  const log: string[] = [];
  const rebuildRequests: ApplyResult['rebuildRequests'] = [];
  let bgm: ApplyResult['bgm'];
  let captions: boolean | undefined;
  let next = scenes;

  const patchScene = (idx: number, fn: (s: AgentScene) => AgentScene) => {
    if (next === scenes) next = scenes.slice();
    next[idx] = fn(next[idx]);
  };
  const patchLayer = (idx: number, id: string, fn: (el: AgentElement) => AgentElement) =>
    patchScene(idx, s => ({ ...s, elements: s.elements.map(el => el.id === id ? fn(el) : el) }));

  // Her commanded agent work is her choice: mark it exactly like
  // the same hand edit (whole layer for move/resize/text,
  // field-level for motion/sound/style, tombstone for removal,
  // scene fields for background/transition/duration) so Build
  // Scenes regeneration preserves it instead of undoing it.
  // agentEdited/agentFields keep it revisable by a later agent
  // command; a layer/field already hers by hand is never
  // re-marked as agent work (that would un-protect it).
  const markWhole = (el: AgentElement): AgentElement =>
    el.manualAdded && !el.agentEdited ? el : {
      ...el, manualEdit: true, manualFields: undefined,
      manualOrigin: el.manualOrigin ?? `${el.type}|${el.label}`,
      // A layer carrying her hand field choices becomes whole
      // hers, not agent-revisable.
      agentEdited: el.agentEdited || !el.manualEdit ? true : undefined,
    };
  const markFields = (el: AgentElement, fields: string[]): AgentElement =>
    !fields.length || (el.manualAdded && !el.agentEdited)
      // Already whole (hand or agent): field-marking would
      // downgrade it and regeneration would undo the rest.
      || (el.manualEdit && !el.manualFields?.length) ? el : {
      ...el, manualEdit: true,
      manualOrigin: el.manualOrigin ?? `${el.type}|${el.label}`,
      manualFields: [...new Set([...(el.manualFields ?? []), ...fields])],
      agentEdited: el.agentEdited || !el.manualEdit ? true : undefined,
    };
  const markSceneFields = (s: AgentScene, fields: string[]): AgentScene => ({
    ...s,
    manualFields: [...new Set([...(s.manualFields ?? []), ...fields])],
    agentFields: [...new Set([...(s.agentFields ?? []),
      ...fields.filter(f => !herSceneField(s, f))])],
  });

  for (const a of actions) {
    if (a.kind === 'set-captions') { captions = a.enabled;
      log.push(`captions ${a.enabled ? 'on' : 'off'}`);
      continue; }
    if (a.kind === 'set-bgm') { bgm = mergeBgmIntent(bgm, a);
      log.push(`bgm ${a.enabled === false ? 'off' : a.mood ?? 'on'}${a.volume !== undefined ? ` vol ${a.volume}` : ''}`);
      continue; }
    const scene = next[a.scene];
    if (!scene) continue;
    switch (a.kind) {
      case 'add-layer': {
        const isType = a.type === 'heading' || a.type === 'body';
        const el: AgentElement = {
          id: `${scene.id}-agent-${++agentSeq}`, type: a.type ?? 'image', label: a.label,
          x: a.x ?? 24, y: a.y ?? 24, width: a.width ?? 52, height: a.height ?? 44,
          text: a.text, color: a.color ?? '#FFFFFF', fontSize: isType ? 64 : 16,
          // Object layers arrive alive (varied entrance + living
          // loop); a static agent-added object would trip the
          // checker and summon the slow model to repair itself.
          opacity: 1, animation: isType ? 'fade' : 'slide-up',
          loopAnimation: isType ? undefined : 'float',
          easing: 'ease-out', animDuration: 0.55,
          delay: a.delay ?? 0, exitAnimation: 'none', zIndex: 14,
          manualEdit: true, manualAdded: true, agentEdited: true,
          // Object art is filled by VectorForge/PulseCut host-side;
          // the agent owns the separate transparent layer + timing.
          diagram: !isType,
        };
        patchScene(a.scene, s => ({ ...s, elements: [...s.elements, el] }));
        log.push(`scene ${a.scene + 1}: added layer "${a.label}" @${el.delay}s`);
        break;
      }
      case 'remove-layer': {
        const gone = scene.elements.find(el => el.id === a.layer);
        patchScene(a.scene, s => ({ ...s,
          // Tombstone like a hand deletion: regeneration must not
          // resurrect a generated layer she told the agent to remove.
          manualDeleted: gone && !gone.manualAdded
            ? [...(s.manualDeleted ?? []), gone.manualOrigin ?? `${gone.type}|${gone.label}`]
            : s.manualDeleted,
          elements: s.elements.filter(el => el.id !== a.layer) }));
        log.push(`scene ${a.scene + 1}: removed layer ${a.layer}`);
        break;
      }
      case 'duplicate-layer': {
        // Copy is agent work she commanded: preserved across
        // regeneration like an agent-added layer, still
        // agent-revisable, rescue stamp cleared so the copy
        // stays in this scene (hand duplicate judgement).
        const src = scene.elements.find(el => el.id === a.layer);
        if (!src) break;
        const destIdx = a.toScene ?? a.scene;
        const dest = next[destIdx];
        if (!dest) break;
        const cross = destIdx !== a.scene;
        const copy: AgentElement = { ...src,
          id: `${dest.id}-agent-copy-${++agentSeq}`,
          x: a.x ?? src.x, y: a.y ?? src.y,
          zIndex: a.zIndex ?? src.zIndex + 1,
          // Cross-scene paste judgement: copy arrives visible
          // (a hidden source pasted elsewhere is a placement,
          // not a hiding), timing settled by validation, and
          // a layer link whose parent is not in the target
          // scene is dropped, never left dangling.
          ...(cross ? {
            hidden: false, delay: a.delay ?? src.delay,
            clipWindow: a.clipWindow,
            layerLink: src.layerLink &&
              dest.elements.some(e => e.id === src.layerLink!.parentId)
              ? src.layerLink : undefined,
          } : {}),
          manualEdit: true, manualAdded: true, agentEdited: true,
          manualFields: undefined, manualOrigin: undefined,
          manualRescuedFrom: undefined };
        patchScene(destIdx, s => ({ ...s, elements: [...s.elements, copy] }));
        log.push(cross
          ? `scene ${a.scene + 1}: copied ${a.layer} to scene ${destIdx + 1}`
          : `scene ${a.scene + 1}: duplicated ${a.layer}`);
        break;
      }
      case 'move-layer':
        patchLayer(a.scene, a.layer, el => markWhole({ ...el, x: a.x ?? el.x, y: a.y ?? el.y }));
        log.push(`scene ${a.scene + 1}: moved ${a.layer} to ${Math.round(a.x ?? 0)},${Math.round(a.y ?? 0)}`);
        break;
      case 'align-layer':
        // x/y carry the position validation settled (visual
        // edge on the margin, covering axis in its overscan),
        // like resize; marked whole like a hand align/move.
        patchLayer(a.scene, a.layer, el => markWhole({ ...el,
          x: a.x ?? el.x, y: a.y ?? el.y }));
        log.push(`scene ${a.scene + 1}: aligned ${a.layer} ${a.mode}`);
        break;
      case 'distribute-layers':
        // moves carry the equal-gap positions validation
        // settled; each layer marked whole like a hand move.
        for (const move of a.moves ?? [])
          patchLayer(a.scene, move.layer, el => markWhole({ ...el,
            x: move.x, y: move.y }));
        log.push(`scene ${a.scene + 1}: distributed ${(a.moves ?? []).length} layers ${a.axis} with equal gaps`);
        break;
      case 'restack-layer': {
        // order/zIndexes carry the paint order validation
        // settled; zIndex field-marked like the hand [/] move
        // so regeneration keeps the stacking without claiming
        // the whole layer. Crossed neighbours keep identity
        // unless an equal-z rank had to rewrite the group.
        const zById = new Map((a.zIndexes ?? []).map(z => [z.layer, z.zIndex]));
        patchScene(a.scene, s => {
          const byId = new Map(s.elements.map(e => [e.id, e]));
          const ordered = (a.order ?? s.elements.map(e => e.id))
            .map(id => byId.get(id)).filter(Boolean) as AgentElement[];
          const rest = s.elements.filter(e => !ordered.includes(e));
          return { ...s, elements: [...ordered, ...rest].map(e =>
            zById.has(e.id)
              ? markFields({ ...e, zIndex: zById.get(e.id)! }, ['zIndex'])
              : e) };
        });
        log.push(`scene ${a.scene + 1}: restacked ${a.layer} ${a.direction}` +
          `${a.relativeTo ? ` relative to ${a.relativeTo}` : ''}`);
        break;
      }
      case 'resize-layer':
        // x/y carry the centre-anchored position validation
        // settled; older cached actions without them keep the
        // layer where it stands.
        patchLayer(a.scene, a.layer, el => markWhole({ ...el,
          x: a.x ?? el.x, y: a.y ?? el.y,
          width: a.width ?? el.width, height: a.height ?? el.height }));
        log.push(`scene ${a.scene + 1}: resized ${a.layer}`);
        break;
      case 'set-transform':
        // x/y (and covering width/height) carry the position
        // validation settled, like resize; field-marked with
        // the angle/opacity so regeneration keeps the turn
        // without claiming the whole layer.
        patchLayer(a.scene, a.layer, el => markFields({ ...el,
          x: a.x ?? el.x, y: a.y ?? el.y,
          width: a.width ?? el.width, height: a.height ?? el.height,
          rotation: a.rotation ?? el.rotation,
          opacity: a.opacity ?? el.opacity }, [
          ...(a.rotation !== undefined
            ? ['rotation', 'x', 'y',
               ...(a.width !== undefined ? ['width'] : []),
               ...(a.height !== undefined ? ['height'] : [])] : []),
          ...(a.opacity !== undefined ? ['opacity'] : [])]));
        log.push(`scene ${a.scene + 1}: transform ${a.layer}` +
          `${a.rotation !== undefined ? ` rot${a.rotation}` : ''}` +
          `${a.opacity !== undefined ? ` op${Math.round(a.opacity * 100)}` : ''}`);
        break;
      case 'set-typography':
        if (a.layer) {
          patchLayer(a.scene, a.layer, el => {
            const next = { ...el,
              text: a.text ?? el.text, fontSize: a.fontSize ?? el.fontSize,
              color: a.color ?? el.color,
              // Null is her Original choice: clear the
              // override, never keep the standing family.
              fontFamily: a.fontFamily === undefined
                ? el.fontFamily : a.fontFamily ?? undefined,
              fontWeight: a.fontWeight === undefined
                ? el.fontWeight : a.fontWeight ?? undefined,
              textCase: a.textCase === undefined
                ? el.textCase : a.textCase ?? undefined,
              letterSpacing: a.letterSpacing === undefined
                ? el.letterSpacing : a.letterSpacing ?? undefined,
              lineHeight: a.lineHeight === undefined
                ? el.lineHeight : a.lineHeight ?? undefined };
            // New words are content (whole layer, like hand typing);
            // size/colour/font alone are field-level style choices.
            return a.text !== undefined && a.text !== el.text ? markWhole(next)
              : markFields(next, [
                  ...(a.fontSize !== undefined ? ['fontSize'] : []),
                  ...(a.color !== undefined ? ['color'] : []),
                  ...(a.fontFamily !== undefined ? ['fontFamily'] : []),
                  ...(a.fontWeight !== undefined ? ['fontWeight'] : []),
                  ...(a.textCase !== undefined ? ['textCase'] : []),
                  ...(a.letterSpacing !== undefined ? ['letterSpacing'] : []),
                  ...(a.lineHeight !== undefined ? ['lineHeight'] : [])]);
          });
          log.push(`scene ${a.scene + 1}: typography ${a.layer}${a.text ? ` = "${a.text}"` : ''}` +
            `${a.fontFamily !== undefined
              ? ` font${a.fontFamily ?? 'original'}` : ''}` +
            `${a.fontWeight !== undefined
              ? ` fw${a.fontWeight ?? 'original'}` : ''}` +
            `${a.textCase !== undefined
              ? ` case${a.textCase ?? 'original'}` : ''}` +
            `${a.letterSpacing !== undefined
              ? ` track${a.letterSpacing ?? 'original'}${a.letterSpacing !== null ? 'em' : ''}` : ''}` +
            `${a.lineHeight !== undefined
              ? ` lh${a.lineHeight ?? 'original'}` : ''}`);
        } else if (a.text) {
          patchScene(a.scene, s => ({ ...s, elements: [...s.elements, {
            id: `${scene.id}-agent-type-${++agentSeq}`, type: 'heading',
            label: 'Director headline', x: 10, y: 8, width: 80, height: 16,
            text: a.text, color: a.color ?? '#FFFFFF', fontSize: a.fontSize ?? 64,
            fontFamily: a.fontFamily ?? undefined,
            fontWeight: a.fontWeight ?? undefined,
            textCase: a.textCase ?? undefined,
            letterSpacing: a.letterSpacing ?? undefined,
            lineHeight: a.lineHeight ?? undefined,
            opacity: 1, animation: 'fade', delay: 0, exitAnimation: 'none', zIndex: 20,
            manualEdit: true, manualAdded: true, agentEdited: true,
          } as AgentElement] }));
          log.push(`scene ${a.scene + 1}: added headline "${a.text}"`);
        }
        break;
      case 'set-motion':
        patchLayer(a.scene, a.layer, el => markFields({ ...el,
          animation: a.entrance ?? el.animation,
          loopAnimation: a.loop ?? el.loopAnimation,
          exitAnimation: a.exit ?? el.exitAnimation,
          delay: a.delay ?? el.delay,
          animDuration: a.animDuration ?? el.animDuration,
          loopSpeed: a.loopSpeed ?? el.loopSpeed,
          exitDuration: a.exitDuration ?? el.exitDuration,
          easing: a.easing ?? el.easing }, [
          ...(a.entrance !== undefined ? ['animation'] : []),
          ...(a.loop !== undefined ? ['loopAnimation'] : []),
          ...(a.exit !== undefined ? ['exitAnimation'] : []),
          ...(a.delay !== undefined ? ['delay'] : []),
          ...(a.animDuration !== undefined ? ['animDuration'] : []),
          ...(a.loopSpeed !== undefined ? ['loopSpeed'] : []),
          ...(a.exitDuration !== undefined ? ['exitDuration'] : []),
          ...(a.easing !== undefined ? ['easing'] : [])]));
        log.push(`scene ${a.scene + 1}: motion ${a.layer} ${a.entrance ?? ''} ${a.loop ?? ''}`.trim());
        break;
      case 'set-layer-state':
        // Field-marked like her hand eye/lock toggle, so
        // regeneration keeps the state without freezing the
        // whole layer's art/position underneath it.
        patchLayer(a.scene, a.layer, el => markFields({ ...el,
          ...(a.hidden !== undefined ? { hidden: a.hidden } : {}),
          ...(a.locked !== undefined ? { locked: a.locked } : {}) }, [
          ...(a.hidden !== undefined ? ['hidden'] : []),
          ...(a.locked !== undefined ? ['locked'] : [])]));
        log.push(`scene ${a.scene + 1}: ${a.layer}` +
          `${a.hidden !== undefined ? (a.hidden ? ' hidden' : ' shown') : ''}` +
          `${a.locked !== undefined ? (a.locked ? ' locked' : ' unlocked') : ''}`);
        break;
      case 'copy-style': {
        // Only the dress fields validation settled, each
        // field-marked like her hand colour/font/badge
        // choices so regeneration keeps the copied style
        // without claiming the target's art/box/motion.
        // Null clears a channel the source does not wear.
        const fields = Object.keys(a.style ?? {});
        if (!fields.length) break;
        patchLayer(a.scene, a.toLayer, el => markFields({
          ...el,
          ...Object.fromEntries(fields.map(f =>
            [f, a.style![f] ?? undefined])),
        }, fields));
        log.push(`scene ${a.scene + 1}: copied style ${a.layer} -> ${a.toLayer}`);
        break;
      }
      case 'rename-layer': {
        // Label field-marked so regeneration reapplies her
        // name onto the regenerated layer; markFields runs on
        // the OLD label first so manualOrigin keeps the
        // generated identity the donor matching looks for —
        // marking after the rename would key the donor to a
        // name generation never produces and the name (and
        // the layer's other field choices) would be lost.
        const before = scene.elements.find(el => el.id === a.layer);
        patchLayer(a.scene, a.layer, el =>
          ({ ...markFields(el, ['label']), label: a.label }));
        log.push(`scene ${a.scene + 1}: renamed "${before?.label ?? a.layer}" to "${a.label}"`);
        break;
      }
      case 'set-color': {
        // Field-marked like her hand colour control for
        // that channel, so regeneration keeps the colour
        // without claiming the whole layer underneath it.
        const field = a.target === 'surface' ? 'bgColor'
          : a.target === 'secondary' ? 'secondaryColor' : 'color';
        patchLayer(a.scene, a.layer, el => markFields(
          { ...el, [field]: a.color }, [field]));
        log.push(`scene ${a.scene + 1}: ${a.target ?? 'accent'} colour ${a.layer} ${a.color}`);
        break;
      }
      case 'flip-layer': {
        // Field-marked like her hand Inspector flip, so
        // regeneration keeps the mirror without claiming
        // the whole layer underneath it.
        const fields = a.axis === 'both' ? ['flipX', 'flipY']
          : a.axis === 'horizontal' ? ['flipX'] : ['flipY'];
        patchLayer(a.scene, a.layer, el => markFields({ ...el,
          ...(fields.includes('flipX')
            ? { flipX: a.flipped ?? !el.flipX } : {}),
          ...(fields.includes('flipY')
            ? { flipY: a.flipped ?? !el.flipY } : {}) }, fields));
        log.push(`scene ${a.scene + 1}: flip ${a.layer} ${a.axis}` +
          `${a.flipped !== undefined ? (a.flipped ? ' on' : ' off') : ''}`);
        break;
      }
      case 'set-clip-window': {
        // Field-marked like her hand in/out timing, so
        // regeneration keeps the window without claiming
        // the whole layer. Validation settled both edges
        // (null = scene bound); a full-scene window stores
        // no clipWindow at all, her Restore judgement, but
        // the field mark still rides so regeneration does
        // not re-trim a layer she told the agent to restore.
        const start = a.start ?? 0;
        const end = a.end ?? scene.duration;
        patchLayer(a.scene, a.layer, el => markFields({ ...el,
          clipWindow: start <= 0 && end >= scene.duration
            ? undefined : { start, end } }, ['clipWindow']));
        log.push(`scene ${a.scene + 1}: clip ${a.layer} ` +
          (start <= 0 && end >= scene.duration
            ? 'full scene' : `${start}-${end}s`));
        break;
      }
      case 'stagger-layers': {
        // Patches validation settled; each changed field
        // field-marked like her hand stagger timing
        // (clip window + in/out animation), so regeneration
        // keeps the layer-by-layer timing without claiming
        // the layers' art/box underneath it.
        for (const patch of a.patches ?? [])
          patchLayer(a.scene, patch.layer, el => markFields({ ...el,
            clipWindow: patch.clipWindow,
            animation: patch.animation,
            exitAnimation: patch.exitAnimation }, [
            ...((el.clipWindow?.start ?? 0) !== patch.clipWindow.start ||
                (el.clipWindow?.end ?? scene.duration) !== patch.clipWindow.end
              ? ['clipWindow'] : []),
            ...(patch.animation !== el.animation ? ['animation'] : []),
            ...(patch.exitAnimation !== (el.exitAnimation ?? 'none')
              ? ['exitAnimation'] : [])]));
        log.push(`scene ${a.scene + 1}: staggered ${(a.patches ?? []).length} layers in/out layer by layer`);
        break;
      }
      case 'set-sfx':
        patchLayer(a.scene, a.layer, el => markFields({ ...el, soundFx: a.preset === null ? undefined : {
          enabled: true, preset: a.preset, trigger: 'on-enter', physicsCoupling: true,
          volume: a.volume ?? 0.7, pitchShift: 0, brightness: 0.7,
          spatialPan: 'auto' as const, delayOffsetMs: 0 } }, ['soundFx']));
        log.push(`scene ${a.scene + 1}: sfx ${a.layer} = ${a.preset ?? 'off'}`);
        break;
      case 'set-background':
        patchScene(a.scene, s => markSceneFields({ ...s,
          backgroundColor: a.color ?? s.backgroundColor,
          backgroundGradient: a.gradient ?? s.backgroundGradient,
          backgroundType: a.gradient ? 'gradient' : s.backgroundType }, [
          ...(a.color !== undefined ? ['backgroundColor'] : []),
          ...(a.gradient ? ['backgroundGradient', 'backgroundType'] : [])]));
        log.push(`scene ${a.scene + 1}: background ${a.color ?? 'gradient'}`);
        break;
      case 'set-transition':
        // Only the half she named is field-marked: a
        // duration-only retime preserves the transition
        // source (marking it manual would make a generated
        // kind look like her applied bridge and block a
        // later kind change), and a kind-only change keeps
        // the standing duration, her gallery judgement.
        patchScene(a.scene, s => markSceneFields(
          { ...s,
            transition: a.transition ?? s.transition,
            transitionDuration: a.duration ?? s.transitionDuration,
            transitionSource: a.transition !== undefined
              ? 'manual' : s.transitionSource }, [
            ...(a.transition !== undefined ? ['transition'] : []),
            ...(a.duration !== undefined ? ['transitionDuration'] : [])]));
        log.push(`scene ${a.scene + 1}: transition ` +
          `${a.transition ?? scene.transition}` +
          `${a.duration !== undefined ? ` ${a.duration}s` : ''}`);
        break;
      case 'set-duration':
        patchScene(a.scene, s => markSceneFields({ ...s, duration: a.duration }, ['duration']));
        log.push(`scene ${a.scene + 1}: duration ${a.duration}s`);
        break;
      case 'set-scene-title':
        // Field-marked like her hand Scene Title edit, so
        // regeneration keeps the name without claiming the
        // scene underneath it; agentFields keeps it
        // revisable by a later command.
        patchScene(a.scene, s => markSceneFields({ ...s, title: a.title }, ['title']));
        log.push(`scene ${a.scene + 1}: title "${a.title}"`);
        break;
      case 'rebuild-scene': {
        if (opts.rebuildScene) {
          const manual = scene.elements.filter(el =>
            isManualLayer(el) || (el.manualAdded && el.agentEdited));
          const rebuilt = opts.rebuildScene(scene, a.scene);
          // Manual layers survive any rebuild, whatever the host returns.
          const kept = manual.filter(m => !rebuilt.elements.some(el => el.id === m.id));
          patchScene(a.scene, () => ({ ...rebuilt, elements: [...rebuilt.elements, ...kept] }));
          log.push(`scene ${a.scene + 1}: rebuilt (${kept.length} manual layer(s) preserved)`);
        } else {
          // Host runs PulseCut itself and reports the outcome;
          // no log line here or the summary would claim a
          // rebuild before it has actually happened.
          rebuildRequests.push({ scene: a.scene, reason: a.reason });
        }
        break;
      }
    }
  }
  return { scenes: next, log, bgm, captions, rebuildRequests };
}

// ------------------------------------------------------------------
// Check: validator over the result. Issues are machine-readable so
// the repair loop (and tests) can act on them.
// ------------------------------------------------------------------

export interface AgentIssue { scene: number; layer?: string; code: string; message: string }

export function checkScenes(scenes: AgentScene[], before?: AgentScene[], aspect?: number): AgentIssue[] {
  const issues: AgentIssue[] = [];
  scenes.forEach((scene, i) => {
    // A scene with no title (or a caption-length one)
    // reads blank/runaway in the timeline and cannot be
    // named in a command; name it so the repair loop can
    // set-scene-title it. Her hand title is hers.
    if (!herSceneField(scene, 'title') &&
        (typeof scene.title !== 'string' || !scene.title.trim() ||
         scene.title.trim().length > 80))
      issues.push({ scene: i, code: 'scene-title',
        message: `scene ${i} has ${typeof scene.title === 'string' && scene.title.trim() ? 'an over-long' : 'no'} title — set-scene-title it to a short timeline name` });
    if (!TRANSITIONS.includes(scene.transition))
      issues.push({ scene: i, code: 'banned-transition',
        message: `scene ${i} transition "${scene.transition}" is not cut/slide/dip-black` });
    // A bridge duration outside the renderer range (or a
    // cut still carrying one) plays clamped/ignored by
    // accident; name it so the repair loop can retime it.
    // Her applied bridge is hers — never summoned against.
    const bridgeRaw = scene.transitionDuration;
    const bridgeBroken = bridgeRaw !== undefined &&
      (!Number.isFinite(bridgeRaw) ||
       (scene.transition === 'cut' ? bridgeRaw !== 0
         : bridgeRaw < TRANSITION_DURATION_MIN ||
           bridgeRaw > TRANSITION_DURATION_MAX));
    if (bridgeBroken && !herSceneField(scene, 'transitionDuration') &&
        !(scene.transitionSource === 'manual' &&
          !scene.agentFields?.includes('transition') &&
          !scene.agentFields?.includes('transitionDuration')))
      issues.push({ scene: i, code: 'transition-duration',
        message: `scene ${i} transition duration ${bridgeRaw}s is broken — ` +
          `set-transition duration ${TRANSITION_DURATION_MIN}-${TRANSITION_DURATION_MAX}s` +
          `${scene.transition === 'cut' ? ' (0 for a cut)' : ''}` });
    const objects = scene.elements.filter(isObjectLayer);
    // Objects she (or the agent on her command) deliberately
    // hid are a choice, field-marked like her eye toggle —
    // not the bare typography scene this issue names. An
    // unmarked hidden object is generation hiding its own
    // composition and still counts.
    const hiddenObjects = scene.elements.filter(e =>
      e.hidden && !isBackgroundLayer(e) && !isTypographyLayer(e) &&
      !isSettingLayer(e));
    const chosenHidden = hiddenObjects.length > 0 &&
      hiddenObjects.every(e => e.manualFields?.includes('hidden'));
    if (!objects.length && !chosenHidden &&
        scene.caption.trim().split(/\s+/).length >= 4)
      issues.push({ scene: i, code: 'no-object-layer',
        message: `scene ${i} has background/typography only — objects must be separate layers` });
    if (isFadedBackground(scene))
      issues.push({ scene: i, code: 'faded-background',
        message: `scene ${i} background is faded near-white — designed colour matched to the line, background still` });
    for (const el of objects.filter(isStaticObject))
      issues.push({ scene: i, layer: el.id, code: 'static-object',
        message: `scene ${i} "${el.label}" has no living motion — varied entrance + loop on the object, background still` });
    for (const el of scene.elements) {
      // A layer with no name cannot be commanded, selected
      // by name or matched across regeneration; name it so
      // the repair loop can rename-layer it. Hers is hers.
      if (!isManualLayer(el) &&
          (typeof el.label !== 'string' || !el.label.trim()))
        issues.push({ scene: i, layer: el.id, code: 'layer-label',
          message: `scene ${i} layer ${el.id} has no name — rename-layer it to what it shows` });
      // Corrupted state (hidden/locked stored as a string
      // before validation existed) reads truthy/falsy by
      // accident; name it so the repair loop can set-layer-
      // state it. Her manual layer is hers, never summoned.
      if (!isManualLayer(el) &&
          [el.hidden, el.locked].some(v =>
            v !== undefined && typeof v !== 'boolean'))
        issues.push({ scene: i, layer: el.id, code: 'layer-state',
          message: `scene ${i} "${el.label}" has broken hidden/locked state ` +
            `(hidden=${el.hidden} locked=${el.locked}) — set-layer-state ` +
            `hidden/locked true or false` });
      // A colour that is not #rrggbb (stored before
      // validation, or a named colour the swatches never
      // write) renders by accident; name it so the repair
      // loop can set-color it. Background accent is not
      // judged (set-background owns its colour), hers is
      // hers.
      if (!isManualLayer(el) && !isBackgroundLayer(el) &&
          !HEX.test(el.color ?? ''))
        issues.push({ scene: i, layer: el.id, code: 'layer-color',
          message: `scene ${i} "${el.label}" has broken colour ` +
            `"${el.color}" — set-color it to a #rrggbb colour` });
      // Same for the other two channels when they stand on
      // the layer: a broken fill/secondary renders by
      // accident and the repair loop could not even name
      // the channel before. Absent channels are not faults
      // (most layers have no fill), hers/background exempt.
      for (const [channel, value] of [
          ['surface', el.bgColor],
          ['secondary', el.secondaryColor]] as const)
        if (!isManualLayer(el) && !isBackgroundLayer(el) &&
            value !== undefined && !HEX.test(value))
          issues.push({ scene: i, layer: el.id, code: 'layer-color',
            message: `scene ${i} "${el.label}" has broken ${channel} colour ` +
              `"${value}" — set-color target ${channel} to a #rrggbb colour` });
      // Corrupted flip (stored as a string before
      // validation existed) mirrors by accident; name it
      // so the repair loop can flip-layer it back. The
      // background is not summoned (agent never flips it;
      // her Inspector toggle repairs it by hand), hers is
      // hers.
      if (!isManualLayer(el) && !isBackgroundLayer(el) &&
          [el.flipX, el.flipY].some(v =>
            v !== undefined && typeof v !== 'boolean'))
        issues.push({ scene: i, layer: el.id, code: 'layer-flip',
          message: `scene ${i} "${el.label}" has broken flip state ` +
            `(flipX=${el.flipX} flipY=${el.flipY}) — flip-layer ` +
            `axis both flipped false` });
      // A broken clip window (NaN, reversed, outside the
      // scene) hides the layer by accident, and a trimmed
      // background/setting window leaves the frame bare
      // before the cut; name both so the repair loop can
      // set-clip-window them (restore to full for the
      // background). A window she field-marked by hand is
      // her choice; hers/locked are never summoned.
      if (!isManualLayer(el) && !el.locked && el.clipWindow &&
          !el.manualFields?.includes('clipWindow')) {
        const w = el.clipWindow;
        const broken = !(Number.isFinite(w.start) &&
          Number.isFinite(w.end) && w.start >= 0 &&
          w.end <= scene.duration && w.end > w.start);
        // Only the background proper is summoned: a setting
        // plane may be windowed by generation as composition,
        // but the backdrop leaving early bares the frame.
        const trimmedGround = isBackgroundLayer(el) &&
          (w.start > 0 || w.end < scene.duration);
        if (broken || trimmedGround)
          issues.push({ scene: i, layer: el.id, code: 'layer-clip',
            message: `scene ${i} "${el.label}" has ` +
              (broken ? `broken clip window (${w.start}-${w.end}s in a ` +
                  `${scene.duration}s scene)`
                : `clip window ${w.start}-${w.end}s trimming the ` +
                  `background that must hold the full scene`) +
              ` — set-clip-window start/end inside the scene` +
              (trimmedGround ? ', null/null to restore full scene' : '') });
      }
      // A hidden background bares the frame. Hers by hand
      // (field-marked) is her choice; unmarked is a fault the
      // agent can repair by showing it.
      if (el.hidden && isBackgroundLayer(el) &&
          !el.manualFields?.includes('hidden'))
        issues.push({ scene: i, layer: el.id, code: 'background-hidden',
          message: `scene ${i} background "${el.label}" is hidden — ` +
            `the frame is bare; show it (set-layer-state hidden false)` });
      if (el.hidden) continue;
      if (isBackgroundLayer(el)) {
        const moving = (el.loopAnimation && el.loopAnimation !== 'none') ||
          !['none', 'fade'].includes(el.animation) ||
          (el.exitAnimation && !['none', 'fade-out'].includes(el.exitAnimation)) ||
          el.motionTracks !== undefined || el.depthMotion !== undefined;
        if (moving) issues.push({ scene: i, layer: el.id, code: 'background-moves',
          message: `scene ${i} background "${el.label}" has motion — background stays still` });
        continue;
      }
      // Corrupted transform (NaN rotation, opacity outside
      // 0-1 stored before validation existed) renders as
      // something else entirely; name it so the repair loop
      // can set-transform it. Manual/locked layers are hers.
      if (!isManualLayer(el) && !el.locked &&
          ((el.rotation !== undefined && !Number.isFinite(el.rotation)) ||
           !(Number.isFinite(el.opacity) && el.opacity >= 0 && el.opacity <= 1)))
        issues.push({ scene: i, layer: el.id, code: 'transform',
          message: `scene ${i} "${el.label}" has broken transform ` +
            `(rot${el.rotation} op${el.opacity}) — set-transform rotation ` +
            `-180..180, opacity 0-1` });
      if (!isTypographyLayer(el) && Number.isFinite(el.rotation ?? 0)) {
        const p = boxProblem(el.x, el.y, el.width, el.height, el.rotation ?? 0, aspect);
        if (p) issues.push({ scene: i, layer: el.id, code: 'object-box',
          message: `scene ${i} "${el.label}": ${p}` });
      } else if (isTypographyLayer(el) && el.text) {
        const p = typographyProblem(scene, el.text, false);
        if (p) issues.push({ scene: i, layer: el.id, code: 'typography',
          message: `scene ${i} "${el.label}": ${p}` });
      }
      const delay = el.delay ?? 0;
      if (!Number.isFinite(delay) || delay < 0 ||
          delay + (el.animDuration ?? 0.55) > scene.duration + 0.001)
        issues.push({ scene: i, layer: el.id, code: 'delay-outside-scene',
          message: `scene ${i} "${el.label}" lands at ${delay}s, outside its ${scene.duration}s scene` });
      // Corrupted timing (negative/NaN stored before validation
      // existed) plays as something else entirely; name it so
      // the repair loop can retime it. Manual/locked layers are
      // hers — the agent cannot touch them, so never summon it.
      // Corrupted zIndex paints in an order nobody chose;
      // name it so the repair loop can restack it. Manual/
      // locked layers are hers, never summoned against.
      if (!isManualLayer(el) && !el.locked && !Number.isFinite(el.zIndex))
        issues.push({ scene: i, layer: el.id, code: 'layer-order',
          message: `scene ${i} "${el.label}" has broken zIndex (${el.zIndex}) — ` +
            `restack-layer up/down/front/back to set its paint order` });
      // A stored easing that is not one of her preset
      // curves (landed before validation existed) shapes
      // the entrance by accident; name it so the repair
      // loop can set-motion a real curve. Hers/locked are
      // never summoned.
      if (!isManualLayer(el) && !el.locked &&
          el.easing !== undefined && !EASINGS.includes(el.easing))
        issues.push({ scene: i, layer: el.id, code: 'motion-easing',
          message: `scene ${i} "${el.label}" has broken easing ` +
            `"${el.easing}" — set-motion easing ${EASINGS.join('/')}` });
      // A stored font family that is not one of her
      // Inspector families or a saved custom font (landed
      // before validation existed) renders by fallback;
      // name it so the repair loop can set-typography a
      // real family or null for original. Hers/locked are
      // never summoned.
      if (!isManualLayer(el) && !el.locked && isTypographyLayer(el) &&
          el.fontFamily !== undefined &&
          !FONT_FAMILIES.includes(el.fontFamily) &&
          !isStandingCustomFont(el.fontFamily))
        issues.push({ scene: i, layer: el.id, code: 'layer-font',
          message: `scene ${i} "${el.label}" has broken font family ` +
            `"${el.fontFamily}" — set-typography fontFamily ` +
            `${FONT_FAMILIES.join('/')} or null for original` });
      // A stored weight outside her Inspector range renders
      // by browser synthesis accident; name it so repair can
      // set-typography a real weight or null for original.
      if (!isManualLayer(el) && !el.locked && isTypographyLayer(el) &&
          el.fontWeight !== undefined &&
          !FONT_WEIGHTS.includes(el.fontWeight))
        issues.push({ scene: i, layer: el.id, code: 'layer-font-weight',
          message: `scene ${i} "${el.label}" has broken font weight ` +
            `"${el.fontWeight}" — set-typography fontWeight 300-900 or null for original` });
      // A stored case outside her Inspector choices paints
      // as written by accident; name it so repair can
      // set-typography a real case or null for original.
      if (!isManualLayer(el) && !el.locked && isTypographyLayer(el) &&
          el.textCase !== undefined &&
          !TEXT_CASES.includes(el.textCase))
        issues.push({ scene: i, layer: el.id, code: 'layer-text-case',
          message: `scene ${i} "${el.label}" has broken text case ` +
            `"${el.textCase}" — set-typography textCase uppercase/lowercase/title or null for original` });
      // Stored tracking outside her Inspector range paints
      // by accident; name it so repair can set-typography
      // a real em value or null for original spacing.
      if (!isManualLayer(el) && !el.locked && isTypographyLayer(el) &&
          el.letterSpacing !== undefined &&
          !validLetterSpacing(el.letterSpacing))
        issues.push({ scene: i, layer: el.id, code: 'layer-letter-spacing',
          message: `scene ${i} "${el.label}" has broken letter spacing ` +
            `"${el.letterSpacing}" — set-typography letterSpacing ` +
            `${LETTER_SPACING_MIN}-${LETTER_SPACING_MAX}em or null for original` });
      // Stored leading outside her Inspector range paints
      // by accident; name it so repair can set-typography
      // a real value or null for original line height.
      if (!isManualLayer(el) && !el.locked && isTypographyLayer(el) &&
          el.lineHeight !== undefined &&
          !validLineHeight(el.lineHeight))
        issues.push({ scene: i, layer: el.id, code: 'layer-line-height',
          message: `scene ${i} "${el.label}" has broken line height ` +
            `"${el.lineHeight}" — set-typography lineHeight ` +
            `${LINE_HEIGHT_MIN}-${LINE_HEIGHT_MAX} or null for original` });
      if (!isManualLayer(el) && !el.locked &&
          [el.animDuration, el.loopSpeed, el.exitDuration]
            .some(v => v !== undefined && !(Number.isFinite(v) && v > 0)))
        issues.push({ scene: i, layer: el.id, code: 'motion-timing',
          message: `scene ${i} "${el.label}" has broken motion timing ` +
            `(in${el.animDuration} ls${el.loopSpeed} out${el.exitDuration}) — ` +
            `retime with animDuration ${ANIM_DURATION_MIN}-${ANIM_DURATION_MAX}s, ` +
            `loopSpeed ${LOOP_SPEED_MIN}-${LOOP_SPEED_MAX}x, exitDuration from ${EXIT_DURATION_MIN}s` });
    }
    if (before?.[i]) {
      for (const m of before[i].elements.filter(isManualLayer)) {
        const now = scene.elements.find(el => el.id === m.id);
        if (!now) issues.push({ scene: i, layer: m.id, code: 'manual-lost',
          message: `scene ${i} manual layer "${m.label}" disappeared` });
        else if (JSON.stringify(now) !== JSON.stringify(m))
          issues.push({ scene: i, layer: m.id, code: 'manual-changed',
            message: `scene ${i} manual layer "${m.label}" was modified` });
      }
    }
  });
  for (const r of repeatedObjects(scenes))
    issues.push({ scene: r.scenes[1], code: 'repeated-object',
      message: `"${r.name}" is the object in ${r.scenes.length} scenes (${r.scenes.map(i => i + 1).join(', ')}) — each line gets its own composed objects, rebuild the repeats` });
  return issues;
}

// ------------------------------------------------------------------
// Version / undo: snapshot stack. Scenes are immutable, so a
// snapshot is just a reference; capped for 8GB (default 20 steps).
// ------------------------------------------------------------------

export class AgentHistory {
  private undoStack: AgentScene[][] = [];
  private redoStack: AgentScene[][] = [];
  constructor(private cap = 20) {}
  /** Call BEFORE applying an agent edit. */
  push(scenes: AgentScene[]): void {
    this.undoStack.push(scenes);
    if (this.undoStack.length > this.cap) this.undoStack.shift();
    this.redoStack = [];
  }
  undo(current: AgentScene[]): AgentScene[] | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(current);
    return prev;
  }
  redo(current: AgentScene[]): AgentScene[] | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(current);
    return next;
  }
  get depth(): number { return this.undoStack.length; }
}

// ------------------------------------------------------------------
// Decision cache: reuse expensive inference only for the same editable
// state, command and context. A caption hash alone is not a project or
// layer identity. Every cached action must still pass validation.
// ------------------------------------------------------------------

export const captionHash = (text: string): string => {
  let h = 0x811c9dc5;
  const t = text.toLowerCase().replace(/\s+/g, ' ').trim();
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
};

export class AgentDecisionCache {
  private map = new Map<string, AgentAction[]>();
  constructor(private cap = 200) {}
  key(captions: string[], command: string): string {
    return `${captionHash(captions.join('|'))}:${captionHash(command)}`;
  }
  /** Snapshot the actual decision context. Hash per scene to avoid keeping
   * full artwork/media payloads in the bounded cache. If a scene cannot be
   * serialized safely, bypass caching rather than risk a stale decision. */
  contextKey(scenes: AgentScene[], command: string, context: {
    currentScene?: number; aspect?: number; showCaptions?: boolean; selectedLayerId?: string | null;
  }): string | undefined {
    try {
      let first = 0x811c9dc5, second = 0x9e3779b9, length = 0;
      const fold = (value: unknown) => {
        const text = JSON.stringify(value);
        if (text === undefined) throw new Error('unserializable cache context');
        // Include lengths and delimiters so distinct scene sequences do
        // not concatenate to the same fingerprint. No case normalization.
        const framed = `${text.length}:${text};`;
        length += framed.length;
        for (let i = 0; i < framed.length; i++) {
          const code = framed.charCodeAt(i);
          first = Math.imul(first ^ code, 0x01000193);
          second = Math.imul(second ^ code, 0x85ebca6b);
        }
      };
      fold(command);
      fold([context.currentScene, context.aspect, context.showCaptions, context.selectedLayerId]);
      for (const scene of scenes) fold(scene);
      return `v2:${length}:${(first >>> 0).toString(36)}:${(second >>> 0).toString(36)}`;
    } catch {
      return undefined;
    }
  }
  get(k: string): AgentAction[] | undefined { return this.map.get(k); }
  set(k: string, actions: AgentAction[]): void {
    if (this.map.size >= this.cap) this.map.delete(this.map.keys().next().value as string);
    this.map.set(k, actions);
  }
  get size(): number { return this.map.size; }
}

// ------------------------------------------------------------------
// Model: injected function (tests use a fake; production uses the
// Ollama caller below). Returns raw text or parsed JSON.
// ------------------------------------------------------------------

export type AgentModel = (prompt: string, ctx: { signal?: AbortSignal }) =>
  Promise<string | unknown>;

export const AGENT_SYSTEM_PROMPT =
  'You are the editing agent inside Kinocraft. Reply with JSON only: {"actions":[...]}. ' +
  'Action kinds: add-layer{scene,label,type?,x,y,width,height,delay}, remove-layer{scene,layer}, ' +
  'move-layer{scene,layer,x,y}, duplicate-layer{scene,layer,toScene?}, ' +
  'copy-style{scene,layer,toLayer}, ' +
  'align-layer{scene,layer,mode}, ' +
  'distribute-layers{scene,axis,layers?}, ' +
  'restack-layer{scene,layer,direction,relativeTo?}, ' +
  'resize-layer{scene,layer,width,height}, ' +
  'set-transform{scene,layer,rotation,opacity}, ' +
  'set-typography{scene,layer?,text,fontSize,fontFamily?,fontWeight?,textCase?,letterSpacing?,lineHeight?}, ' +
  'set-motion{scene,layer,entrance,loop,exit,delay,animDuration,loopSpeed,exitDuration,easing}, ' +
  'set-layer-state{scene,layer,hidden,locked}, ' +
  'rename-layer{scene,layer,label}, set-color{scene,layer,color,target?}, ' +
  'flip-layer{scene,layer,axis,flipped?}, ' +
  'set-clip-window{scene,layer,start,end}, ' +
  'set-sfx{scene,layer,preset}, set-background{scene,color}, ' +
  'set-transition{scene,transition?,duration?}, ' +
  'set-duration{scene,duration}, set-scene-title{scene,title}, ' +
  'set-bgm{mood,volume,enabled}, ' +
  'set-captions{enabled}, stagger-layers{scene}, rebuild-scene{scene}. ' +
  'Rules: background (BG) never moves and is never removed; MANUAL layers are never touched; ' +
  'objects are separate layers with margin (box inside 2..98, max 92 wide/high), never full-screen; ' +
  'a layer marked rot/vis is rotated — vis is the box on stage, resize grows about its centre; ' +
  'align-layer mode left/center-h/right/top/center-v/bottom/center (join one ' +
  'horizontal + one vertical with + for a corner) lands the visual edge on the ' +
  '6/94 margin — use it for edges/centre, not move-layer arithmetic; ' +
  'distribute-layers axis horizontal/vertical equalises the gaps between ' +
  'the visual boxes of 3+ object layers with the outer edges held — only ' +
  'when even spacing is asked, never for background/typography/setting; ' +
  'restack-layer direction up/down crosses one neighbour in paint order ' +
  '(z<value> in the summary, higher paints on top), front/back crosses ' +
  'everything on that side, relativeTo lands just in front of (front) or ' +
  'behind (back) that layer — locked/MANUAL layers are never crossed and ' +
  'back stops above the background; ' +
  'set-transform rotation is degrees about the centre (wraps -180..180), opacity 0-1 ' +
  '(op<percent> in the summary when faded); ' +
  'duplicate-layer copies a layer visibly offset on top (never background/MANUAL/locked), ' +
  'only when a copy is asked; toScene copies it into that scene at the same spot, ' +
  'on top there, timing pulled inside that scene; ' +
  'copy-style copies only the standing dress (col/surf/sec colours, opacity, ' +
  'badge<style>, typography font/fw/case/track/lh/fs) from layer onto toLayer — never artwork, ' +
  'words, box, timing or motion, never a duplicate — only when a style ' +
  'copy/apply is asked; the source may be MANUAL (read only), the target never; ' +
  'set-layer-state hidden/locked true/false is the eye/lock toggle ' +
  '(HIDDEN/LOCKED in the summary) — only when asked, never hide the background; ' +
  'rename-layer gives an object layer a new distinct name — only when asked, ' +
  'never background/typography (their names carry the role), never a name ' +
  'another layer in the scene already has; ' +
  'set-color is a layer colour #rrggbb: target accent (default, col#rrggbb ' +
  'in the summary), surface for its fill (surf#rrggbb, only when shown), ' +
  'secondary for a graphic second colour (sec#rrggbb) — only when that ' +
  'recolour/channel is asked, never the background (set-background); ' +
  'flip-layer axis horizontal/vertical/both mirrors a layer about its centre ' +
  '(flipX/flipY in the summary when set; omit flipped to toggle, set it to ' +
  'force on/off) — only when a flip/mirror is asked, never the background; ' +
  'set-clip-window start/end are the layer visibility window in seconds inside ' +
  'the scene (clip<start>-<end>s in the summary when trimmed; omit an edge to ' +
  'keep it, null clears it to the scene bound, null/null restores the full ' +
  'scene) — only when a trim/show-until is asked, background/setting may only ' +
  'be restored to full, never trimmed; ' +
  'typography 1-3 needed words only, never the whole caption; fs is its current fontSize ' +
  '(8-240px, set fontSize to scale the letters, resize only moves the box); ' +
  'fontFamily display/sans/mono/serif, or null for the original layer font ' +
  '(font<family> in the summary when an override stands, fontcustom is her ' +
  'saved custom font) — only when a font family is asked, never invent a custom id; ' +
  'fontWeight 300-900 (light/normal/medium/semibold/bold/extra bold/black), or ' +
  'null for original weight (fw<weight> in the summary when an override stands; ' +
  'no fw means heading bold 700 / body normal 400) — only when a weight is asked; ' +
  'textCase uppercase/lowercase/title, or null for original case ' +
  '(case<value> in the summary when an override stands; case is dress, ' +
  'the stored words never change) — only when a case is asked; ' +
  'letterSpacing is tracking in em -0.05-0.30 (tight/normal/wide), or null ' +
  'for original spacing (track<em>em in the summary when an override stands; ' +
  'no track means heading tight -0.025em / body normal 0) — only when ' +
  'letter spacing/tracking is asked; ' +
  'lineHeight is leading 0.9-2.0 (tight/normal/loose), or null ' +
  'for original line height (lh<value> in the summary when an override ' +
  'stands; no lh means heading 1.15 / body 1.4) — only when ' +
  'line height/leading is asked; ' +
  'transitions cut/slide/dip-black only; set-transition duration is the bridge ' +
  'tempo in seconds (0.2-1.5, shown after the transition in the summary, a cut ' +
  'has none) — only when bridge tempo is asked, never the scene duration; ' +
  'delay in set-motion is the layer start time in seconds inside the scene ' +
  '(summary @<delay>s) and delay+animDuration must finish before the cut; ' +
  'delays land on the spoken word inside the scene; every object has varied living motion ' +
  '(entrance + loop, never the same pair every scene); summary motion shows ' +
  'entrance/loop/exit in<animDuration>s ls<loopSpeed>x out<exitDuration>s — tempo varies ' +
  'by line (animDuration 0.18-2.5s, loopSpeed 0.25-2.5x, exitDuration 0.2s to 40% of scene), ' +
  'easing is the entrance curve ease-out/ease-in/ease-in-out/elastic/bounce/spring/linear ' +
  '(ez<curve> in the summary when not ease-out) — curve only, it never retimes tempo; ' +
  'never one clock every scene; never one object repeating scene after ' +
  'scene; background is a designed colour matched to the line, never faded near-white. ' +
  'stagger-layers comes/goes layer by layer (back-to-front in, front-to-back ' +
  'out, clip<start>-<end>s windows) — only when a stagger/one-by-one is asked, ' +
  'never MANUAL/locked/hidden/background/setting; ' +
  'set-captions enabled true/false is the project caption pill — only when ' +
  'captions/subtitles on/off is asked, never a layer hide/show; ' +
  'set-scene-title is the timeline scene name (title"..." in the summary, ' +
  '80 chars max) — only when a scene rename/title is asked, never the ' +
  'headline words or the caption; ' +
  'Fewest actions that satisfy the request.';

export function agentPrompt(scenes: AgentScene[], request: string,
                            issues?: AgentIssue[], only?: number[], aspect?: number,
                            showCaptions?: boolean): string {
  return `${AGENT_SYSTEM_PROMPT}\n\nScenes:\n${summaryText(scenes, only, aspect)}` +
    (showCaptions !== undefined ? `\nCaptions: ${showCaptions ? 'on' : 'off'}` : '') +
    `\n\nRequest: ${request}` +
    (issues?.length
      ? `\n\nFix ONLY these problems with new actions:\n${issues.map(i => `- ${i.message}`).join('\n')}`
      : '');
}

/** Real local caller: Ollama Qwen3 4B, light by design — small
 * context (4096), capped prediction, think off, keep_alive 0 so
 * the model unloads after planning and returns RAM to the editor
 * on her 8GB machine. Timeout + caller abort both honoured.
 * Model preference mirrors qwenModel.ts QWEN_MODEL_PREFERENCE. */
export const AGENT_MODEL_PREFERENCE = ['qwen3:4b', 'qwen3:4b-instruct', 'qwen3:4b-instruct-2507'];
const OLLAMA = 'http://localhost:11434';
const LOOPBACK = { targetAddressSpace: 'loopback' } as unknown as RequestInit;

export function createOllamaAgentModel(opts: {
  fetchFn?: typeof fetch; model?: string; endpoint?: string;
  timeoutMs?: number; numCtx?: number;
} = {}): AgentModel {
  const fetchFn = opts.fetchFn ?? fetch;
  const endpoint = opts.endpoint ?? OLLAMA;
  let resolved = opts.model ?? null;
  return async (prompt, { signal } = {}) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(new Error('agent model timeout')),
      opts.timeoutMs ?? 120_000);
    const onAbort = () => ctl.abort(signal?.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      if (!resolved) {
        const tags = await fetchFn(`${endpoint}/api/tags`,
          { credentials: 'omit', ...LOOPBACK, signal: ctl.signal });
        const names: string[] = ((await tags.json())?.models ?? []).map((m: any) => m.name);
        resolved = AGENT_MODEL_PREFERENCE.find(p => names.includes(p)) ??
          names.find(n => n.startsWith('qwen3:4b')) ?? null;
        if (!resolved) throw new Error('Qwen3 4B not installed in Ollama (ollama pull qwen3:4b)');
      }
      const res = await fetchFn(`${endpoint}/api/chat`, {
        method: 'POST', credentials: 'omit', ...LOOPBACK, signal: ctl.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: resolved, stream: false, think: false, format: 'json',
          keep_alive: 0, // unload after planning: RAM back to editor
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0.1, num_ctx: opts.numCtx ?? 4096, num_predict: 512 },
        }),
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const data = await res.json();
      return String(data?.message?.content ?? '');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  };
}

/** Explicit unload (e.g. before export/render on 8GB). */
export async function unloadAgentModel(fetchFn: typeof fetch = fetch,
                                       model = AGENT_MODEL_PREFERENCE[0]): Promise<void> {
  await fetchFn(`${OLLAMA}/api/generate`, {
    method: 'POST', credentials: 'omit', ...LOOPBACK,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, keep_alive: 0 }),
  }).catch(() => undefined);
}

// ------------------------------------------------------------------
// Repair loop + command runner + autonomous mode. All share the
// same decide->validate->act->check path; autonomous mode adds no
// second composition brain (PulseCut still composes scenes).
// ------------------------------------------------------------------

export interface AgentRunResult extends ApplyResult {
  actions: AgentAction[];
  rejected: RejectedAction[];
  issues: AgentIssue[];
  rounds: number;
  modelCalls: number;
  fromCache: boolean;
}

export async function runAgentLoop(scenes: AgentScene[], opts: {
  command?: string;
  model?: AgentModel;
  maxRounds?: number;              // repair rounds after first act (default 2)
  cache?: AgentDecisionCache;
  signal?: AbortSignal;
  currentScene?: number;
  selectedLayerId?: string | null; // exact active-scene selected layer
  aspect?: number;              // stage aspect for rotated-box checks
  showCaptions?: boolean;       // standing project caption pill
  rebuildScene?: (scene: AgentScene, index: number) => AgentScene;
  onProgress?: (msg: string) => void;
}): Promise<AgentRunResult> {
  const maxRounds = opts.maxRounds ?? 2;
  const command = opts.command ?? 'Improve these scenes following the rules.';
  const scopedSelection = Boolean(opts.command && isSelectionScopedCommand(opts.command));
  const cacheKey = scopedSelection ? undefined : opts.cache?.contextKey(scenes, command, {
    currentScene: opts.currentScene, aspect: opts.aspect, showCaptions: opts.showCaptions, selectedLayerId: opts.selectedLayerId,
  });
  let modelCalls = 0;
  let fromCache = false;

  // Decide: deterministic command first; model only when parsing
  // found nothing (or for open-ended requests), cache before both
  // model paths so a repeat never re-pays inference.
  let decided: DecideResult = opts.command
    ? parseCommand(opts.command, scenes, { currentScene: opts.currentScene, aspect: opts.aspect,
        showCaptions: opts.showCaptions, selectedLayerId: opts.selectedLayerId })
    : { actions: [], rejected: [] };
  if (!scopedSelection && !decided.actions.length && opts.model) {
    const cached = cacheKey ? opts.cache!.get(cacheKey) : undefined;
    if (cached) {
      // The cache is an optimization, never a validation bypass. Even a
      // stale or externally seeded result must respect current locks,
      // manual edits, valid layer IDs, visibility and all other guards.
      const validated = validateActions(scenes, cached, {
        aspect: opts.aspect, showCaptions: opts.showCaptions,
      });
      decided = { actions: validated.actions,
        rejected: [...decided.rejected, ...validated.rejected] };
      fromCache = true;
    }
    else {
      opts.onProgress?.('Asking local Qwen3 4B…');
      modelCalls++;
      const reply = await opts.model(agentPrompt(scenes, command, undefined, undefined, opts.aspect,
        opts.showCaptions), { signal: opts.signal });
      const plan = typeof reply === 'string' ? extractAgentJson(reply) : reply;
      const fromModel = actionsFromPlanJson(scenes, plan, opts.aspect, opts.showCaptions);
      decided = { actions: fromModel.actions,
        rejected: [...decided.rejected, ...fromModel.rejected] };
      if (cacheKey && decided.actions.length) opts.cache!.set(cacheKey, decided.actions);
    }
  }

  let applied = applyActions(scenes, decided.actions, { rebuildScene: opts.rebuildScene });
  // Only issues THIS edit introduced earn a repair round.
  // Pre-existing scene problems must not summon the slow local
  // model on every simple command (her machine, 8GB).
  // Open-ended improve/autonomous requests DO repair pre-existing
  // issues; a typed command only repairs what it introduced.
  const baseline = opts.command
    ? new Set(checkScenes(scenes, undefined, opts.aspect).map(i => `${i.scene}:${i.layer ?? ''}:${i.code}`))
    : new Set<string>();
  let issues = checkScenes(applied.scenes, scenes, opts.aspect)
    .filter(i => !baseline.has(`${i.scene}:${i.layer ?? ''}:${i.code}`));
  const allActions = [...decided.actions];
  const allRejected = [...decided.rejected];
  const log = [...applied.log];
  let rounds = 0;

  // Check/repair: feed issues back, apply only validated fixes.
  while (!scopedSelection && issues.length && opts.model && rounds < maxRounds && !opts.signal?.aborted) {
    rounds++;
    opts.onProgress?.(`Repair round ${rounds}: ${issues.length} issue(s)`);
    modelCalls++;
    let reply: string | unknown;
    try {
      reply = await opts.model(
        agentPrompt(applied.scenes, command, issues, undefined, opts.aspect), { signal: opts.signal });
    } catch {
      // Model absent/slow during repair never loses the edit
      // already made — keep it, report the issues honestly.
      break;
    }
    const plan = typeof reply === 'string' ? extractAgentJson(reply) : reply;
    const fix = actionsFromPlanJson(applied.scenes, plan, opts.aspect,
      applied.captions ?? opts.showCaptions);
    allRejected.push(...fix.rejected);
    // Repair fixes scene issues she did not ask about: it
    // must never flip her caption pill as a side effect,
    // and may retitle a scene only when the checker named
    // that scene's title broken — never as a side effect.
    for (const a of fix.actions) if (a.kind === 'set-bgm') allRejected.push({ action: JSON.stringify(a), reason: 'visual repair cannot change project audio settings' });
    fix.actions = fix.actions.filter(a => a.kind !== 'set-bgm' && a.kind !== 'set-captions' &&
      (a.kind !== 'set-scene-title' ||
       issues.some(i => i.code === 'scene-title' && i.scene === a.scene)));
    if (!fix.actions.length) break;
    const before = applied.scenes;
    const step = applyActions(before, fix.actions, { rebuildScene: opts.rebuildScene });
    applied = { ...step, bgm: applied.bgm, captions: applied.captions,
      rebuildRequests: [...applied.rebuildRequests, ...step.rebuildRequests] };
    allActions.push(...fix.actions);
    log.push(...step.log);
    const nextIssues = checkScenes(applied.scenes, scenes, opts.aspect)
      .filter(i => !baseline.has(`${i.scene}:${i.layer ?? ''}:${i.code}`));
    if (nextIssues.length >= issues.length && rounds >= maxRounds) { issues = nextIssues; break; }
    issues = nextIssues;
  }

  return { scenes: applied.scenes, log, bgm: applied.bgm, captions: applied.captions,
    rebuildRequests: applied.rebuildRequests, actions: allActions,
    rejected: allRejected, issues, rounds, modelCalls, fromCache };
}

/** Command-agent entry (no model): parse, act, check. */
export function runAgentCommand(scenes: AgentScene[], command: string,
                                currentScene?: number, aspect?: number,
                                showCaptions?: boolean, selectedLayerId?: string | null): AgentRunResult {
  const decided = parseCommand(command, scenes, { currentScene, aspect, showCaptions, selectedLayerId });
  const applied = applyActions(scenes, decided.actions);
  return { ...applied, actions: decided.actions, rejected: decided.rejected,
    issues: checkScenes(applied.scenes, scenes, aspect), rounds: 0, modelCalls: 0, fromCache: false };
}

/** Autonomous mode: plan line by line (sequential — one small model
 * on 8GB, never parallel inference), each line through the same
 * validate/act/check/repair loop. Captions/durations/manual layers
 * are untouched; scene composition stays PulseCut's job. */
export async function planFromCaptions(scenes: AgentScene[], model: AgentModel, opts: {
  maxRounds?: number; cache?: AgentDecisionCache; signal?: AbortSignal; aspect?: number;
  onProgress?: (done: number, total: number) => void;
} = {}): Promise<AgentRunResult> {
  let current = scenes;
  const merged: AgentRunResult = { scenes, log: [], rebuildRequests: [], actions: [],
    rejected: [], issues: [], rounds: 0, modelCalls: 0, fromCache: false };
  for (let i = 0; i < scenes.length; i++) {
    if (opts.signal?.aborted) break;
    opts.onProgress?.(i, scenes.length);
    // Scope the model to one line: small prompt, fast prefill.
    const scoped: AgentModel = async (prompt, ctx) =>
      model(prompt.includes('Fix ONLY') ? prompt
        : agentPrompt(current, `Direct scene ${i} only. Actions must use scene ${i}.`,
            undefined, [i], opts.aspect), ctx);
    const step = await runAgentLoop(current, {
      model: scoped, maxRounds: opts.maxRounds ?? 1, cache: opts.cache,
      signal: opts.signal, aspect: opts.aspect,
      command: `autonomous:${captionHash(current[i].caption)}`,
    });
    // Actions for other scenes are dropped, whatever the model said.
    // Captions never flip autonomously; a scene is retitled
    // only when its standing title is broken (checker rule).
    const titleBroken = typeof current[i].title !== 'string' ||
      !current[i].title.trim() || current[i].title.trim().length > 80;
    const mine = step.actions.filter(a => a.kind === 'set-bgm' ||
      (a.kind !== 'set-captions' && a.scene === i &&
       (a.kind !== 'set-scene-title' || titleBroken)));
    if (mine.length !== step.actions.length) {
      const redo = applyActions(current, mine);
      current = redo.scenes;
      merged.log.push(...redo.log);
      merged.rebuildRequests.push(...redo.rebuildRequests);
      if (redo.bgm) merged.bgm = mergeBgmIntent(merged.bgm, redo.bgm);
    } else {
      current = step.scenes;
      merged.log.push(...step.log);
      merged.rebuildRequests.push(...step.rebuildRequests);
      if (step.bgm) merged.bgm = mergeBgmIntent(merged.bgm, step.bgm);
    }
    merged.actions.push(...mine);
    merged.rejected.push(...step.rejected);
    merged.rounds += step.rounds;
    merged.modelCalls += step.modelCalls;
    merged.fromCache = merged.fromCache || step.fromCache;
  }
  opts.onProgress?.(scenes.length, scenes.length);
  merged.scenes = current;
  merged.issues = checkScenes(current, scenes, opts.aspect);
  return merged;
}
