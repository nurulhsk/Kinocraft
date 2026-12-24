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
  text?: string;
  color: string;
  bgColor?: string;
  fontFamily?: string;
  fontSize: number;
  opacity: number;
  animation: string;          // EntranceAnimation
  easing?: string;
  animDuration?: number;
  delay: number;              // seconds within scene (word-timed)
  loopAnimation?: string;     // LoopAnimation
  exitAnimation?: string;     // ExitAnimation
  exitDuration?: number;
  zIndex: number;
  hidden?: boolean;
  locked?: boolean;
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
  i: number; caption: string; duration: number; transition: string;
  layers: { id: string; label: string; kind: string; box: [number, number, number, number];
            manual: boolean; background: boolean; delay: number }[];
  moreLayers: number;
}

const r0 = (n: number) => Math.round(n);

export function observeScenes(scenes: AgentScene[], maxLayersPerScene = 12): SceneSummary[] {
  return scenes.map((s, i) => ({
    i,
    caption: s.caption.replace(/\s+/g, ' ').trim().slice(0, 90),
    duration: Math.round(s.duration * 10) / 10,
    transition: s.transition,
    layers: s.elements.slice(0, maxLayersPerScene).map(el => ({
      id: el.id, label: el.label.slice(0, 48), kind: el.type,
      box: [r0(el.x), r0(el.y), r0(el.width), r0(el.height)] as [number, number, number, number],
      manual: isManualLayer(el), background: isBackgroundLayer(el),
      delay: Math.round((el.delay ?? 0) * 100) / 100,
    })),
    moreLayers: Math.max(0, s.elements.length - maxLayersPerScene),
  }));
}

