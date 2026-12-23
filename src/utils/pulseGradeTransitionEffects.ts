import type { Scene } from '../types/studio';
import type { LocalSceneDirection } from './localDirector';

/**
 * Finishing pass — subtle and meaning-earned only (owner 2026-12-23:
 * "grade/effects random cuts anywhere, not matching video").
 *
 * The previous pass forced a VISIBLE grade on every scene (single
 * keywords swung saturation/warmth by ~26), earned a slide/zoom/wipe
 * from everyday words (then/now/look/more/while/going), and put a
 * vignette-glow on almost every scene for merely naming a place
 * (sea/village/home). A rebalance then added a dissolve to EVERY
 * join. Result: random-feeling cuts and grade jumps that did not
 * match the scene's world or emotion.
 *
 * This pass is the single authority and defaults to NOTHING:
 *  - grade: neutral unless the scene's own world/emotion earns a
 *    shift (darkness/depth, real light, warm/cool world, directed
 *    emotion). Shifts are subtle and hard-capped; naming a place
 *    alone earns nothing — the illustration already shows the place.
 *  - continuity: adjacent grades are delta-limited (strictest when
 *    neighbouring scenes share a world/emotion), so a look ramps
 *    across scenes instead of jumping at a cut. No index/arc drift.
 *  - transition: clean cut by default. A non-cut transition needs a
 *    strong, specific meaning (chapter turn into a new world,
 *    explicit descent, reveal, comparison, memory, same-world time
 *    passing, typographic-to-typographic continuity), specials are
 *    budgeted and never pile up back-to-back on weak cues.
 *  - effects: one soft overlay only on a strong cue (complete
 *    darkness / great depth / golden light), matched warm/cool to
 *    the scene, never on consecutive scenes on a weak cue.
 * Manual grade/transition and user effect layers are untouched.
 * Captions are never read for styling beyond meaning cues and are
 * never modified.
 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function metres(caption: string): number | null {
  const m = caption.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(?:metres?|meters?|km\b)/i);
  if (!m) return null;
  return /km/i.test(m[0]) ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
}

const WORLDS: readonly (readonly [string, RegExp])[] = [
  ['sea', /\b(sea|ocean|underwater|tide|shore|coast|harbou?r|boats?|fish|waves?|surface)\b/i],
  ['village', /\b(village|fields?|farm\w*|lanes?|wells?|harvest|crops?|home|house)\b/i],
  ['forest', /\b(forest|trees?|jungle|woods)\b/i],
  ['city', /\b(city|town|streets?|market|buildings?)\b/i],
  ['space', /\b(space|planet|orbit|stars?|moon)\b/i],
  ['desert', /\b(desert|sand|dunes?)\b/i],
  ['mountain', /\b(mountains?|peaks?|hills?|cliff|everest)\b/i],
  ['river', /\b(rivers?|streams?|banks?)\b/i],
];
const worldOf = (text: string): string | null =>
  WORLDS.find(([, rx]) => rx.test(text))?.[0] ?? null;

interface Signals {
  world: string | null;
  /** 0..1 darkness/depth strength. */
  dark: number;
  /** 0..1 real-light strength. */
  light: number;
  /** -1 cool .. 1 warm world/emotion pull. */
  temperature: number;
  /** -1 sorrow/fear .. 1 joy/wonder emotion pull. */
  emotion: number;
  deep: number | null;
  strongDark: boolean;
  strongLight: boolean;
}

