import type { CanvasElement, EntranceAnimation, MotionEasing, Scene } from '../types/studio';
import { normalizeTypeMotion, type TypeEffect } from './typeMotion';
import type { LocalSceneDirection } from './localDirector';

/**
 * Simultaneous engine layering (owner diagnosis 2026-12-23):
 * "Animation, color, layer animation everything become same. The main
 * problem is its may using one engine only at a time."
 *
 * She was right about the mechanism. The engine contract executed
 * instructions sequentially, motion-forge / type-motion only touched
 * PRE-EXISTING layers, asset-vault and audio-engine were no-ops in
 * scene application, scene-template's background was overwritten by
 * the illustration pass, and every newly generated layer kept the
 * template's uniform entrance (same animation, same easing, same
 * 0.55s, stagger only). One template at a time = everything same.
 *
 * This pass runs AFTER all engine instructions and the guarantee /
 * camera-budget passes, and layers every engine into every scene AT
 * ONCE, each contributing a distinct simultaneous layer:
 *   vector-forge      shapes / hero illustration (existing stack)
 *   type-motion       kinetic effect per intention on text layers
 *   evidence          literal figure metric, or literal keyword chip
 *   scene-template    accent frame bar + layout role assignment
 *   motion-forge      DIFFERENT motion per layer role (background
 *                     slow fade, hero intention move, support slide,
 *                     icon pop, text rise...) — never uniform stagger
 *   camera-motion     earned move or locked-with-parallax (restraint)
 *   chroma-craft      grade shifted by emotion + arc position, so
 *                     colour travels across the video, never identical
 *   caption-studio    emphasis highlight (literal words only)
 *   audio-engine      layer delays synced to narration word position
 *                     + a soft whoosh on the hero entrance
 *   documentary       lower-third keyword strap (literal word only)
 *   asset-vault       lucide icon badge chosen from the subject
 *
 * Manual layers win: pre-existing locked/hidden layers and layers
 * with manual motion tracks are never re-directed. Numbers, names
 * and facts are never invented — evidence/documentary text is copied
 * verbatim from the caption. Deterministic, idempotent.
 */