/** One line per scene — the whole prompt payload for planning. */
export function summaryText(scenes: AgentScene[], only?: number[]): string {
  return observeScenes(scenes)
    .filter(s => !only || only.includes(s.i))
    .map(s => {
      const layers = s.layers.map(l =>
        `${l.id} "${l.label}" ${l.kind} [${l.box.join(',')}]` +
        `${l.background ? ' BG' : ''}${l.manual ? ' MANUAL' : ''} @${l.delay}s`).join('; ');
      return `scene ${s.i} (${s.duration}s, ${s.transition}) "${s.caption}" :: ${layers}` +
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
  | { kind: 'move-layer'; scene: number; layer: string; x?: number; y?: number; dx?: number; dy?: number }
  | { kind: 'resize-layer'; scene: number; layer: string; width?: number; height?: number; scale?: number }
  | { kind: 'set-typography'; scene: number; layer?: string; text?: string;
      fontSize?: number; color?: string; fontFamily?: string }
  | { kind: 'set-motion'; scene: number; layer: string; entrance?: string; loop?: string;
      exit?: string; delay?: number; animDuration?: number; easing?: string }
  | { kind: 'set-sfx'; scene: number; layer: string; preset: string | null; volume?: number }
  | { kind: 'set-background'; scene: number; color?: string; gradient?: string }
  | { kind: 'set-transition'; scene: number; transition: string }
  | { kind: 'set-duration'; scene: number; duration: number }
  | { kind: 'set-bgm'; mood?: string; volume?: number; enabled?: boolean }
  | { kind: 'rebuild-scene'; scene: number; reason?: string };

export interface RejectedAction { action: unknown; reason: string }
export interface DecideResult { actions: AgentAction[]; rejected: RejectedAction[]; note?: string }

const ENTRANCES = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right',
  'pop', 'zoom-in', 'rotate-in', 'bounce-in', 'typewriter', 'blur-in'];
const LOOPS = ['none', 'float', 'pulse', 'bob', 'sway', 'spin-slow', 'heartbeat', 'shimmer'];
const EXITS = ['none', 'fade-out', 'slide-down-out', 'slide-up-out', 'slide-left-out',
  'rotate-out', 'zoom-out', 'slide-right-out'];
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

/** Object boxes keep margin — never full-screen (owner rule). */
const boxProblem = (x: number, y: number, w: number, h: number): string | null => {
  if (![x, y, w, h].every(Number.isFinite)) return 'box is not numeric';
  if (w < 4 || h < 4) return 'box too small (min 4%)';
  if (w > 92 || h > 92) return 'object box must keep margin, not full-screen (max 92%)';
  if (x < 2 || y < 2 || x + w > 98 || y + h > 98) return 'box must stay inside frame with margin';
  return null;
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
export function validateActions(scenes: AgentScene[], raw: unknown, opts: { commanded?: boolean } = {}): DecideResult {
  const list: unknown[] = Array.isArray(raw) ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as any).actions) ? (raw as any).actions
    : [];
  const actions: AgentAction[] = [];
  const rejected: RejectedAction[] = [];
  const reject = (action: unknown, reason: string) => rejected.push({ action, reason });

  for (const item of list) {
    if (!item || typeof item !== 'object') { reject(item, 'not an action object'); continue; }
    const a = item as Record<string, any>;
    const kind = String(a.kind ?? a.type ?? '');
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
      case 'move-layer': case 'resize-layer': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) { reject(item, 'background layer never moves'); break; }
        const x = kind === 'move-layer' ? (a.x ?? el.x + (a.dx ?? 0)) : el.x;
        const y = kind === 'move-layer' ? (a.y ?? el.y + (a.dy ?? 0)) : el.y;
        const w = kind === 'resize-layer' ? (a.width ?? el.width * (a.scale ?? 1)) : el.width;
        const h = kind === 'resize-layer' ? (a.height ?? el.height * (a.scale ?? 1)) : el.height;
        if (!isTypographyLayer(el)) { const p = boxProblem(x, y, w, h); if (p) { reject(item, p); break; } }
        else if (x < 0 || y < 0 || x + w > 100 || y + h > 100) { reject(item, 'box leaves the frame'); break; }
        actions.push(kind === 'move-layer'
          ? { kind, scene: sceneIdx, layer: el.id, x, y }
          : { kind, scene: sceneIdx, layer: el.id, width: w, height: h });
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
        if (a.fontSize !== undefined && !(a.fontSize >= 14 && a.fontSize <= 160)) {
          reject(item, 'fontSize out of range (14-160)'); break;
        }
        if (a.color !== undefined && !HEX.test(a.color)) { reject(item, 'color must be #rrggbb'); break; }
        if (!el && a.text === undefined) { reject(item, 'no typography layer to change and no text given'); break; }
        actions.push({ kind, scene: sceneIdx, layer: el?.id, text: a.text,
          fontSize: a.fontSize, color: a.color, fontFamily: a.fontFamily });
        break;
      }
      case 'set-motion': {
        const el = target(); if (!el) break;
        if (isBackgroundLayer(el)) { reject(item, 'background never gets motion (still background rule)'); break; }
        if (a.entrance !== undefined && !ENTRANCES.includes(a.entrance)) { reject(item, `unknown entrance "${a.entrance}"`); break; }
        if (a.loop !== undefined && !LOOPS.includes(a.loop)) { reject(item, `unknown loop "${a.loop}"`); break; }
        if (a.exit !== undefined && !EXITS.includes(a.exit)) { reject(item, `unknown exit "${a.exit}"`); break; }
        const delay = a.delay ?? el.delay ?? 0;
        const dur = a.animDuration ?? el.animDuration ?? 0.55;
        if (delay < 0 || delay + dur > scene.duration) {
          reject(item, 'word-timed delay + entrance must finish inside the scene'); break;
        }
        actions.push({ kind, scene: sceneIdx, layer: el.id, entrance: a.entrance, loop: a.loop,
          exit: a.exit, delay: a.delay, animDuration: a.animDuration, easing: a.easing });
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
        if (herSceneField(scene, 'backgroundColor')) {
          reject(item, 'background colour is her manual choice'); break;
        }
        if (a.color !== undefined && !HEX.test(a.color)) { reject(item, 'background color must be #rrggbb'); break; }
        if (a.color === undefined && !a.gradient) { reject(item, 'set-background needs color or gradient'); break; }
        actions.push({ kind, scene: sceneIdx, color: a.color, gradient: a.gradient });
        break;
      }
      case 'set-transition': {
        if (scene.transitionSource === 'manual' && !scene.agentFields?.includes('transition')) {
          reject(item, 'transition is her manual choice'); break;
        }
        if (!TRANSITIONS.includes(a.transition)) {
          reject(item, `transition "${a.transition}" not allowed (cut/slide/dip-black only)`); break;
        }
        actions.push({ kind, scene: sceneIdx, transition: a.transition });
        break;
      }
      case 'set-duration': {
        if (!(a.duration >= 1 && a.duration <= 12)) { reject(item, 'duration must be 1-12s'); break; }
        if (herSceneField(scene, 'duration')) { reject(item, 'duration is her manual choice'); break; }
        actions.push({ kind, scene: sceneIdx, duration: a.duration });
        break;
      }
      case 'rebuild-scene': {
        if (scene.manualAdded) { reject(item, 'scene she added by hand is never rebuilt'); break; }
        actions.push({ kind, scene: sceneIdx, reason: a.reason ? String(a.reason).slice(0, 80) : undefined });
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
  const m = text.match(/scene\s*(\d+)|(\d+)\s*(?:নম্বর|নং)?\s*(?:সিন|scene)|সিন\s*(\d+)/i);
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
  if (!isObjectLayer(el) || isManualLayer(el)) return false;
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

export function parseCommand(command: string, scenes: AgentScene[],
                             opts: { currentScene?: number } = {}): DecideResult {
  const raw = command.trim();
  const text = raw.toLowerCase();
  if (!raw || !scenes.length)
    return { actions: [], rejected: [{ action: command, reason: 'empty command or no scenes' }] };
  const sceneIdx = sceneIndexFrom(text, scenes, opts.currentScene ?? 0);
  const scene = scenes[sceneIdx];
  if (!scene) return { actions: [], rejected: [{ action: command, reason: `scene ${sceneIdx + 1} does not exist` }] };
  const proposed: unknown[] = [];
  const quoted = raw.match(/["“]([^"”]{1,60})["”]/)?.[1]?.trim();

  // BGM (project level)
  if (/(bgm|music|গান|মিউজিক|संगीत)/.test(text)) {
    if (/(off|mute|stop|বন্ধ|বন্ধ করো)/.test(text)) proposed.push({ kind: 'set-bgm', enabled: false });
    else {
      const mood = text.match(/(calm|sad|happy|joyful|tense|urgent|hopeful|dark|gentle|শান্ত|দুঃখ)/)?.[1];
      const vol = text.match(/volume\s*(\d{1,3})\s*%?/)?.[1];
      proposed.push({ kind: 'set-bgm', enabled: true, mood,
        volume: vol ? Math.min(1, Number(vol) / 100) : undefined });
    }
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Repair the verdict class deterministically (repeated object,
  // static objects, faded background) — "fix the video" must not
  // summon slow Qwen for what rules can fix instantly. A named
  // scene scopes motion/background to it; all/every/video = whole
  // timeline. Specific asks ("animate all objects", "background
  // is bad") repair only that part; a general fix does all three.
  const repairAsk =
    // General fix only for the video/scene/object class — "fix
    // the headline" is a typography command, not a whole repair.
    /(fix|repair|improve|ঠিক করো|ঠিক করে|सुधार)/.test(text) &&
      /(video|scene|object|illustration|background|motion|animation|repeat|everything|সব|ভিডিও|সিন|\bit\b)/.test(text) ||
    /(animate|motion|move|নড়|নাড়া|অ্যানিমেশন)/.test(text) &&
      /(all|every|objects|সব)/.test(text) ||
    /background/.test(text) && /(bad|white|faded|random|খারাপ|সাদা)/.test(text) ||
    /(same|one) (object|illustration)/.test(text) ||
    /repeat/.test(text);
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
      return { ...validateActions(scenes, proposedRepair, { commanded: true }),
        note: 'deterministic repair, no model wait' };
    return { actions: [], rejected: [{ action: command,
      reason: 'checker found no static object, faded background or repeated object to repair' }] };
  }
  // Rebuild
  if (/(rebuild|regenerate|redo|আবার বানাও|নতুন করে বানাও|फिर से बनाओ)/.test(text)) {
    proposed.push({ kind: 'rebuild-scene', scene: sceneIdx, reason: raw.slice(0, 80) });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Transition
  const trans = text.match(/\btransition\s*(?:to\s*)?(cut|slide|dip[- ]black|dissolve|fade|wipe|zoom)\b/);
  if (trans) {
    proposed.push({ kind: 'set-transition', scene: sceneIdx,
      transition: trans[1].replace(' ', '-') });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Background colour
  if (/(background|backdrop|ব্যাকগ্রাউন্ড)/.test(text) &&
      /(colou?r|make|set|change|করো|রঙ)/.test(text)) {
    const name = Object.keys(COLORS).sort((a, b) => b.length - a.length)
      .find(c => text.includes(c));
    const hex = text.match(/#[0-9a-f]{6}/i)?.[0];
    if (hex || name) {
      proposed.push({ kind: 'set-background', scene: sceneIdx, color: hex ?? COLORS[name!] });
      return validateActions(scenes, proposed, { commanded: true });
    }
  }
  // Typography text
  if (quoted && /(headline|heading|title|text|typography|লেখা|হেডলাইন)/.test(text)) {
    proposed.push({ kind: 'set-typography', scene: sceneIdx, text: quoted });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Remove
  if (/(remove|delete|বাদ দাও|মুছে|हटाओ|मिटाओ)/.test(text)) {
    const layer = targetFrom(text, scene);
    if (!layer) return { actions: [], rejected: [{ action: command,
      reason: 'could not tell which layer to remove — name it (e.g. "remove the boat")' }] };
    proposed.push({ kind: 'remove-layer', scene: sceneIdx, layer });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Add object / layer
  const add = text.match(/\b(?:add|যোগ করো|দাও)\s+(?:a\s+|an\s+|the\s+)?([\p{L}\p{N} -]{2,32}?)(?:\s+layer|\s+object|\s+in scene|\s+to scene|$)/u);
  if (add && !/\b(music|bgm)\b/.test(text)) {
    const object = add[1].trim().replace(/\s+(please|plz)$/, '');
    if (object) {
      proposed.push({ kind: 'add-layer', scene: sceneIdx,
        label: `Director subject visual: ${object}`, type: 'image' });
      return validateActions(scenes, proposed, { commanded: true });
    }
  }
  // Resize
  if (/(bigger|larger|smaller|বড় করো|ছোট করো|बड़ा|छोटा)/.test(text)) {
    const layer = targetFrom(text, scene) ??
      scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id;
    if (!layer) return { actions: [], rejected: [{ action: command, reason: 'no object layer to resize here' }] };
    const scale = /(bigger|larger|বড়|बड़ा)/.test(text) ? 1.2 : 0.8;
    proposed.push({ kind: 'resize-layer', scene: sceneIdx, layer, scale });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Move
  const dir = text.match(/\b(move|shift|সরাও|নাও)\b.*\b(left|right|up|down|center|centre|বামে|ডানে|উপরে|নিচে|মাঝে)\b/) ??
              text.match(/\b(left|right|up|down)\b/);
  if (/\b(move|shift)\b/.test(text) && dir) {
    const layer = targetFrom(text, scene) ??
      scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id;
    if (!layer) return { actions: [], rejected: [{ action: command, reason: 'no movable layer found' }] };
    const el = scene.elements.find(e => e.id === layer)!;
    const step = Number(text.match(/(\d{1,2})\s*%/)?.[1] ?? 10);
    const d = dir[2] ?? dir[1];
    const dx = d === 'left' || d === 'বামে' ? -step : d === 'right' || d === 'ডানে' ? step : 0;
    const dy = d === 'up' || d === 'উপরে' ? -step : d === 'down' || d === 'নিচে' ? step : 0;
    proposed.push(d === 'center' || d === 'centre' || d === 'মাঝে'
      ? { kind: 'move-layer', scene: sceneIdx, layer, x: (100 - el.width) / 2, y: (100 - el.height) / 2 }
      : { kind: 'move-layer', scene: sceneIdx, layer, dx, dy });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // SFX
  const sfx = SFX_WORDS.find(([re]) => re.test(text));
  if (sfx && /(sound|sfx|শব্দ)/.test(text)) {
    const layer = targetFrom(text, scene) ??
      scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id;
    if (!layer) return { actions: [], rejected: [{ action: command, reason: 'no layer to attach the sound to' }] };
    proposed.push({ kind: 'set-sfx', scene: sceneIdx, layer, preset: sfx[1] });
    return validateActions(scenes, proposed, { commanded: true });
  }
  // Motion (one target, or every movable layer when she says all)
  const motion = MOTION_WORDS.find(([re]) => re.test(text));
  if (motion && /(animate|motion|move|entrance|loop|নড়|অ্যানিমেশন)/.test(text) ||
      motion && targetFrom(text, scene)) {
    const all = /(all|everything|সব|সবগুলো)/.test(text);
    const layers = all
      ? scene.elements.filter(e => !isBackgroundLayer(e) && !isManualLayer(e) && !e.hidden).map(e => e.id)
      : [targetFrom(text, scene) ??
         scene.elements.find(e => isObjectLayer(e) && !isManualLayer(e))?.id].filter(Boolean) as string[];
    if (!layers.length) return { actions: [], rejected: [{ action: command, reason: 'no layer to animate here' }] };
    for (const layer of layers)
      proposed.push({ kind: 'set-motion', scene: sceneIdx, layer, ...motion![1] });
    return validateActions(scenes, proposed, { commanded: true });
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

export function actionsFromPlanJson(scenes: AgentScene[], plan: unknown): DecideResult {
  if (plan && typeof plan === 'object' && Array.isArray((plan as any).lines)) {
    const proposed: unknown[] = [];
    for (const line of (plan as any).lines) {
      const scene = scenes[line?.i];
      if (!scene) continue;
      if (line.transition) proposed.push({ kind: 'set-transition', scene: line.i, transition: line.transition });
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
    return validateActions(scenes, proposed);
  }
  return validateActions(scenes, plan);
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
  rebuildRequests: { scene: number; reason?: string }[];
}

let agentSeq = 0;

export function applyActions(scenes: AgentScene[], actions: AgentAction[],
  opts: { rebuildScene?: (scene: AgentScene, index: number) => AgentScene } = {}): ApplyResult {
  const log: string[] = [];
  const rebuildRequests: ApplyResult['rebuildRequests'] = [];
  let bgm: ApplyResult['bgm'];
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
    if (a.kind === 'set-bgm') { bgm = { ...bgm, mood: a.mood, volume: a.volume, enabled: a.enabled };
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
      case 'move-layer':
        patchLayer(a.scene, a.layer, el => markWhole({ ...el, x: a.x ?? el.x, y: a.y ?? el.y }));
        log.push(`scene ${a.scene + 1}: moved ${a.layer} to ${Math.round(a.x ?? 0)},${Math.round(a.y ?? 0)}`);
        break;
      case 'resize-layer':
        patchLayer(a.scene, a.layer, el => markWhole({ ...el,
          width: a.width ?? el.width, height: a.height ?? el.height }));
        log.push(`scene ${a.scene + 1}: resized ${a.layer}`);
        break;
      case 'set-typography':
        if (a.layer) {
          patchLayer(a.scene, a.layer, el => {
            const next = { ...el,
              text: a.text ?? el.text, fontSize: a.fontSize ?? el.fontSize,
              color: a.color ?? el.color, fontFamily: a.fontFamily ?? el.fontFamily };
            // New words are content (whole layer, like hand typing);
            // size/colour/font alone are field-level style choices.
            return a.text !== undefined && a.text !== el.text ? markWhole(next)
              : markFields(next, [
                  ...(a.fontSize !== undefined ? ['fontSize'] : []),
                  ...(a.color !== undefined ? ['color'] : []),
                  ...(a.fontFamily !== undefined ? ['fontFamily'] : [])]);
          });
          log.push(`scene ${a.scene + 1}: typography ${a.layer}${a.text ? ` = "${a.text}"` : ''}`);
        } else if (a.text) {
          patchScene(a.scene, s => ({ ...s, elements: [...s.elements, {
            id: `${scene.id}-agent-type-${++agentSeq}`, type: 'heading',
            label: 'Director headline', x: 10, y: 8, width: 80, height: 16,
            text: a.text, color: a.color ?? '#FFFFFF', fontSize: a.fontSize ?? 64,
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
          easing: a.easing ?? el.easing }, [
          ...(a.entrance !== undefined ? ['animation'] : []),
          ...(a.loop !== undefined ? ['loopAnimation'] : []),
          ...(a.exit !== undefined ? ['exitAnimation'] : []),
          ...(a.delay !== undefined ? ['delay'] : []),
          ...(a.animDuration !== undefined ? ['animDuration'] : []),
          ...(a.easing !== undefined ? ['easing'] : [])]));
        log.push(`scene ${a.scene + 1}: motion ${a.layer} ${a.entrance ?? ''} ${a.loop ?? ''}`.trim());
        break;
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
        patchScene(a.scene, s => markSceneFields(
          { ...s, transition: a.transition, transitionSource: 'manual' }, ['transition']));
        log.push(`scene ${a.scene + 1}: transition ${a.transition}`);
        break;
      case 'set-duration':
        patchScene(a.scene, s => markSceneFields({ ...s, duration: a.duration }, ['duration']));
        log.push(`scene ${a.scene + 1}: duration ${a.duration}s`);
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
  return { scenes: next, log, bgm, rebuildRequests };
}

// ------------------------------------------------------------------
// Check: validator over the result. Issues are machine-readable so
// the repair loop (and tests) can act on them.
// ------------------------------------------------------------------

export interface AgentIssue { scene: number; layer?: string; code: string; message: string }

export function checkScenes(scenes: AgentScene[], before?: AgentScene[]): AgentIssue[] {
  const issues: AgentIssue[] = [];
  scenes.forEach((scene, i) => {
    if (!TRANSITIONS.includes(scene.transition))
      issues.push({ scene: i, code: 'banned-transition',
        message: `scene ${i} transition "${scene.transition}" is not cut/slide/dip-black` });
    const objects = scene.elements.filter(isObjectLayer);
    if (!objects.length && scene.caption.trim().split(/\s+/).length >= 4)
      issues.push({ scene: i, code: 'no-object-layer',
        message: `scene ${i} has background/typography only — objects must be separate layers` });
    if (isFadedBackground(scene))
      issues.push({ scene: i, code: 'faded-background',
        message: `scene ${i} background is faded near-white — designed colour matched to the line, background still` });
    for (const el of objects.filter(isStaticObject))
      issues.push({ scene: i, layer: el.id, code: 'static-object',
        message: `scene ${i} "${el.label}" has no living motion — varied entrance + loop on the object, background still` });
    for (const el of scene.elements) {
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
      if (!isTypographyLayer(el)) {
        const p = boxProblem(el.x, el.y, el.width, el.height);
        if (p) issues.push({ scene: i, layer: el.id, code: 'object-box',
          message: `scene ${i} "${el.label}": ${p}` });
      } else if (el.text) {
        const p = typographyProblem(scene, el.text, false);
        if (p) issues.push({ scene: i, layer: el.id, code: 'typography',
          message: `scene ${i} "${el.label}": ${p}` });
      }
      const delay = el.delay ?? 0;
      if (delay < 0 || delay + (el.animDuration ?? 0.55) > scene.duration + 0.001)
        issues.push({ scene: i, layer: el.id, code: 'delay-outside-scene',
          message: `scene ${i} "${el.label}" lands at ${delay}s, outside its ${scene.duration}s scene` });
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
// Decision cache: same caption+command never pays a second slow
// CPU inference. Keyed by caption hash (FNV-1a, no deps).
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
  'move-layer{scene,layer,x,y}, resize-layer{scene,layer,width,height}, ' +
  'set-typography{scene,layer?,text}, set-motion{scene,layer,entrance,loop,exit,delay}, ' +
  'set-sfx{scene,layer,preset}, set-background{scene,color}, set-transition{scene,transition}, ' +
  'set-bgm{mood,volume,enabled}, rebuild-scene{scene}. ' +
  'Rules: background (BG) never moves and is never removed; MANUAL layers are never touched; ' +
  'objects are separate layers with margin (box inside 2..98, max 92 wide/high), never full-screen; ' +
  'typography 1-3 needed words only, never the whole caption; transitions cut/slide/dip-black only; ' +
  'delays land on the spoken word inside the scene; every object has varied living motion ' +
  '(entrance + loop, never the same pair every scene); never one object repeating scene after ' +
  'scene; background is a designed colour matched to the line, never faded near-white. ' +
  'Fewest actions that satisfy the request.';

export function agentPrompt(scenes: AgentScene[], request: string,
                            issues?: AgentIssue[], only?: number[]): string {
  return `${AGENT_SYSTEM_PROMPT}\n\nScenes:\n${summaryText(scenes, only)}\n\nRequest: ${request}` +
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
  rebuildScene?: (scene: AgentScene, index: number) => AgentScene;
  onProgress?: (msg: string) => void;
}): Promise<AgentRunResult> {
  const maxRounds = opts.maxRounds ?? 2;
  const command = opts.command ?? 'Improve these scenes following the rules.';
  const cacheKey = opts.cache?.key(scenes.map(s => s.caption), command);
  let modelCalls = 0;
  let fromCache = false;

  // Decide: deterministic command first; model only when parsing
  // found nothing (or for open-ended requests), cache before both
  // model paths so a repeat never re-pays inference.
  let decided: DecideResult = opts.command
    ? parseCommand(opts.command, scenes, { currentScene: opts.currentScene })
    : { actions: [], rejected: [] };
  if (!decided.actions.length && opts.model) {
    const cached = cacheKey ? opts.cache!.get(cacheKey) : undefined;
    if (cached) { decided = { actions: cached, rejected: decided.rejected }; fromCache = true; }
    else {
      opts.onProgress?.('Asking local Qwen3 4B…');
      modelCalls++;
      const reply = await opts.model(agentPrompt(scenes, command), { signal: opts.signal });
      const plan = typeof reply === 'string' ? extractAgentJson(reply) : reply;
      const fromModel = actionsFromPlanJson(scenes, plan);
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
    ? new Set(checkScenes(scenes).map(i => `${i.scene}:${i.layer ?? ''}:${i.code}`))
    : new Set<string>();
  let issues = checkScenes(applied.scenes, scenes)
    .filter(i => !baseline.has(`${i.scene}:${i.layer ?? ''}:${i.code}`));
  const allActions = [...decided.actions];
  const allRejected = [...decided.rejected];
  const log = [...applied.log];
  let rounds = 0;

  // Check/repair: feed issues back, apply only validated fixes.
  while (issues.length && opts.model && rounds < maxRounds && !opts.signal?.aborted) {
    rounds++;
    opts.onProgress?.(`Repair round ${rounds}: ${issues.length} issue(s)`);
    modelCalls++;
    let reply: string | unknown;
    try {
      reply = await opts.model(
        agentPrompt(applied.scenes, command, issues), { signal: opts.signal });
    } catch {
      // Model absent/slow during repair never loses the edit
      // already made — keep it, report the issues honestly.
      break;
    }
    const plan = typeof reply === 'string' ? extractAgentJson(reply) : reply;
    const fix = actionsFromPlanJson(applied.scenes, plan);
    allRejected.push(...fix.rejected);
    if (!fix.actions.length) break;
    const before = applied.scenes;
    const step = applyActions(before, fix.actions, { rebuildScene: opts.rebuildScene });
    applied = { ...step, rebuildRequests: [...applied.rebuildRequests, ...step.rebuildRequests] };
    allActions.push(...fix.actions);
    log.push(...step.log);
    const nextIssues = checkScenes(applied.scenes, scenes)
      .filter(i => !baseline.has(`${i.scene}:${i.layer ?? ''}:${i.code}`));
    if (nextIssues.length >= issues.length && rounds >= maxRounds) { issues = nextIssues; break; }
    issues = nextIssues;
  }

  return { scenes: applied.scenes, log, bgm: applied.bgm,
    rebuildRequests: applied.rebuildRequests, actions: allActions,
    rejected: allRejected, issues, rounds, modelCalls, fromCache };
}

/** Command-agent entry (no model): parse, act, check. */
export function runAgentCommand(scenes: AgentScene[], command: string,
                                currentScene?: number): AgentRunResult {
  const decided = parseCommand(command, scenes, { currentScene });
  const applied = applyActions(scenes, decided.actions);
  return { ...applied, actions: decided.actions, rejected: decided.rejected,
    issues: checkScenes(applied.scenes, scenes), rounds: 0, modelCalls: 0, fromCache: false };
}

/** Autonomous mode: plan line by line (sequential — one small model
 * on 8GB, never parallel inference), each line through the same
 * validate/act/check/repair loop. Captions/durations/manual layers
 * are untouched; scene composition stays PulseCut's job. */
export async function planFromCaptions(scenes: AgentScene[], model: AgentModel, opts: {
  maxRounds?: number; cache?: AgentDecisionCache; signal?: AbortSignal;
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
            undefined, [i]), ctx);
    const step = await runAgentLoop(current, {
      model: scoped, maxRounds: opts.maxRounds ?? 1, cache: opts.cache,
      signal: opts.signal,
      command: `autonomous:${captionHash(current[i].caption)}`,
    });
    // Actions for other scenes are dropped, whatever the model said.
    const mine = step.actions.filter(a => a.kind === 'set-bgm' || a.scene === i);
    if (mine.length !== step.actions.length) {
      const redo = applyActions(current, mine);
      current = redo.scenes;
      merged.log.push(...redo.log);
      merged.rebuildRequests.push(...redo.rebuildRequests);
      if (redo.bgm) merged.bgm = redo.bgm;
    } else {
      current = step.scenes;
      merged.log.push(...step.log);
      merged.rebuildRequests.push(...step.rebuildRequests);
      if (step.bgm) merged.bgm = step.bgm;
    }
    merged.actions.push(...mine);
    merged.rejected.push(...step.rejected);
    merged.rounds += step.rounds;
    merged.modelCalls += step.modelCalls;
    merged.fromCache = merged.fromCache || step.fromCache;
  }
  opts.onProgress?.(scenes.length, scenes.length);
  merged.scenes = current;
  merged.issues = checkScenes(current, scenes);
  return merged;
}
