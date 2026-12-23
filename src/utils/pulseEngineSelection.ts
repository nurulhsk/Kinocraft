import {canonicalTerms} from './pulseAssetNames';
import {VECTOR_FORGE_ENABLED} from './vectorForgeSwitch';
import {isRealPulsePhoto} from './pulseVisualRetention';
import type { CanvasElement, EntranceAnimation, MotionEasing, Scene } from '../types/studio';
import { normalizeTypeMotion, type TypeEffect } from './typeMotion';
import type { LocalSceneDirection } from './localDirector';

/**
 * Need-based engine selection (owner correction 2026-12-23):
 * "I never said all engines together must each do something. All
 * engines stay ON/available; PulseCut uses an engine only if the
 * scene needs it; if not needed, that engine gives nothing."
 *
 * The previous simultaneous pass forced all 11 engines to add a
 * layer to every scene (keyword headline + accent frame + icon
 * badge + evidence ring + lower-third strap on top of the
 * illustration) and made everything messy. This pass replaces it:
 *
 *   - Every engine is EVALUATED per scene and either selected with
 *     a reason or recorded not-needed with a reason.
 *   - An engine contributes only when it genuinely improves the
 *     scene: evidence only with a literal figure, documentary only
 *     for a chapter/quote/source cue (rare, max one per video),
 *     asset icon only where an icon already serves the layout,
 *     type-motion only on a headline that already exists (never an
 *     invented keyword headline), scene-template only for
 *     typographic layout, camera only when the move is earned.
 *   - Hierarchy budget: this pass adds AT MOST ONE overlay element
 *     per scene (evidence metric OR documentary strap), never both,
 *     and no frame bars, badges or highlight rings at all.
 *   - Variety is kept where it belongs: layer motion differs by
 *     role/intention/emotion and colour travels with emotion/arc —
 *     different, not uniform, and not messy.
 *   - Leftover forced overlays from the old pass (`-pulse-sim-`
 *     elements) are removed on rebuild unless locked.
 *
 * Manual layers win. Numbers/names are never invented — evidence
 * and documentary text is copied verbatim from the caption.
 * Deterministic, idempotent.
 */