function signals(caption: string, dir?: LocalSceneDirection): Signals {
  const deep = metres(caption);
  const depthPull = deep === null ? 0 : clamp(Math.log10(deep + 10) / 3.6 - 0.25, 0, 0.85);
  const strongDark = /\b(complete darkness|total darkness|pitch black|abyss|darkness|no light|without (?:any )?light)\b/i.test(caption)
    || (deep !== null && deep >= 500);
  const dark = clamp(
    (strongDark ? 0.85 : 0)
    + (/\b(dark|darker|night|shadows?|underwater)\b/i.test(caption) ? 0.45 : 0)
    + (/\b(fear|danger|death|loss|alone|empty|gone)\b/i.test(caption) ? 0.2 : 0)
    + depthPull * 0.6,
    0, 1,
  );
  const negatedLight = /\b(no|without|lost|loses?|fades?|disappear\w*|gone)\b[^.]{0,28}\b(sunlight|light|sun|morning)\b/i.test(caption)
    || /\b(sunlight|light|red light)\b[^.]{0,20}\b(disappear\w*|fades?|gone|lost)\b/i.test(caption);
  const strongLight = !negatedLight
    && /\b(golden|sunlight|sunrise|sunset|morning light|evening light|bright (?:surface|morning|day|light|sky))\b/i.test(caption);
  const light = negatedLight ? 0 : clamp(
    (strongLight ? 0.85 : 0)
    + (/\b(sun|bright|dawn|morning|hope|joy|wonder|beautiful|alive)\b/i.test(caption) ? 0.35 : 0),
    0, 1,
  );
  const emo = (dir?.emotion ?? '').toLowerCase();
  const emotion = /joy|happy|delight|celebrat|wonder|awe|hope|love|warm/.test(emo) ? 0.7
    : /sorrow|sad|grief|fear|afraid|dread|loss|lonely/.test(emo) ? -0.7
    : /calm|peace|quiet|gentle/.test(emo) ? 0.15 : 0;
  // Temperature follows the scene's actual conditions, not its place
  // name: a village at noon is not automatically warm-graded, the
  // sea at the surface is not automatically cool-graded.
  let temperature = 0;
  if (/\b(sunset|golden|fire|flame|desert heat|warm)\b/i.test(caption)) temperature += 0.8;
  if (/\b(sunrise|morning light|evening light)\b/i.test(caption)) temperature += 0.45;
  if (/\b(underwater|ice|snow|winter|rain|colder|cold|night|abyss|darkness)\b/i.test(caption)) temperature -= 0.7;
  temperature -= depthPull * 0.7;
  if (emotion > 0.3) temperature += 0.25;
  if (emotion < -0.3) temperature -= 0.25;
  const modelWarmth = dir?.engines?.chroma?.warmth;
  if (typeof modelWarmth === 'number' && Number.isFinite(modelWarmth)) {
    // Model chroma is a hint, scaled down — never a 40-point swing.
    temperature = temperature * 0.6 + clamp(modelWarmth / 40, -1, 1) * 0.4;
  }
  return {
    world: worldOf(caption) ?? worldOf(dir?.setting ?? ''),
    dark, light, temperature: clamp(temperature, -1, 1), emotion,
    deep, strongDark, strongLight,
  };
}

interface GradeTarget {
  exposure: number; contrast: number; saturation: number;
  warmth: number; hue: number; fade: number;
}
const NEUTRAL: GradeTarget = { exposure: 0, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0 };

function gradeTarget(s: Signals, dir?: LocalSceneDirection): GradeTarget {
  // Default neutral: no earned cue, no grade shift at all.
  if (s.dark < 0.2 && s.light < 0.2 && Math.abs(s.temperature) < 0.25 && Math.abs(s.emotion) < 0.3) {
    return { ...NEUTRAL };
  }
  const modelSat = dir?.engines?.chroma?.saturation;
  const satHint = typeof modelSat === 'number' && Number.isFinite(modelSat)
    ? clamp((modelSat - 100) * 0.25, -6, 6) : 0;
  return {
    exposure: clamp(s.light * 0.1 - s.dark * 0.08, -0.1, 0.12),
    contrast: clamp(100 + s.dark * 6 - s.light * 2, 98, 108),
    saturation: clamp(100 + s.light * 8 - s.dark * 10 + s.emotion * 5 + satHint, 88, 112),
    warmth: clamp(s.temperature * 14, -16, 16),
    hue: clamp(s.temperature * 3, -4, 4),
    fade: s.strongDark ? 2 : 0,
  };
}

/** Max adjacent grade step. Similar neighbours: strict; a genuine
 *  world/emotion change may move further, still never jump. */
function deltaLimits(a: Signals, b: Signals): GradeTarget {
  const similar = (a.world !== null && a.world === b.world)
    || Math.sign(a.emotion) === Math.sign(b.emotion)
    || (a.world === null && b.world === null);
  return similar
    ? { exposure: 0.045, contrast: 4, saturation: 6, warmth: 7, hue: 2, fade: 2 }
    : { exposure: 0.08, contrast: 6, saturation: 10, warmth: 12, hue: 3, fade: 2 };
}

const GRADE_KEYS = ['exposure', 'contrast', 'saturation', 'warmth', 'hue', 'fade'] as const;

/** Pull advanced (ChromaCraft tone-look) fields toward neutral so a
 *  tone preset cannot smuggle in a strong look the scene didn't earn. */