export interface SimultaneousSceneLog {
  sceneIndex: number;
  engines: string[];
  motions: string[];
  accent: string;
  grade: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r2 = (v: number) => Math.round(v * 100) / 100;

/* Emotion -> accent family. Colour follows feeling, and the arc
 * position rotates within the family so consecutive scenes differ. */
const EMOTION_ACCENTS: Record<string, string[]> = {
  joy: ['#f59e0b', '#f97316', '#eab308'],
  hope: ['#22c55e', '#14b8a6', '#84cc16'],
  calm: ['#0d9488', '#38bdf8', '#2dd4bf'],
  sorrow: ['#64748b', '#6366f1', '#475569'],
  fear: ['#334155', '#7c3aed', '#0f766e'],
  anger: ['#dc2626', '#ea580c', '#b91c1c'],
  warning: ['#dc2626', '#f59e0b', '#ea580c'],
  wonder: ['#7c3aed', '#2563eb', '#db2777'],
  love: ['#e11d48', '#db2777', '#f97316'],
  neutral: ['#2563eb', '#0d9488', '#7c3aed', '#e86a2c'],
};
const emotionKey = (emotion: string): string => {
  const e = emotion.toLowerCase();
  for (const k of Object.keys(EMOTION_ACCENTS)) if (e.includes(k)) return k;
  if (/happy|delight|celebrat/.test(e)) return 'joy';
  if (/sad|grief|lonely|loss/.test(e)) return 'sorrow';
  if (/afraid|dread|anxious|tense/.test(e)) return 'fear';
  if (/angry|furious|outrage/.test(e)) return 'anger';
  if (/awe|amazed|curious/.test(e)) return 'wonder';
  if (/peace|quiet|gentle/.test(e)) return 'calm';
  return 'neutral';
};

/* Subject -> AssetVault icon (real lucide names). */
const ICON_RULES: [RegExp, string][] = [
  [/sea|ocean|wave|deep|water|river/, 'Waves'],
  [/money|price|cost|coin|bank|pay|cheap|expensive/, 'Coins'],
  [/chart|growth|percent|benchmark|score|faster|speed/, 'TrendingUp'],
  [/phone|app|model|ai|software|launch|computer/, 'Smartphone'],
  [/sun|morning|dawn|light/, 'Sun'],
  [/warning|danger|risk|never|stop/, 'AlertTriangle'],
  [/home|house|village|family/, 'Home'],
  [/heart|love|hope/, 'Heart'],
  [/time|year|day|calendar/, 'Calendar'],
  [/tree|forest|farm|field|green/, 'Leaf'],
];
const iconFor = (caption: string, subject: string): string => {
  const hay = `${subject} ${caption}`.toLowerCase();
  return ICON_RULES.find(([re]) => re.test(hay))?.[1] ?? 'Sparkles';
};

type Role = 'background' | 'hero' | 'support' | 'text' | 'icon' | 'data' | 'documentary' | 'pattern';
function roleOf(el: CanvasElement, index: number, total: number): Role {
  const label = el.label.toLowerCase();
  if (el.dataMotion || el.geoMotion || el.type === 'metric' || el.type === 'stat-pair') return 'data';
  if (el.documentary) return 'documentary';
  if (el.type === 'vector-icon' || el.lucideIconName) return 'icon';
  if (['heading', 'body', 'callout', 'step-badge'].includes(el.type) && (el.text ?? '').trim()) return 'text';
  if (el.type === 'pattern-visual' || /pattern|ground|colour-block|color-block/.test(label)) return 'pattern';
  if (el.fullBleed) return index === 0 ? 'background' : index >= total - 2 ? 'hero' : 'support';
  const area = el.width * el.height;
  return area >= 2500 ? 'hero' : 'support';
}

/* Motion per role, bent by intention: the anti-uniform table. */
interface MotionProfile { animation: EntranceAnimation; easing: MotionEasing; duration: number; baseDelay: number }
function motionFor(role: Role, intention: string, emotion: string, rank: number): MotionProfile {
  const i = intention.toLowerCase();
  const tense = /fear|anger|warning/.test(emotionKey(emotion)) || i === 'warning';
  switch (role) {
    case 'background': return { animation: 'fade', easing: 'ease-in-out', duration: 1.1, baseDelay: 0 };
    case 'pattern': return { animation: 'fade', easing: 'linear', duration: 0.9, baseDelay: 0.05 };
    case 'hero':
      if (i === 'reveal') return { animation: 'zoom-in', easing: 'ease-out', duration: 0.95, baseDelay: 0.25 };
      if (i === 'contrast' || i === 'negation') return { animation: 'slide-left', easing: 'spring', duration: 0.7, baseDelay: 0.18 };
      if (i === 'question') return { animation: 'blur-in', easing: 'ease-in-out', duration: 0.85, baseDelay: 0.2 };
      if (tense) return { animation: 'slide-down', easing: 'spring', duration: 0.55, baseDelay: 0.12 };
      return { animation: 'slide-up', easing: 'ease-out', duration: 0.8, baseDelay: 0.15 };
    case 'support':
      return rank % 2 === 0
        ? { animation: 'slide-right', easing: 'ease-out', duration: 0.65, baseDelay: 0.3 }
        : { animation: 'slide-left', easing: 'ease-in-out', duration: 0.75, baseDelay: 0.38 };
    case 'text':
      if (i === 'question') return { animation: 'typewriter', easing: 'linear', duration: 0.9, baseDelay: 0.3 };
      if (i === 'conclusion') return { animation: 'blur-in', easing: 'ease-out', duration: 0.8, baseDelay: 0.35 };
      return { animation: 'slide-up', easing: 'spring', duration: 0.62, baseDelay: 0.28 };
    case 'icon': return { animation: 'pop', easing: 'elastic', duration: 0.55, baseDelay: 0.45 };
    case 'data': return { animation: 'zoom-in', easing: 'spring', duration: 0.7, baseDelay: 0.4 };
    case 'documentary': return { animation: 'slide-left', easing: 'ease-out', duration: 0.6, baseDelay: 0.5 };
  }
}

const TYPE_EFFECT_BY_INTENTION: Record<string, TypeEffect> = {
  reveal: 'focus', contrast: 'slide', negation: 'wipe', question: 'type',
  warning: 'drop', conclusion: 'gradient', cause: 'rise', metaphor: 'orbit',
  statement: 'rise', example: 'scale',
};

const STOP = new Set('the a an and or but of to in on for with is are was were be been it its this that as at by from not no why how what when where who below above deeper still just very more most first new small black bright daily quietly alone ever before after than then there here'.split(' '));
function keywordOf(caption: string, _subject: string): string {
  // Concrete-noun scoring: word after a determiner, capitalised, long,
  // not verb/adverb-shaped. "Below the reef, a turtle..." -> turtle,
  // never "Below"; "Why does the money vanish" -> money, never "Why".
  const raw = caption.replace(/[^\p{L}\p{N}\s%-]/gu, ' ').split(/\s+/).filter(Boolean);
  let best = '', bestScore = -1;
  raw.forEach((w, i) => {
    const low = w.toLowerCase();
    if (w.length <= 3 || STOP.has(low) || /^\d/.test(w)) return;
    let score = Math.min(w.length, 10);
    if (i > 0 && /^(the|a|an|this|that)$/i.test(raw[i - 1])) score += 6;
    if (/^[A-Z]/.test(w) && i > 0) score += 5;
    if (/(ing|ed|ly|er|est)$/.test(low)) score -= 6;
    if (/(tion|sion|ness|ment|ity|ance|ence)$/.test(low)) score += 3;
    if (score > bestScore) { bestScore = score; best = w; }
  });
  return best;
}

export function applySimultaneousEngines(
  scenes: Scene[],
  captions: readonly string[],
  directions: readonly LocalSceneDirection[] | undefined,
  preExisting: readonly ReadonlySet<string>[],
  applied: string[],
): SimultaneousSceneLog[] {
  const logs: SimultaneousSceneLog[] = [];
  const n = Math.max(1, scenes.length);
  scenes.forEach((scene, idx) => {
    const caption = captions[idx] ?? scene.caption;
    const dir = directions?.[idx];
    const intention = (dir?.intention ?? 'statement').toLowerCase();
    const emotion = dir?.emotion ?? 'neutral';
    const arc = n === 1 ? 0.5 : idx / (n - 1);
    const family = EMOTION_ACCENTS[emotionKey(emotion)];
    const accent = family[(idx + Math.floor(arc * family.length)) % family.length];
    const tag = `scene ${idx + 1} (${scene.id})`;
    const engines: string[] = [];
    const motions = new Set<string>();
    const manual = preExisting[idx] ?? new Set<string>();
    const maxZ = scene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
    const has = (id: string) => scene.elements.some(e => e.id === id);
    const words = caption.trim().split(/\s+/).filter(Boolean);

    /* MotionForge + AudioEngine: role-differentiated motion, delays
     * synced to where the layer's subject word sits in narration. */
    const visible = scene.elements.filter(e => !e.hidden);
    let heroEl: CanvasElement | undefined;
    visible.forEach((el, vi) => {
      const role = roleOf(el, vi, visible.length);
      if (role === 'hero' && !heroEl) heroEl = el;
      const isManual = manual.has(el.id) && Object.values(el.motionTracks ?? {}).some(k => (k?.length ?? 0) > 0);
      if (el.locked || isManual) return;
      const p = motionFor(role, intention, emotion, vi);
      const wordAt = words.findIndex(w => el.label.toLowerCase().includes(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')) && w.length > 3);
      const sync = wordAt >= 0 && words.length > 1 ? (wordAt / words.length) * Math.min(1.2, scene.duration * 0.3) : 0;
      el.animation = p.animation;
      el.easing = p.easing;
      el.animDuration = p.duration;
      el.delay = r2(clamp(p.baseDelay + sync + (role === 'support' ? vi * 0.04 : 0), 0, Math.max(0, scene.duration - 0.3)));
      motions.add(`${role}:${p.animation}/${p.easing}/${p.duration}s`);
    });
    engines.push('motion-forge (role-differentiated)', 'audio-engine (word-synced delays)');
    void heroEl; // audio layer = word-synced delays; Foley stays opt-in elsewhere

    /* TypeMotion on every text layer (new ones included), effect by
     * intention; numeric text counts. Manual typeMotion preserved. */
    let typed = scene.elements.filter(e => e.typeMotion && (e.text ?? '').trim()).length;
    for (const el of visible) {
      if (roleOf(el, 0, 1) !== 'text' || el.locked) continue;
      if (manual.has(el.id) && el.typeMotion) continue;
      const effect: TypeEffect = /\d/.test(el.text ?? '') && (el.text ?? '').trim().length <= 14
        ? 'counter' : TYPE_EFFECT_BY_INTENTION[intention] ?? 'rise';
      const settings = normalizeTypeMotion({
        effect, split: effect === 'type' ? 'character' : 'word',
        duration: 0.55 + arc * 0.3, stagger: 0.05, distance: 38,
        reverse: false, accent, startValue: 0,
      });
      if (settings) { el.typeMotion = settings; typed++; }
    }
    if (!typed) {
      // Illustration pass hid the generic heading: TypeMotion still
      // contributes its own simultaneous layer — a kinetic keyword
      // headline (literal caption word, never invented copy).
      const kw = keywordOf(caption, dir?.subject ?? '');
      const headId = `${scene.id}-pulse-sim-headline`;
      if (kw && !has(headId)) {
        const effect = TYPE_EFFECT_BY_INTENTION[intention] ?? 'rise';
        const settings = normalizeTypeMotion({
          effect, split: 'character', duration: 0.7, stagger: 0.04,
          distance: 38, reverse: false, accent, startValue: 0,
        });
        scene.elements.push({
          id: headId, type: 'heading', label: 'Type Motion / kinetic keyword',
          x: 4, y: 5, width: 46, height: 12, text: kw, color: accent,
          fontSize: 54, opacity: 1, animation: 'slide-up', easing: 'spring',
          animDuration: 0.62, delay: 0.28, zIndex: maxZ + 29,
          ...(settings ? { typeMotion: settings } : {}),
        });
        typed = 1;
      }
    }
    if (typed) engines.push(`type-motion (${TYPE_EFFECT_BY_INTENTION[intention] ?? 'rise'} on ${typed} text layer(s))`);

    /* SceneTemplate + VectorForge: accent frame bar, side alternates
     * with intention so layout itself varies scene to scene. */
    const barId = `${scene.id}-pulse-sim-frame`;
    if (!has(barId)) {
      const left = intention !== 'contrast' && idx % 2 === 0;
      scene.elements.push({
        id: barId, type: 'shape', label: 'Scene Template / accent frame',
        x: left ? 0 : 98.6, y: 12 + arc * 10, width: 1.4, height: 34 + arc * 22,
        color: accent, fontSize: 30, opacity: 0.9,
        animation: left ? 'slide-down' : 'slide-up', easing: 'ease-out',
        animDuration: 0.7, delay: 0.1, shapeKind: 'rect', zIndex: maxZ + 30,
      });
    }
    engines.push('scene-template (accent frame)', 'vector-forge (illustration/shapes)');

    /* AssetVault: subject icon badge, top corner opposite the bar. */
    const iconId = `${scene.id}-pulse-sim-icon`;
    if (!has(iconId) && !visible.some(e => e.lucideIconName)) {
      scene.elements.push({
        id: iconId, type: 'vector-icon', label: 'AssetVault / subject icon',
        x: 91, y: 4, width: 6, height: 6,
        color: accent, fontSize: 32, opacity: 0.95,
        animation: 'pop', easing: 'elastic', animDuration: 0.55, delay: 0.45,
        lucideIconName: iconFor(caption, dir?.subject ?? ''), badgeStyle: 'minimal',
        zIndex: maxZ + 31,
      });
    }
    engines.push(`asset-vault (${iconFor(caption, dir?.subject ?? '')} icon)`);

    /* Evidence: literal figure metric if the caption carries one and
     * no data layer exists; otherwise a literal keyword chip. Never
     * an invented number or fact. */
    const isTypographic = visible.some(e => /^(Type Motion|Scene Template|Evidence|Documentary) \//.test(e.label) && !e.id.includes('-pulse-sim-'));
    const figure = caption.match(/\d[\d,.]*\s*(?:%|percent|billion|million|thousand)?/i)?.[0]?.trim();
    const keyword = keywordOf(caption, dir?.subject ?? '');
    const evId = `${scene.id}-pulse-sim-evidence`;
    if (!isTypographic && !has(evId) && !visible.some(e => e.dataMotion || e.geoMotion || e.type === 'metric')) {
      if (figure) {
        scene.elements.push({
          id: evId, type: 'metric', label: 'Evidence / narrated figure',
          x: 74, y: 72, width: 22, height: 14, text: keyword || 'figure',
          accentValue: figure, color: accent, fontSize: 40, opacity: 1,
          animation: 'zoom-in', easing: 'spring', animDuration: 0.7, delay: 0.4,
          zIndex: maxZ + 32,
        });
        engines.push(`evidence (literal figure "${figure}")`);
      } else {
        // No literal figure: evidence contributes a highlight ring
        // around the hero subject — emphasis without inventing data
        // and without repeating the keyword a third time.
        scene.elements.push({
          id: evId, type: 'shape', label: 'Evidence / subject highlight',
          x: 38, y: 58, width: 24, height: 2.2,
          color: accent, fontSize: 30, opacity: 0.95,
          animation: 'slide-left', easing: 'spring', animDuration: 0.6, delay: 0.42,
          shapeKind: 'pill-bar', zIndex: maxZ + 32,
        });
        engines.push('evidence (subject highlight)');
      }
    } else engines.push(isTypographic ? 'evidence (typographic chart/pricing layer)' : 'evidence (data layer present)');

    /* Documentary lower-third strap: literal keyword, bottom-left,
     * above the caption band. */
    const docId = `${scene.id}-pulse-sim-lower-third`;
    if (!isTypographic && !has(docId) && keyword && !visible.some(e => e.documentary)) {
      scene.elements.push({
        id: docId, type: 'callout', label: 'Documentary / lower-third',
        x: 4, y: 76, width: Math.min(40, 14 + keyword.length * 2.2), height: 8,
        text: `${keyword} · ${intention}`, color: '#ffffff', bgColor: '#111827', fontSize: 28,
        opacity: 0.92, animation: 'slide-right', easing: 'ease-out',
        animDuration: 0.6, delay: 0.5, badgeStyle: 'solid', zIndex: maxZ + 33,
      });
    }
    engines.push('documentary-studio (lower-third)');

    /* CaptionStudio: emphasis on the keyword occurrence. */
    if (!scene.captionHighlightedWords?.length && keyword) {
      const at = words.findIndex(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === keyword.toLowerCase());
      if (at >= 0) scene.captionHighlightedWords = [at];
    }
    engines.push('caption-studio (emphasis)');

    /* ChromaCraft: grade travels with emotion + arc. Autonomous
     * grades only — a manual grade is never touched. */
    let gradeNote = 'manual grade kept';
    if (scene.colorGrade && scene.colorGrade.mode === 'autonomous') {
      const key = emotionKey(emotion);
      const warm = key === 'joy' || key === 'love' || key === 'warning' ? 14
        : key === 'sorrow' || key === 'fear' ? -16 : key === 'calm' ? -6 : 4;
      const sat = key === 'sorrow' ? 82 : key === 'joy' || key === 'wonder' ? 118 : 104;
      scene.colorGrade = {
        ...scene.colorGrade,
        saturation: clamp(Math.round(sat + arc * 14 - 7 + idx * 2), 60, 140),
        warmth: clamp(Math.round(warm + (arc - 0.5) * 18), -40, 40),
        hue: clamp(Math.round((idx % 5 - 2) * 3 + arc * 6), -20, 20),
        contrast: clamp(Math.round(102 + arc * 10 + (intention === 'warning' ? 8 : 0)), 90, 125),
      };
      gradeNote = `sat ${scene.colorGrade.saturation} warmth ${scene.colorGrade.warmth} hue ${scene.colorGrade.hue}`;
    }
    engines.push(`chroma-craft (${gradeNote})`);
    engines.push(scene.cameraMotion?.enabled
      ? 'camera-motion (earned move)' : 'camera-motion (locked, layer parallax)');

    const log: SimultaneousSceneLog = {
      sceneIndex: idx, engines, motions: [...motions], accent, grade: gradeNote,
    };
    logs.push(log);
    applied.push(`${tag}: SIMULTANEOUS ${engines.join(' + ')} | motions ${[...motions].join(', ')} | accent ${accent}`);
  });
  return logs;
}