export interface EngineDecision { engine: string; reason: string }
export interface EngineSelectionLog {
  sceneIndex: number;
  /** Selected engines, "engine (reason)" strings. */
  engines: string[];
  selected: EngineDecision[];
  notNeeded: EngineDecision[];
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

/* Motion per role, bent by intention: variety without uniform stagger. */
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
function keywordOf(caption: string): string {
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

/* Documentary cue: a chapter, a quote, a source, or a dated
 * historical anchor. Ordinary narration never earns a strap. */
function documentaryCue(caption: string): string | null {
  const quote = caption.match(/["“]([^"”]{4,60})["”]/)?.[1]?.trim();
  if (quote) return quote;
  const chapter = caption.match(/\bchapter\s+[\w-]+/i)?.[0];
  if (chapter) return chapter;
  if (/\baccording to\b/i.test(caption)) return 'source in narration';
  const year = caption.match(/\bin\s+(1[0-9]{3}|20[0-2][0-9])\b/i)?.[0];
  if (year) return year;
  return null;
}

export function applyNeedBasedEngines(
  scenes: Scene[],
  captions: readonly string[],
  directions: readonly LocalSceneDirection[] | undefined,
  preExisting: readonly ReadonlySet<string>[],
  applied: string[],
  approvedRoutes: readonly ReadonlySet<string>[] = [],
  approvedPhotoIds:readonly ReadonlySet<string>[] = [],
): EngineSelectionLog[] {
  const logs: EngineSelectionLog[] = [];
  const n = Math.max(1, scenes.length);
  let documentaryUsed = 0; // lower-third is rare: at most one per video
  scenes.forEach((scene, idx) => {
    const caption = captions[idx] ?? scene.caption;
    const dir = directions?.[idx];
    // Per-engine Qwen decisions (owner 2026-12-23): same shared model
    // tuned for every engine, PulseCut directs, need-based nulls.
    // Literal-copy fields are verified against this caption below.
    const model = dir?.engines;
    const inCaption = (text?: string | null): boolean => {
      const needle = text?.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!needle) return false;
      const narration = caption.replace(/\s+/g, ' ').toLowerCase();
      // The model must copy complete literal tokens, not merely substrings:
      // 85 must not become evidence from 185, 85.5 or -85. Unicode marks
      // count as word characters so Bengali/Hindi words are not truncated.
      for (let at = narration.indexOf(needle); at >= 0; at = narration.indexOf(needle, at + 1)) {
        const before = narration.slice(0, at);
        const after = narration.slice(at + needle.length);
        if (/[\p{L}\p{M}\p{N}]$/u.test(before) && /^[\p{L}\p{M}\p{N}]/u.test(needle)) continue;
        if (/[\p{L}\p{M}\p{N}]$/u.test(needle) && /^[\p{L}\p{M}\p{N}]/u.test(after)) continue;
        if (/^\p{N}/u.test(needle) && /(?:\p{N}[.,٫٬/]|[+−-])$/u.test(before)) continue;
        if (/\p{N}$/u.test(needle) && /^[.,٫٬/]\p{N}/u.test(after)) continue;
        return true;
      }
      return false;
    };
    const intention = (dir?.intention ?? 'statement').toLowerCase();
    const emotion = dir?.emotion ?? 'neutral';
    const eKey = emotionKey(emotion);
    const arc = n === 1 ? 0.5 : idx / (n - 1);
    const family = EMOTION_ACCENTS[eKey];
    const accent = family[(idx + Math.floor(arc * family.length)) % family.length];
    const tag = `scene ${idx + 1} (${scene.id})`;
    const selected: EngineDecision[] = [];
    const notNeeded: EngineDecision[] = [];
    const motions = new Set<string>();
    const manual = preExisting[idx] ?? new Set<string>();
    const words = caption.trim().split(/\s+/).filter(Boolean);
    const keyword = keywordOf(caption);
    const figureRaw = caption.match(/[+−-]?\d[\d,.]*\s*(?:%|percent|billion|million|thousand|dollars?)?/i)?.[0]?.trim().replace(/[,.]+$/, '');
    // A bare year is a documentary date cue, not an evidence figure;
    // neither is a chapter number ("Chapter 2" -> metric "2" spent
    // the overlay budget before Documentary could use it, audit
    // 2026-12-23).
    // Evidence figure only when the number IS data (audit
    // 2026-12-23: "At 200 meters, sunlight disappears" got a metric
    // card labelled "disappears"). Depth/distance/time/counts are
    // staged by the scene itself, not an evidence overlay.
    const dataFigure = Boolean(figureRaw) && (
      /%|percent|billion|million|thousand|dollars?/i.test(figureRaw!)
      || /\b(chart|graph|statistics|revenue|sales|profit|growth rate|market share|compared|versus)\b/i.test(caption));
    const figure = figureRaw && (!dataFigure
      || /^(1[0-9]{3}|20[0-2][0-9])$/.test(figureRaw)
      || new RegExp(`chapter\\s+${figureRaw.replace(/[^\d]/g, '')}\\b`, 'i').test(caption))
      ? undefined : figureRaw;
    const modelFigure = model?.evidence && inCaption(model.evidence.figure)
      ? model.evidence.figure : undefined;

    /* Cleanup: remove forced overlays the old simultaneous pass
     * added (headline/frame/icon/ring/strap), unless locked. */
    const before = scene.elements.length;
    scene.elements = scene.elements.filter(e => e.locked || !e.id.includes('-pulse-sim-'));
    // Unmatched AssetVault icons never show (owner 2026-12-23: vault
    // assets with no scene match inserted). A generated directed
    // icon stays only when its name is in the caption/direction.
    const dirText = `${caption} ${dir?.subject ?? ''} ${dir?.setting ?? ''}`;
    const directedWords=new Set(canonicalTerms(dirText));
    for (const e of scene.elements) {
      if (e.hidden || e.locked || !e.label.startsWith('AssetVault · ')
        || !/-directed-\d+$/.test(e.id)) continue;
      // directPulseLayers selects a real raster only on a genuine name/tag
      // or approved semantic match; the icon cleanup must not discard it
      // by re-parsing Unicode labels with an ASCII-only expression.
      if(isRealPulsePhoto(e)||approvedRoutes[idx]?.has(e.id)) continue;
      const name=e.label.slice('AssetVault · '.length);
      const named=canonicalTerms(name).some(t=>t.length>1&&(directedWords.has(t)||directedWords.has(`${t}s`)||(t.endsWith('s')&&directedWords.has(t.slice(0,-1)))))
        && !scene.elements.some(x => !x.hidden && /^(Three\.js 3D|D3 data) \//.test(x.label));
      if (!named) {
        e.hidden = true;
        applied.push(`${tag}: asset-vault unmatched icon "${e.label}" hidden (not in caption)`);
      }
    }
    if (scene.elements.length < before) {
      applied.push(`${tag}: removed ${before - scene.elements.length} forced overlay(s) from the old simultaneous pass`);
    }

    const visible = scene.elements.filter(e => !e.hidden);
    const maxZ = scene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
    const isTypographic = visible.some(e =>
      /^(Type Motion|Scene Template|Evidence|Documentary) \//.test(e.label)||e.label==='PulseCut kinetic headline'&&!!e.typeMotion);
    const hasIllustration = visible.some(e =>
      e.vectorForge || e.vectorGraphic || e.label.startsWith('Vector Forge /')
      || (e.fullBleed && /illustration/i.test(e.label)));
    // A D3 renderer layer already shows the figures; adding a metric
    // card duplicates them (render-watch 2026-12-23).
    const hasData = visible.some(e => e.dataMotion || e.geoMotion || e.type === 'metric' || e.type === 'stat-pair'
      || e.label.startsWith('D3 data /'));
    const hasIcon = visible.some(e => e.lucideIconName);
    const hasDocumentary = visible.some(e => e.documentary);
    let overlaysAdded = 0; // hierarchy budget: at most one

    /* VectorForge: the hero illustration, when the scene is drawn.
     * Typographic scenes are carried by type, not shapes. */
    if (!VECTOR_FORGE_ENABLED) notNeeded.push({ engine: 'vector-forge', reason: 'OFF by owner 2026-12-23; other engines carry scene' });
    else if (hasIllustration) selected.push({ engine: 'vector-forge', reason: model?.vector
      ? `Qwen draw "${model.vector.draw}" (avoid ${model.vector.avoid || 'random shapes'}), ${model.vector.background} background`
      : 'hero illustration carries the scene' });
    else if (isTypographic) notNeeded.push({ engine: 'vector-forge', reason: 'typographic scene, type carries it' });
    else notNeeded.push({ engine: 'vector-forge', reason: 'no illustration in scene' });

    /* MotionForge: layer motion, differentiated by role/intention.
     * Needed whenever generated layers enter; manual motion wins. */
    let maxSync = 0;
    visible.forEach((el, vi) => {
      const role = roleOf(el, vi, visible.length);
      const isManual = Object.values(el.motionTracks ?? {}).some(k => (k?.length ?? 0) > 0) || /\/ part /.test(el.label) || Boolean(el.loopAnimation);
      if (el.locked) return;
      if (isManual) {
        // Part/layer motion set at composition is real MotionForge
        // work (owner 2026-12-23 parts animation) — log it, keep it.
        motions.add(`${/\/ part /.test(el.label) ? 'part' : role}:${el.loopAnimation ?? 'track'}`);
        return;
      }
      let p = motionFor(role, intention, emotion, vi);
      if (role === 'hero' && model?.motion) {
        const howMap: Record<string, EntranceAnimation> = {
          fade: 'fade', rise: 'slide-up', sink: 'slide-down', drift: 'slide-right',
          'push-in': 'zoom-in', 'pull-back': 'zoom-in', still: 'fade',
        };
        const speedDur = model.motion.speed === 'slow' ? 1.15 : model.motion.speed === 'fast' ? 0.5 : 0.8;
        p = { animation: howMap[model.motion.how] ?? p.animation, easing: 'ease-out',
          duration: model.motion.how === 'still' ? 1.2 : speedDur, baseDelay: 0.15 };
      }
      const modelWord = role === 'hero' && model?.audio?.cue === 'sync-word' && inCaption(model.audio.word)
        ? words.findIndex(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') ===
            model.audio!.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
        : -1;
      const wordAt = modelWord >= 0 ? modelWord : words.findIndex(w => w.length > 3 &&
        el.label.toLowerCase().includes(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')));
      const sync = wordAt >= 0 && words.length > 1
        ? (wordAt / words.length) * Math.min(1.2, scene.duration * 0.3) : 0;
      maxSync = Math.max(maxSync, sync);
      el.animation = p.animation;
      el.easing = p.easing;
      el.animDuration = p.duration;
      el.delay = r2(clamp(p.baseDelay + sync + (role === 'support' ? vi * 0.04 : 0),
        0, Math.max(0, scene.duration - 0.3)));
      motions.add(`${role}:${p.animation}/${p.easing}/${p.duration}s`);
    });
    if (motions.size) selected.push({ engine: 'motion-forge', reason: model?.motion
      ? `Qwen motion ${model.motion.how}/${model.motion.speed} on hero, role motion elsewhere`
      : 'role-differentiated layer motion' });
    else notNeeded.push({ engine: 'motion-forge', reason: 'no generated layers to animate' });

    /* AudioEngine: only when word-sync actually shifts a layer. */
    if (maxSync > 0.05) selected.push({ engine: 'audio-engine', reason: model?.audio
      ? `Qwen audio cue ${model.audio.cue} on "${model.audio.word}"` : 'layer delays synced to narration words' });
    else if (model?.audio && inCaption(model.audio.word)) selected.push({ engine: 'audio-engine', reason: `Qwen audio cue ${model.audio.cue} on "${model.audio.word}"` });
    else notNeeded.push({ engine: 'audio-engine', reason: 'no layer timing to sync' });

    /* TypeMotion: only on a headline that already exists and earns
     * kinetic type. Never invent a keyword headline over art. */
    const headlineLayers = visible.filter(e => !e.locked &&
      ['heading', 'callout', 'step-badge'].includes(e.type) &&
      (e.text ?? '').trim() && ((e.text ?? '').trim().length <= 60||e.label==='PulseCut kinetic headline'&&!!e.typeMotion) &&
      ((e.text ?? '').trim().toLowerCase() !== caption.trim().toLowerCase()||e.label==='PulseCut kinetic headline'&&!!e.typeMotion));
    let typed = 0;
    for (const el of headlineLayers) {
      if ((manual.has(el.id)||el.label==='PulseCut kinetic headline') && el.typeMotion) { typed++; continue; }
      const modelEffect = model?.type && model.type.headline.split(/\s+/)
        .every(w => inCaption(w.replace(/[^\p{L}\p{N}%]/gu, '')))
        ? model.type.effect as TypeEffect : undefined;
      const effect: TypeEffect = modelEffect
        ?? (/\d/.test(el.text ?? '') && (el.text ?? '').trim().length <= 14
          ? 'counter' : TYPE_EFFECT_BY_INTENTION[intention] ?? 'rise');
      const settings = normalizeTypeMotion({
        effect, split: effect === 'type' ? 'character' : 'word',
        duration: 0.55 + arc * 0.3, stagger: 0.05, distance: 38,
        reverse: false, accent, startValue: 0,
      });
      if (settings) { el.typeMotion = settings; typed++; }
    }
    if (typed) selected.push({ engine: 'type-motion', reason: `kinetic ${TYPE_EFFECT_BY_INTENTION[intention] ?? 'rise'} on existing headline` });
    else notNeeded.push({ engine: 'type-motion', reason: 'no headline earns kinetic type' });

    /* SceneTemplate: typographic layout/cards only. No frame bars. */
    if (visible.some(e=>(e.sceneParts?.length||e.graphicKind?.startsWith('vm-'))&&approvedRoutes[idx]?.has(e.id))) selected.push({engine:'scene-template',reason:'verified editable modular setting or animated mechanism'});
    else if (isTypographic) selected.push({ engine: 'scene-template', reason: model?.template
      ? `Qwen layout ${model.template.layout}` : 'typographic layout and cards' });
    else if (model?.template) selected.push({ engine: 'scene-template', reason: `Qwen layout ${model.template.layout}, clean composition` });
    else notNeeded.push({ engine: 'scene-template', reason: 'illustration composition carries layout' });

    /* AssetVault: only where an icon already serves the layout.
     * Never a badge dropped on an illustration. */
    if (visible.some(e=>approvedPhotoIds[idx]?.has(e.id))) selected.push({engine:'asset-vault',reason:'verified matched approved raster retained'});
    else if (hasIcon) selected.push({ engine: 'asset-vault', reason: model?.asset
      ? `Qwen icon "${model.asset.icon}" serves the layout` : 'icon serves the layout' });
    else notNeeded.push({ engine: 'asset-vault', reason: model?.asset
      ? `Qwen icon "${model.asset.icon}" not needed over clean hero` : 'no icon needed' });

    /* Evidence: literal figure only, and only if no data layer
     * already shows it. No figure -> gives nothing. */
    if (hasData || (isTypographic && figure)) {
      // Typographic chart/pricing/gauge templates already show the
      // figures — a metric card on top would duplicate them.
      selected.push({ engine: 'evidence', reason: 'chart/data layer shows the literal figures' });
    } else if (figure && overlaysAdded === 0) {
      scene.elements.push({
        id: `${scene.id}-pulse-evidence`, type: 'metric', label: 'Evidence / narrated figure',
        x: 74, y: 72, width: 22, height: 14,
        text: /\bgrowth|grew|rose|increas/i.test(caption) ? 'growth'
          : /\bsales|revenue/i.test(caption) ? 'sales' : 'figure',
        accentValue: modelFigure ?? figure, color: accent, fontSize: 40, opacity: 1,
        animation: 'zoom-in', easing: 'spring', animDuration: 0.7, delay: 0.4,
        zIndex: maxZ + 10,
      });
      overlaysAdded++;
      selected.push({ engine: 'evidence', reason: modelFigure
        ? `Qwen evidence figure "${modelFigure}" literal in narration`
        : `literal figure "${figure}" in narration` });
    } else {
      notNeeded.push({ engine: 'evidence', reason: figure ? 'hierarchy budget spent' : 'no literal figure in narration' });
    }

    /* Documentary: chapter/quote/source/date cue only, rare,
     * at most one strap per video, never beside an evidence card. */
    const cue = (model?.documentary && inCaption(model.documentary.card)
      ? model.documentary.card : null) ?? documentaryCue(caption);
    if (hasDocumentary) {
      selected.push({ engine: 'documentary-studio', reason: 'documentary layer already present' });
    } else if (cue && overlaysAdded === 0 && documentaryUsed === 0 && !isTypographic) {
      scene.elements.push({
        id: `${scene.id}-pulse-lower-third`, type: 'callout', label: 'Documentary / lower-third',
        x: 4, y: 76, width: Math.min(44, 16 + cue.length * 1.6), height: 8,
        text: cue, color: '#ffffff', bgColor: '#111827', fontSize: 28,
        opacity: 0.92, animation: 'slide-right', easing: 'ease-out',
        animDuration: 0.6, delay: 0.5, badgeStyle: 'solid', zIndex: maxZ + 10,
      });
      overlaysAdded++;
      documentaryUsed++;
      selected.push({ engine: 'documentary-studio', reason: `narration cue "${cue}"` });
    } else {
      notNeeded.push({
        engine: 'documentary-studio',
        reason: !cue ? 'no chapter/quote/source cue'
          : documentaryUsed ? 'one lower-third per video already used'
          : 'hierarchy budget spent',
      });
    }

    /* CaptionStudio: emphasis only when a word truly carries the
     * sentence — a figure, a contrast, or a question keyword. */
    const modelEmphasis = model?.caption && inCaption(model.caption.emphasis)
      ? model.caption.emphasis : undefined;
    const literalFigure = caption.match(/\d[\d,]*\s*(?:meters|metres|km|%|percent|jets?|hours?)?/i)?.[0];
    const emphasisEarned = Boolean(modelEmphasis) || Boolean(figure) || Boolean(literalFigure) || intention === 'contrast' || intention === 'question';
    if (scene.captionHighlightedWords?.length) {
      selected.push({ engine: 'caption-studio', reason: 'emphasis already set' });
    } else if (scene.captionHighlightedWords!==undefined) {
      notNeeded.push({engine:'caption-studio',reason:'explicit no-emphasis selection preserved'});
    } else if (emphasisEarned && (modelEmphasis || keyword)) {
      const target = (modelEmphasis ?? literalFigure?.split(/\s/)[0] ?? keyword).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const at = words.findIndex(w =>
        w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === target);
      if (at >= 0) {
        scene.captionHighlightedWords = [at];
        selected.push({ engine: 'caption-studio', reason: modelEmphasis
          ? `Qwen emphasis on "${modelEmphasis}"` : `emphasis on "${keyword}"` });
      } else notNeeded.push({ engine: 'caption-studio', reason: 'keyword not in caption' });
    } else {
      notNeeded.push({ engine: 'caption-studio', reason: 'plain statement, no emphasis earned' });
    }

    /* ChromaCraft: grade travels only when emotion/arc gives it
     * somewhere to go. Manual grade never touched. */
    let gradeNote = 'grade unchanged';
    if (!scene.colorGrade) {
      notNeeded.push({ engine: 'chroma-craft', reason: 'no grade on scene' });
    } else if (scene.colorGrade.mode !== 'autonomous') {
      notNeeded.push({ engine: 'chroma-craft', reason: 'manual grade kept' });
    } else if (eKey === 'neutral' && intention === 'statement' && !model?.chroma) {
      notNeeded.push({ engine: 'chroma-craft', reason: 'neutral statement, grade already right' });
    } else {
      // Subtle, emotion-matched only (owner 2026-12-23): no index/arc
      // drift — hue rotating by scene number and saturation climbing
      // by position read as random grade jumps between similar scenes.
      // The finishing pass (pulseGradeTransitionEffects) makes the
      // final continuity-smoothed decision.
      const warm = model?.chroma ? model.chroma.warmth * 0.4
        : eKey === 'joy' || eKey === 'love' ? 8
        : eKey === 'sorrow' || eKey === 'fear' ? -8 : eKey === 'calm' ? -3 : 0;
      const sat = model?.chroma ? 100 + (model.chroma.saturation - 100) * 0.3
        : eKey === 'sorrow' ? 94 : eKey === 'joy' || eKey === 'wonder' ? 106 : 100;
      scene.colorGrade = {
        ...scene.colorGrade,
        saturation: clamp(Math.round(sat), 88, 112),
        warmth: clamp(Math.round(warm), -16, 16),
        hue: clamp(Math.round(warm * 0.2), -4, 4),
        contrast: clamp(100 + (intention === 'warning' ? 4 : 0), 98, 108),
      };
      void arc; void idx;
      gradeNote = `sat ${scene.colorGrade.saturation} warmth ${scene.colorGrade.warmth} hue ${scene.colorGrade.hue}`;
      selected.push({ engine: 'chroma-craft', reason: model?.chroma
        ? `Qwen palette ${model.chroma.palette.join(' ')} warmth ${model.chroma.warmth} sat ${model.chroma.saturation}`
        : `grade follows ${eKey} emotion/arc` });
    }

    /* CameraMotion: only an earned move. Locked is a decision,
     * recorded as not-needed — restraint, not absence. */
    if (scene.cameraMotion?.enabled) {
      selected.push({ engine: 'camera-motion', reason: model?.camera
        ? `Qwen camera ${model.camera.move}: ${model.camera.reason}` : 'earned whole-frame move' });
    } else {
      notNeeded.push({ engine: 'camera-motion', reason: 'locked camera, layer motion only' });
    }

    const engines = selected.map(s => `${s.engine} (${s.reason})`);
    logs.push({ sceneIndex: idx, engines, selected, notNeeded, motions: [...motions], accent, grade: gradeNote });
    applied.push(
      `${tag}: NEED-BASED selected ${engines.join(' + ') || 'none'}`
      + ` | not-needed ${notNeeded.map(s => `${s.engine} (${s.reason})`).join('; ') || 'none'}`
      + ` | motions ${[...motions].join(', ')} | accent ${accent}`,
    );
  });
  return logs;
}