function softenAdvanced(scene: Scene): void {
  const g = scene.colorGrade!;
  const pull = (v: number | undefined, neutral: number, keep: number) =>
    v === undefined ? undefined : r3(neutral + (v - neutral) * keep);
  g.lift = pull(g.lift, 0, 0.35);
  g.gamma = pull(g.gamma, 1, 0.35);
  g.gain = pull(g.gain, 1, 0.35);
  g.curve = g.curve === undefined ? undefined : r3(Math.min(g.curve, 0.18));
  g.wbR = pull(g.wbR, 1, 0.5); g.wbG = pull(g.wbG, 1, 0.5); g.wbB = pull(g.wbB, 1, 0.5);
  g.blackPoint = pull(g.blackPoint, 0, 0.5);
  g.whitePoint = pull(g.whitePoint, 1, 0.5);
  g.splitShadow = pull(g.splitShadow, 0, 0.35);
  g.splitHighlight = pull(g.splitHighlight, 0, 0.35);
  g.selectiveSkin = pull(g.selectiveSkin, 0, 0.35);
  g.selectiveGreen = pull(g.selectiveGreen, 0, 0.35);
  g.selectiveBlue = pull(g.selectiveBlue, 0, 0.35);
}

interface TransitionChoice {
  transition: Scene['transition'];
  duration?: number;
  reason: string;
  /** 0 = default cut, 1 = earned, 2 = strongly earned. */
  strength: number;
}

function transitionChoice(
  scene: Scene, prev: Scene, caption: string, prevCaption: string,
  s: Signals, prevS: Signals, dir?: LocalSceneDirection,
): TransitionChoice {
  const cut = (reason: string): TransitionChoice => ({ transition: 'cut', reason, strength: 0 });
  if (scene.duration < 1.2) return cut('scene too short for a transition — clean cut');
  const intention = (dir?.intention ?? '').toLowerCase();
  const worldChanged = s.world !== null && prevS.world !== null && s.world !== prevS.world;
  const shock = /\b(suddenly|crash\w*|explod\w*|shatter\w*|alarm|warning bell|boom)\b/i.test(caption);
  if (shock) return cut('shock cut earned');

  const chapter = /\b(years later|chapter\s+\d+|new chapter|meanwhile,? (?:in|at|across)|at last)\b/i.test(caption)
    || (/\bfinally\b/i.test(caption) && (worldChanged || intention === 'conclusion' || s.strongDark || s.strongLight));
  if (chapter && (worldChanged || s.strongDark || s.strongLight || intention === 'conclusion')) {
    return { transition: 'dip-black', duration: 0.5, reason: 'chapter turn into a new world/mood', strength: 2 };
  }
  const descent = /\b(descend\w*|dive|diving|sinking|falling down|climb\w* (?:up|higher)|deeper (?:down|into)|below the surface)\b/i.test(caption)
    || /\b\d[\d,]*\s*(?:metres?|meters?)\s+down\b/i.test(caption)
    || (/\b(below|deeper)\b/i.test(caption) && s.dark > prevS.dark + 0.2);
  if (descent) {
    return { transition: 'slide-up', duration: 0.45, reason: 'explicit descent/journey downward', strength: s.dark > 0.5 ? 2 : 1 };
  }
  const reveal = intention === 'reveal'
    || /\b(reveal\w*|discover\w*|the truth|secret (?:is|was)|look closer)\b/i.test(caption);
  if (reveal) return { transition: 'zoom', duration: 0.5, reason: 'reveal', strength: 1 };
  const compare = intention === 'contrast'
    || /\b(versus|vs\.?|compared (?:to|with)|in contrast|whereas)\b/i.test(caption)
    || /\b(more|less|bigger|smaller|faster|slower|deeper|higher)\b[^.]{0,40}\bthan\b/i.test(caption);
  if (compare) return { transition: 'wipe', duration: 0.45, reason: 'explicit comparison', strength: 1 };
  const dream = /\b(dream|memory|remember when|imagine|once upon)\b/i.test(caption);
  if (dream) return { transition: 'blur-dissolve', duration: 0.55, reason: 'memory/dream', strength: 1 };

  const typographic = (sc: Scene) => sc.elements.some(e => !e.hidden
    && e.label.startsWith('Sentence illustration / typographic-'));
  if (typographic(scene) && typographic(prev)) {
    return { transition: 'dissolve', duration: 0.35, reason: 'typographic continuity, no hard colour flip', strength: 1 };
  }
  const timePassing = /\b(next morning|the following|over time|gradually|slowly (?:changed|grew|faded)|later that|by (?:dawn|evening|nightfall))\b/i.test(caption);
  if (timePassing && s.world !== null && s.world === prevS.world) {
    return { transition: 'dissolve', duration: 0.4, reason: 'same world, time passing', strength: 1 };
  }
  // Depth progression stated in metres is a descent even without the
  // word "down" (200m -> 1000m): slide with the journey.
  if (s.deep !== null && prevS.deep !== null && s.deep > prevS.deep * 1.5) {
    return { transition: 'slide-up', duration: 0.45, reason: 'depth progression downward', strength: 1 };
  }
  // Same-world continuity (audit 2026-12-23: every join was a cut, so
  // no transition was ever visible). A human editor dissolves inside
  // one continuous world and cuts on shock/topic change. Budget and
  // pile-up restraint below still apply.
  if (s.world !== null && s.world === prevS.world && /underwater|ocean|sea|space|cosmic|deep/.test(s.world)) {
    return { transition: 'dissolve', duration: 0.4, reason: 'same-world continuity', strength: 1 };
  }
  void prevCaption;
  return cut('no transition earned — clean cut');
}

export function applyGradeTransitionEffects(
  scenes: Scene[],
  captions: readonly string[],
  direction?: readonly LocalSceneDirection[] | null,
  applied: string[] = [],
): void {
  const n = scenes.length;
  const sigs = scenes.map((scene, i) =>
    signals(captions[i] ?? scene.caption, direction?.[i]));
  // Whole-script continuity: a caption without a world/depth word
  // ("At 30 meters...") is still in the previous scene's world.
  for (let i = 1; i < sigs.length; i++) {
    if (!sigs[i].world) sigs[i].world = sigs[i - 1].world;
    if (sigs[i].deep === null) sigs[i].deep = sigs[i - 1].deep;
  }

  /* ---- grade: subtle targets, continuity-smoothed ---- */
  const targets: (GradeTarget | null)[] = scenes.map((scene, i) => {
    if (scene.colorGrade && scene.colorGrade.mode !== 'autonomous') return null; // manual wins
    return gradeTarget(sigs[i], direction?.[i]);
  });
  // Delta-limit adjacent steps (manual grades anchor but never move).
  const valueAt = (i: number): GradeTarget | null => targets[i]
    ?? (scenes[i].colorGrade
      ? {
        exposure: scenes[i].colorGrade!.exposure, contrast: scenes[i].colorGrade!.contrast,
        saturation: scenes[i].colorGrade!.saturation, warmth: scenes[i].colorGrade!.warmth,
        hue: scenes[i].colorGrade!.hue, fade: scenes[i].colorGrade!.fade,
      }
      : null);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < n; i++) {
      const prev = valueAt(i - 1); const cur = targets[i];
      if (!prev || !cur) continue;
      const lim = deltaLimits(sigs[i - 1], sigs[i]);
      for (const k of GRADE_KEYS) cur[k] = clamp(cur[k], prev[k] - lim[k], prev[k] + lim[k]);
    }
    for (let i = n - 2; i >= 0; i--) {
      const next = valueAt(i + 1); const cur = targets[i];
      if (!next || !cur) continue;
      const lim = deltaLimits(sigs[i], sigs[i + 1]);
      for (const k of GRADE_KEYS) cur[k] = clamp(cur[k], next[k] - lim[k], next[k] + lim[k]);
    }
  }
  scenes.forEach((scene, i) => {
    const target = targets[i];
    if (!target) return;
    const base = scene.colorGrade
      ?? { enabled: true, exposure: 0, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0, mode: 'autonomous' as const };
    scene.colorGrade = {
      ...base, enabled: true, mode: 'autonomous',
      exposure: r3(target.exposure), contrast: Math.round(target.contrast),
      saturation: Math.round(target.saturation), warmth: Math.round(target.warmth),
      hue: Math.round(target.hue), fade: Math.round(target.fade),
    };
    softenAdvanced(scene);
    const neutral = GRADE_KEYS.every(k => Math.abs(target[k] - NEUTRAL[k]) < 0.01);
    applied.push(`scene ${i + 1}: grade ${neutral ? 'neutral (nothing earned)' : `subtle exp ${scene.colorGrade.exposure.toFixed(2)} sat ${scene.colorGrade.saturation} warmth ${scene.colorGrade.warmth} contrast ${scene.colorGrade.contrast}`}`);
  });

  /* ---- transitions: cut by default, budgeted specials ---- */
  const choices: TransitionChoice[] = scenes.map((scene, i) => i === 0
    ? { transition: 'cut', reason: 'first scene', strength: 0 }
    : transitionChoice(scene, scenes[i - 1], captions[i] ?? scene.caption,
      captions[i - 1] ?? scenes[i - 1].caption, sigs[i], sigs[i - 1], direction?.[i]));
  // Budget: at most half the joins may be non-cut (strongest kept),
  // and specials never pile up back-to-back unless both are strong.
  const joins = Math.max(0, n - 1);
  const budget = Math.ceil(joins / 2);
  let kept = 0;
  let prevKeptStrength = 0;
  choices.forEach((choice, i) => {
    if (i === 0 || scenes[i].transitionSource === 'manual') { prevKeptStrength = 0; return; }
    if (choice.strength > 0) {
      const pileUp = prevKeptStrength > 0 && !(prevKeptStrength >= 2 && choice.strength >= 2);
      if (pileUp || kept >= budget) {
        choices[i] = {
          transition: 'cut', strength: 0,
          reason: pileUp
            ? `restraint: ${choice.reason} would pile onto the previous transition — clean cut`
            : `restraint: transition budget spent — clean cut (${choice.reason})`,
        };
      } else {
        kept++;
      }
    }
    prevKeptStrength = choices[i].strength;
  });
  scenes.forEach((scene, i) => {
    if (i === 0 || scene.transitionSource === 'manual') return;
    const choice = choices[i];
    scene.transition = choice.transition;
    scene.transitionDuration = choice.duration;
    scene.transitionSource = 'smart';
    scene.transitionReason = choice.reason;
    applied.push(`scene ${i + 1}: transition ${choice.transition} (${choice.reason})`);
  });

  /* ---- effects: strong cue only, one soft matched overlay ---- */
  let prevEffect = false;
  scenes.forEach((scene, i) => {
    const s = sigs[i];
    const generated = scene.elements.filter(e =>
      e.label.startsWith('Effects /') && e.id === `${scene.id}-effects`);
    const userEffect = scene.elements.some(e =>
      e.label.startsWith('Effects /') && e.id !== `${scene.id}-effects`);
    const earned = (s.strongDark || s.strongLight) && !prevEffect;
    if (!earned || userEffect) {
      if (generated.length) {
        scene.elements = scene.elements.filter(e => !generated.includes(e));
        applied.push(`scene ${i + 1}: effects removed (no strong cue here)`);
      }
      prevEffect = false;
      return;
    }
    prevEffect = true;
    if (generated.length) {
      generated.forEach(e => { e.opacity = Math.min(e.opacity, 0.55); });
      return;
    }
    // One treatment matched to the scene: vignette for darkness/depth,
    // warm/cool light for real light. Never both stacked.
    const svg = s.strongDark
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs>`
        + `<radialGradient id="v" cx="50%" cy="46%" r="72%"><stop offset="58%" stop-color="rgba(0,0,0,0)"/><stop offset="100%" stop-color="rgba(0,0,10,0.18)"/></radialGradient></defs>`
        + `<rect width="1280" height="720" fill="url(#v)"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs>`
        + `<radialGradient id="g" cx="50%" cy="16%" r="55%"><stop offset="0%" stop-color="${s.temperature >= 0 ? 'rgba(255,196,110,0.16)' : 'rgba(140,190,255,0.13)'}"/><stop offset="100%" stop-color="rgba(0,0,0,0)"/></radialGradient></defs>`
        + `<rect width="1280" height="720" fill="url(#g)"/></svg>`;
    const maxZ = Math.max(0, ...scene.elements.map(e => e.zIndex ?? 0));
    scene.elements.push({
      id: `${scene.id}-effects`, type: 'image',
      label: s.strongDark ? 'Effects / soft vignette' : 'Effects / soft light',
      x: 0, y: 0, width: 100, height: 100, color: '#ffffff', fontSize: 30,
      opacity: 0.55, animation: 'fade', easing: 'ease-out', animDuration: 0.8, delay: 0,
      imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
      fullBleed: true, locked: true, zIndex: maxZ + 1,
    } as Scene['elements'][number]);
    applied.push(`scene ${i + 1}: effects ${s.strongDark ? 'soft vignette (darkness/depth)' : 'soft light (real light cue)'}`);
  });
}
