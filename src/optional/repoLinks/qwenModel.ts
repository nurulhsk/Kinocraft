/**
 * Shared local model for Kinocraft (owner 2026-12-24: "PulseCut-এ
 * Qwen4 add করো... separately, ও দুটো চলতেই থাকুক"; not name-only
 * like the earlier 1.7B that gave no result and was removed).
 *
 * ONE model copy serves every engine: Qwen3 4B running locally in
 * Ollama (the same local endpoint VectorForge already uses), so the
 * same weights later help VectorForge illustration plans and motion
 * plans — never separate copies per engine. PulseCut is first: the
 * model reads the WHOLE script, understands topic/emotion/meaning,
 * and returns a structured scene plan that the bridge actually
 * applies (hero, eyebrow, emotion, subject visual, palette,
 * transition, camera). If the model is not installed/running,
 * everything falls back to the existing PulseCut brain seamlessly —
 * no ON/OFF toggle, no breakage, captions/durations untouched.
 *
 * Why Ollama and not in-browser WebGPU: her machine is Ryzen 5 +
 * Vega 8 + 8GB RAM. A 4-bit Qwen3 4B is ~2.5GB; in a browser tab
 * (WebLLM/transformers.js) weights + KV cache + the editor itself
 * would fight for the same 8GB and risk tab crashes, plus a 2.5GB
 * download into browser storage. Ollama runs it natively on CPU
 * (llama.cpp), memory-mapped, shared by every engine, offline after
 * the one-time pull. Nothing leaves her computer; no cloud API.
 *
 * Setup (one time, on her Windows): install Ollama, then
 *   ollama pull qwen3:4b
 * and allow this site origin: OLLAMA_ORIGINS=https://kinocraft.vercel.app
 * (see docs/qwen-pulsecult-setup.md). After that PulseCut uses it
 * automatically whenever it is running.
 */

export type ModelEmotion = 'wonder' | 'fear' | 'joy' | 'sad' | 'urgent' | 'calm';
export type ModelTransition = 'cut' | 'dissolve' | 'slide' | 'wipe' | 'zoom' | 'dip-black' | 'blur-dissolve';
export type ModelCamera = 'static' | 'push-in' | 'pull-out' | 'pan-left' | 'pan-right' | 'tilt-up' | 'tilt-down';
export type ModelGrammar = 'subject' | 'typography' | 'comparison' | 'data' | 'concept' | 'map' | 'list';

/** One separate object layer the model wants in the scene
 * (owner verdict 2026-12-24 evening: background and object are
 * different things — objects come as separate transparent
 * PNG/SVG-style layers over a still background, many layers
 * with many objects as the line needs, each landing on its own
 * spoken word; one object + typography is not a video). */
export interface ModelPlanLayer {
  /** The concrete object, named as the line names it. */
  object: string;
  /** Spoken word in this line this layer lands on. */
  cueWord: string;
  /** What this object does in the scene, few words. */
  action: string;
}
export interface ModelPlanLine {
  i: number;
  role: 'hook' | 'setup' | 'build' | 'turn' | 'payoff' | 'close';
  emotion: ModelEmotion;
  /** The concrete thing the line is about (named, specific). */
  subject: string;
  action: string;
  /** What the illustration must show, in plain words. */
  visual: string;
  /** 1-3 words of designed type. Never the whole caption. */
  hero: string;
  eyebrow: string;
  grammar: ModelGrammar;
  transition: ModelTransition;
  camera: ModelCamera;
  /** Spoken word the main layer lands on. */
  cueWord: string;
  sfx: string | null;
  bg: string | null;
  accent: string | null;
  /** Grammar content the model itself decided (null unless the
   * grammar needs it): comparison sides, data value, list items.
   * Without these the grammar was a label the bridge could not
   * compose — brain composition ran instead. */
  left: string | null;
  right: string | null;
  /** Spoken measures for the two sides ("an hour", "six
   * minutes") so the comparison is sized by the claim, not
   * drawn equal. Null when the line gives no measures. */
  leftValue: string | null;
  rightValue: string | null;
  value: string | null;
  items: string[];
  /** Separate object layers composing the scene, in spoken
   * order. Empty when the line truly has one thing or a
   * grammar scene composes itself. */
  layers: ModelPlanLayer[];
}
export interface ModelScenePlan {
  topic: string;
  arc: string;
  bgmMood: string;
  lines: ModelPlanLine[];
  /** Which model produced this (provenance, never faked). */
  model: string;
}

export const QWEN_MODEL_PREFERENCE = ['qwen3:4b', 'qwen3:4b-instruct', 'qwen3:4b-instruct-2507'];
const OLLAMA = 'http://localhost:11434';
/** Chrome's Local Network Access rules (Chrome 142+): a public
 * HTTPS page fetching loopback must declare the target address
 * space, and the first fetch raises an Allow prompt. Without
 * the declaration the call can be blocked outright; with it
 * she gets the prompt she can Allow once. TS lib does not know
 * the field yet, hence the cast. */
const LOOPBACK = { targetAddressSpace: 'loopback' } as unknown as RequestInit;
const EMOTIONS: ModelEmotion[] = ['wonder', 'fear', 'joy', 'sad', 'urgent', 'calm'];
// Owner verdict 2026-12-24: dissolve/blur transitions are "very
// bad, not fit" for this kind of video, and wipe/zoom were
// removed from the brain's auto choice too. The schema therefore
// never offers them to the model; a cached/older plan that still
// carries one is remapped in repair (wipe's directional intent
// survives as a matched slide, the rest land on a clean cut).
const TRANSITIONS: ModelTransition[] = ['cut', 'slide', 'dip-black'];
export function normalizeModelTransition(raw: unknown): ModelTransition {
  if (raw === 'wipe') return 'slide';
  return raw === 'slide' || raw === 'dip-black' ? raw : 'cut';
}
// Transition rest budget (owner verdict 2026-12-24 night:
// "motion is same in every scene", transitions only when
// needed, not baseless every scene). Breaking only three
// identical in a row left a lazy model sliding two scenes
// of every three (slide, slide, cut, slide, slide…) and an
// alternating slide/dip-black plan transitioned EVERY
// scene. A non-cut now rests: at least one clean cut
// between transitions, and the same transition does not
// return within four scenes — unless the caption itself
// earns it (chapter/time jump/turn, or a comparison slide),
// which is the moment a transition is for. Sparse varied
// choices the model actually made stay exactly as directed.
const TRANSITION_EARNED = /\b(new chapter|chapter \w+|years? later|months? later|weeks? later|days? later|next (morning|day|night|year|spring|winter|summer)|that (night|winter|summer|spring)|by (dawn|morning|nightfall)|meanwhile|suddenly|finally|at last|but then|from then on)\b/i;
export function restModelTransitions(
  lines: ModelPlanLine[], captions: string[] = [],
): void {
  const ordered = [...lines].sort((a, b) => a.i - b.i);
  let lastKeptAt = -10;
  let lastKept: ModelTransition = 'cut';
  ordered.forEach((l, k) => {
    if (l.transition === 'cut') return;
    const earned = TRANSITION_EARNED.test(captions[l.i] ?? '') ||
      (l.transition === 'slide' && l.grammar === 'comparison');
    const gap = k - lastKeptAt;
    const keep = earned ? gap >= 1 && !(gap === 1 && l.transition === lastKept)
      : gap >= 2 && !(l.transition === lastKept && gap < 4);
    if (keep) { lastKeptAt = k; lastKept = l.transition; }
    else l.transition = 'cut';
  });
}
// Alternating-template rest (owner verdict 2026-12-24
// night: "motion is same in every scene", typography and
// background do not match the line). Consecutive-repeat
// repairs alone let a lazy model cycle two templates
// forever — eyebrow THE BOAT / THE RIVER / THE BOAT over
// children, train and women lines, or two background /
// accent colours flipping every scene — because no two
// neighbours are ever identical. A template that returns
// within four scenes rests and the brain world / section
// label carries that scene instead. A grounded eyebrow
// return (the line names the boat again), a reality
// marker, a story-position label, a comparison colour
// return, and a section colour returning after a longer
// gap are choices, not a cycle, and stay exactly as
// directed. A dropped return does not re-arm the cycle.
export function restAlternatingTemplate(
  lines: ModelPlanLine[], captions: string[] = [],
): void {
  const ordered = [...lines].sort((a, b) => a.i - b.i);
  const fold = (w: string) => w.toLowerCase()
    .replace(/ies$/, 'y').replace(/(ses|xes|zes|ches|shes)$/, 's')
    .replace(/s$/, '');
  const wordsOf = (t: string) => t.toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const POSITION = new Set(['last', 'first', 'then', 'now', 'finally',
    'turn', 'beginning', 'end', 'meanwhile', 'later', 'before',
    'after', 'chapter', 'part', 'stage', 'step', 'one', 'two',
    'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'second', 'third', 'fourth', 'fifth', 'next', 'closing',
    'opening', 'earlier', 'today', 'tonight', 'yesterday', 'dawn',
    'dusk', 'morning', 'evening', 'night', 'winter', 'summer',
    'spring', 'autumn', 'year', 'years', 'day', 'days']);
  const rgb = (h: string) => [1, 3, 5]
    .map(x => parseInt(h.slice(x, x + 2), 16));
  let seenEye = new Map<string, number>();
  let seenBg: { rgb: number[]; at: number }[] = [];
  let seenAccent: { rgb: number[]; at: number }[] = [];
  ordered.forEach((l, k) => {
    if (k > 0 && l.i !== ordered[k - 1].i + 1) {
      seenEye = new Map(); seenBg = []; seenAccent = [];
    }
    if (l.eyebrow) {
      const key = wordsOf(l.eyebrow).join(' ');
      const seenAt = seenEye.get(key);
      const eyeWords = wordsOf(l.eyebrow)
        .filter(w => w.length >= 3 && !HERO_STOP.has(w));
      const content = eyeWords.filter(w => !POSITION.has(w));
      const here = new Set(wordsOf(
        `${captions[l.i] ?? ''} ${l.subject} ${l.hero} ` +
        l.layers.map(x => x.object).join(' ')).map(fold));
      const grounded = content.length > 0 &&
        content.every(w => here.has(fold(w)));
      if (seenAt !== undefined && k - seenAt <= 4 &&
          !REALITY_EYEBROW.test(l.eyebrow) && content.length &&
          !grounded)
        l.eyebrow = '';
      else seenEye.set(key, k);
    }
    const restColour = (
      seen: { rgb: number[]; at: number }[], hex: string | null,
    ): boolean => {
      if (!hex || l.grammar === 'comparison') return false;
      const c = rgb(hex);
      if (!c.every(Number.isFinite)) return false;
      return seen.some(s => k - s.at >= 2 && k - s.at <= 4 &&
        Math.hypot(c[0] - s.rgb[0], c[1] - s.rgb[1],
          c[2] - s.rgb[2]) < 24);
    };
    if (restColour(seenBg, l.bg)) l.bg = null;
    else if (l.bg) seenBg.push({ rgb: rgb(l.bg), at: k });
    if (restColour(seenAccent, l.accent)) l.accent = null;
    else if (l.accent) seenAccent.push({ rgb: rgb(l.accent), at: k });
  });
}
// Strong caption evidence for an emotion, shared by the
// frozen-emotion repair in validateModelPlan and the
// alternating-emotion rest below: only where the caption
// itself carries the feeling may a repair move a scene
// onto it, and a scene whose caption carries it keeps it.
const EMOTION_EVIDENCE: [ModelEmotion, RegExp][] = [
  ['urgent', /\b(hurry|rushed|racing|evacuate|escape now|right now|immediately|before it'?s too late|deadline|alarm)\b/i],
  ['fear', /\b(gave way|swept (into|away|off)|terrified|trembling|trapped|collapsed|drowning|screamed|panic|choked on|afraid|frightened)\b/i],
  ['sad', /\b(never (returned|came home|came back)|died|funeral|wept|mourning|lost (their|his|her) homes?|tears|cried|grief)\b/i],
  ['joy', /\b(cheered|laughed|celebrated|dancing with joy|smiled|happy|wedding|festival)\b|\bfinally\b[^.]*\b(reached|arrived|came|got)\b/i],
  ['wonder', /\b(nobody knew|no one knew|mystery|what waited|for the first time|unbelievable|amazing|astonished)\b/i],
  ['calm', /\b(quiet|peaceful|sleeping|gentle breeze|still water)\b/i],
];
// Alternating-emotion rest (owner verdict 2026-12-24
// night: "motion is same in every scene", BGM does not
// match the scene). The frozen-emotion repair judges a
// run of one emotion, so a lazy model flipping joy/sad/
// joy/sad over neutral lines never formed a run — yet
// emotion drives the BGM section, accent, grade, type
// scale and motion pace, and sad/fear scenes fade in
// still: every second scene was a grief scene, the bed
// and colour flipping with it. A strict two-emotion
// alternation over four or more scenes is a template
// cycle, not an arc. A line whose caption carries
// evidence for its assigned emotion keeps it (a real
// celebration/loss alternation stays exactly as
// directed), a line whose caption carries evidence for
// a different emotion takes that one, and a line with
// no evidence either way rests calm instead of flipping
// the section. A single return (joy, sad, joy) is an
// arc and is untouched. The same template in period
// three (joy/sad/wonder/joy/sad/wonder over neutral
// lines) flipped the section every scene just the
// same and never formed a two-emotion alternation
// either, so a strict three-emotion cycle over two
// full turns rests by the same evidence rule; one
// turn plus a return (joy, sad, wonder, joy) is
// still an arc and stays.
export function restAlternatingEmotion(
  lines: ModelPlanLine[], captions: string[] = [],
): void {
  const ordered = [...lines].sort((a, b) => a.i - b.i);
  for (let k = 0; k < ordered.length;) {
    let end = k + 1;
    for (const period of [2, 3]) {
      const cycle = ordered.slice(k, k + period)
        .map(l => l.emotion);
      if (cycle.length < period ||
          new Set(cycle).size !== period ||
          ordered[k + period - 1].i !== ordered[k].i + period - 1)
        continue;
      let run = k + period;
      while (run < ordered.length &&
          ordered[run].i === ordered[run - 1].i + 1 &&
          ordered[run].emotion === cycle[(run - k) % period])
        run++;
      if (run - k >= period * 2 && run > end) end = run;
    }
    if (end - k >= 4) {
      for (let j = k; j < end; j++) {
        const cap = captions[ordered[j].i] ?? '';
        const assigned = EMOTION_EVIDENCE
          .find(([e]) => e === ordered[j].emotion);
        if (assigned && assigned[1].test(cap)) continue;
        const contrary = EMOTION_EVIDENCE
          .find(([e, re]) => e !== ordered[j].emotion && re.test(cap));
        ordered[j].emotion = contrary ? contrary[0] : 'calm';
      }
      k = end;
    } else k++;
  }
}
// Frozen/alternating action rest (owner verdict
// 2026-12-24 night: "motion is same in every scene").
// Subject, eyebrow, colour, emotion, transition and
// type-grammar templates all rest when a lazy model
// cycles them, but the action field never did: probe
// showed "waits quietly" on all six neutral lines, and
// a waits/stands alternation, passing untouched. The
// action is the pose in the beyond-library draw prompt,
// so every drawn subject arrived in the same still pose
// whatever the line said it was doing. An action that
// returns within four scenes rests (cleared — the spoken
// line's own verb then carries pose and motion) unless
// the caption itself grounds it: a real waiting sequence
// whose lines say "waited quietly" keeps its action
// every scene. A return after a longer gap is a motif
// coming back, not a cycle, and stays. Layer actions
// rest the same way across scenes, and two layers in
// one scene do not share one ungrounded pose.
const ACTION_IRREGULAR: Record<string, string> = {
  stood: 'stand', sat: 'sit', ran: 'run', rang: 'ring',
  sang: 'sing', flew: 'fly', grew: 'grow', fell: 'fall',
  rose: 'rise', woke: 'wake', slept: 'sleep', wept: 'weep',
  went: 'go', came: 'come', took: 'take', brought: 'bring',
  caught: 'catch', taught: 'teach', thought: 'think',
  swam: 'swim', sank: 'sink', drank: 'drink', began: 'begin',
  broke: 'break', chose: 'choose', drove: 'drive',
  forgot: 'forget', hid: 'hide', kept: 'keep', left: 'leave',
  lost: 'lose', met: 'meet', paid: 'pay', rode: 'ride',
  shook: 'shake', sold: 'sell', sent: 'send', spoke: 'speak',
  stole: 'steal', told: 'tell', tore: 'tear', wore: 'wear',
  won: 'win', wrote: 'write', lit: 'light', fed: 'feed',
  held: 'hold', heard: 'hear', built: 'build', dug: 'dig',
  hung: 'hang', laid: 'lay', led: 'lead', lent: 'lend',
  meant: 'mean', shone: 'shine',
  shot: 'shoot', shut: 'shut', spent: 'spend', spun: 'spin',
  stuck: 'stick', struck: 'strike', swept: 'sweep',
  understood: 'understand', withdrew: 'withdraw',
};
export function restFrozenAction(
  lines: ModelPlanLine[], captions: string[] = [],
): void {
  const ordered = [...lines].sort((a, b) => a.i - b.i);
  const wordsOf = (t: string) => t.toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const fold = (w: string): string => {
    if (ACTION_IRREGULAR[w])
      return ACTION_IRREGULAR[w].replace(/e$/, '');
    return w.replace(/ies$/, 'y').replace(/ied$/, 'y')
      .replace(/(ing|edly|ed|ly)$/, '')
      .replace(/(ch|sh|x|z)es$/, '$1')
      .replace(/sses$/, 'ss')
      .replace(/(?<!s)s$/, '').replace(/e$/, '');
  };
  const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of',
    'to', 'in', 'on', 'at', 'by', 'with', 'from', 'into',
    'over', 'under', 'its', 'it', 'is', 'are', 'was', 'were']);
  const grounded = (action: string, caption: string): boolean => {
    const cap = new Set(wordsOf(caption).map(fold));
    const content = wordsOf(action).filter(w => !STOP.has(w));
    if (!content.length) return true;
    const hits = content.filter(w => cap.has(fold(w))).length;
    return hits * 2 > content.length;
  };
  let seenLine = new Map<string, number>();
  let seenLayer = new Map<string, number>();
  ordered.forEach((l, k) => {
    if (k > 0 && l.i !== ordered[k - 1].i + 1) {
      seenLine = new Map(); seenLayer = new Map();
    }
    const cap = captions[l.i] ?? '';
    if (l.action) {
      const key = wordsOf(l.action).join(' ');
      const seenAt = seenLine.get(key);
      if (seenAt !== undefined && k - seenAt <= 4 &&
          !grounded(l.action, cap)) l.action = '';
      else seenLine.set(key, k);
    }
    const inScene = new Set<string>();
    for (const layer of l.layers) {
      if (!layer.action) continue;
      const key = wordsOf(layer.action).join(' ');
      const seenAt = seenLayer.get(key);
      if ((inScene.has(key) ||
           (seenAt !== undefined && k - seenAt <= 4)) &&
          !grounded(layer.action, cap)) layer.action = '';
      else { seenLayer.set(key, k); inScene.add(key); }
    }
  });
}
// Frozen structured-grammar rest (owner verdict
// 2026-12-24 night: "motion is same in every scene",
// one template repeating). Type grammar (typography/
// concept) already rests when a lazy model freezes it,
// but the structured grammars never did: probe showed
// list cards on all six neutral narration lines (boat/
// river/lighthouse as a "list"), a comparison of boat
// vs lighthouse, a map pin on "rain" and "noon", and a
// list/comparison alternation — every one passing,
// because the content was grounded in the line. Grounded
// is not earned: a joined narration line naming three
// things is a composed scene, not a list; two things
// beside each other are not a comparison; a place named
// in passing is not a map. A run of four or more
// structured scenes (list/comparison/data/map in any
// dress) is a template, not direction: the first scene
// keeps its grammar, and a later scene keeps its own
// only where the caption itself earns it — a spoken
// series for a list, comparative language or measured
// sides for a comparison, a measure that is the claim
// for data, route language for a map. An unearned
// later scene demotes to a subject scene composing its
// grounded things as separate layers in spoken order,
// which is the scene the line actually asked for. A
// short structured section (three or fewer) and a
// genuinely structured script whose lines earn their
// grammar stay exactly as directed.
export function restFrozenGrammar(
  lines: ModelPlanLine[], captions: string[] = [],
): void {
  const ordered = [...lines].sort((a, b) => a.i - b.i);
  const structured = (g: ModelGrammar) =>
    g === 'list' || g === 'comparison' || g === 'data' ||
    g === 'map';
  const earned = (l: ModelPlanLine): boolean => {
    const cap = captions[l.i] ?? '';
    switch (l.grammar) {
      case 'list':
        return (/,/.test(cap) && /\b(and|or)\b/i.test(cap)) ||
          /:/.test(cap) ||
          /\b(first|second|third|finally|then)\b[^.]*\b(then|finally|next)\b/i
            .test(cap);
      case 'comparison':
        return /\b(than|versus|vs|compared|comparison|difference|instead of|rather than|twice|double|half as)\b/i
            .test(cap) ||
          (l.leftValue !== null && l.rightValue !== null) ||
          (/\bold\b/i.test(l.left ?? '') &&
           /\bnew\b/i.test(l.right ?? '')) ||
          (/\bnew\b/i.test(l.left ?? '') &&
           /\bold\b/i.test(l.right ?? ''));
      case 'data':
        return /%|\bpercent\b/i.test(cap) ||
          /\b(rose|risen|fell|fallen|grew|grown|dropped|climbed|reached|total|average|rate|share|doubled|halved)\b/i
            .test(cap);
      case 'map':
        return /\bfrom\b[^.]*\bto\b/i.test(cap) ||
          /\b(route|journey|north|south|east|west|miles|kilometres|kilometers|distance|border)\b/i
            .test(cap);
      default:
        return true;
    }
  };
  const headWord = (t: string) => t.toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
    .filter(w => w && !/^(a|an|the)$/.test(w)).pop() ?? t;
  for (let k = 0; k < ordered.length;) {
    let end = k + 1;
    while (end < ordered.length &&
        structured(ordered[end].grammar) &&
        ordered[end].i === ordered[end - 1].i + 1) end++;
    if (structured(ordered[k].grammar) && end - k >= 4) {
      for (let j = k + 1; j < end; j++) {
        const l = ordered[j];
        if (earned(l)) continue;
        const objects = (l.grammar === 'list' ? l.items
          : l.grammar === 'comparison'
            ? [l.left ?? '', l.right ?? '']
            : [l.subject]).filter(Boolean);
        l.grammar = 'subject';
        l.left = null; l.right = null;
        l.leftValue = null; l.rightValue = null;
        l.value = null; l.items = [];
        if (objects.length) {
          l.subject = objects[0];
          l.visual = objects.join(' ');
          l.cueWord = headWord(objects[0]);
          if (l.layers.length < 2)
            l.layers = objects.map(object => ({
              object, cueWord: headWord(object), action: '',
            }));
        }
      }
    }
    k = end;
  }
}
const CAMERAS: ModelCamera[] = ['static', 'push-in', 'pull-out', 'pan-left', 'pan-right', 'tilt-up', 'tilt-down'];
const GRAMMARS: ModelGrammar[] = ['subject', 'typography', 'comparison', 'data', 'concept', 'map', 'list'];
const ROLES: ModelPlanLine['role'][] = ['hook', 'setup', 'build', 'turn', 'payoff', 'close'];
const GENERIC_HERO = /^(object|space|thing|scene|visual|image|picture|topic|subject)$/i;
// A true symbol/synonym of a spoken word may stand for it
// (clock over time, solar panel over clean energy) — for the
// subject and for a composed layer alike. An object touching
// nothing spoken is invented, however pretty.
const SYMBOL_OF: Record<string, string[]> = {
  clock: ['time', 'hour', 'minute', 'deadline', 'year'],
  hourglass: ['time', 'hour', 'minute', 'deadline'],
  mountain: ['everest', 'himalaya', 'peak', 'summit'],
  heart: ['love', 'affection', 'romance'],
  bulb: ['idea', 'invention', 'thinking', 'thought'],
  lightbulb: ['idea', 'invention', 'thinking', 'thought'],
  scale: ['justice', 'balance', 'fairness', 'weigh', 'law'],
  seed: ['growth', 'grow', 'future', 'beginning', 'plant'],
  sprout: ['growth', 'grow', 'future', 'beginning'],
  chart: ['rate', 'inflation', 'economy', 'growth', 'percent', 'data', 'market', 'price', 'profit', 'revenue'],
  graph: ['rate', 'inflation', 'economy', 'growth', 'percent', 'data', 'market', 'price', 'profit', 'revenue'],
  solar: ['clean', 'renewable', 'green', 'energy', 'power', 'climate', 'sustainable', 'sun', 'sunlight'],
  turbine: ['clean', 'renewable', 'green', 'energy', 'power', 'climate', 'wind'],
  globe: ['world', 'planet', 'climate', 'global', 'earth'],
  key: ['success', 'unlock', 'solution', 'access', 'secret'],
  door: ['opportunity', 'future', 'chance', 'beginning'],
  compass: ['direction', 'lost', 'journey', 'guide', 'path'],
  anchor: ['stability', 'hope', 'steady', 'safety'],
  candle: ['hope', 'memory', 'prayer', 'remembrance'],
  tree: ['growth', 'root', 'family', 'nature', 'life'],
  boat: ['ferry', 'ship', 'harbour', 'harbor', 'sea', 'ocean', 'voyage', 'journey'],
  ship: ['ferry', 'boat', 'harbour', 'harbor', 'sea', 'ocean', 'voyage', 'titanic'],
  vehicle: ['car', 'bus', 'truck', 'traffic', 'road'],
  house: ['home', 'family', 'shelter'],
  home: ['house', 'family', 'shelter'],
  bicycle: ['bike', 'cycling', 'ride'],
  bike: ['bicycle', 'cycling', 'ride'],
  airplane: ['plane', 'flight', 'airport', 'fly'],
  plane: ['airplane', 'flight', 'airport'],
  elephant: ['memory', 'remember', 'forget'],
  volcano: ['anger', 'erupt', 'fury'],
  storm: ['trouble', 'anger', 'fear', 'doubt', 'crisis'],
  sunrise: ['hope', 'beginning', 'future', 'dawn', 'morning'],
  bridge: ['connection', 'connect', 'gap', 'divide', 'link'],
  river: ['flow', 'journey', 'stream'],
  lighthouse: ['guide', 'hope', 'warning', 'shore', 'coast'],
};
/** An eyebrow carrying a reality marker is meaning, not a
 * stuck template: two TO COME / IMAGINED scenes in a row
 * must both keep it, or the second draws as present fact. */
const REALITY_EYEBROW = /^(APPARITION|IMAGINED|DREAMED|HOPED|IF|AS IF|EXAMPLE|TOMORROW|TO COME|WONDERED|ASKED|SUPPOSED|FEARED|EXPECTED|PLANNED|PROMISED|WANTED|CLAIMED|SOUGHT|AWAITED|REMEMBERED|MIGHT|REPORTED|LEGEND|VISION|IN THE (STORY|FILM|PAINTING|POSTER|SONG|POEM|PHOTO|PICTURE|MAP|LETTER|MESSAGE|NEWSPAPER|BOOK|STORYBOOK|CARTOON|VIDEO|ADVERTISEMENT|DIARY|JOURNAL|NOTEBOOK|EMAIL|MIRROR|REFLECTION|PODCAST|SPEECH|LECTURE|SERMON|HYMN|SIMULATION|GAME|MODEL|ABSTRACT|MURAL|TAPESTRY|ILLUSTRATION|DRAWING|SKETCH|FOOTAGE|RECORDING|BROADCAST|EPISODE|CHAPTER|BALLAD|VERSION|CHRONICLE|ALBUM|PORTRAIT|MANUSCRIPT|SCROLL|ENGRAVING|FRESCO|MOSAIC|COMIC|OPERA|ANTHEM|ARCHIVE|INSCRIPTION|CANVAS|PRINT|SCULPTURE|STATUE|RELIEF|CARVING|MINIATURE|DIORAMA|HOLOGRAM|SILHOUETTE|TATTOO|GRAFFITI|BILLBOARD|TEXTBOOK|ATLAS|DIAGRAM|CATALOGUE|CATALOG|BROCHURE|EMBROIDERY|QUILT|COIN|STAMP|BANKNOTE|LOGO|EMBLEM|FLAG|WATERMARK|MANGA|ANIME|WOODCUT|LITHOGRAPH|SCREENPRINT|NEEDLEWORK|METAVERSE|PUZZLE|STAINED GLASS|CHESS SET|SNOW GLOBE|CROSS-STITCH|DOODLE|KNITTING|CROCHET|SLIDESHOW|PRESENTATION|WEBINAR|LIVESTREAM|INFOGRAPHIC|TIMELINE|WHITEBOARD|CHALKBOARD|NOTICEBOARD|STORYBOARD|WEBPAGE|WEBSITE|BLOG|NEWSLETTER|MAGAZINE|PAMPHLET|LEAFLET|FLYER|WORKSHEET|HANDBOOK|COOKBOOK|DICTIONARY|UPLOAD|POST|APP|DASHBOARD|NOTIFICATION|CALENDAR|SPREADSHEET|DATABASE|SCREENSHOT|THUMBNAIL|MEME|EMOJI|STICKER|WALLPAPER|SCREENSAVER|SUBTITLE|CAPTION|TRANSCRIPT|CONTRACT|INVOICE|RECEIPT|TICKET|PASSPORT|TEXT|CHART|GRAPH|TABLE|LIST|MENU|FORM|FILE|FOLDER|RECORD|REGISTER|LEDGER|DIRECTORY|FEED|CHAT|INBOX|PROFILE|REEL|CLIP|GIF|ANIMATION|AVATAR|ICON|SIGN|LABEL|COVER|PAGE|PICTURE|WORKBOOK|SCRAPBOOK|SKETCHBOOK|ENCYCLOPEDIA|ALMANAC|YEARBOOK|LOGBOOK|GUESTBOOK|SONGBOOK|GUIDEBOOK|PHRASEBOOK|RULEBOOK|PLAYBOOK|THESAURUS|ANTHOLOGY|GAZETTE|BULLETIN|GAZETTEER|SEARCH|STENCIL|ROADMAP|ITINERARY|TIMETABLE|SCHEDULE|AGENDA|MINUTES|MEMO|SYLLABUS|CURRICULUM|ROSTER|ROTA|OUTLINE|PLAYLIST|WISHLIST|WATCHLIST|WAITLIST|SHORTLIST|BOOKMARK|BACKLOG|INDEX|GLOSSARY|APPENDIX|BIBLIOGRAPHY|CREDITS|TRAILER|TEASER|DEMO|PROTOTYPE|MOCKUP|CERTIFICATE|DIPLOMA|LICENCE|LICENSE|PERMIT|VISA|TESTAMENT|DEED|PATENT|AFFIDAVIT|SUMMONS|WARRANT|PETITION|VERDICT|DECREE|TREATY|AGREEMENT|PRESCRIPTION|SCRIPTURE|PSALM|VERSE|SCREENPLAY|LIBRETTO|SCRIPT|SCORE|SCHEMATIC|FLOWCHART|CROSSWORD|SUDOKU|CHESSBOARD|DARTBOARD|SCOREBOARD|LEADERBOARD|SIGNBOARD|PLACARD|BANNER|HOARDING|SYMPHONY|SONATA|CONCERTO|ARIA|DUET|QUARTET|CHANT|CAROL|LULLABY|RHYME|STANZA|COUPLET|HAIKU|SONNET|EPIC|SAGA|HEADLINE|EDITORIAL|COLUMN|REVIEW|INTERVIEW|OBITUARY|PARAGRAPH|FOOTNOTE|ARTICLE|ESSAY|THESIS|DISSERTATION|MONOGRAPH|TREATISE|BALLET|MUSICAL|CONCERT|RECITAL|PERFORMANCE|SHOW|REVUE|PANTOMIME|PAGEANT|CIRCUS|CABARET|VAUDEVILLE|ORATORIO|CANTATA|REQUIEM|OVERTURE|MEMOIR|BIOGRAPHY|AUTOBIOGRAPHY|PARABLE|ALLEGORY|ANECDOTE|LIMERICK|ODE|ELEGY|SATIRE|PARODY|NOVELLA|TESTIMONIAL|CONFESSION|APOLOGY|MANIFESTO)|IN (FANTASY|FICTION|THEORY|PRINCIPLE|VIRTUAL REALITY)|ON PAPER|ON TELEVISION|ON THE RADIO|ON THE SCREEN|PROPOSED|PREDICTED|FORMER|MAYBE|PROBABLY|PRETENDED|NEEDED|BELIEVED|THOUGHT|SEEMED|CANCELLED)\b/;

// Prompt budget (real-model readiness, 2026-12-24): this prompt
// is sent on EVERY chunk. The earlier 21.8k-char version (~5.5k
// tokens of exhaustive example lists) plus a 10-line chunk plus
// the output budget overflowed num_ctx 8192, so Ollama would
// truncate context mid-plan, and prefill alone taxed her Ryzen 5
// CPU per chunk. The exhaustive lists live in the repair code
// below, which enforces them whatever the model returns; the
// prompt only has to teach the principle. Keep it under ~6.5k
// chars - a test guards the budget.
export const QWEN_SYSTEM_PROMPT = `You are the director brain inside PulseCut, an auto-video maker. You read a whole voiceover script (numbered caption lines) and decide how each line becomes a scene.

Rules you must follow:
- Style is simple flat icon/illustration/typography design. Never realistic people, houses, water or jungle.
- The visual must show the line's core meaning specifically. "Everest under the sea" = a huge mountain submerged in ocean, not a tree shape. A metaphor is pictured as the idea, not the literal words. Subject and visual must belong to this line - an unrelated object (a festival market over corporations, a rocket over interest rates) is worse than honest typography.
- Typography only when needed: hero is 1-3 needed words (a name, number, question or concept the objects cannot say), eyebrow only when it adds where we are. When the objects carry the scene, leave hero and eyebrow empty - unnecessary type over a composed scene is wrong. NEVER the whole caption, never a random word the line does not name. Keep fields short: subject at most 4 words, action at most 6, visual at most 14 words.
- Every scene gets equal care, first to last. Framing, camera and composition visibly change as meaning develops; the topic world stays recognisable in every scene. The subject sits inside the frame with margin around it, never filling the whole screen.
- Transitions are earned by meaning and mostly clean cuts: cut is the default, slide only for a comparison or a journey continuing sideways, dip-black only for a real chapter/world change. Never dissolve, blur, wipe or zoom.
- Camera is static by default. Move it only when the line earns it (tilt down for a descent, pan for a journey, a slight push-in for a question/reveal, pull-out for a conclusion), one axis at a time, gently. Stillness is a decision, not a failure.
- Compose with layers: background is separate and still; every object is its own transparent layer over it, never baked into the background. When the line joins things ("the boat crossed the river past the lighthouse"), give layers: 2-4 objects the line names, each with the spoken cueWord it lands on and its action, in spoken order, so the scene builds word by word. One object plus typography is not enough when the line names more. Nothing from a future line appears early.
- Negation is meaning, contractions included: a thing the line says is absent ("no bridge", "it wasn't a ferry", "the train never came", "the bridge was never built") must not be drawn as present in subject, visual, hero or action - use typography/concept for the absence. Never SFX for a sound the line says did not happen ("the bell didn't ring", "the rain stopped", "the bell almost rang", a dreamed sound).
- Reality: a subject the line only imagines, dreams, hopes for, asks or wonders about, supposes, fears, expects, plans, promises, wants, claims, searches or waits for, remembers, reports, believes or thinks seemed so, wishes, pretends, needs, calls former, or places in the future - or puts inside a story, film, painting, song, letter, report, plan, screen, simulation, theory, legend or memory - is NOT present fact. It may be pictured as that imagined/asked/coming thing, but the eyebrow must carry its marker (IMAGINED, DREAMED, HOPED, ASKED, WONDERED, SUPPOSED, FEARED, EXPECTED, PLANNED, PROMISED, WANTED, CLAIMED, SOUGHT, AWAITED, REMEMBERED, REPORTED, BELIEVED, SEEMED, PRETENDED, NEEDED, FORMER, TOMORROW, TO COME, IF, MAYBE, IN THE STORY, IN THE FILM, IN THE PAINTING, IN THE SONG, IN THE LETTER, IN THE REPORT, IN THE PLAN, IN THE SCREEN, IN THE SIMULATION, IN THEORY, ON PAPER, AS IF, EXAMPLE), never bare present type. A thing that never came, that they lacked, that remained unbuilt, or named with an absence adjective ("an unbuilt bridge", "a missing boat", "a vanished lighthouse") is absent: typography "No boat", not the arriving thing. But a present definite thing ("she described the boat beside her"), a long-awaited thing that has arrived, a past routine ("the boat would wait every dawn"), a boat travelling ("going to Chittagong"), an unsent letter, a forgotten boat, and a missing part ("the missing mast") are present and stay bare.
- BGM mood follows the whole arc and its sections. SFX only for a real named event the line asserts happened or is happening, else null - a sound your own visual invents (a bell over a quiet harbour), or one only imagined, asked about, conditional, claimed or in the future, is not an event.
- Grammar content is yours to decide: comparison needs left+right (few words each) and leftValue+rightValue when the line measures them, copied exactly and never crossed; data needs value (the exact measure from the line); list needs items (2-4 short items in spoken/rank order); map needs subject = the place only, never a person or an abstraction. Other grammars omit left/right/leftValue/rightValue/value/items entirely - do not spend tokens writing nulls.
- Grounding: never name a person, place or landmark the script has not named by that line. Copy every measure whole, with its qualifier, range, sign, rate, fraction and unit ("more than fifty percent", "between forty and fifty percent", "minus five degrees", "five litres per day", "one in five") - the bare number is a different claim. A figure that is only a goal, forecast, maybe, if, claim, schedule or future ("will fifty percent") is not asserted fact: copy its marker with it in value and hero. A past-tense asserted figure stays bare. A trailing "or more / or so / estimated" becomes its bound, never bare fact.
- cueWord: when SFX sounds, the event verb ("rang"); otherwise the subject/hero word or action verb from the line - never an unrelated trailing word that would land the layer after the line has passed.
- bg/accent are hex colours forming one coherent world that evolves with emotion; consecutive scenes must differ, and white hero type must stay readable on bg.
Reply with JSON only, matching the schema.`;

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    topic: { type: 'string' }, arc: { type: 'string' }, bgmMood: { type: 'string' },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          i: { type: 'integer' }, role: { type: 'string', enum: ROLES },
          emotion: { type: 'string', enum: EMOTIONS },
          subject: { type: 'string' }, action: { type: 'string' }, visual: { type: 'string' },
          hero: { type: 'string' }, eyebrow: { type: 'string' },
          grammar: { type: 'string', enum: GRAMMARS },
          transition: { type: 'string', enum: TRANSITIONS },
          camera: { type: 'string', enum: CAMERAS },
          cueWord: { type: 'string' },
          sfx: { type: ['string', 'null'] }, bg: { type: ['string', 'null'] }, accent: { type: ['string', 'null'] },
          left: { type: ['string', 'null'] }, right: { type: ['string', 'null'] },
          leftValue: { type: ['string', 'null'] }, rightValue: { type: ['string', 'null'] },
          value: { type: ['string', 'null'] }, items: { type: 'array', items: { type: 'string' } },
          layers: { type: 'array', items: { type: 'object', properties: {
            object: { type: 'string' }, cueWord: { type: 'string' }, action: { type: 'string' },
          }, required: ['object', 'cueWord'] } },
        },
        // Grammar-content fields are NOT required: forcing the
        // model to decode "left":null,"right":null,... on every
        // subject line burned ~a quarter of her CPU decode time
        // writing empties (first real run: minutes per chunk,
        // partial plans, most scenes unchanged). Omitted =
        // validate defaults null/[] exactly as before; comparison/
        // data/list lines still carry them when the grammar
        // needs them (prompt says so, repair demotes if absent).
        required: ['i', 'role', 'emotion', 'subject', 'action', 'visual', 'hero', 'eyebrow', 'grammar', 'transition', 'camera', 'cueWord', 'sfx', 'bg', 'accent'],
      },
    },
  },
  required: ['topic', 'arc', 'bgmMood', 'lines'],
} as const;

const hex = (v: unknown): string | null =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toUpperCase() : null;
const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

/** A dash range is a span, not a sum (blind probe): "40-50
 * percent" tokenised to 40 + 50 and filled the data bar to
 * 90%, and a "2-3 tonnes" crane sized at 5. Expand digit and
 * word ranges before tokenising — but never a compound number:
 * "twenty-five" (tens + ones) is one amount, not a range. */
const expandDashRange = (t: string, style: 'to' | 'between'): string => {
  const join = style === 'to' ? '$1 to $2' : 'between $1 and $2';
  const ones = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen';
  const tens = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
  return t
    .replace(/(\d+(?:\.\d+)?\s*(?:%|percent))\s*[-–—]\s*(-?\d+(?:\.\d+)?\s*(?:%|percent))/g, join)
    .replace(/(\d+(?:\.\d+)?)\s*[-–—]\s*(-?\d+(?:\.\d+)?)/g, join)
    .replace(new RegExp(`\\b(${tens})\\s*[-–—]\\s*(${tens})\\b`, 'g'), join)
    .replace(new RegExp(`\\b(${ones})\\s*[-–—]\\s*(${tens}|${ones})\\b`, 'g'), join);
};

/** Compound spoken units are one unit, not separate words the
 * measure scan can tear apart: "parts per million" dropped
 * outright, "millimetres of mercury" read as a length, and
 * "metres per second squared" only sized by bare-count luck.
 * The same normalization feeds caption grounding and value
 * parsing, so a measure the line speaks is the measure the
 * model is allowed to copy. */
const countedNounPhrase = (phrase: string): boolean => {
  const words = phrase.split(' ');
  if (words.some(w => w in UNIT || COUNT_NOUN_STOP.has(w))) return false;
  if (words.length === 1) return true;
  // An adjective may lead the counted noun ("ten dairy
  // goats a day", "ten small dairy goats every day" drew
  // honest-equal or dropped — only the bare noun form was
  // read as a rate). The head must read plural and the
  // adjectives must not read as verbs, so a clause like
  // "ten goats grazed a day" never becomes a rate.
  const head = words[words.length - 1];
  return (/(?:s|people|men|women|children)$/.test(head)) &&
    words.slice(0, -1).every(w => !/(?:ed|ing)$/.test(w));
};
const normalizeCompoundUnits = (t: string): string => t
  // Named scales are one unit each (blind probe): "six on
  // the Richter scale" drew linearly at 0.857 against seven
  // and equal against "magnitude six"; "f two point eight"
  // against "f five point six" drew 0.5 when the smaller
  // f-number lets in four times the light; "720p" against
  // "1080p" drew 0.667 for a pixel-area claim of 0.444.
  .replace(/\bon the richter scale\b/g, 'richter')
  .replace(/\brichter scale\b/g, 'richter')
  .replace(/\bbeaufort scale\b/g, 'beaufort')
  // A rate denominator is spoken many ways, not only "per"
  // (blind probe): "twenty metres a second" against
  // thirty-six kilometres per hour, "ten litres a minute",
  // "ten dollars an hour", "twenty rupees a kilo", "ten
  // eggs a day", "five percent a year", "ten litres every
  // day", "ten dollars each hour" and "ten litres daily"
  // all drew honest-equal, and "three times a day" dropped
  // outright — the a/every/each/daily denominator was never
  // read as a rate. Rewrite those forms to the per-form the
  // parser already sizes, in caption grounding and value
  // parsing alike. The word before a/an/every/each must be
  // a unit (or times/twice/once/percent), or a counted noun
  // with its amount, so "a quarter of an hour" and "half
  // an hour" — where of/half leads — never become rates.
  .replace(/\b(hourly|daily|weekly|monthly|yearly|annually)\b/g,
    (_m, w: string) => `per ${{ hourly: 'hour', daily: 'day', weekly: 'week',
      monthly: 'month', yearly: 'year', annually: 'year' }[w]}`)
  .replace(/\b([a-z%]+) every other ([a-z]+)\b/g, (m, prev: string, denom: string) =>
    (prev in UNIT || /^(times|twice|once|percent)$/.test(prev)) &&
      UNIT[denom]?.[0] === 'time' ? `${prev} per two ${denom}` : m)
  .replace(/\b([a-z%]+) every (\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) ([a-z]+)\b/g,
    (m, prev: string, amt: string, denom: string) =>
      (prev in UNIT || /^(times|twice|once|percent)$/.test(prev)) &&
        UNIT[denom]?.[0] === 'time' ? `${prev} per ${amt} ${denom}` : m)
  .replace(/\b([a-z%]+) (?:a|an|every|each) (square |cubic )?([a-z]+)\b/g,
    (m, prev: string, shape: string | undefined, denom: string) => {
      const denomFamily = UNIT[denom]?.[0];
      const rateDenom = denomFamily !== undefined &&
        /^(time|mass|volume|length|area|data|energy)$/.test(denomFamily);
      if ((prev in UNIT || /^(times|twice|once|percent)$/.test(prev)) && rateDenom)
        return `${prev} per ${shape ?? ''}${denom}`;
      // A price per thing: "ten dollars a ticket", "sixty
      // rupees a dozen" — currency before a/an names the
      // denominator thing, not a following noun phrase.
      if (!shape && UNIT[prev] &&
          /^(usd|inr|bdt|eur|gbp)$/.test(UNIT[prev][0]) &&
          !COUNT_NOUN_STOP.has(denom))
        return `${prev} per ${denom}`;
      return m;
    })
  .replace(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|lakh|million|crore) ([a-z]+(?: [a-z]+){0,2}) (?:a|an|every|each) (seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/g,
    (m, amt: string, noun: string, denom: string) =>
      countedNounPhrase(noun) ? `${amt} ${noun} per ${denom}` : m)
  .replace(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|lakh|million|crore) ([a-z]+(?: [a-z]+){0,2}) every other (seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/g,
    (m, amt: string, noun: string, denom: string) =>
      countedNounPhrase(noun) ? `${amt} ${noun} per two ${denom}` : m)
  .replace(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|lakh|million|crore) ([a-z]+(?: [a-z]+){0,2}) every (\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/g,
    (m, amt: string, noun: string, damt: string, denom: string) =>
      countedNounPhrase(noun) ? `${amt} ${noun} per ${damt} ${denom}` : m)
  // Context names the scale (blind probe): the same words
  // are different quantities with their context attached,
  // and every one dropped outright or drew linear/equal —
  // "magnitude one star" against magnitude six (a hundred
  // times the brightness, and the smaller number is the
  // brighter), "apparent magnitude two" against seven,
  // "magnitude six earthquake" against seven (equal, the
  // trailing noun broke the span), "three stops brighter"
  // against one stop (linear 3 for a fourfold light claim),
  // "category three hurricane" against five, "force six
  // wind" against force twelve, and "four k video" against
  // ten eighty p (clamped/inverted; 4k followers must stay
  // a follower count, so the video context is required).
  .replace(/\b(?:apparent|stellar|absolute|star) magnitude ((?:minus )?(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: point (?:\d|one|two|three|four|five|six|seven|eight|nine))?)\b/g, 'starmagnitude $1')
  .replace(/\bmagnitude ((?:minus )?(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: point (?:\d|one|two|three|four|five|six|seven|eight|nine))?) star\b/g, 'starmagnitude $1')
  .replace(/\bmagnitude ((?:minus )?(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: point (?:\d|one|two|three|four|five|six|seven|eight|nine))?) (?:earthquake|quake)\b/g, 'richter $1')
  .replace(/\bstops? brighter\b/g, 'stopbright')
  .replace(/\bstops? darker\b/g, 'stopdark')
  .replace(/\bphotographic stops?\b/g, 'stopbright')
  .replace(/\bstops? of light\b/g, 'stopbright')
  .replace(/\bhurricane category (\d+(?:\.\d+)?|one|two|three|four|five)\b/g, 'hurricanecategory $1')
  .replace(/\bcategory (\d+(?:\.\d+)?|one|two|three|four|five) hurricane\b/g, 'hurricanecategory $1')
  .replace(/\b(?:wind|gale|breeze|storm) force (\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, 'beaufort $1')
  .replace(/\bforce (\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:wind|gale|breeze|storm)\b/g, 'beaufort $1')
  .replace(/\b(?:8|eight)[\s-]*k (?:video|resolution|screen|display|footage|camera|monitor|tv|television)\b/g, '4320 pixelheight')
  .replace(/\b(?:4|four)[\s-]*k (?:video|resolution|screen|display|footage|camera|monitor|tv|television)\b/g, '2160 pixelheight')
  .replace(/\bf per (?=\d)/g, 'fstop ')
  .replace(/\bf(\d)/g, 'fstop $1')
  .replace(/\bf (?=(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|twenty)\b)/g, 'fstop ')
  .replace(/\b(\d{3,4})p (?:video|resolution|screen|display|footage|camera|monitor|tv|television)\b/g, '$1 pixelheight')
  .replace(/\bp (?:video|resolution|screen|display|footage|camera|monitor|tv|television)\b/g, 'p')
  .replace(/\b(\d{3,4})p\b/g, '$1 pixelheight')
  // Imperial volume is not US volume (blind probe): "two
  // imperial gallons" against one (US) gallon drew 2 for a
  // 2.4 claim — the imperial word was ignored. Colloquial
  // link speed is bits, not bytes: "ten megs per second"
  // against twenty megabits per second drew equal; a file's
  // megs/gigs stay bytes in the unit table below.
  .replace(/\bimperial[\s-]+gallons?\b/g, 'imperialgallons')
  .replace(/\bimperial[\s-]+pints?\b/g, 'imperialpints')
  .replace(/\bimperial[\s-]+quarts?\b/g, 'imperialquarts')
  .replace(/\bmegs? per second\b/g, 'megabits per second')
  .replace(/\bgigs? per second\b/g, 'gigabits per second')
  .replace(/\beuro[\s-]+cents?\b/g, 'eurocents')
  .replace(/\bbaker'?s[\s-]+dozen\b/g, 'bakersdozen')
  .replace(/\bpounds? sterling\b/g, 'gbp')
  .replace(/\blight[\s-]+years?\b/g, 'lightyears')
  .replace(/\bfluid[\s-]+ounces?\b/g, 'fluidounces')
  .replace(/\bastronomical[\s-]+units?\b/g, 'astronomicalunits')
  .replace(/\brevolutions? per minute\b/g, 'rpm')
  .replace(/\bbeats per minute\b/g, 'bpm')
  // Spelled compound rate/charge units are one unit each
  // (blind probe): "twenty-four frames per second",
  // "three hundred dots per inch", "five thousand milliamp
  // hours", "five hundred watt hours", "one hundred words
  // per minute" and "ten breaths per minute" all dropped
  // outright and drew equal — the head noun (frames, dots,
  // words) is not measure vocab, and milliamp/watt plus
  // hours tore into current/power overwritten by time.
  .replace(/\bframes per second\b/g, 'fps')
  .replace(/\bdots per inch\b/g, 'dpi')
  .replace(/\bpixels per inch\b/g, 'ppi')
  .replace(/\bwords per minute\b/g, 'wpm')
  .replace(/\bbreaths per minute\b/g, 'breathrate')
  .replace(/\bmilliamp(?:ere)?[\s-]+hours?\b/g, 'mah')
  .replace(/\bamp(?:ere)?[\s-]+hours?\b/g, 'amphours')
  .replace(/\bmilliwatt[\s-]+hours?\b/g, 'milliwatthours')
  .replace(/\bmegawatt[\s-]+hours?\b/g, 'megawatthours')
  .replace(/\bgigawatt[\s-]+hours?\b/g, 'gigawatthours')
  .replace(/\bwatt[\s-]+hours?\b/g, 'watthours')
  .replace(/\bmilligrams? per lit(?:re|er)s?\b/g, 'mgpl')
  .replace(/\bmicrograms? per lit(?:re|er)s?\b/g, 'ugpl')
  .replace(/\bmilligrams? per cubic met(?:re|er)s?\b/g, 'mgpcubicm')
  .replace(/\bgrams? per cubic met(?:re|er)s?\b/g, 'gpcubicm')
  .replace(/\btimes per second\b/g, 'hertz')
  .replace(/\bkilowatt[\s-]+hours?\b/g, 'kilowatthours')
  .replace(/\bparts per million\b/g, 'ppm')
  .replace(/\bparts per billion\b/g, 'ppb')
  .replace(/\bmillimet(?:re|er)s? of mercury\b/g, 'mmhg')
  .replace(/\binches of mercury\b/g, 'inhg')
  .replace(/\bmet(?:re|er)s? per second squared\b/g, 'mpssq')
  .replace(/\bfeet per second squared\b/g, 'fpssq')
  .replace(/\bg[\s-]+force\b/g, 'gforce')
  // Torque/luminance/illuminance/density/fuel phrases are one
  // unit each (blind probe): "newton metres" dropped outright,
  // "candela per square metre" and "foot candles" drew equal,
  // "gram per cubic centimetre" against kilograms per cubic
  // metre inverted at the clamp, and fuel economy in miles
  // per gallon against litres per hundred kilometres — an
  // inverse pair — drew equal.
  .replace(/\bnewton[\s-]+met(?:re|er)s?\b/g, 'newtonmetres')
  .replace(/\b(?:pound[\s-]+(?:feet|foot)|foot[\s-]+pounds?)\b/g, 'poundfeet')
  .replace(/\bcandelas? per square met(?:re|er)s?\b/g, 'candelapersqm')
  .replace(/\bfoot[\s-]+candles?\b/g, 'footcandles')
  .replace(/\bgrams? per cubic centimet(?:re|er)s?\b/g, 'gpcubiccm')
  .replace(/\bkilograms? per cubic met(?:re|er)s?\b/g, 'kgcubicm')
  .replace(/\bpounds? per cubic (?:foot|feet)\b/g, 'lbcubicft')
  .replace(/\bgrams? per lit(?:re|er)s?\b/g, 'gpl')
  .replace(/\bkilograms? per lit(?:re|er)s?\b/g, 'kgpl')
  .replace(/\bmiles per gallon\b/g, 'mpgfuel')
  .replace(/\blit(?:re|er)s? per (?:one )?hundred kilomet(?:re|er)s?\b/g, 'lphundredkm')
  .replace(/\bkilomet(?:re|er)s? per lit(?:re|er)s?\b/g, 'kmpl')
  .replace(/\b(milli|micro|nano|pico|centi|deci|hecto|kilo|mega|giga|tera)[\s-]+(volts?|amps?|amperes?|ohms?|watts?|joules?|pascals?|newtons?|litres?|liters?|metres?|meters?|grams?|seconds?|hertz)\b/g, '$1$2')
  .replace(/Ω/g, ' ohm ')
  .replace(/°/g, ' degree ');

/** Sentence split that knows abbreviations (blind probe):
 * "If Dr. Rao is right, fifty percent will fail" split at
 * "Dr." and the conditional was lost — the figure drew as a
 * plain future fact; "e.g. fifty percent" under an "if"
 * drew bare asserted. A dot after a title/initial or inside
 * e.g./i.e./U.S. is not a sentence end; a decimal dot is not
 * either. Real ends still split, so a marker in one sentence
 * never unrealises a figure asserted in the next. */
const splitSentences = (caption: string): string[] => {
  const TITLE = /^(dr|mr|mrs|ms|st|prof|sr|jr|rev|hon|gen|sen|rep|gov|sgt|capt|lt|col|mt|ft)$/i;
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < caption.length; i++) {
    const ch = caption[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    if (ch === '.') {
      const prev = caption[i - 1] ?? '', next = caption[i + 1] ?? '';
      if (/\d/.test(prev) && /\d/.test(next)) continue; // decimal
      if (/[A-Za-z]/.test(next)) continue; // e.g / U.S internal dot
      const word = /([A-Za-z]+)$/.exec(caption.slice(start, i))?.[1] ?? '';
      if (word.length === 1 || TITLE.test(word)) continue; // initial / title
      // "etc."/"approx."/"vs." mid-sentence is not an end, but
      // "…etc. Fifty percent ran dry" is two sentences: the
      // abbreviation dot merged them and a marker in the
      // first unrealised a figure asserted in the second.
      if (/^(etc|approx|vs|fig|no|vol|pp|ca)$/i.test(word) &&
          !/^\s+[A-Z]/.test(caption.slice(i + 1))) continue;
      if (prev === '.' || next === '.') continue; // ellipsis
    }
    out.push(caption.slice(start, i + 1));
    start = i + 1;
  }
  if (start < caption.length) out.push(caption.slice(start));
  const kept = out.filter(s => s.trim());
  return kept.length ? kept : [caption];
};

/** A counted thing the curated unit table does not know is
 * still a measure family of its own (blind probe): "ten
 * goats per hectare" against twenty dropped outright and
 * drew equal because "goats" was not measure vocab, while
 * "one hundred dollars per goat" against two hundred per
 * sheep sized at 0.5 — the unknown denominator was ignored,
 * so two different claims compared as one. Any noun in the
 * counted positions (after the amount, before/after "per")
 * names its own family; function words never do. */
const COUNT_NOUN_STOP = new Set(['the', 'of', 'and', 'to', 'more', 'less',
  'than', 'as', 'much', 'many', 'again', 'times', 'old', 'new', 'later',
  'ago', 'each', 'every', 'total', 'overall', 'about', 'roughly', 'nearly',
  'almost', 'over', 'under', 'above', 'below', 'between', 'from', 'into',
  'within', 'without', 'against', 'versus', 'vs', 'per', 'in', 'out', 'on',
  'at', 'by', 'for', 'with', 'a', 'an', 'is', 'was', 'are', 'were', 'be',
  'been', 'has', 'have', 'had', 'will', 'would', 'could', 'might', 'may',
  'should', 'not', 'no', 'never', 'only', 'just', 'even', 'still',
  'already', 'yet', 'now', 'then', 'there', 'here', 'when', 'where',
  'while', 'after', 'before', 'since', 'until']);
const stemCountNoun = (w: string): string => {
  const IRREG: Record<string, string> = { geese: 'goose', mice: 'mouse',
    teeth: 'tooth', oxen: 'ox', wolves: 'wolf', leaves: 'leaf',
    knives: 'knife', lives: 'life', wives: 'wife', children: 'child',
    people: 'person', men: 'man', women: 'woman' };
  if (IRREG[w]) return IRREG[w];
  if (/ies$/.test(w) && w.length > 3) return w.slice(0, -3) + 'y';
  if (/(?:s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
};

const HERO_STOP = new Set(['there', 'theres', 's', 't', 're', 've', 'll', 'd', 'm', 'don', 'isn', 'aren', 'wasn', 'weren', 'hasn', 'haven', 'hadn', 'won', 'wouldn', 'couldn', 'shouldn', 'didn', 'doesn', 'ain', 'here', 'heres', 'it', 'its', 'this', 'that', 'these', 'those', 'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how', 'the', 'a', 'an', 'and', 'or', 'but', 'so', 'then', 'now', 'just', 'really', 'very', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'do', 'does', 'did', 'done', 'have', 'has', 'had', 'having', 'will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must', 'i', 'you', 'he', 'she', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his', 'our', 'their', 'mine', 'yours', 'ours', 'theirs', 'one', 'ones', 'something', 'anything', 'everything', 'nothing', 'someone', 'anyone', 'everyone', 'thing', 'things', 'way', 'ways', 'lot', 'lots', 'bit', 'kind', 'sort', 'type', 'part', 'parts', 'side', 'sides', 'end', 'ends', 'start', 'starts', 'beginning', 'begins', 'first', 'second', 'third', 'next', 'last', 'other', 'another', 'same', 'own', 'more', 'most', 'much', 'many', 'few', 'less', 'least', 'all', 'any', 'some', 'each', 'every', 'both', 'either', 'neither', 'not', 'no', 'yes', 'well', 'oh', 'wow', 'hey', 'look', 'see', 'say', 'says', 'said', 'tell', 'tells', 'told', 'know', 'knows', 'think', 'thinks', 'get', 'gets', 'got', 'go', 'goes', 'went', 'come', 'comes', 'came', 'make', 'makes', 'made', 'take', 'takes', 'took', 'put', 'puts', 'keep', 'keeps', 'let', 'lets', 'going', 'gonna', 'wanna', 'yeah', 'actually', 'basically', 'literally', 'simply', 'quite', 'rather', 'pretty', 'almost', 'nearly', 'still', 'already', 'yet', 'even', 'also', 'too', 'again', 'once', 'twice', 'ever', 'never', 'always', 'often', 'sometimes', 'maybe', 'perhaps', 'probably']);
/** Validate + repair a raw model plan. Malformed fields are clamped
 * to safe values; a line whose hero is the whole caption or a
 * generic label loses its hero (bridge falls back to brain type).
 * Returns null only when there is nothing usable at all. */
export function validateModelPlan(raw: unknown, captions: string[], model: string): ModelScenePlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.lines) || !r.lines.length) return null;
  const byIndex = new Map<number, Record<string, unknown>>();
  for (const l of r.lines) {
    if (l && typeof l === 'object' && Number.isInteger((l as any).i)) byIndex.set((l as any).i, l as any);
  }
  const lines: ModelPlanLine[] = [];
  captions.forEach((caption, i) => {
    const l = byIndex.get(i);
    if (!l) return;
    let hero = str(l.hero, 40);
    const heroWords = hero.split(' ').filter(Boolean);
    if (heroWords.length > 3) hero = heroWords.slice(0, 3).join(' ');
    // Whole-caption hero is not typography (owner rule), and a
    // short line makes it easy to sneak through: "Ice sings."
    // with hero "Ice Sings" is the caption pill duplicated big.
    // Slicing to 3 words does not fix a 2-3 word caption, so a
    // hero covering (nearly) the whole spoken line is dropped;
    // the subject/brain hero takes over instead.
    const captionWords = caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
    const heroNorm = hero.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
    if (heroNorm.length >= 2 && heroNorm.length >= captionWords.length - 1 &&
        heroNorm.every(w => captionWords.includes(w)))
      hero = '';
    if (GENERIC_HERO.test(hero)) hero = '';
    // Stopword-only hero is not typography either: owner
    // screenshot 2026-12-24 showed hero "There's" huge over
    // "There's a beautiful word that corporations have" —
    // the model copied the line's first word. A hero made
    // only of pronouns/articles/auxiliaries carries no
    // meaning; drop it so subject/brain type takes over.
    // "No Bridge" / "The Ferry" keep their content word.

    if (heroNorm.length && heroNorm.every(w => HERO_STOP.has(w))) hero = '';
    lines.push({
      i, role: pick(l.role, ROLES, i === 0 ? 'hook' : 'build'),
      emotion: pick(l.emotion, EMOTIONS, 'calm'),
      subject: str(l.subject, 80), action: str(l.action, 80), visual: str(l.visual, 160),
      hero, eyebrow: str(l.eyebrow, 32).toUpperCase(),
      grammar: pick(l.grammar, GRAMMARS, 'subject'),
      transition: normalizeModelTransition(l.transition),
      camera: pick(l.camera, CAMERAS, 'static'),
      cueWord: str(l.cueWord, 32),
      sfx: str(l.sfx, 40) || null, bg: hex(l.bg), accent: hex(l.accent),
      left: str(l.left, 32) || null, right: str(l.right, 32) || null,
      // A spoken range/rate is longer than a bare number:
      // "between forty and fifty percent" truncated at 24
      // chars lost its unit and its meaning with it.
      // 64, not 40: "one thousand five hundred revolutions
      // per minute" truncated mid-unit at 40 and dropped.
      leftValue: str(l.leftValue, 64) || null, rightValue: str(l.rightValue, 64) || null,
      value: str(l.value, 64) || null,
      items: Array.isArray(l.items) ? [...new Set(l.items.map(x => str(x, 32)).filter(Boolean))].slice(0, 4) : [],
      layers: Array.isArray(l.layers) ? l.layers
        .filter(x => x && typeof x === 'object')
        .map(x => ({ object: str((x as any).object, 40), cueWord: str((x as any).cueWord, 32), action: str((x as any).action, 60) }))
        .filter(x => x.object) : [],
    });
  });
  if (!lines.length) return null;
  // Repair pass: the model directs, but never past the owner's
  // rules. Cue word must be a word actually spoken in the line;
  // decorative SFX (whoosh/pop/chime) is dropped unless the line
  // names that sound; accent too close to bg is unreadable type;
  // identical consecutive backgrounds read as the same clip.
  const DECORATIVE_SFX = /\b(whoosh|pop|chime|tick|ding|swipe|swoosh)\b/i;
  const rgb = (h: string) => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
  // Grammar content must be grounded in the script the model
  // read, never invented: a comparison side, list item or map
  // place that appears nowhere in the script, a measure the
  // line never spoke, or an SFX for an event that never happens
  // would put false content on screen with model authority.
  // Interpretive hero/subject/visual stay free — only the
  // factual grammar content is checked. Sides/items/place may
  // come from an earlier line (context); measures and data
  // values must be in THIS line, exactly (18 is not 180, and
  // "18 metres" is not "18%").
  // Irregular plurals are the same thing spoken differently:
  // a list item "man" over a line that said "men" (woman/women,
  // goose/geese, foot/feet, wolf/wolves) failed grounding and
  // demoted a correct grammar scene to a subject scene. Fold
  // them to the singular before the suffix cut.
  const IRREGULAR: Record<string, string> = {
    children: 'child', men: 'man', women: 'woman', people: 'person',
    geese: 'goose', feet: 'foot', teeth: 'tooth', mice: 'mouse',
    wolves: 'wolf', lives: 'life', wives: 'wife', knives: 'knife',
    leaves: 'leaf', oxen: 'ox', heroes: 'hero', potatoes: 'potato',
    tomatoes: 'tomato', cacti: 'cactus', phenomena: 'phenomenon',
    criteria: 'criterion', data: 'datum',
    // Irregular past verbs are the same event word: visual
    // "rain falling" over "the rain nearly fell" must match
    // fell/fall, or the non-event is pictured happening.
    fell: 'fall', rang: 'ring', came: 'come', sang: 'sing',
    broke: 'break', shook: 'shake', blew: 'blow', sank: 'sink',
    swam: 'swim', built: 'build', heard: 'hear', went: 'go', saw: 'see',
  };
  const stem = (w: string) => {
    // A contracted subject is still the subject: "boat'd"
    // stemmed to "boatd", so no guard ever found the boat.
    const clean = w.toLowerCase().replace(/'(d|ll|re|ve|s)$/, '')
      .replace(/[^a-z0-9%]/g, '');
    if (IRREGULAR[clean]) return IRREGULAR[clean];
    const cut = clean.replace(/(ing|edly|ed|es|s)$/, '');
    return cut.length >= 3 ? cut : clean;
  };
  const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'with', 'for', 'old', 'new']);
  const stemsOf = (t: string) => new Set(t.split(/\s+/).map(stem).filter(w => w.length >= 3 && !STOP.has(w)));
  // Grounding is also TIME-bound: a side/item/place named only
  // in a FUTURE line must not appear in this scene (owner rule:
  // nothing from a future line early). The model reads the whole
  // script for arc, so without this a comparison on line 2 could
  // show the ferry that is only introduced on line 9. Earlier
  // lines and this line ground content; later lines do not.
  const prefixStems: Set<string>[] = [];
  captions.forEach((c, i) => {
    const set = new Set(prefixStems[i - 1] ?? []);
    stemsOf(c).forEach(w => set.add(w));
    prefixStems.push(set);
  });
  // EVERY content stem must be grounded, not just one:
  // "rocket fuel" passed when the script merely mentioned fuel,
  // and "steam train" would pass on train alone — the invented
  // modifier is exactly the false content grounding exists to
  // stop. Stopwords (old/new/the) are already excluded.
  // Stems named ONLY in future lines (not yet spoken by this
  // scene). Grammar grounding above already refuses them; the
  // interpretive subject/visual/hero need the same guard, or
  // the model — which reads the whole script for arc — draws
  // line 9's ferry in line 6's sleeping-village scene.
  const futureOnlyStems: Set<string>[] = captions.map((_, i) => {
    const future = new Set<string>();
    for (let j = i + 1; j < captions.length; j++)
      stemsOf(captions[j]).forEach(w => { if (!prefixStems[i].has(w)) future.add(w); });
    return future;
  });
  const grounded = (t: string | null, upto: number) => {
    if (!t) return false;
    const stems = [...stemsOf(t)];
    const allowed = prefixStems[Math.min(upto, prefixStems.length - 1)] ?? new Set<string>();
    return stems.length > 0 && stems.every(w => allowed.has(w));
  };
  const numbersIn = (t: string) => (t.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  // A figure spoken as words is the same figure in digits
  // (owner verdict probe): hero "40 Taka" over "Forty taka
  // bought rice" was dropped as invented, and hero "Forty
  // Taka" over "40 taka" likewise — the gate compared digit
  // tokens to word tokens and saw two different claims.
  // Compound word amounts count whole ("forty-five" = 45,
  // "five hundred" = 500, "one thousand five hundred" =
  // 1500, "five lakh" = 500000); a bare article is not a
  // figure ("a boat" does not ground hero "1 Boat").
  const figureValues = (t: string): number[] => {
    const toks = t.toLowerCase().replace(/,/g, '')
      .match(/[a-z]+|\d+(?:\.\d+)?/g) ?? [];
    const values: number[] = [];
    for (let i = 0; i < toks.length; i++) {
      if (/^\d/.test(toks[i])) { values.push(Number(toks[i])); continue; }
      const starts = (toks[i] in WORD_NUM && !/^(a|an)$/.test(toks[i])) ||
        (/^(a|an)$/.test(toks[i]) && toks[i + 1] in MULTIPLIER) ||
        toks[i] in MULTIPLIER;
      if (!starts) continue;
      let total = 0, current = 0, j = i;
      for (; j < toks.length; j++) {
        const w = toks[j];
        if (w === 'and' && j > i &&
            (toks[j + 1] in WORD_NUM || toks[j + 1] in MULTIPLIER)) continue;
        if (w in WORD_NUM) { current += WORD_NUM[w]; continue; }
        if (w in MULTIPLIER) {
          if (MULTIPLIER[w] < 1000) current = (current || 1) * MULTIPLIER[w];
          else { total += (current || 1) * MULTIPLIER[w]; current = 0; }
          continue;
        }
        break;
      }
      values.push(total + current);
      i = j - 1;
    }
    return values;
  };
  // Relative measures ("twice as fast", "half the old crane")
  // are spoken claims too; measure-only words, kept out of
  // WORD_NUM so a hero "Double Trouble" is not an invented
  // figure. Tokenising must keep decimals whole: splitting on
  // '.' turned "3.5 percent" into amount 3 and demoted a
  // correctly grounded data scene.
  const RELATIVE: Record<string, number> = { twice: 2, double: 2, doubled: 2, triple: 3, tripled: 3, quadrupled: 4, half: 0.5, halved: 0.5, quarter: 0.25, once: 1 };
  // Currency symbols are units too: "₹500" vs "$10" tokenised
  // to bare counts and compared at ratio 12, mixing currencies
  // the word forms (rupees/dollars) correctly keep apart.
  const measureTokens = (t: string): string[] =>
    normalizeCompoundUnits(expandDashRange(t.toLowerCase().replace(/’/g, "'"), 'between').replace(/,/g, '')
      .replace(/\bper\s+cent\b/g, 'percent').replace(/\//g, ' per ')
      .replace(/(^|\s)-\s*(?=\d)/g, '$1minus '))
      .replace(/₹/g, ' rupee ').replace(/\$/g, ' dollar ')
      .replace(/€/g, ' euro ').replace(/£/g, ' gbp ')
      .match(/[a-z]+(?:'[a-z]+)?|\d+(?:\.\d+)?|%/g) ?? [];
  // Contiguous measure phrases actually spoken in the caption,
  // parsed whole. Rate/compound measures ("five litres per
  // day", "five thousand square metres", "a couple of hours")
  // cannot be reassembled by the amount-before-unit scan below
  // — every one was dropped and the comparison drawn equal —
  // and a negated measure ("not fifty but ninety percent")
  // needs its occurrence located before it can be repaired.
  const MEASURE_VOCAB = (t: string) =>
    /^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM || t in RELATIVE || t in MULTIPLIER ||
    t in UNIT || t === '%' ||
    /^(quarter|quarters|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|thirteenth|thirteenths|fourteenth|fourteenths|fifteenth|fifteenths|sixteenth|sixteenths|seventeenth|seventeenths|eighteenth|eighteenths|nineteenth|nineteenths|twentieth|twentieths|hundredth|hundredths|thousandth|thousandths|millionth|millionths|billionth|billionths|dozen|bakersdozen|pair|pairs|gross|score|threescore|fourscore|couple|order|orders|magnitude|power|per|square|cubic|sq|squared|cubed|in|out|of|every|a|an|minus|negative|point|and|to|by)$/.test(t) ||
    /^(two|three|four|five|six|seven|eight|nine|ten|hundred)fold$/.test(t);
  type MeasureSpan = { start: number; end: number; text: string;
    parsed: NonNullable<ReturnType<typeof parseMeasure>> };
  const measureSpans = (caption: string): MeasureSpan[] => {
    const toks = measureTokens(caption);
    const spans: MeasureSpan[] = [];
    // An unknown counted noun is part of the spoken span
    // (blind probe): "ten goats per hectare" broke at
    // "goats", so no span could reassemble the claim and it
    // dropped. Allow a plain word only in a counted
    // position — just before "per" (an adjective may lead
    // it), just after "per" and its amount, or right after
    // the amount itself ("ten dairy goats grazed"). The
    // parse still decides the family, so a stray word in
    // the span cannot invent a measure.
    const isAmountTok = (t: string | undefined) => t !== undefined &&
      (/^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM || t in MULTIPLIER);
    const spanTok = (idx: number): boolean => {
      const t = toks[idx];
      if (MEASURE_VOCAB(t)) return true;
      // "Three times per day" is one frequency span; times
      // is a stopword elsewhere, but hard against "per" it
      // broke the span and the grounded value dropped.
      if (t === 'times' && toks[idx + 1] === 'per') return true;
      // Spoken arithmetic is one span ("three times four",
      // "twenty divided by four" broke at the operator and
      // the grounded value dropped).
      if (t === 'times' && isAmountTok(toks[idx - 1]) && isAmountTok(toks[idx + 1])) return true;
      if ((t === 'multiplied' || t === 'divided') && toks[idx + 1] === 'by') return true;
      // Scientific notation is one span too (blind probe):
      // "three times ten to the eighth metres per second"
      // broke at times/the, so no span could reassemble the
      // spoken claim and it dropped. The scaffolding words
      // count only inside the power/root phrase itself.
      if (t === 'times' && (toks[idx + 1] === 'ten' || /^\d+$/.test(toks[idx + 1] ?? '')) &&
          toks[idx + 2] === 'to' && toks[idx + 3] === 'the') return true;
      if (t === 'the' && /^(to|power|root)$/.test(toks[idx - 1] ?? '')) return true;
      if (t === 'root' && /^(square|cube)$/.test(toks[idx - 1] ?? '')) return true;
      if (!/^[a-z]+$/.test(t) || COUNT_NOUN_STOP.has(t)) return false;
      if (toks[idx + 1] === 'per' || toks[idx + 2] === 'per') return true;
      for (let j = idx - 1; j >= Math.max(0, idx - 4); j--) {
        if (toks[j] === 'per') return true;
        if (!isAmountTok(toks[j]) && !/^[a-z]+$/.test(toks[j])) break;
        if (toks[j] in UNIT) break;
      }
      return isAmountTok(toks[idx - 1]) ||
        (/^[a-z]+$/.test(toks[idx - 1] ?? '') && isAmountTok(toks[idx - 2]));
    };
    for (let start = 0; start < toks.length; start++) {
      if (!MEASURE_VOCAB(toks[start])) continue;
      for (let end = start; end < Math.min(toks.length, start + 14) && spanTok(end); end++) {
        const text = toks.slice(start, end + 1).join(' ');
        const parsed = parseMeasure(text);
        if (parsed) spans.push({ start, end, text, parsed });
      }
    }
    return spans;
  };
  const sameParsedMeasure = (a: MeasureSpan['parsed'], b: MeasureSpan['parsed']) =>
    a.family === b.family &&
    ((a.low !== undefined || b.low !== undefined)
      ? a.low !== undefined && b.low !== undefined &&
        Math.abs(a.low - b.low) < 1e-9 && Math.abs((a.high ?? 0) - (b.high ?? 0)) < 1e-9
      : Math.abs(a.amount - b.amount) <= Math.max(1e-9, Math.abs(b.amount) * 1e-9));
  // A negated or corrected-away measure is not the claim
  // (blind probe): "not fifty percent but ninety percent"
  // with value "fifty percent" filled the data bar to half,
  // "people thought fifty percent… but really ninety" did
  // the same, and a comparison sized its side by the denied
  // "two tonnes" instead of the corrected twenty. When every
  // occurrence of the model's measure is negated/believed-
  // away, the corrected same-family measure after "but"
  // replaces it; with no correction the measure drops
  // (honest equal sides / subject scene), never the denied
  // figure. An asserted occurrence anywhere keeps it.
  //
  // An unreal measure is not an asserted fact either (blind
  // probe): "if fifty percent of the wells failed", "imagine
  // fifty percent running dry", "the wells might lose fifty
  // percent", "she asked whether fifty percent had failed"
  // all drew the same exact half-filled bar as the asserted
  // "fifty percent ran dry" — the scene stated as fact what
  // the line only supposed, asked or projected. The measure
  // stays (it IS the line's meaning) but carries its reality
  // marker in the value text, like a qualifier: "if fifty
  // percent", "might fifty percent", "fifty percent?" — the
  // bar still sizes by the number, the type no longer lies.
  // Sentence-scoped, so an asserted occurrence in another
  // sentence of the same caption keeps the bare value.
  const repairNegatedMeasure = (v: string | null, caption: string): string | null => {
    if (!v || /^(if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)\b/i.test(v) ||
        /\?\s*$/.test(v)) return v;
    const target = parseMeasure(v);
    if (!target) return v;
    const toks = measureTokens(caption);
    const byStart = new Map<number, MeasureSpan>();
    for (const s of measureSpans(caption)) {
      if (!sameParsedMeasure(s.parsed, target)) continue;
      const prev = byStart.get(s.start);
      if (!prev || s.end < prev.end) byStart.set(s.start, s);
    }
    // A spoken range occurrence ("between forty and fifty
    // percent") is not a measure span — its endpoints parse
    // as a sum — so a negated range ("not between forty and
    // fifty percent but ninety") was never located, never
    // repaired, and drew the denied span. Locate it whole.
    if (target.low !== undefined && target.high !== undefined) {
      const isMeas = (t: string) => MEASURE_VOCAB(t) && t !== 'between';
      for (let i = 0; i < toks.length; i++) {
        if (toks[i] !== 'between' && toks[i] !== 'from') continue;
        let j = i + 1; const side1: string[] = [];
        while (j < toks.length && isMeas(toks[j]) && toks[j] !== 'and' && toks[j] !== 'to')
          side1.push(toks[j++]);
        if (!side1.length || !/^(and|to)$/.test(toks[j] ?? '')) continue;
        j++; const side2: string[] = [];
        while (j < toks.length && isMeas(toks[j])) side2.push(toks[j++]);
        const a = parseMeasure(side1.join(' ')), b = parseMeasure(side2.join(' '));
        if (!a || !b) continue;
        if (a.family !== 'count' && b.family !== 'count' && a.family !== b.family) continue;
        const family = a.family !== 'count' ? a.family : b.family;
        if (family !== target.family) continue;
        const factor = a.family !== 'count' ? a.factor : b.factor;
        const amtA = a.family === 'count' ? a.amount * factor : a.amount;
        const amtB = b.family === 'count' ? b.amount * factor : b.amount;
        if (Math.abs(Math.min(amtA, amtB) - target.low) < 1e-9 &&
            Math.abs(Math.max(amtA, amtB) - target.high) < 1e-9)
          byStart.set(i, { start: i, end: j - 1,
            text: toks.slice(i, j).join(' '), parsed: target });
      }
    }
    // Minimal spans only: "next year fifty percent…" also
    // parses as the spurious span "year fifty percent" (year
    // is a unit), whose start hides the future phrase and
    // counted as an asserted occurrence, so the figure drew
    // bare. The contained span is the real occurrence.
    const allOccurrences = [...byStart.values()].sort((a, b) => a.start - b.start);
    const occurrences = allOccurrences.filter(s =>
      !allOccurrences.some(o => o !== s && o.start >= s.start && o.end <= s.end &&
        (o.start > s.start || o.end < s.end)));
    if (!occurrences.length) return v;
    // Sentence token ranges, so a marker in one sentence does
    // not unrealise a measure asserted in the next.
    const sentences: { start: number; end: number; question: boolean }[] = [];
    {
      let at = 0;
      for (const raw of splitSentences(caption)) {
        const n = measureTokens(raw).length;
        if (n) sentences.push({ start: at, end: at + n - 1, question: /\?\s*$/.test(raw.trim()) });
        at += n;
      }
      if (!sentences.length) sentences.push({ start: 0, end: toks.length - 1, question: false });
    }
    const denied = (s: MeasureSpan) => {
      for (let j = Math.max(0, s.start - 6); j < s.start; j++) {
        const t = toks[j], next = toks[j + 1] ?? '';
        if (/^(thought|believed|assumed|guessed)$/.test(t) && s.start - j <= 4) return true;
        // A negator further back counts only across the range
        // scaffolding itself ("not between forty and fifty"):
        // the endpoint inside a denied range is denied too,
        // or withRange would expand it back into the claim.
        if (s.start - j > 3 &&
            !toks.slice(j + 1, s.start).every(x => MEASURE_VOCAB(x) || x === 'between' || x === 'from'))
          continue;
        // A negator inside a conditional opener negates the
        // condition, not the figure (blind probe): "assuming
        // no rain, fifty percent run dry" dropped the value
        // entirely as denied. A negator hard against the
        // measure ("not fifty but ninety") still denies it.
        const sentStart = sentences.find(x => s.start >= x.start && s.start <= x.end)?.start ?? 0;
        if (/^(assuming|unless|provided|supposing|if)$/.test(toks[sentStart] ?? '') &&
            s.start - j > 1 && !MEASURE_VOCAB(next)) continue;
        if (t === 'no' && /^(fewer|more|less|doubt)$/.test(next)) continue;
        if (t === 'not' && next === 'only') continue;
        if (/^(not|no|never)$/.test(t) || t.endsWith("n't")) return true;
      }
      return false;
    };
    const unrealMarker = (s: MeasureSpan): string | null => {
      const sent = sentences.find(x => s.start >= x.start && s.start <= x.end) ??
        sentences[sentences.length - 1];
      if (sent.question) return '?';
      const before = toks.slice(sent.start, s.start);
      const opener = before.find(t => !/^(and|then|so)$/.test(t));
      if (opener && /^(imagine|suppose|picture|if|unless|provided|assuming|supposing)$/.test(opener)) return 'if';
      if (before[0] === 'what' && before[1] === 'if') return 'if';
      if (before.includes('if') || before.includes('unless')) return 'if';
      // Conditional trailing the figure: "fifty percent run
      // dry unless rain comes" is supposed, not asserted.
      if (toks.slice(s.end + 1, sent.end + 1).includes('unless')) return 'if';
      // Uncertainty is not a counted fact (blind probe):
      // "perhaps / probably / maybe fifty percent ran dry",
      // "surveys suggest…", "experts believe…" all drew the
      // exact asserted bar. A plain sourced report ("the
      // report said…", "officials say…") stays bare.
      if (before.some(t => /^(perhaps|maybe|probably|likely|possibly|presumably|suggest|suggests|suggested|believe|believes)$/.test(t)) ||
          before.some((t, k) => t === 'possible' && before[k + 1] === 'that'))
        return 'maybe';
      const adv = /^(perhaps|maybe|probably|likely|possibly)$/;
      if (adv.test(toks[s.end + 1] ?? '') ||
          (toks[s.end + 1] === 'of' &&
           (adv.test(toks[s.end + 3] ?? '') || adv.test(toks[s.end + 4] ?? ''))))
        return 'maybe';
      if (before.includes('whether')) return '?';
      const dream = before.find(t => /^(dreamed|dreamt|imagined|wished|hoped)$/.test(t));
      if (dream) return dream === 'hoped' || dream === 'wished' ? 'hoped' : 'imagined';
      if (before.some(t => /^(forecast|expected|projected|predicted)$/.test(t)))
        return 'forecast';
      // A goal/intention measure is not an achieved fact
      // (blind probe): "aims to cut use by fifty percent",
      // "wants to save fifty percent", "their goal is fifty
      // percent less", "plans to plant fifty percent more"
      // all drew the bare asserted bar. The infinitive must
      // govern the measure ("aims high, and fifty percent
      // already ran dry" asserts the fifty), and a goal the
      // line says was met is asserted, not marked.
      for (let j = sent.start; j < s.start; j++) {
        const t = toks[j], between = toks.slice(j + 1, s.start);
        // Noun-only goals too (blind probe): "the village's
        // ambition: fifty percent less", "the pledge is fifty
        // percent", "their promise: fifty percent" drew the
        // achieved bar; a met ambition stays asserted.
        if (/^(goal|target|aim|ambition|pledge|promise|commitment|dream|vision|resolution|wish)$/.test(t) &&
            between.length <= 3 &&
            (between.length === 0 || /^(is|was|of)$/.test(between[0] ?? '')) &&
            !between.some(x => /^(met|achieved|reached|hit|kept|fulfilled|realised|realized|true)$/.test(x)))
          return 'goal';
        // Promised/required is not done (blind probe): "the
        // mayor promised / vowed fifty percent less", "she
        // pledged to cut waste by fifty percent", "the plan
        // calls for…", "the law requires…" drew the achieved
        // bar. A promise the line says was kept asserts.
        if (/^(promised|vowed|pledged|committed)$/.test(t) &&
            (between.length === 0 || between[0] === 'to') &&
            !between.some(x => /^(and|but|already|kept|fulfilled|delivered)$/.test(x)))
          return 'goal';
        if ((t === 'calls' && between[0] === 'for') ||
            /^(requires|require|mandates|mandate)$/.test(t) && between.length <= 1)
          return 'goal';
        if (/^(aim|aims|aiming|intend|intends|intending|plan|plans|planning|want|wants|wanting|hope|hopes|hoping|try|tries|trying|seek|seeks|seeking)$/.test(t) &&
            ((between[0] === 'to' || between[0] === 'for') &&
             !between.some(x => /^(and|but|already)$/.test(x)) ||
             between.length === 0 && /^(want|wants)$/.test(t)))
          return 'goal';
      }
      // An unverified attribution is not an asserted fact
      // (blind probe): "the minister claimed fifty percent
      // had run dry", "according to rumours, fifty percent
      // ran dry" drew the counted bar. The figure stays,
      // marked claimed; a plain sourced report is not marked.
      if (before.some(t => /^(claimed|claims|alleged|allegedly|rumoured|rumored)$/.test(t)) ||
          before.some((t, k) => t === 'according' &&
            before.slice(k, k + 4).some(x => /^(rumours|rumors|gossip)$/.test(x))))
        return 'claimed';
      // A future-dated or scheduled measure is not a present
      // fact (blind probe): "next year / tomorrow / by 2030 /
      // in five years, fifty percent of the wells run dry",
      // trailing "…run dry next year", conditional "without
      // rain, fifty percent run dry", and "fifty percent are
      // expected / set / due / on track / likely to run dry"
      // all drew the bare asserted bar. Historical narration
      // stays bare: a past-tense verb governing the figure
      // ("the next year fifty percent ran dry", "without
      // warning, fifty percent ran dry", "in May…", "five
      // years ago…") asserts it happened. A trailing future
      // phrase after a clause break or another measure belongs
      // to that later clause, not this figure ("the old crane
      // lifted ten tonnes, and next year the new crane lifts
      // twenty" — only the twenty is future).
      {
        const afterToks = toks.slice(s.end + 1, sent.end + 1);
        const pastGoverns = afterToks.some(t =>
          /^(ran|was|were|failed|dried|fell|rose|grew|closed|lifted|died|stopped)$/.test(t) ||
          (/ed$/.test(t) && !/^(expected|projected|forecast|scheduled|poised|anticipated|tipped|primed|geared|braced|slated|marked|destined)$/.test(t)));
        // Imminent framing counts too (blind probe): "come
        // summer / in the coming years / within five years /
        // before long / soon / eventually / one day, fifty
        // percent run dry" drew the bare present-fact bar —
        // only explicit next/by/in-N phrasing was recognised.
        // A past-tense outcome above still stays asserted
        // ("eventually fifty percent ran dry").
        const futurePhrase = (seq: string[]) => seq.some((t, k) =>
          t === 'tomorrow' || t === 'soon' || t === 'eventually' || t === 'someday' ||
          (t === 'next' && /^(year|month|week|summer|winter|spring|autumn|fall|decade|century|season)$/.test(seq[k + 1] ?? '')) ||
          (t === 'this' && /^(year|summer|winter|spring|autumn|fall|season)$/.test(seq[k + 1] ?? '')) ||
          (t === 'come' && /^(summer|winter|spring|autumn|fall|next|the|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(seq[k + 1] ?? '')) ||
          (t === 'before' && seq[k + 1] === 'long') ||
          (t === 'one' && seq[k + 1] === 'day') ||
          (t === 'from' && seq[k + 1] === 'now') ||
          (t === 'by' && (/^\d{4}$/.test(seq[k + 1] ?? '') ||
            (seq[k + 1] === 'next' && /^(year|month|week|summer|winter|spring|autumn|fall)$/.test(seq[k + 2] ?? '')) ||
            (seq[k + 1] === 'the' && seq[k + 2] === 'end' && seq[k + 3] === 'of' && seq[k + 4] === 'next'))) ||
          ((t === 'in' || t === 'within') &&
            (/^\d+$/.test(seq[k + 1] ?? '') || (seq[k + 1] ?? '') in WORD_NUM) &&
            /^(years|months|weeks|days|decades)$/.test(seq[k + 2] ?? '')) ||
          ((t === 'in' || t === 'within') && /^(a|an)$/.test(seq[k + 1] ?? '') &&
            /^(year|month|week|decade)$/.test(seq[k + 2] ?? '')) ||
          (/^(in|over|during)$/.test(t) &&
            ((seq[k + 1] === 'the' && seq[k + 2] === 'coming' &&
              /^(years|months|weeks|days|decade|summer|winter|spring|autumn|fall|season)$/.test(seq[k + 3] ?? '')) ||
             (seq[k + 1] === 'coming' &&
              /^(years|months|weeks|days|decade)$/.test(seq[k + 2] ?? '')) ||
             (seq[k + 1] === 'the' && /^(years|months|weeks)$/.test(seq[k + 2] ?? '') &&
              seq[k + 3] === 'ahead') ||
             (seq[k + 1] === 'the' && seq[k + 2] === 'near' && seq[k + 3] === 'future') ||
             seq[k + 1] === 'future' ||
             (t === 'in' && seq[k + 1] === 'time'))));
        // A governing modal is the weaker, truer marker:
        // "by next year, fifty percent could run dry" is a
        // could, not a will — let the modal scan below win.
        // But only a modal that governs THIS figure: the old
        // sentence-wide check let a later clause's modal erase
        // the future marker entirely ("next year fifty percent
        // run dry, and the village could thirst" drew bare),
        // and an earlier clause's modal steal it ("the village
        // would thirst, and next year fifty percent run dry"
        // drew "would"). Government mirrors the modal scan:
        // no clause break hard against the figure, no other
        // measure between; after the figure, only its own
        // subject phrase.
        const isModal = (t: string) =>
          /^(would|could|might|will|shall|may)$/.test(t) || t.endsWith("'ll");
        const modalPresent = (() => {
          for (let j = sent.start; j < s.start; j++) {
            if (!isModal(toks[j])) continue;
            const between = toks.slice(j + 1, s.start);
            if (between.some((x, k) => /^(already|while|when)$/.test(x) ||
                (/^(and|but)$/.test(x) && (k >= between.length - 2 ||
                // "would thirst, and next year fifty percent…":
                // a temporal opener after "and" starts a new
                // clause the earlier modal does not govern.
                /^(next|tomorrow|soon|eventually|come|then|by)$/.test(between[k + 1] ?? '') ||
                (between[k + 1] === 'in' && between[k + 2] === 'the'))))) continue;
            if (measureSpans(between.join(' ')).some(sp => sp.text.split(' ')
                .some(x => /^\d/.test(x) || x in WORD_NUM || x in RELATIVE))) continue;
            return true;
          }
          if (isModal(toks[s.end + 1] ?? '')) return true;
          if (toks[s.end + 1] === 'of')
            for (let j = s.end + 2; j <= Math.min(sent.end, s.end + 4); j++) {
              if (isModal(toks[j])) return true;
              if (/^(more|than|and|but|ran|run|was|were|had|has|fell|failed|dried|rose|grew)$/.test(toks[j]))
                break;
            }
          return false;
        })();
        if (!pastGoverns && !modalPresent && futurePhrase(before)) return 'will';
        if (!pastGoverns && !modalPresent) {
          const breakAt = afterToks.findIndex(t => /^(and|but)$/.test(t));
          const ownClause = breakAt >= 0 ? afterToks.slice(0, breakAt) : afterToks;
          if (futurePhrase(ownClause) &&
              !measureSpans(ownClause.join(' ')).some(sp => sp.text.split(' ')
                .some(x => /^\d/.test(x) || x in WORD_NUM || x in RELATIVE)))
            return 'will';
          // Conditional "without rain" (present tense) is a
          // supposition; "without a doubt" is emphasis, and a
          // past-tense outcome above already stayed asserted.
          const withoutAt = before.indexOf('without');
          if ((withoutAt >= 0 && !/^(doubt|wonder|question)$/.test(before[withoutAt + 1] ?? '') &&
               !(before[withoutAt + 1] === 'a' && before[withoutAt + 2] === 'doubt')) ||
              ownClause.some((t, k) => t === 'without' &&
                !/^(doubt|wonder|question)$/.test(ownClause[k + 1] ?? '')))
            return 'if';
          // Same scheduled forms before the figure: "the wells
          // are bound / going / about to lose fifty percent".
          if (before.some((t, k) => /^(is|are)$/.test(t) &&
              /^(bound|destined|sure|certain|slated|going|about)$/.test(before[k + 1] ?? '') &&
              before[k + 2] === 'to'))
            return 'will';
          // Heading forms before the figure (blind probe):
          // "the wells are heading to lose fifty percent",
          // "on course to lose fifty percent" drew the bare
          // asserted bar. The heading phrase must govern THIS
          // figure — it ends the before-tail ("heading for
          // the yard with ten tonnes" is a load, not a loss).
          if ((/(?:^| )(?:(?:is|are) )?(?:heading|headed) (?:to \w+|for(?: a| an| the)?)$/.test(before.join(' ')) &&
               !/\b(?:was|were) (?:heading|headed)\b/.test(before.join(' '))) ||
              /(?:^| )(?:is|are) on (?:course|track) (?:to \w+|for(?: a| an| the)?)$/.test(before.join(' ')))
            return 'will';
          // Same scheduled forms before the figure (blind
          // probe): "the wells stand / are tipped to lose
          // fifty percent", "are anticipated to lose…" drew
          // the bare bar; threaten/risk/danger is weaker —
          // a maybe, not a will. The phrase must end the
          // before-tail so it governs THIS figure.
          if (/(?:^| )(?:(?:is|are) )?(?:anticipated|projected|expected) to \w+$/.test(before.join(' ')))
            return 'forecast';
          if (/(?:^| )(?:is|are) (?:tipped|poised|set|due|scheduled|bound|destined|slated|primed|geared|braced) to \w+$/.test(before.join(' ')) ||
              /(?:^| )(?:stand|stands) to \w+$/.test(before.join(' ')))
            return 'will';
          // Noun-form scheduled before the figure (blind
          // probe): "the wells are poised for a fifty
          // percent loss", "on the verge of losing fifty
          // percent", "face losing…", "look set to lose…"
          // drew the bare asserted bar — only the to-verb
          // forms were recognised.
          if (/(?:^| )(?:is|are) (?:poised|primed|geared|braced|slated|due|bound|destined|marked|scheduled|set) for(?: a| an| the)?$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) on the (?:verge|brink|edge) of \w+ing$/.test(before.join(' ')) ||
              /(?:^| )(?:face|faces|facing) (?:\w+ing|a|an|the)$/.test(before.join(' ')) ||
              /(?:^| )(?:look|looks|appear|appears|seem|seems) (?:set|due|bound|destined|slated|poised) to \w+$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) in line to \w+$/.test(before.join(' ')))
            return 'will';
          // Trajectory forms before the figure (blind probe):
          // "the wells are sliding towards a fifty percent
          // loss", "on a path to lose fifty percent" drew
          // the bare asserted bar — only heading/on-course
          // were recognised. Present copula only, phrase
          // ends the before-tail so it governs THIS figure.
          if (/(?:^| )(?:is|are) (?:heading|headed|sliding|drifting|marching|careering|hurtling|racing|creeping|edging|inching|moving) (?:towards?|into|for)(?: a| an| the)?$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) on a (?:path|road) (?:to \w+|towards?(?: a| an| the)?|for(?: a| an| the)?)$/.test(before.join(' ')))
            return 'will';
          if (/(?:^| )(?:is|are) (?:heading|going) (?:downhill|south)$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) in freefall$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) on the slide$/.test(before.join(' ')))
            return 'will';
          // Decline verbs before the figure (blind probe):
          // "the wells are plummeting: fifty percent…" drew
          // bare, like the after-figure forms below.
          if (/(?:^| )(?:is|are) (?:plummeting|tanking|nosediving|spiralling|spiraling|cratering|imploding|unravelling|unraveling|haemorrhaging|hemorrhaging)(?: downwards?)?$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) (?:falling|coming) apart$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) falling off a cliff$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) in (?:a )?(?:meltdown|death spiral|tailspin|free fall)$/.test(before.join(' ')))
            return 'will';
          // Abstract collapse / growth trend before the
          // figure (blind probe): "the wells are collapsing,
          // fifty percent…", "the shares are booming / bleeding
          // out, fifty percent…" drew bare while the decline
          // verbs above marked will — a trend is a trajectory,
          // not an asserted endpoint, either direction. The
          // figurative forms need an abstract subject in the
          // before-tail: patients bleeding out and planes
          // soaring are physical present events, asserted.
          const abstractBefore = before.some(t =>
            /^(shares|stocks|funds|budget|company|companies|wells|savings|reserves|profits|sales|prices|demand|market|markets|economy|business|businesses|revenue|income|cash|money|costs)$/.test(t));
          if (/(?:^| )(?:is|are) (?:collapsing|going under)$/.test(before.join(' ')) ||
              (abstractBefore &&
               (/(?:^| )(?:is|are) (?:booming|soaring|skyrocketing|surging|bleeding out|taking off)$/.test(before.join(' ')) ||
                /(?:^| )(?:is|are) on the rise$/.test(before.join(' ')))))
            return 'will';
          if (/(?:^| )(?:look|looks|appear|appears|seem|seems) likely to \w+$/.test(before.join(' ')) ||
              /(?:^| )(?:teeter|teeters|teetering) on(?: the edge of \w+ing)?$/.test(before.join(' ')))
            return 'maybe';
          if (/(?:^| )(?:threaten|threatens) to \w+$/.test(before.join(' ')) ||
              /(?:^| )(?:risk|risks) \w+ing$/.test(before.join(' ')) ||
              /(?:^| )(?:is|are) in danger of \w+ing$/.test(before.join(' ')))
            return 'maybe';
        }
        // Scheduled/projected after the figure: "fifty percent
        // of the wells are expected / set / due / on track /
        // likely to run dry" — the projection word sits after
        // the measure, where the before-scan never saw it.
        // Inevitable/imminent forms too (blind probe): "are
        // bound / destined / sure / certain / slated / going /
        // about to run dry" and heading forms "are heading /
        // headed for loss", "are on course to run dry", "are
        // on track for loss" drew the bare asserted bar.
        // Present copula only — "were bound to…" is past
        // narration. The scheduled phrase must belong to THIS
        // figure's clause: copula right after the figure, in
        // its "of the wells" subject phrase, or after an
        // outcome noun ("fifty percent loss is expected") —
        // "the old crane lifted ten tonnes, the new crane is
        // heading for twenty" must not unrealise the ten.
        const ownCopula = (j: number) => /^(is|are)$/.test(toks[j - 1] ?? '') &&
          (j - 1 === s.end + 1 || toks[s.end + 1] === 'of' ||
           (j - 1 === s.end + 2 &&
            /^(loss|drop|rise|fall|growth|decline|share|cut)$/.test(toks[s.end + 1] ?? '')));
        const ownSubject = (j: number) => ownCopula(j) ||
          j === s.end + 1 || toks[s.end + 1] === 'of' ||
          (j === s.end + 2 &&
           /^(loss|drop|rise|fall|growth|decline|share|cut)$/.test(toks[s.end + 1] ?? ''));
        for (let j = s.end + 1; j <= Math.min(sent.end, s.end + 7); j++) {
          const t = toks[j], n1 = toks[j + 1] ?? '', n2 = toks[j + 2] ?? '';
          if (/^(expected|projected|forecast|anticipated)$/.test(t) && n1 === 'to' && ownSubject(j)) return 'forecast';
          if (/^(set|due|scheduled|poised|tipped|primed|geared|braced)$/.test(t) && n1 === 'to' && ownSubject(j)) return 'will';
          // Noun-form scheduled after the figure (blind
          // probe): "fifty percent are poised / slated /
          // bound / destined / marked for loss", "on the
          // verge / brink of running dry", "face running
          // dry", "look set to run dry", "in line to run
          // dry" all drew the bare asserted bar. Present
          // copula / own subject only — "were poised for
          // loss that year" stays past narration, bare.
          if (/^(poised|primed|geared|braced|slated|due|bound|destined|marked|scheduled|set)$/.test(t) &&
              n1 === 'for' && ownCopula(j) &&
              (/^(loss|failure|decline|growth|rise|fall|drop|collapse|record|closure|ruin)$/.test(n2) ||
               (/^(a|an|the)$/.test(n2) &&
                /^(loss|failure|decline|growth|rise|fall|drop|collapse|record|closure|ruin)$/.test(toks[j + 3] ?? ''))))
            return 'will';
          if (t === 'on' && n1 === 'the' && /^(verge|brink|edge)$/.test(n2) && ownCopula(j)) return 'will';
          if (/^(face|faces|facing)$/.test(t) && ownSubject(j)) return 'will';
          if (t === 'in' && n1 === 'line' && n2 === 'to' && ownCopula(j)) return 'will';
          if (/^(look|looks|appear|appears|seem|seems)$/.test(t) &&
              /^(set|due|bound|destined|slated|poised)$/.test(n1) && n2 === 'to' &&
              ownSubject(j)) return 'will';
          if (/^(look|looks|appear|appears|seem|seems)$/.test(t) &&
              n1 === 'likely' && n2 === 'to' && ownSubject(j)) return 'maybe';
          if (/^(teeter|teeters|teetering)$/.test(t) && ownSubject(j)) return 'maybe';
          if (/^(stand|stands)$/.test(t) && n1 === 'to' && ownSubject(j)) return 'will';
          if (/^(threaten|threatens)$/.test(t) && n1 === 'to' && ownSubject(j)) return 'maybe';
          if (/^(risk|risks)$/.test(t) && /ing$/.test(n1) && ownSubject(j)) return 'maybe';
          if (t === 'danger' && toks[j - 1] === 'in' && n1 === 'of' && ownSubject(j)) return 'maybe';
          if (t === 'set' && n1 === 'for' && ownCopula(j) &&
              /^(loss|failure|decline|growth|rise|fall|drop|collapse|record)$/.test(n2)) return 'will';
          if (/^(bound|destined|sure|certain|slated)$/.test(t) && n1 === 'to' &&
              ownCopula(j)) return 'will';
          if (t === 'going' && n1 === 'to' && ownCopula(j) &&
              !/^(the|a|an)$/.test(n2)) return 'will';
          if (t === 'about' && n1 === 'to' && ownCopula(j))
            return 'will';
          if (/^(heading|headed)$/.test(t) && /^(for|to)$/.test(n1) && ownCopula(j))
            return 'will';
          if (t === 'moving' && /^(toward|towards)$/.test(n1) && ownCopula(j) &&
              /^(loss|failure|decline|growth|rise|fall|drop|collapse)$/.test(n2)) return 'will';
          // Trajectory forms after the figure (blind probe):
          // "fifty percent are heading into trouble / sliding
          // towards ruin / drifting towards failure / on a
          // path to ruin / staring at ruin" drew the bare
          // asserted bar — heading only counted with for/to
          // and no outcome noun was required or recognised
          // for the other verbs. An outcome noun must follow
          // the preposition ("heading into town" is travel,
          // not a projection), present copula only.
          if (/^(heading|headed|sliding|drifting|marching|careering|hurtling|racing|creeping|edging|inching|moving)$/.test(t) &&
              /^(towards?|into|for)$/.test(n1) && ownCopula(j) &&
              (/^(loss|failure|decline|collapse|ruin|trouble|disaster|crisis|closure|extinction|growth|rise)$/.test(n2) ||
               (/^(a|an|the)$/.test(n2) &&
                /^(loss|failure|decline|collapse|ruin|trouble|disaster|crisis|closure|extinction|growth|rise)$/.test(toks[j + 3] ?? ''))))
            return 'will';
          // Decline idioms after the figure (blind probe):
          // "fifty percent are heading downhill / heading
          // south / heading in the wrong direction / going
          // downhill / in freefall / on the slide" drew the
          // bare asserted bar — trajectory with no outcome
          // noun for the rule above to catch. Idiom only:
          // "are sliding fast" can be a physical present
          // event (boats sinking), so it stays asserted.
          if (/^(heading|going)$/.test(t) && /^(downhill|south)$/.test(n1) &&
              ownCopula(j)) return 'will';
          if (t === 'heading' && n1 === 'in' && n2 === 'the' &&
              toks[j + 3] === 'wrong' && ownCopula(j)) return 'will';
          if (t === 'in' && n1 === 'freefall' && ownCopula(j)) return 'will';
          if (t === 'on' && n1 === 'the' && n2 === 'slide' &&
              ownCopula(j)) return 'will';
          // Decline verbs after the figure (blind probe):
          // "fifty percent are plummeting / tanking /
          // nosediving / spiralling downwards / falling off
          // a cliff / in a death spiral" drew the bare
          // asserted bar — only heading/going idioms were
          // recognised. A physical destination stays an
          // asserted present event ("boats are plummeting
          // to the seabed"), past copula stays narration.
          if (/^(plummeting|tanking|nosediving|spiralling|spiraling|cratering|imploding|unravelling|unraveling|haemorrhaging|hemorrhaging)$/.test(t) &&
              ownCopula(j) &&
              !(/^(to|into|onto|towards?)$/.test(n1) &&
                /^(the|a|an)?$/.test(n2) &&
                /^(seabed|sea|ocean|ground|floor|water|earth|river|lake)$/.test(toks[j + 3] ?? n2)))
            return 'will';
          if (t === 'falling' && n1 === 'off' && n2 === 'a' &&
              toks[j + 3] === 'cliff' && ownCopula(j)) return 'will';
          if (/^(falling|coming)$/.test(t) && n1 === 'apart' && ownCopula(j)) return 'will';
          if (t === 'in' && ownCopula(j) &&
              (n1 === 'meltdown' || (n1 === 'a' && n2 === 'meltdown') ||
               (n1 === 'a' && n2 === 'death' && toks[j + 3] === 'spiral') ||
               (n1 === 'a' && n2 === 'tailspin') ||
               (n1 === 'free' && n2 === 'fall'))) return 'will';
          // Abstract collapse / growth trend after the figure
          // (blind probe): "fifty percent are collapsing /
          // going under", "fifty percent of the shares are
          // booming / soaring / bleeding out / on the rise"
          // drew the bare asserted bar — only the decline
          // verbs above were recognised, so a growth trend
          // asserted what a decline trend projected. A
          // physical destination stays asserted ("bridges
          // collapsing into the river", "boats going under
          // the water"), and the figurative forms need an
          // abstract subject in the figure's own phrase
          // ("patients bleeding out", "planes soaring" are
          // physical present events). Past copula is
          // narration: ownCopula is present-only.
          if (t === 'collapsing' && ownCopula(j) &&
              !(/^(to|into|onto|towards?)$/.test(n1) &&
                /^(the|a|an)?$/.test(n2) &&
                /^(seabed|sea|ocean|ground|floor|water|earth|river|lake)$/.test(toks[j + 3] ?? n2)))
            return 'will';
          if (t === 'going' && n1 === 'under' && ownCopula(j) &&
              !/^(the|a|an)$/.test(n2)) return 'will';
          const abstractSubject = toks.slice(s.end + 1, j - 1).some(x =>
            /^(shares|stocks|funds|budget|company|companies|wells|savings|reserves|profits|sales|prices|demand|market|markets|economy|business|businesses|revenue|income|cash|money|costs)$/.test(x));
          if (abstractSubject && ownCopula(j) &&
              (/^(booming|soaring|skyrocketing|surging)$/.test(t) ||
               (t === 'bleeding' && n1 === 'out') ||
               (t === 'taking' && n1 === 'off') ||
               (t === 'on' && n1 === 'the' && n2 === 'rise')))
            return 'will';
          if (t === 'on' && n1 === 'a' && /^(path|road)$/.test(n2) && ownCopula(j) &&
              (/^(to|for|towards?)$/.test(toks[j + 3] ?? ''))) return 'will';
          if (/^(staring|looking)$/.test(t) && n1 === 'at' && ownCopula(j) &&
              (/^(loss|failure|decline|collapse|ruin|trouble|disaster|crisis|closure)$/.test(n2) ||
               (/^(a|an|the)$/.test(n2) &&
                /^(loss|failure|decline|collapse|ruin|trouble|disaster|crisis|closure)$/.test(toks[j + 3] ?? ''))))
            return 'will';
          if (t === 'on' && /^(track|course)$/.test(n1) && /^(to|for)$/.test(n2) &&
              ownSubject(j)) return 'will';
          if (t === 'likely' && n1 === 'to' && ownSubject(j)) return 'maybe';
          if (/^(ran|run|was|were|had|has|fell|failed|dried|rose|grew|and|but)$/.test(t) &&
              !/^(is|are)$/.test(toks[j - 1] ?? '')) break;
        }
      }
      const modal = (t: string | undefined, prev: string) =>
        !!t && (/^(would|could|might|will|shall)$/.test(t) || t.endsWith("'ll") ||
        // "in May, fifty percent…" is a month, not a modal.
        (t === 'may' && !/^(in|on|during|before|after|by)$/.test(prev)));
      // Distant modal through a parenthetical (blind probe):
      // "the wells might, over the long coming months of
      // drought and heat, lose fifty percent" — the modal sat
      // outside the old 8-token window and the projection drew
      // as fact. Reach further, but a clause break or another
      // measure between modal and figure ends its government
      // ("would thirst, and fifty percent ran dry" asserts).
      for (let j = Math.max(sent.start, s.start - 16); j < s.start; j++) {
        if (!modal(toks[j], toks[j - 1] ?? '')) continue;
        const between = toks.slice(j + 1, s.start);
        // "and" inside a parenthetical noun phrase ("drought
        // and heat") is not a clause break; one hard against
        // the figure ("would thirst, and fifty percent ran
        // dry") is.
        if (between.some((x, k) => /^(already|while|when)$/.test(x) ||
            (/^(and|but)$/.test(x) && (k >= between.length - 2 ||
                // "would thirst, and next year fifty percent…":
                // a temporal opener after "and" starts a new
                // clause the earlier modal does not govern.
                /^(next|tomorrow|soon|eventually|come|then|by)$/.test(between[k + 1] ?? '') ||
                (between[k + 1] === 'in' && between[k + 2] === 'the'))))) continue;
        if (measureSpans(toks.slice(j + 1, s.start).join(' '))
            .some(sp => sp.text.split(' ').some(x =>
              /^\d/.test(x) || x in WORD_NUM || x in RELATIVE))) continue;
        return toks[j].replace(/'ll$/, 'will');
      }
      // Modal just after a subject measure ("fifty percent
      // could fail", "fifty percent of the wells could run
      // dry") — but not a later clause's modal ("the old
      // crane lifted ten tonnes, the new crane would lift
      // twenty": the ten is asserted, the would is the new
      // crane's; "fifty percent ran dry and the village
      // would thirst" asserts the fifty).
      const after = s.end + 1;
      if (after <= sent.end && modal(toks[after], toks[after - 1] ?? ''))
        return toks[after].replace(/'ll$/, 'will');
      if (toks[after] === 'of')
        for (let j = after + 1; j <= Math.min(sent.end, s.end + 4); j++) {
          if (modal(toks[j], toks[j - 1] ?? '')) return toks[j].replace(/'ll$/, 'will');
          if (/^(more|than|and|but|ran|run|was|were|had|has|fell|failed|dried|rose|grew)$/.test(toks[j]))
            break;
        }
      return null;
    };
    if (occurrences.some(s => !denied(s) && !unrealMarker(s))) return v;
    if (occurrences.some(s => denied(s))) {
      const butAt = toks.findIndex((t, idx) => t === 'but' && idx > occurrences[0].end);
      if (butAt >= 0) {
        const corrected = measureSpans(caption)
          .filter(s => s.start > butAt && s.parsed.family === target.family &&
            s.parsed.low === undefined && !sameParsedMeasure(s.parsed, target))
          .sort((a, b) => a.start - b.start || (a.end - a.start) - (b.end - b.start))[0];
        if (corrected) return corrected.text;
      }
      if (occurrences.every(s => denied(s))) return null;
    }
    const marker = occurrences.map(unrealMarker).find(Boolean);
    if (marker === '?') return `${v}?`;
    if (marker) return `${marker} ${v}`;
    return v;
  };
  const measureGrounded = (v: string | null, caption: string): boolean => {
    if (!v) return false;
    const capTokens = measureTokens(caption);
    // "As much again" is a doubling claim with no number
    // word (blind probe): it grounded on nothing, dropped,
    // and the comparison drew equal for a 2x claim. It
    // grounds only when the line speaks the phrase itself.
    const again = /^as (much|many) again$/i.exec(v.trim());
    if (again)
      return new RegExp(`\\bas ${again[1].toLowerCase()} again\\b`)
        .test(caption.toLowerCase());
    // Even odds carry no number word (blind probe): value
    // "even" over "the odds were even" dropped, and the
    // comparison sized by the other side alone. It grounds
    // only when the line speaks even odds/chance itself.
    if (/^even( money)?$/i.test(v.trim()))
      return /\b(odds|chance)\b[^.]*\beven\b/i.test(caption) ||
        /\beven money\b/i.test(caption);
    // A grand piano is not a thousand dollars (blind
    // probe): money-grand grounds only on a caption grand
    // that closes its phrase or names dollars, never one
    // leading a noun.
    if (/\bgrand\b/i.test(v)) {
      const capToks0 = measureTokens(caption);
      const moneyGrand = capToks0.some((t, i) => t === 'grand' &&
        (capToks0[i + 1] === undefined ||
         /^(dollars?|bucks?|and|then|but|the|a|an|was|is|were|are|for|to|in|on|at|with|from|by|as|it|he|she|they|we|you)$/.test(capToks0[i + 1])));
      if (!moneyGrand) return false;
    }
    const valTokens = measureTokens(v);
    // A below-zero temperature grounds as its whole spoken
    // phrase (blind probe): the amount-before-unit scan
    // reassembles "ten degrees" and loses the sign tail,
    // so the grounded value dropped. Exact phrase only —
    // a different amount or a positive line cannot ground it.
    if (valTokens.length >= 3 &&
        valTokens[valTokens.length - 2] === 'below' &&
        valTokens[valTokens.length - 1] === 'zero') {
      const capToks1 = measureTokens(caption);
      return capToks1.some((_, i) =>
        valTokens.every((t, j) => capToks1[i + j] === t));
    }
    // EVERY number word in the measure must be spoken, not just
    // the first: "five lakh" over a line that said "five
    // thousand" passed on five alone and drew a hundredfold
    // claim. Compound numbers ("twenty-five", "one hundred
    // and twenty") likewise check word by word. a/an is exempt
    // ("a month" grounds on month; the article may be absent).
    const numTokens = valTokens.filter(t =>
      /^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM || t in RELATIVE ||
      t in MULTIPLIER || /^(quarter|quarters|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|thirteenth|thirteenths|fourteenth|fourteenths|fifteenth|fifteenths|sixteenth|sixteenths|seventeenth|seventeenths|eighteenth|eighteenths|nineteenth|nineteenths|twentieth|twentieths|hundredth|hundredths|thousandth|thousandths|millionth|millionths|billionth|billionths|dozen|bakersdozen|pair|pairs|gross|score|threescore|fourscore|magnitude|power)$/.test(t) ||
      /^(two|three|four|five|six|seven|eight|nine|ten|hundred)fold$/.test(t));
    if (!numTokens.length) return false;
    // With a unit, the paired-amount check below is the
    // authority and it reads word and digit forms alike:
    // value "50 percent" over a line that said "fifty percent"
    // (and the reverse) is the same spoken claim, but the
    // token check compared digits to words and demoted it.
    const hasUnit = valTokens.some(t => t in UNIT || t === '%');
    // The same claim in another form grounds too (blind
    // probe): value "richter six" over a line that said
    // "magnitude six" (and back) dropped, because the unit
    // token itself was never spoken — yet the caption's own
    // span parses to exactly this family and amount, like
    // cm against centimetres. Boundary-guarded, so a suffix
    // of a longer compound cannot ground it.
    const target0 = parseMeasure(v);
    if (target0 && measureSpans(caption).some(s => {
      const prev = capTokens[s.start - 1];
      const boundary = prev === undefined || !MEASURE_VOCAB(prev) ||
        (/^\d+$/.test(prev) && Number(prev) >= 1000);
      return boundary && sameParsedMeasure(s.parsed, target0);
    })) return true;
    for (const t of hasUnit ? [] : numTokens) {
      if (t === 'a' || t === 'an') continue;
      const ok = /^\d/.test(t)
        ? numbersIn(caption).includes(Number(t))
        : capTokens.includes(t) ||
          // Plural/singular of the same spoken word ("quarters"
          // value over "quarter" caption and back).
          capTokens.some(c => stem(c) === stem(t));
      if (!ok) return false;
    }
    // A unit in the measure must be the unit the line spoke
    // AND paired with this amount there: checking number and
    // unit separately let "the tank holds 500 litres and
    // weighs 2 tonnes" ground a data value of "500 tonnes" —
    // both tokens spoken, the claim invented. So a measure
    // with a unit grounds only when the caption itself speaks
    // that amount in that unit family (any spelling/form:
    // cm = centimetres, ₹500 = 500 rupees, word or digit).
    const units = valTokens.filter(t => t in UNIT || t === '%');
    const target = parseMeasure(v);
    if (!target) return false;
    // Rate/compound/fraction measures ground only as a whole
    // spoken span: the amount-before-unit scan cannot
    // reassemble "five litres per day" or "five thousand
    // square metres" (both were dropped, sides drawn equal),
    // and token-by-token checking would ground "one in five"
    // on a line that merely mentions one well and five
    // villages. The span must start at a measure boundary —
    // a suffix starting mid-compound ("five percent" out of
    // "twenty five percent") is a different claim; a year
    // before it is not part of the measure.
    // A unit-and-fraction measure ("two hours and a half")
    // grounds as a whole span too: the amount-before-unit
    // scan below splits at the unit and can only reassemble
    // "two hours" or "hours and a half", neither of which is
    // the spoken claim, so the grounded value dropped.
    const unitFraction = units.length > 0 && valTokens.includes('and') &&
      valTokens.some(t => /^(half|halves|quarters?|thirds?|fourths?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?|elevenths?|twelfths?|twentieths?|hundredths?|thousandths?|millionths?|billionths?)$/.test(t));
    // A compound mixed-unit measure ("one hour fifteen
    // minutes", "three feet one inch") grounds as a whole
    // span too: the amount-before-unit scan splits at each
    // unit and can only reassemble one segment. Its boundary
    // is blocked only by a number or a same-family unit
    // (a longer compound's earlier segment) — a counted
    // subject noun before it ("the new man three feet one
    // inch", where man is itself a count unit) is not part
    // of the measure and must not reject the spoken claim.
    const compoundUnits = units.length >= 2;
    if (unitFraction || compoundUnits ||
        valTokens.some(t => /^(per|square|cubic|sq|squared|cubed|couple|in|out|mph|kmph|kph|by|times|root)$/.test(t)) ||
        valTokens.some((t, i) => t === 'to' && valTokens[i + 1] === 'the')) {
      return measureSpans(caption).some(s => {
        const prev = capTokens[s.start - 1];
        const boundary = prev === undefined || !MEASURE_VOCAB(prev) ||
          (/^\d+$/.test(prev) && Number(prev) >= 1000) ||
          (compoundUnits && prev !== undefined &&
            !(/^\d+(?:\.\d+)?$/.test(prev) || prev in WORD_NUM ||
              prev in MULTIPLIER ||
              (prev in UNIT && UNIT[prev][0] === target.family)));
        return boundary && sameParsedMeasure(s.parsed, target);
      });
    }
    if (!units.length) {
      // A plain counted thing must be the thing the line
      // counted (blind probe): "twenty sheep" grounded on
      // the twenty alone over a line that counted goats.
      const nounTok = valTokens[valTokens.length - 1];
      if (nounTok && /^[a-z]+$/.test(nounTok) &&
          target.family === `${stemCountNoun(nounTok)}-count` &&
          !capTokens.some(c => stemCountNoun(c) === stemCountNoun(nounTok)))
        return false;
      return numTokens.some(t => t !== 'a' && t !== 'an');
    }
    // A range value grounds on the caption's spoken span
    // ("between forty and fifty percent", "from twenty
    // percent to fifty percent"), whose endpoints the
    // amount-before-unit scan below cannot reassemble.
    if (target.low !== undefined && target.high !== undefined) {
      // A bare spoken span ("one to five tonnes") grounds as
      // the whole span; only the between/from forms were
      // located below, so this range dropped and the sides
      // drew equal. Boundary-guarded like other spans, so a
      // suffix of a longer compound cannot ground it.
      if (measureSpans(caption).some(s => {
        const prev = capTokens[s.start - 1];
        const boundary = prev === undefined || !MEASURE_VOCAB(prev) ||
          (/^\d+$/.test(prev) && Number(prev) >= 1000);
        return boundary && sameParsedMeasure(s.parsed, target);
      })) return true;
      const isMeas = (t: string) => /^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM ||
        t in MULTIPLIER || t in UNIT || t === '%' ||
        /^(quarter|quarters|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|thirteenth|thirteenths|fourteenth|fourteenths|fifteenth|fifteenths|sixteenth|sixteenths|seventeenth|seventeenths|eighteenth|eighteenths|nineteenth|nineteenths|twentieth|twentieths|hundredth|hundredths|thousandth|thousandths|millionth|millionths|billionth|billionths|dozen|pair|pairs|score|point|minus|negative|of)$/.test(t);
      for (let i = 0; i < capTokens.length; i++) {
        if (capTokens[i] !== 'between' && capTokens[i] !== 'from') continue;
        let j = i + 1; const side1: string[] = [];
        while (j < capTokens.length && isMeas(capTokens[j])) side1.push(capTokens[j++]);
        if (!side1.length || !/^(and|to)$/.test(capTokens[j] ?? '')) continue;
        j++; const side2: string[] = [];
        while (j < capTokens.length && isMeas(capTokens[j])) side2.push(capTokens[j++]);
        const a = parseMeasure(side1.join(' ')), b = parseMeasure(side2.join(' '));
        if (!a || !b) continue;
        if (a.family !== 'count' && b.family !== 'count' && a.family !== b.family) continue;
        const family = a.family !== 'count' ? a.family : b.family;
        if (family !== target.family) continue;
        const factor = a.family !== 'count' ? a.factor : b.factor;
        const amtA = a.family === 'count' ? a.amount * factor : a.amount;
        const amtB = b.family === 'count' ? b.amount * factor : b.amount;
        if (Math.abs(Math.min(amtA, amtB) - target.low) < 1e-9 &&
            Math.abs(Math.max(amtA, amtB) - target.high) < 1e-9) return true;
      }
      return false;
    }
    const isUnitTok = (t: string) => t in UNIT || t === '%';
    const isMeasureTok = (t: string) =>
      /^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM || t in RELATIVE ||
      t in MULTIPLIER || /^(quarter|quarters|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|thirteenth|thirteenths|fourteenth|fourteenths|fifteenth|fifteenths|sixteenth|sixteenths|seventeenth|seventeenths|eighteenth|eighteenths|nineteenth|nineteenths|twentieth|twentieths|hundredth|hundredths|thousandth|thousandths|millionth|millionths|billionth|billionths|dozen|bakersdozen|pair|pairs|gross|score|threescore|fourscore|point|and|of|minus|negative|to)$/.test(t);
    const sameMeasure = (phrase: string) => {
      const got = parseMeasure(phrase);
      if (!got || got.family !== target.family) return false;
      // A range grounds only as the same range, a signed
      // measure only with its sign: "minus five percent" must
      // not ground a positive "five percent" claim.
      if (target.low !== undefined || got.low !== undefined)
        return target.low !== undefined && got.low !== undefined &&
          Math.abs(got.low - target.low) < 1e-9 && Math.abs((got.high ?? 0) - (target.high ?? 0)) < 1e-9;
      return Math.abs(got.amount - target.amount) <= Math.max(1e-9, Math.abs(target.amount) * 1e-9);
    };
    return capTokens.some((tok, idx) => {
      if (!isUnitTok(tok)) return false;
      // Amount before the unit ("500 litres", "three quarters
      // of a metre"): try every suffix of the measure run, so
      // a date before it ("in 2024, five percent") does not
      // poison the parse, while a crossed amount still fails.
      const run: string[] = [];
      for (let j = idx - 1; j >= 0 && run.length < 8 &&
          (isMeasureTok(capTokens[j]) ||
           // "thirty degrees celsius" is one compound unit
           // (blind probe): the scan stopped at "degrees",
           // never reassembled the spoken claim, and the
           // grounded data/comparison dropped entirely.
           (/^(degree|degrees)$/.test(capTokens[j]) &&
            /^(celsius|fahrenheit|kelvin)$/.test(tok))); j--)
        run.unshift(capTokens[j]);
      for (let s = 0; s <= run.length; s++) {
        // A suffix may only start after a year-like digit, not
        // mid-compound: "twenty five percent" must not ground
        // a value of "five percent" by dropping the twenty.
        if (s > 0 && !(/^\d+$/.test(run[s - 1]) && Number(run[s - 1]) >= 1000)) continue;
        if (sameMeasure([...run.slice(s), tok].join(' '))) return true;
      }
      // Unit before the amount (currency symbols normalise to
      // this: "rupee 500", also "metres: 120").
      const fwd: string[] = [];
      for (let j = idx + 1; j < capTokens.length && fwd.length < 6 && isMeasureTok(capTokens[j]); j++)
        fwd.push(capTokens[j]);
      for (let e = 1; e <= fwd.length; e++)
        if (sameMeasure([tok, ...fwd.slice(0, e)].join(' '))) return true;
      return false;
    });
  };
  let lastKeptBg: string | null = null;
  let lastKeptAccent: string | null = null;
  lines.forEach((l, k) => {
    const caption = captions[l.i] ?? '';
    // Contractions keep their apostrophe (blind probe): split
    // into "didn t", "the bell didn't ring" kept its bell SFX
    // and "it wasn't a ferry" compared the absent ferry — every
    // n't guard below was unreachable on real narration.
    const spoken = caption.toLowerCase().replace(/’/g, "'")
      .replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean);
    const cue = l.cueWord.toLowerCase().split(/\s+/)[0] ?? '';
    // A cue on "the"/"it"/"was" lands the subject layer on a
    // word that carries no meaning — the layer must arrive on
    // the named thing, so stopword/short cues are re-aimed at
    // the hero word or the first content word actually spoken.
    const CUE_STOP = new Set(['the','a','an','and','or','of','to','in','on','at','with','for','is','was','it','he','she','they','we','you','that','this','then','but','so','as','by']);
    if (!cue || cue.length < 3 || CUE_STOP.has(cue) ||
        !spoken.some(w => w === cue || w.startsWith(cue) || cue.startsWith(w))) {
      const heroWord = l.hero.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .find(w => w.length >= 3 && !CUE_STOP.has(w) && spoken.includes(w));
      l.cueWord = heroWord ?? spoken.find(w => w.length >= 3 && !CUE_STOP.has(w)) ?? spoken[0] ?? '';
    }
    // A spoken cue can still be the WRONG word (blind probe):
    // "the bell waited in the fog all night long" cued on
    // "long" and "rain hammered the roof… far away" on "away"
    // — both pass the spoken check, so the subject layer
    // landed at the line's last word, after the thing it
    // shows was named. The old related-set trusted the
    // model's own fields, so copying the trailing word into
    // visual ("bell in fog all night long"), action ("waits
    // all night long"), hero ("Long Night") or subject
    // ("bell long") smuggled the late cue straight through.
    // A late cue now earns its place only from the spoken
    // line itself: the subject's head word, this grammar's
    // own content (list items, comparison sides, data
    // value), or the first verb-like word after the named
    // thing that the action/SFX actually claims ("rain
    // hammered…", "the bell rang…"). A cue BEFORE the
    // subject (a reveal beat, "suddenly…") stays as directed.
    {
      const cueStem = stem(l.cueWord.toLowerCase().split(/\s+/)[0] ?? '');
      const related = new Set<string>();
      const subjectStems = [...stemsOf(l.subject)];
      (l.grammar === 'list' ? l.items
        : l.grammar === 'comparison' ? [l.left ?? '', l.right ?? '', l.leftValue ?? '', l.rightValue ?? '']
        : l.grammar === 'data' ? [l.value ?? ''] : [])
        .forEach(t => stemsOf(t).forEach(w => related.add(w)));
      const named = new Set<string>();
      [l.subject, l.hero].forEach(t => stemsOf(t).forEach(w => named.add(w)));
      const cueAt = spoken.findIndex(w => stem(w) === cueStem);
      const namedAt = spoken.findIndex(w => named.has(stem(w)));
      const claimed = stemsOf(l.action).has(cueStem) ||
        stemsOf(l.sfx ?? '').has(cueStem);
      const verbLike = (w: string, at = -1) =>
        /(ed|ing)$/.test(w) || /^(rang|fell|came|sang|broke|shook|blew|sank|swam|built|heard|went|saw|lit|struck|shut|burst)$/.test(w) ||
        (w.endsWith('s') && (stemsOf(l.action).has(stem(w)) || stemsOf(l.sfx ?? '').has(stem(w)))) ||
        // Base verb after a modal/to ("the bell will ring",
        // "is going to ring") is the event, not a trailing
        // word — but only when the action/SFX claims it.
        (at > 0 && claimed && stem(w) === cueStem &&
         /^(to|will|would|shall|can|could|might|must)$/.test(spoken[at - 1] ?? ''));
      const firstVerbAt = namedAt >= 0
        ? spoken.findIndex((w, j) => j > namedAt && verbLike(w, j)) : -1;
      // A second verb in the same subject's chain is also
      // the event (blind probe): "the bell waited and then
      // rang", "rain hammered the roof and flooded the
      // lane" — cue "rang"/"flooded" was reset to the
      // subject because only the FIRST verb counted. The
      // conjunction hard against the verb keeps a new
      // clause's subject ("…gulls cried") from smuggling.
      const chainVerb = cueAt > namedAt + 1 &&
        /^(and|then)$/.test(spoken[cueAt - 1] ?? '') ||
        (cueAt > namedAt + 2 && spoken[cueAt - 1] === 'then' &&
         spoken[cueAt - 2] === 'and');
      const eventCue = cueAt >= 0 && claimed &&
        verbLike(spoken[cueAt] ?? '', cueAt) &&
        (cueAt === firstVerbAt || chainVerb ||
         /^(to|will|would|shall|can|could|might|must)$/.test(spoken[cueAt - 1] ?? ''));
      // Subject head cue ("harbour bell", cue "bell") only
      // when the subject phrase is actually spoken around
      // it — "bell long" over "the bell waited… all night
      // long" is the trailing word wearing a subject label.
      const subjectHeadCue = subjectStems.length > 0 &&
        cueStem === subjectStems[subjectStems.length - 1] && cueAt >= 0 &&
        subjectStems.slice(0, -1).every(w =>
          spoken.slice(Math.max(0, cueAt - subjectStems.length - 3), cueAt)
            .some(x => stem(x) === w));
      if (cueStem && !related.has(cueStem) && !eventCue && !subjectHeadCue &&
          namedAt >= 0 && cueAt > namedAt)
        l.cueWord = spoken[namedAt];
    }
    // Numbers in designed type are factual claims: a hero
    // "90 Seedlings" over a line that said forty, or an eyebrow
    // "DAY 12" the script never reached, puts an invented
    // figure on screen with model authority. Digit figures
    // must be spoken in THIS line; hero word-numbers too
    // (eyebrow stage words like STAGE TWO are story position,
    // not a claim, and stay).
    const spokenNums = figureValues(caption);
    const inventedFigure = (t: string, wordNums: boolean) =>
      numbersIn(t).some(n => !spokenNums.includes(n)) ||
      (wordNums && t.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/)
        .some(w => (w in WORD_NUM || w in MULTIPLIER) && !['a','an','one'].includes(w) &&
          !spoken.includes(w) &&
          !figureValues(t).every(n => spokenNums.includes(n))));
    if (l.hero && inventedFigure(l.hero, true)) l.hero = '';
    if (l.eyebrow && inventedFigure(l.eyebrow, false)) l.eyebrow = '';
    // Negation is meaning the bridge cannot re-read once the
    // model has chosen a subject: "No bridge crossed the river"
    // with subject/visual "bridge" drew the absent bridge as
    // present, and "no bell rang" could still carry bell SFX.
    // A negator just before the phrase's head word, or the head
    // declared gone/missing/absent, means absence — honest
    // typography ("No bridge"), no drawn thing, no sound.
    // Property negation ("the ferry was not late") and a
    // present subject whose ACTION is negated ("the dog did
    // not bark") do not demote the subject; only the SFX for
    // the negated sound drops.
    const negatedPhrase = (phrase: string | null): boolean => {
      if (!phrase) return false;
      const words = phrase.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      // Head noun: last word before a preposition ("bell under
      // ice" is about the bell, "tide mill" about the mill).
      const prepAt = words.findIndex(w => /^(of|in|on|under|over|by|at|with|for)$/.test(w));
      const headWords = prepAt > 0 ? words.slice(0, prepAt) : words;
      const head = stem(headWords[headWords.length - 1] ?? '');
      if (!head) return false;
      const NEG = new Set(['no', 'not', 'never', 'nobody', 'nothing', 'none', 'without', "n't"]);
      // Idioms are not absence: "no doubt the footbridge held",
      // "not only the orchard survived", "without a doubt the
      // ferry came" all PRESENT their subject — the negator
      // belongs to doubt/only, not to the head noun.
      const negatorAt = (j: number) => {
        const p = spoken[j] ?? '', next = spoken[j + 1] ?? '';
        if ((p === 'no' || p === 'without') && /^(doubt|wonder|question)$/.test(next)) return false;
        if (p === 'without' && next === 'a' && spoken[j + 2] === 'doubt') return false;
        if (p === 'not' && next === 'only') return false;
        if (p === 'never' && next === 'mind') return false;
        return NEG.has(p) || p.endsWith("n't");
      };
      // Negation scopes over a whole coordinated list, not
      // just its first item (blind probe): "without a map, a
      // compass or a phone", "neither rope nor a lamp nor a
      // tent", "never packed rope, a lamp or a tent",
      // "everything except rope, a lamp and a tent", "a rope
      // instead of a lamp and a tent" all drew the later
      // items as present — only the first sat within three
      // words of the negator. The scope runs while the words
      // between negator and head stay noun-phrase
      // coordination: a pronoun, finite verb, "but"/"only"/
      // "with" or a new clause ends it ("without a map, but
      // with a compass and a phone" presents compass+phone;
      // "without a map, she crossed the valley and found a
      // phone" presents the phone). An appositive negator
      // after a positive item negates only its own item:
      // "packed rope, not a lamp, and a tent" presents tent.
      const coordinatedNegated = (idx: number): boolean => {
        for (let j = idx - 1; j >= Math.max(0, idx - 16); j--) {
          const t = spoken[j];
          if (/^(but|only|with|then|so)$/.test(t)) return false;
          const exclusion = t === 'except' || t === 'neither' ||
            (t === 'instead' && spoken[j + 1] === 'of') ||
            (t === 'rather' && spoken[j + 1] === 'than');
          // Pronoun negators negate the event, not the
          // thing: "nobody noticed the small brass key"
          // still has its key to draw.
          if (/^(nobody|nothing|none)$/.test(t)) continue;
          if (!negatorAt(j) && !exclusion) continue;
          let between = spoken.slice(j + 1, idx);
          // "instead of a lamp" / "rather than coffee": the
          // excluded thing itself is absent.
          if ((t === 'instead' || t === 'rather') && between.length <= 3 &&
              !between.some(q => /^(and|or|nor)$/.test(q))) return true;
          // Verb-negation carries its verb before the first
          // item: "never packed rope…", "did not pack rope…".
          if (/^(never|not)$/.test(t) || t.endsWith("n't"))
            between = between.slice(between.findIndex(q =>
              !/^(pack|packed|bring|brought|take|took|carry|carried|have|had|has|get|got|buy|bought|find|found|see|saw|use|used|wear|wore|keep|kept)$/.test(q)));
          if (between.length < 2 || between.length > 12) continue;
          // Appositive: "rope, not a lamp, and a tent".
          if (/^(no|not)$/.test(t) && between.includes('and') &&
              (spoken[j - 1] ?? '').length >= 3 &&
              !/^(did|does|do|is|are|was|were|has|have|can|could|will|would|packed|pack|brought|took|carried)$/
                .test(spoken[j - 1] ?? '')) continue;
          const clauseBreak = between.some((q, k) =>
            // A comparative standard is present, not absent:
            // "not faster than a train" keeps the train (but
            // exclusion "rather than coffee" still excludes).
            (q === 'than' && !exclusion) ||
            /^(but|only|with|then|so|she|he|they|we|you|it|i|its|his|her|their|my|our|your|was|were|is|are|had|has|have|did|does|went|came|found|crossed|walked|ran|stood|sat)$/.test(q) ||
            // A preposition ends the absent thing's scope:
            // "no bridge over the river" absents the bridge,
            // the river it would cross is present to draw.
            /^(over|on|in|under|by|at|across|through|near|beside|behind|before|after|for|from|into|onto|upon|against|along|around|between|below|above)$/.test(q) ||
            // An -ed verb after the first item's modifiers
            // starts a new clause ("no rope was packed, a
            // lamp…"); early -ed is a modifier ("folded map").
            (k >= 3 && /ed$/.test(q) && q.length >= 5));
          if (!clauseBreak &&
              between.some(q => q.length >= 3 && !/^(and|or|nor|the)$/.test(q)))
            return true;
        }
        return false;
      };
      // Per-occurrence absence: a thing first absent then
      // present ("no bridge stood there then, but the bridge
      // opened in spring") is present — demoting the whole
      // line to typography erased the arrival the line is
      // about. Absent only when every mention is negated.
      const negatedOccurrence = (idx: number): boolean => (
        // "They lacked a bridge" drew the bridge present —
        // lacking is absence with a verb, no negator to see.
        spoken.slice(Math.max(0, idx - 3), idx).some((p, j, arr) =>
          /^(lacked|lacks|lacking)$/.test(p) &&
          !arr.slice(j + 1).some(q => q === 'only' || q === 'but')) ||
        coordinatedNegated(idx) ||
        // "only"/"but" ends the negation's scope: "no nets,
        // only hooks" presents the hooks; the negator three
        // words back belongs to the nets.
        spoken.slice(Math.max(0, idx - 3), idx).some((_, j, arr) =>
          negatorAt(Math.max(0, idx - 3) + j) &&
          !arr.slice(j + 1).some(q => q === 'only' || q === 'but')) ||
        // Absence also sits BEFORE the head as an adjective
        // (blind probe): "an unbuilt bridge crossed…", "a
        // missing boat waited", "the nonexistent bridge",
        // "a vanished lighthouse", "the absent ferry", "a
        // disappeared train" were all drawn present — the
        // post-head checks below never saw the adjective.
        // Ordinary modifiers may sit between adjective and
        // head ("an unbuilt wooden bridge", "a missing
        // small boat", "the absent morning ferry", "an
        // unbuilt long wooden bridge" all drew present in
        // the next probe), so up to two modifier words are
        // crossed — but only adjective-shaped ones or a
        // closed list of size/age/material/time adjuncts.
        // A noun in between owns the absence instead: "a
        // missing persons report" is a present report and
        // "the missing boat mast" a present mast. An
        // unfinished/lost/demolished thing exists to draw.
        (() => {
          const ABSENT_ADJ = /^(unbuilt|unconstructed|unbegun|unwritten|missing|nonexistent|vanished|absent|disappeared)$/;
          // A noun adjunct between absence adjective and head
          // owns the absence even when it ends like an
          // adjective: "the missing signal mast" is a present
          // mast, "a missing hospital report" a present
          // report — the -al suffix alone must not cross it.
          // Same for journal/pedal/medal (blind probe: all
          // demoted their present head to "No entry/boat/
          // ceremony"), and ferry/seed before a present head.
          // -y/-ed adjectives and wicker-class materials DO
          // cross (blind probe: "an unbuilt wicker bridge",
          // "a missing rusty/striped boat", "a vanished
          // misty lighthouse" all drew present), as do
          // swing/arch compound heads and unconstructed.
          const NOUN_ADJUNCT = /^(signal|animal|hospital|festival|capital|arrival|departure|rehearsal|channel|tunnel|panel|level|travel|journal|pedal|medal|manual|ritual|burial|proposal|refusal|spiral|sandal|ferry|seed)$/;
          // A compound head's first element is part of the
          // absent thing itself, not an owner of the
          // absence: "an unbuilt wooden foot bridge", "a
          // missing iron railway bridge" and "the absent
          // stone lighthouse keeper" drew present because
          // foot/railway/lighthouse stopped the crossing.
          // "The missing boat mast" stays present — boat
          // is not a compound first element here.
          const COMPOUND_FIRST = /^(foot|railway|lighthouse|harbour|harbor|school|market|swing|arch|draw|suspension|truss|pontoon|cable|chain)$/;
          if (COMPOUND_FIRST.test(spoken[idx - 1] ?? '') &&
              (ABSENT_ADJ.test(spoken[idx - 2] ?? '') ||
               (ABSENT_ADJ.test(spoken[idx - 3] ?? '') &&
                /^(wooden|iron|steel|stone|old|new|small|large|long|bamboo|clay|wicker|rusty|misty|snowy)$/
                  .test(spoken[idx - 2] ?? ''))))
            return true;
          const MODIFIER = /^(small|big|large|little|long|short|tall|wide|narrow|old|new|young|ancient|stone|iron|steel|brick|glass|paper|morning|evening|night|daily|river|sea|harbour|harbor|village|town|city|red|blue|green|white|black|grey|gray|brown|yellow|golden|silver|dark|bright|quiet|empty|full|heavy|light|deep|high|low)$|^(wooden|woollen|woolen|leather|marble|granite|concrete|plastic|metal|brass|copper|ivory|silk|cotton|linen|frozen|broken|fallen|sunken|hidden|forgotten|painted|carved|woven|rusted|weathered|faded|silent|lonely|distant|faraway|nearby|overhead|underground|underwater)$|^(bamboo|clay|mud|tin|straw|reed|cane|jute|rope|canvas|cardboard|rubber|ceramic|porcelain|bronze|zinc|aluminium|aluminum|crystal|coral|amber|jade|pearl|diamond|tiny|huge|miniature|slender|thick|thin|round|square|flat|straight|curved|steep|shallow|broad|pink|purple|orange|cream|scarlet|crimson|violet|olive|maroon|navy|teal|beige|magenta|turquoise|monsoon|summer|winter|spring|autumn|dawn|dusk|midnight|noon|weekly|monthly|mountain|forest|desert|island|hill|lake|pond|canal|port|market)$|^(wicker|thatch|cork|wax|felt|bone|shell|sand|indigo|lilac|rusty|misty|muddy|snowy|foggy|dusty|rainy|windy|rocky|sandy|grassy|leafy|thorny|spiky|shiny|gloomy|sleepy|striped|spotted|checkered|chequered|patched|torn|bent|twisted|knotted|hinged|locked|sealed|guarded)$|(?:ous|ful|less|ish|ical|ic|al|ary|ory|ive|able|ible|ant|ent)$/;
          for (let back = 1; back <= 3; back++) {
            const w = spoken[idx - back] ?? '';
            if (ABSENT_ADJ.test(w)) return true;
            if (w === 'existent' && spoken[idx - back - 1] === 'non') return true;
            if (NOUN_ADJUNCT.test(w)) return false;
            if (!MODIFIER.test(w)) return false;
          }
          return false;
        })() ||
        /^(gone|missing|absent|vanished|disappeared)$/.test(spoken[idx + 1] ?? '') ||
        (/^(was|is|are|were|has|have|had)$/.test(spoken[idx + 1] ?? '') &&
          /^(gone|missing|absent|vanished|disappeared)$/.test(spoken[idx + 2] ?? '')) ||
        (spoken[idx + 1] === 'no' && spoken[idx + 2] === 'longer'));
      const occurrences = spoken.flatMap((w, idx) => stem(w) === head ? [idx] : []);
      if (occurrences.some(idx => !negatedOccurrence(idx))) return false;
      if (occurrences.length) return true;
      // A -less compound states the absence outright:
      // "a boatless harbour" drew the boat present because
      // no separate head token exists to negate.
      return spoken.some(w => w === `${head}less`);
    };
    // Absence also sits AFTER the head word, where the
    // negator-before check cannot see it (blind probe: every
    // one of these kept its illogical SFX, and the train that
    // never came was drawn arriving): "the bell was silent",
    // "the train never came", "the rain stopped", "no one
    // heard the thunder", "the bell did not ring". A silent /
    // stopped / unheard thing may still be DRAWN (the bell
    // exists) — only its sound drops. A thing that never
    // came/arrived/appeared is absent — typography, as above.
    const phraseStems = (phrase: string | null): string[] => phrase
      ? phrase.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
          .filter(w => w.length >= 3 && !STOP.has(w)).map(stem)
      : [];
    const afterHead = (phrase: string | null, test: (next: string[]) => boolean): boolean =>
      phraseStems(phrase).some(head =>
        spoken.some((w, idx) => (stem(w) === head || w === `${head}'ll`) &&
          test(spoken.slice(idx + 1, idx + 6))));
    // Absence also wears other verbs (blind probe: every one
    // was drawn present): "the bridge was never built", "the
    // lighthouse had vanished", "the ferry failed to arrive",
    // "the road does not exist". A demolished/collapsed thing
    // is NOT here — showing its ruin is a legitimate scene.
    const neverCame = (phrase: string | null) => afterHead(phrase, next =>
      // Relative clause: "a train that never came" was drawn
      // arriving — the "that" hid the never from this check.
      (/^(that|which)$/.test(next[0] ?? '') && next[1] === 'never' &&
        /^(came|come|arrived|arrive|appeared|appear|returned|return|showed)$/.test(next[2] ?? '')) ||
      (/^(that|which)$/.test(next[0] ?? '') && next[1] === 'did' && next[2] === 'not' &&
        /^(come|arrive|appear|return|show)$/.test(next[3] ?? '')) ||
      ((next[0] === 'never' || (next[0] === 'did' && next[1] === 'not') ||
        (next[0] === 'does' && next[1] === 'not') ||
        (next[0] === 'was' && next[1] === 'not') || (next[0] === 'were' && next[1] === 'not')) &&
       /^(came|come|arrived|arrive|appeared|appear|returned|return|seen|showed|exist|existed|materialised|materialized)$/
         .test(next[next[0] === 'never' ? 1 : 2] ?? '')) ||
      (next[0] === 'never' &&
        /^(built|existed|found)$/.test(next[1] ?? '')) ||
      (/^(was|were|is|are)$/.test(next[0] ?? '') && next[1] === 'never' &&
        /^(built|seen|found|finished)$/.test(next[2] ?? '')) ||
      (/^(had|has|have)$/.test(next[0] ?? '') &&
        /^(vanished|gone|disappeared)$/.test(next[1] ?? '')) ||
      (next[0] === 'failed' && next[1] === 'to' &&
        /^(arrive|come|appear|return|show)$/.test(next[2] ?? '')) ||
      (/^(didn't|doesn't|don't)$/.test(next[0] ?? '') &&
        /^(come|arrive|appear|return|exist|show)$/.test(next[1] ?? '')) ||
      (/^(wasn't|weren't|isn't|aren't)$/.test(next[0] ?? '') &&
        /^(built|seen|found|finished|heard)$/.test(next[1] ?? '')) ||
      // "A boat cannot/could not have come" asserts it did
      // not come — absence, not an arriving boat.
      ((/^(cannot|can't|couldn't)$/.test(next[0] ?? '') && next[1] === 'have') ||
       (next[0] === 'could' && next[1] === 'not' && next[2] === 'have')) &&
        /^(come|arrived|appeared|returned|shown|existed)$/
          .test(next[next[0] === 'could' ? 3 : 2] ?? '') ||
      // A negated future arrival is absence too (blind
      // probe: "a boat will not / won't / will never
      // come", "is not / isn't / is never going to come",
      // "is not coming" all drew the arriving boat, two
      // of them titled TO COME). Arrival verbs only —
      // "the boat will not sink" is a present boat.
      ((next[0] === 'will' && /^(not|never)$/.test(next[1] ?? '') &&
        /^(come|arrive|appear|return|show)$/.test(next[2] ?? '')) ||
       (next[0] === "won't" &&
        /^(come|arrive|appear|return|show)$/.test(next[1] ?? '')) ||
       (/^(is|are|was|were)$/.test(next[0] ?? '') &&
        /^(not|never)$/.test(next[1] ?? '') && next[2] === 'going' &&
        next[3] === 'to' &&
        /^(come|arrive|appear|return|show)$/.test(next[4] ?? '')) ||
       (/^(isn't|aren't|wasn't|weren't)$/.test(next[0] ?? '') &&
        next[1] === 'going' && next[2] === 'to' &&
        /^(come|arrive|appear|return|show)$/.test(next[3] ?? '')) ||
       (/^(is|are|was|were)$/.test(next[0] ?? '') &&
        /^(not|never)$/.test(next[1] ?? '') &&
        /^(coming|arriving|appearing|returning)$/.test(next[2] ?? '')) ||
       (/^(isn't|aren't|wasn't|weren't)$/.test(next[0] ?? '') &&
        /^(coming|arriving|appearing|returning)$/.test(next[1] ?? '')) ||
       (next[0] === 'never' &&
        /^(come|arrive|appear|return|show)$/.test(next[1] ?? ''))) ||
      // "The bridge remained unbuilt" drew the bridge
      // present — unbuilt is absence stated as a state.
      next[0] === 'unbuilt' ||
      (/^(remained|stayed|was|were|is|are|still)$/.test(next[0] ?? '') &&
        next[1] === 'unbuilt') ||
      (next[0] === 'yet' && next[1] === 'to' && next[2] === 'be' &&
        /^(built|finished|seen)$/.test(next[3] ?? '')));
    const soundNegated = (phrase: string | null): boolean => {
      if (!phrase) return false;
      // The sound's source is not always the phrase head:
      // "bell toll" / "rain patter" over "no bell rang" /
      // "no rain fell" kept their SFX because negatedPhrase
      // judged only the last word (toll/patter), which the
      // caption never speaks. Every content word of the
      // sound is judged; a negated source silences it even
      // when a place word beside it is present ("tower bell"
      // over no bell) — a missing sound is the lesser error
      // than sounding the absent thing. Time/quality
      // modifiers are not the source ("morning bell" over
      // "no morning came, the bell rang" still sounds), and
      // per-occurrence absence already keeps a thing that
      // is absent first and present later.
      const sfxWords = phrase.toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .filter(w => w.length >= 3 && !STOP.has(w) &&
          !/^(morning|evening|night|distant|soft|loud|gentle|quiet|far|near|deep|high|low|slow|quick|sudden)$/.test(w));
      if (sfxWords.some(w => negatedPhrase(w) || neverCame(w)))
        return true;
      const inertTest = (next: string[]): boolean =>
        /^(silent|quiet|stopped|ended|ceased)$/.test(next[0] ?? '') ||
        (/^(was|is|were|are)$/.test(next[0] ?? '') &&
          /^(silent|quiet)$/.test(next[1] ?? '')) ||
        // "the bell tower stood silent" / "the bell hung
        // still": the silent state sits one noun or one
        // posture verb after the source, so the direct
        // next-word check missed it and the silent thing
        // sounded. A sound verb before the state ("the bell
        // rang, the tower silent") does not match: the
        // posture verb must sit immediately before it.
        (/^(stood|remained|stayed|sat|hung|lay)$/.test(next[0] ?? '') &&
          /^(silent|quiet|still)$/.test(next[1] ?? '')) ||
        (/^(stood|remained|stayed|sat|hung|lay|was|is|were|are)$/
          .test(next[1] ?? '') &&
          /^(silent|quiet|still)$/.test(next[2] ?? '')) ||
        // A sleeping source makes no event sound: "the dog
        // slept / was asleep" kept its bark.
        /^(slept|sleeping|asleep)$/.test(next[0] ?? '') ||
        (/^(was|is|were|are|lay|fell)$/.test(next[0] ?? '') &&
          /^(asleep|sleeping)$/.test(next[1] ?? '')) ||
        (next[0] === 'never' &&
          /^(rang|ring|barked|bark|sounded|heard)$/.test(next[1] ?? '')) ||
        // "the bell did not ring" — but "the train did not
        // stop" still sounds, so the verb must be a sound verb.
        ((next[0] === 'did' || next[0] === 'does') && next[1] === 'not' &&
          /^(ring|rang|bark|sounded|sound|roar|whistle|chime)$/.test(next[2] ?? '')) ||
        (/^(didn't|doesn't|don't)$/.test(next[0] ?? '') &&
          /^(ring|rang|bark|sounded|sound|roar|whistle|chime)$/.test(next[1] ?? '')) ||
        (/^(was|were)$/.test(next[0] ?? '') && next[1] === 'not' && next[2] === 'heard') ||
        (/^(wasn't|weren't)$/.test(next[0] ?? '') && next[1] === 'heard') ||
        // A sound that nearly happened did not happen: "the
        // bell almost rang", "the rain nearly fell", "the bell
        // failed/refused/tried to ring", "was about to ring" —
        // all kept their SFX in the blind probe.
        /^(almost|nearly)$/.test(next[0] ?? '') ||
        (/^(failed|refused|tried|attempted)$/.test(next[0] ?? '') && next[1] === 'to') ||
        (next[0] === 'about' && next[1] === 'to') ||
        (/^(was|were|is|are)$/.test(next[0] ?? '') && next[1] === 'about' && next[2] === 'to') ||
        (next[0] === 'no' && next[1] === 'longer') ||
        // An inert source makes no event sound either
        // (blind probe): "the old train sat rusting" kept
        // its whistle, "the river was frozen" its splash,
        // "the market was closed and empty" its chatter,
        // "rain clouds gathered but the ground stayed dry"
        // its patter, "the fire went out" its crackle. The
        // thing may still be drawn; only its sound drops.
        /^(rusting|rusted|frozen|froze|closed|empty|abandoned|motionless|died)$/
          .test(next[0] ?? '') ||
        (/^(was|were|is|are|sat|stood|remained|stayed|lay|hung)$/.test(next[0] ?? '') &&
          /^(rusting|frozen|closed|empty|abandoned|motionless|dry|still|silent|quiet)$/
            .test(next[1] ?? '')) ||
        (/^(stood|remained|stayed|sat|hung|lay|was|is|were|are)$/
          .test(next[1] ?? '') &&
          /^(rusting|frozen|closed|empty|abandoned|motionless)$/.test(next[2] ?? '')) ||
        (next[0] === 'went' && next[1] === 'out') ||
        (/^(had|has)$/.test(next[0] ?? '') &&
          /^(left|gone|vanished)$/.test(next[1] ?? '')) ||
        next.some((t, j) => /^(stayed|remained)$/.test(t) && next[j + 1] === 'dry');
      // Occurrence-aware, last state wins: an inert source
      // that later truly sounds in the same line keeps its
      // SFX — "the bell tower stood silent, then the bell
      // rang" and "the dog slept, then barked at the gate"
      // were muted whole by the silent/sleeping state, the
      // mirror of sounding the absent thing. The event verb
      // must be this sound's own (a dog barking does not
      // rescue a silent bell) and sit after a turn in the
      // line (then/but/until/again…) or after the source is
      // named again.
      // The inert source is not always named in the sound:
      // "water splash" over "the river was frozen" and
      // "bird chirp" over birds that had left kept sounding
      // because only the phrase words were scanned.
      const SOURCE: Record<string, string[]> = {
        water: ['river', 'lake', 'sea', 'harbour', 'harbor'],
        splash: ['river', 'lake', 'sea', 'water'],
        chirp: ['bird'], chatter: ['market', 'crowd'],
        toll: ['bell'], bark: ['dog'], whistle: ['train'],
        patter: ['rain'], crackle: ['fire'],
      };
      const heads = [...new Set([
        ...phraseStems(phrase),
        ...phraseStems(phrase).flatMap(h => SOURCE[h] ?? []),
      ])];
      let inertAt = -1;
      for (const head of heads) {
        spoken.forEach((w, idx) => {
          if (inertAt < 0 && (stem(w) === head || w === `${head}'ll`) &&
              inertTest(spoken.slice(idx + 1, idx + 9))) inertAt = idx;
        });
      }
      // A handled or merely looked-at source makes no event
      // sound either (blind probe): "she looked at the bell
      // in the museum case" kept its toll, "he carried the
      // drum across the field" its beat, "she held the bell"
      // and "picked up the conch" likewise — the line asserts
      // handling/gazing, not the sound event. The handling
      // verb must govern the source directly (only particle/
      // determiner/possessive and one adjective may intervene,
      // so "carried baskets to the market" does not mute the
      // market). A later asserted event rescues it below,
      // same as an inert source.
      if (inertAt < 0) {
        const GAZE = /^(look|looked|looks|looking|point|pointed|points|pointing|stare|stared|stares|staring|gaze|gazed|gazes|gazing|glance|glanced|glances|glancing)$/;
        const HANDLE = /^(carry|carried|carries|carrying|hold|held|holds|holding|pick|picked|picks|picking|lift|lifted|lifts|lifting|clutch|clutched|clutches|grip|gripped|grips)$/;
        const BETWEEN = /^(at|up|the|a|an|this|that|her|his|their|my|your|our|its)$/;
        for (const head of heads) {
          spoken.forEach((w, idx) => {
            if (inertAt >= 0 || stem(w) !== head) return;
            for (let back = 1; back <= 5 && idx - back >= 0; back++) {
              const v = spoken[idx - back];
              const between = spoken.slice(idx - back + 1, idx);
              const clean = between.every(t => BETWEEN.test(t)) ||
                (between.length >= 2 && between.length <= 4 &&
                  between.slice(0, -2).every(t => BETWEEN.test(t)) &&
                  between.slice(-2).every(t =>
                    !/^(to|from|in|on|with|for|and|but|then)$/.test(t)));
              if (!clean) continue;
              if ((GAZE.test(v) && between.includes('at')) || HANDLE.test(v))
                inertAt = idx;
            }
          });
        }
      }
      if (inertAt >= 0) {
        const EVENT: Record<string, string[]> = {
          bell: ['rang', 'ring', 'rings', 'ringing', 'chimed', 'chiming', 'tolled', 'tolling', 'pealed'],
          dog: ['barked', 'bark', 'barks', 'barking', 'growled'],
          rain: ['fell', 'falling', 'pattered', 'pouring', 'poured'],
          train: ['whistled', 'whistle', 'rumbled', 'arrived', 'departed'],
          fire: ['crackled', 'roared', 'lit', 'burned', 'burning'],
          river: ['flowed', 'flowing', 'splashed', 'rushed'],
          bird: ['chirped', 'sang', 'singing', 'called'],
          market: ['chattered', 'bustled', 'opened', 'crowded'],
          drum: ['beat', 'beaten', 'beating', 'pounded', 'pounding'],
          thunder: ['rumbled', 'cracked', 'rolled'],
          wind: ['blew', 'howled', 'gusted'],
          sea: ['crashed', 'splashed', 'roared'],
          wave: ['crashed', 'splashed', 'broke'],
        };
        const eventWords = new Set<string>([
          ...heads.flatMap(h => EVENT[h] ?? []),
          ...sfxWords.filter(w => !heads.includes(stem(w))),
        ]);
        const rescued = spoken.some((w, idx) => idx > inertAt &&
          eventWords.has(w) &&
          spoken.slice(inertAt + 1, idx).some(t =>
            /^(then|but|and|until|suddenly|again|later|finally|woke|awoke)$/.test(t) ||
            heads.includes(stem(t))));
        if (!rescued) return true;
      }
      // "No one heard the thunder" / "she couldn't hear the
      // thunder": negator + hear/heard + head is an unheard
      // sound, however the narration contracts it.
      return phraseStems(phrase).some(head => spoken.some((w, idx) =>
        stem(w) === head && spoken.slice(Math.max(0, idx - 5), idx).some((p, j, arr) =>
          /^(hear|heard)$/.test(p) && arr.slice(0, j).some(q => /^(no|not|never|nobody|none)$/.test(q) || q.endsWith("n't")))));
    };
    if (l.sfx && soundNegated(l.sfx)) l.sfx = null;
    // The absent thing also hides in the OTHER fields (blind
    // probe): subject correctly "river" over "No bridge crossed
    // the wide river", but visual "a bridge over a wide river"
    // and hero "Bridge" drew and titled the absent bridge.
    // Negation repair covered the subject; the brief/type it
    // composes needs the same guard. An explicit absence title
    // ("No Bridge") is honest typography and stays.
    const containsAbsent = (t: string | null): boolean => !!t &&
      [...new Set(t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .filter(w => w.length >= 3 && !STOP.has(w) &&
          // A figure is not a drawn thing: "assuming no rain,
          // fifty percent…" cleared the measure hero because
          // "percent" sat within three words of "no". Denied
          // figures are repairNegatedMeasure's job.
          !(w in WORD_NUM) && !(w in UNIT) && w !== 'percent' &&
          !/^(no|not|never|without|only|but)$/.test(w)))]
        .some(w => negatedPhrase(w) || neverCame(w));
    const absentTitle = (t: string) => /^(no|not|never|without)\b/i.test(t.trim());
    // Same for an event that nearly/failed to happen: visual
    // "rain falling" over "the rain nearly fell" pictures the
    // non-event as happening. The object may stay ("a bell"
    // over "the bell almost rang"); the verb may not.
    const nonEventVerbs = new Set<string>();
    spoken.forEach((w, j) => {
      if (/^(almost|nearly)$/.test(w) && spoken[j + 1]) nonEventVerbs.add(stem(spoken[j + 1]));
      if (w === 'failed' && spoken[j + 1] === 'to' && spoken[j + 2])
        nonEventVerbs.add(stem(spoken[j + 2]));
    });
    const depictsNonEvent = (t: string | null) => !!t && nonEventVerbs.size > 0 &&
      [...stemsOf(t)].some(w => nonEventVerbs.has(w));
    // Opposite depiction (blind probe): grounded words can
    // still picture the reverse of the line — "prices fell"
    // with visual "prices rising", "candle went out" with
    // "burning brightly", "river dried up" with "flowing
    // full", "children cried" with "laughing happily" all
    // passed, because every word was spoken or generic.
    // The brief/action falls back when it asserts the
    // antonym of an asserted caption state. Guards: a
    // negated/near-miss/modal caption state asserts nothing
    // ("did not sink, it floated"), a caption that also
    // asserts the visual state is a sequence or a second
    // thing ("sank, then the lighthouse rose"; "prices fell
    // while wages rose") and keeps it, and a negated visual
    // word ("not floating, sinking") is not a depiction.
    const assertedMatch = (text: string, re: RegExp): boolean => {
      const lower = ` ${text.toLowerCase()} `;
      const global = new RegExp(re.source, 'g');
      for (let m = global.exec(lower); m; m = global.exec(lower)) {
        const before = lower.slice(0, m.index).split(/\s+/).filter(Boolean).slice(-4);
        if (!before.some(w => /^(no|not|never|without|almost|nearly|may|might|could|if|hoped|wished|imagined|dreamed)$/.test(w) ||
          w.endsWith("n't")))
          return true;
      }
      return false;
    };
    const OPPOSITES: [RegExp, RegExp][] = [
      [/\b(fell|fall|falling|falls|dropped|dropping|declined|declining|decreased|decreasing|shrank|shrinking)\b/,
       /\b(rise|rises|rising|rose|grow|grows|growing|grew|climb|climbs|climbing|increase|increases|increasing|soar|soars|soaring)\b/],
      [/\b(rose|rise|rises|rising|grew|grow|grows|growing|climbed|climbing|increased|increasing)\b/,
       /\b(fall|falls|falling|fell|drop|drops|dropping|decline|declines|declining|decrease|decreases|decreasing|sink|sinks|sinking)\b/],
      [/\b(sank|sink|sinking|drowned|drowning)\b/,
       /\b(float|floats|floating|sail|sails|sailing)\b/],
      [/\b(burned|burnt|destroyed|ruined|collapsed)\b/,
       /\b(safe|peaceful|undamaged|intact)\b/],
      [/\b(went out|extinguished|blew out|put out|snuffed out)\b/,
       /\b(burning|burns|lit|bright|brightly|glowing|flame|flames)\b/],
      [/\b(dried|dry|parched|empty)\b/,
       /\b(flowing|flows|full|flooded|overflowing|brimming)\b/],
      [/\b(flooded|overflowing|brimming|full)\b/,
       /\b(dry|parched|empty|dried)\b/],
      [/\b(cried|crying|wept|weeping|tears|sad|grief)\b/,
       /\b(laugh|laughs|laughing|happy|happily|smiling|smiles|celebrating|celebration)\b/],
      [/\b(laughed|laughing|happy|celebrated|celebrating|smiled|smiling)\b/,
       /\b(cry|cries|crying|cried|weeping|wept|tears|sad)\b/],
      [/\b(closed|shut)\b/, /\b(open|opens|opening|opened)\b/],
      [/\b(opened|opens|opening)\b/, /\b(closed|closes|closing|shut)\b/],
      [/\b(died|dead|death)\b/, /\b(alive|living|healthy)\b/],
      [/\b(alive|living)\b/, /\b(dead|dying|death)\b/],
      [/\b(arrived|arriving|came home|returned|returning)\b/,
       /\b(leaving|departing|departure|going away)\b/],
      [/\b(left|departed|gone|went away)\b/,
       /\b(arriving|arrives|returning|returns|coming home)\b/],
      [/\b(won|victory|victorious)\b/, /\b(losing|loses|defeated|defeat)\b/],
      [/\b(lost|defeat|defeated)\b/,
       /\b(winning|wins|victory|celebrating|celebration)\b/],
      [/\b(broke|broken|shattered|cracked)\b/,
       /\b(whole|intact|fixed|repaired|unbroken)\b/],
      [/\b(disappeared|vanished|gone)\b/,
       /\b(appearing|appears|arriving|visible)\b/],
      [/\b(appeared|appearing)\b/,
       /\b(disappearing|disappears|vanishing|vanishes)\b/],
      [/\b(asleep|sleeping|slept)\b/, /\b(awake|waking|woke|wakes)\b/],
      [/\b(awoke|woke|awake|waking)\b/, /\b(asleep|sleeping|sleeps)\b/],
      [/\b(sick|ill|ailing)\b/, /\b(healthy|recovered|healed)\b/],
      [/\b(recovered|healed|healthy)\b/, /\b(sick|ill|dying)\b/],
    ];
    const depictsOpposite = (t: string | null): boolean => !!t &&
      OPPOSITES.some(([said, shown]) =>
        assertedMatch(caption, said) && assertedMatch(t, shown) &&
        !assertedMatch(caption, shown));
    if (containsAbsent(l.visual) || depictsNonEvent(l.visual) || depictsOpposite(l.visual))
      l.visual = l.subject && !containsAbsent(l.subject) ? `a ${l.subject}` : '';
    // Style is the owner's, not the model's to override (blind
    // probe): a "photorealistic close-up photograph of a
    // crying woman face, cinematic 3d render" brief over a
    // sleeping-village line passed validation whole, and a
    // split-screen/collage brief asks for the frame-in-frame
    // she rejected. The brief falls back to the named subject
    // as flat illustration; a line actually about a photograph
    // keeps its subject word.
    if (/\b(photorealistic|photo-realistic|photographic|3d render|split[ -]screen|collage|multi[ -]panel)\b/i.test(l.visual) ||
        (/\b(photograph|realistic)\b/i.test(l.visual) && !/\b(photograph|photo)\b/i.test(l.subject)))
      l.visual = l.subject && !containsAbsent(l.subject) ? `a ${l.subject}` : '';
    if (l.hero && !absentTitle(l.hero) && containsAbsent(l.hero)) l.hero = '';
    if (l.eyebrow && !absentTitle(l.eyebrow) && containsAbsent(l.eyebrow)) l.eyebrow = '';
    if (containsAbsent(l.action) || depictsNonEvent(l.action) || depictsOpposite(l.action)) l.action = '';
    // A composed layer's own action gets the same guard:
    // the boat layer must not "float happily" over the
    // sinking line while the headline fields are repaired.
    l.layers.forEach(layer => {
      if (depictsOpposite(layer.action)) layer.action = '';
    });
    let absentDemoted = false;
    if ((l.grammar === 'subject' || l.grammar === 'map') &&
        (negatedPhrase(l.subject) || neverCame(l.subject))) {
      absentDemoted = true;
      l.grammar = 'typography';
      l.visual = '';
      l.sfx = null;
      if (!/\b(no|not|never|without)\b/i.test(l.hero)) {
        const subjWords = l.subject.split(' ').filter(w => !/^(a|an|the)$/i.test(w));
        const prepAt = subjWords.findIndex(w => /^(of|in|on|under|over|by|at|with|for)$/i.test(w));
        const tail = (prepAt > 0 ? subjWords.slice(0, prepAt) : subjWords).slice(-2).join(' ');
        l.hero = tail ? `No ${tail}` : '';
      }
    }
    // Unreal subject (blind probe): questioned, imagined,
    // dreamed, hoped, conditional and future subjects were
    // drawn and titled as present fact, exactly like asserted
    // ones — data values already carry a reality marker, the
    // subject did not. The pictured thing may stay (an
    // imagined Paris IS the scene), but its type must carry
    // the marker, as measures do. An occurrence the line
    // also asserts ("she imagined Paris, then visited
    // Paris") presents it and no marker is owed.
    const unrealSubjectMarker = (phrase: string | null, firstOnly = false): string | null => {
      const heads = phraseStems(phrase);
      if (!heads.length) return null;
      let marker: string | null = null;
      for (const head of heads) {
        const allIdxs = spoken.map((w, i) =>
          stem(w) === head || w === `${head}'ll` ? i : -1).filter(i => i >= 0);
        // A comparison's two sides are one conditional claim:
        // "if the old boat held ten and the new boat twenty"
        // — the second side has no "if" of its own, and
        // treating it as asserted presented the whole
        // comparison as fact. First occurrence governs.
        const idxs = firstOnly ? allIdxs.slice(0, 1) : allIdxs;
        if (!idxs.length) continue;
        for (const idx of idxs) {
          const rawBefore = spoken.slice(Math.max(0, idx - 7), idx);
          // A clause break resets government: "imagined
          // Paris, then visited Paris" asserts the second.
          const breakAt = Math.max(rawBefore.lastIndexOf('then'), rawBefore.lastIndexOf('but'));
          const before = breakAt >= 0 ? rawBefore.slice(breakAt + 1) : rawBefore;
          const after = spoken.slice(idx + 1, idx + 5);
          const afterWide = spoken.slice(idx + 1, idx + 9);
          // Unreal adjective + modifier(s) + head (blind
          // probe): "a future wooden lighthouse", "a former
          // wooden lighthouse", "a phantom old wooden boat"
          // and "a future lighthouse keeper" all drew bare
          // present because the adjective had to sit last
          // (future/former) or within two tokens (phantom/
          // imaginary) before the head. Cross up to two
          // modifier/compound tokens, as absence adjectives
          // already do; a noun clause in between ("future
          // plans for a boat", "former owner of a boat")
          // breaks it and the present thing stays bare.
          const UNREAL_MOD = /^(small|big|large|little|long|short|tall|wide|narrow|old|new|young|ancient|stone|iron|steel|brick|glass|paper|wooden|woollen|woolen|leather|marble|granite|concrete|plastic|metal|brass|copper|ivory|silk|cotton|linen|bamboo|clay|mud|tin|straw|reed|cane|jute|rope|canvas|cardboard|rubber|ceramic|porcelain|bronze|wicker|thatch|cork|wax|felt|bone|shell|sand|tiny|huge|miniature|slender|thick|thin|round|square|flat|straight|curved|steep|shallow|broad|red|blue|green|white|black|grey|gray|brown|yellow|golden|silver|dark|bright|quiet|empty|full|heavy|light|deep|high|low|pink|purple|orange|cream|scarlet|crimson|violet|olive|maroon|navy|teal|beige|magenta|turquoise|rusty|misty|muddy|snowy|foggy|dusty|rainy|windy|rocky|sandy|grassy|leafy|thorny|spiky|shiny|gloomy|sleepy|frozen|broken|fallen|sunken|hidden|forgotten|painted|carved|woven|rusted|weathered|faded|silent|lonely|distant|faraway|nearby|morning|evening|night|daily|monsoon|summer|winter|spring|autumn|dawn|dusk|midnight|noon|weekly|monthly|lighthouse|railway|foot|harbour|harbor|school|market|swing|arch|draw|suspension|truss|pontoon|cable|chain|train|boat|ship|ferry|station|house|river|sea|mountain|forest|island|village|town|city|hill|lake|pond|canal|port)$|(?:ous|ful|less|ish|ical|ic|al|ary|ory|ive|able|ible|ant|ent|ed)$/;
          const adjBefore = (re: RegExp): boolean => {
            for (let back = 1; back <= 3; back++) {
              const w = before[before.length - back] ?? '';
              if (re.test(w)) return true;
              if (!UNREAL_MOD.test(w)) return false;
            }
            return false;
          };
          const phraseBefore = (words: string[]): boolean => {
            const tail = before.slice(-(words.length + 2));
            for (let j = 0; j + words.length <= tail.length; j++) {
              if (!words.every((w, k) => tail[j + k] === w)) continue;
              const rest = tail.slice(j + words.length);
              if (rest.length <= 2 && rest.every(w => UNREAL_MOD.test(w)))
                return true;
            }
            return false;
          };
          // Depiction / plan pattern: in/on/inside/within/
          // from + article + up to two modifiers +
          // painting/poster/song/poem/picture/map/photo/
          // story/film or plan/blueprint/design/draft, head
          // just after. The modifier allowance is the blind-
          // probe fix: "in the old painting, a boat" and
          // "in her faded painting, a boat" drew bare
          // present because the noun had to sit immediately
          // after the article, while "in the painting
          // studio, a boat waited for repair" and "on the
          // poster wall, a train waited" — a real thing in
          // a real place, the depiction noun only a compound
          // modifier — wrongly took the marker. A place noun
          // right after the depiction noun breaks the match.
          // "She hung the painting beside the boat" — a
          // present boat next to a painting — has no such
          // pattern and stays bare. The verb form ("the old
          // poster showed a train", "her song told of a
          // lighthouse", "legend says a lighthouse") depicts
          // the same way; it replaces the old any-mention
          // story/film/legend checks, which marked "she hung
          // the film poster beside the train" IN THE FILM
          // and "she told the story beside the dog" IN THE
          // STORY though both things stood present beside her.
          const depictionMarker = ((): string | null => {
            const markerFor = (noun: string): string | null =>
              /^(painting|poster|song|poem|picture|map|mural|tapestry|illustration|drawing|sketch|album|portrait|manuscript|scroll|engraving|fresco|mosaic|comic|opera|anthem|archive|inscription|canvas|print|sculpture|statue|relief|carving|miniature|diorama|hologram|silhouette|tattoo|graffiti|billboard|textbook|atlas|diagram|catalogue|catalog|brochure|embroidery|quilt|coin|stamp|banknote|logo|emblem|flag|watermark|manga|anime|woodcut|lithograph|screenprint|needlework|metaverse|puzzle|slideshow|presentation|webinar|livestream|infographic|timeline|whiteboard|chalkboard|noticeboard|storyboard|webpage|website|blog|newsletter|magazine|pamphlet|leaflet|flyer|worksheet|handbook|cookbook|dictionary|app|dashboard|notification|calendar|spreadsheet|database|screenshot|thumbnail|meme|emoji|sticker|wallpaper|screensaver|subtitle|caption|transcript|contract|invoice|receipt|ticket|passport|chart|graph|table|list|menu|form|file|folder|record|register|ledger|directory|feed|chat|inbox|profile|reel|clip|gif|animation|avatar|icon|sign|label|cover|page|workbook|scrapbook|sketchbook|encyclopedia|almanac|yearbook|logbook|guestbook|songbook|guidebook|phrasebook|rulebook|playbook|thesaurus|anthology|gazette|bulletin|gazetteer|roadmap|itinerary|timetable|schedule|agenda|minutes|memo|syllabus|curriculum|roster|rota|outline|playlist|wishlist|watchlist|waitlist|shortlist|bookmark|backlog|index|glossary|appendix|bibliography|credits|trailer|teaser|demo|prototype|mockup|certificate|diploma|licence|license|permit|visa|testament|deed|patent|affidavit|summons|warrant|petition|verdict|decree|treaty|agreement|prescription|scripture|psalm|verse|screenplay|libretto|script|score|schematic|flowchart|crossword|sudoku|chessboard|dartboard|scoreboard|leaderboard|signboard|placard|banner|hoarding|symphony|sonata|concerto|aria|duet|quartet|chant|carol|lullaby|rhyme|stanza|couplet|haiku|sonnet|epic|saga|headline|editorial|column|review|interview|obituary|paragraph|footnote|article|essay|thesis|dissertation|monograph|treatise|ballet|musical|concert|recital|performance|show|revue|pantomime|pageant|circus|cabaret|vaudeville|oratorio|cantata|requiem|overture|memoir|biography|autobiography|parable|allegory|anecdote|limerick|ode|elegy|satire|parody|novella|testimonial|confession|apology|manifesto)$/.test(noun)
                ? `IN THE ${noun.toUpperCase()}`
              : /^(photograph|photo)$/.test(noun) ? 'IN THE PHOTO'
              : /^(story|tale|novel|fable|riddle|proverb)$/.test(noun) ? 'IN THE STORY'
              // Mediated depiction (blind probe): "in the
              // letter/newspaper/video/advertisement/
              // storybook/cartoon, a boat" drew bare present
              // exactly like a painting did; so did "in the
              // diary/journal/email/mirror/reflection/
              // podcast/speech, a boat" and "on the radio,
              // a boat" — a reflection or a broadcast is a
              // depiction, not the thing standing present.
              // A compound place still breaks it ("in the
              // radio studio, a boat waited for repair").
              : /^(letter|message|newspaper|book|storybook|cartoon|video|advertisement|diary|journal|notebook|email|mirror|reflection|podcast|speech|lecture|sermon|hymn|footage|recording|broadcast|episode|chapter|ballad|version|chronicle)$/.test(noun)
                ? `IN THE ${noun.toUpperCase()}`
              : noun === 'radio' ? 'ON THE RADIO'
              // Screen/simulation/game/model and the
              // theory/fantasy family (blind probe): "on
              // the screen / in the simulation / in the
              // game / in the model, a boat" and "in
              // theory/fantasy/fiction, a boat" drew bare
              // present exactly like a painting did.
              : noun === 'screen' ? 'ON THE SCREEN'
              : /^(simulation|game|model)$/.test(noun)
                ? `IN THE ${noun.toUpperCase()}`
              : noun === 'abstract' ? 'IN THE ABSTRACT'
              : /^(fantasy|fiction|theory|principle)$/.test(noun)
                ? `IN ${noun.toUpperCase()}`
              : /^(film|movie|play)$/.test(noun) ? 'IN THE FILM'
              : /^(legend|myth|folklore)$/.test(noun) ? 'LEGEND'
              : /^(plan|blueprint|design|draft)$/.test(noun) ? 'PLANNED'
              : noun === 'proposal' ? 'PROPOSED'
              // Inner-life frames (blind probe): "in her
              // memory/mind, a boat", "in a vision/nightmare,
              // a bridge" drew bare present fact.
              : noun === 'memory' ? 'REMEMBERED'
              : /^(mind|imagination|head|heart|idea)$/.test(noun) ? 'IMAGINED'
              : /^(thoughts|opinion)$/.test(noun) ? 'THOUGHT'
              : noun === 'belief' ? 'BELIEVED'
              : /^(hypothesis|speculation|conjecture|assumption)$/.test(noun) ? 'SUPPOSED'
              : /^(notion|concept)$/.test(noun) ? 'IN THEORY'
              : /^(prayer|hope|wish)$/.test(noun) ? 'HOPED'
              : noun === 'fear' ? 'FEARED'
              : noun === 'expectation' ? 'EXPECTED'
              : /^(prediction|prophecy|forecast)$/.test(noun) ? 'PREDICTED'
              : /^(report|account|description|announcement|statement)$/.test(noun) ? 'REPORTED'
              : noun === 'claim' ? 'CLAIMED'
              : /^(nightmare|daydream)$/.test(noun) ? 'DREAMED'
              : noun === 'vision' ? 'VISION' : null;
            // Depiction government reaches further than the
            // general 7-word window (blind probe): four
            // modifiers ("in the very old faded village
            // painting, a boat") and a coordinated second
            // thing ("she painted a boat and a house", "the
            // painting showed a boat and a house") both drew
            // bare. The tail between anchor and head must be
            // a plain noun-phrase list: a preposition, a
            // pronoun, then/but, or a verb form breaks it, so
            // a present neighbour ("painted a boat beside
            // the house", "painted a boat and then walked to
            // the house") stays bare.
            const wideRaw = spoken.slice(Math.max(0, idx - 16), idx);
            const wideBreak = Math.max(wideRaw.lastIndexOf('then'), wideRaw.lastIndexOf('but'));
            const wide = wideBreak >= 0 ? wideRaw.slice(wideBreak + 1) : wideRaw;
            const tailOk = (tail: string[]): boolean =>
              tail.length <= 2 ||
              (tail.some(w => /^(and|or)$/.test(w)) &&
               !tail.some((w, j) => /^(in|on|at|by|to|for|with|beside|near|under|over|from|she|he|they|we|it)$/.test(w) ||
                 // A participle modifier right before the
                 // head ("painted a boat and a sinking
                 // house") is part of the depicted noun
                 // phrase, not a new clause; other verb
                 // forms break government.
                 (/(ed|ing)$/.test(w) &&
                  !(j === tail.length - 1 && /ing$/.test(w) &&
                    /^(a|an|the)$/.test(tail[j - 1] ?? '')))));
            const placeAfter = (w: string | undefined) =>
              /^(studio|wall|room|shop|gallery|museum|class|lesson|club|school|set|box|album|office|house|garden|park|hall)$/.test(w ?? '');
            // Multiword depiction frames (blind probe):
            // "in the stained glass / virtual reality /
            // chess set / snow globe / cross-stitch, a
            // boat" drew bare present; a compound place
            // after ("snow globe shop") still breaks it.
            const PHRASE_MARKER: [string, string, string][] = [
              ['stained', 'glass', 'IN THE STAINED GLASS'],
              ['virtual', 'reality', 'IN VIRTUAL REALITY'],
              ['chess', 'set', 'IN THE CHESS SET'],
              ['snow', 'globe', 'IN THE SNOW GLOBE'],
              ['cross', 'stitch', 'IN THE CROSS-STITCH'],
            ];
            for (let j = 0; j + 3 < wide.length; j++) {
              if (!/^(in|on|inside|within|from)$/.test(wide[j]) ||
                  !/^(the|a|an|her|his|their|my|our|your)$/.test(wide[j + 1])) continue;
              for (const [w1, w2, marker] of PHRASE_MARKER) {
                if (wide[j + 2] !== w1 || wide[j + 3] !== w2) continue;
                if (placeAfter(wide[j + 4])) continue;
                if (tailOk(wide.slice(j + 4))) return marker;
              }
            }
            for (let j = 0; j + 1 < wide.length; j++) {
              if (wide[j] === 'on' && /^(television|tv)$/.test(wide[j + 1]) &&
                  tailOk(wide.slice(j + 2))) return 'ON TELEVISION';
              // Article-less frames: "on screen / in theory /
              // in principle / in fantasy / in fiction, a
              // boat" — no article for the pattern below.
              if (wide[j] === 'on' && wide[j + 1] === 'screen' &&
                  tailOk(wide.slice(j + 2))) return 'ON THE SCREEN';
              if (wide[j] === 'in' &&
                  /^(theory|principle|fantasy|fiction)$/.test(wide[j + 1]) &&
                  tailOk(wide.slice(j + 2)))
                return `IN ${wide[j + 1].toUpperCase()}`;
            }
            for (let j = 0; j + 2 < wide.length; j++) {
              if (!/^(in|on|inside|within|from)$/.test(wide[j]) ||
                  !/^(the|a|an|her|his|their|my|our|your)$/.test(wide[j + 1])) continue;
              for (let k = j + 2; k <= Math.min(j + 6, wide.length - 1); k++) {
                const marker = markerFor(wide[k]);
                if (!marker) continue;
                // "photo album" is still a depiction; other
                // compound places break the match.
                const album = wide[k + 1] === 'album';
                if (!album && placeAfter(wide[k + 1])) continue;
                // "In the model village, a boat waited" is a
                // real place, not a depiction of the boat.
                if (wide[k] === 'model' &&
                    /^(village|town|city|house|home|train|railway)$/.test(wide[k + 1] ?? ''))
                  continue;
                if (tailOk(wide.slice(k + 1 + (album ? 1 : 0)))) return marker;
              }
            }
            for (let j = 0; j + 1 < wide.length; j++) {
              const marker = markerFor(wide[j]);
              if (!marker) continue;
              if (/^(showed|shows|told|tells|described|depicted|pictured|says|said)$/
                  .test(wide[j + 1])) {
                if (tailOk(wide.slice(j + 2))) return marker;
              }
              // "her memory of a boat", "a vision of a bridge"
              if (wide[j + 1] === 'of' && tailOk(wide.slice(j + 2))) return marker;
            }
            // "She painted/drew a boat and a house" depicts
            // both; "she painted the boat and the house red"
            // presents the things themselves (definite) and
            // stays bare.
            for (let j = 0; j + 1 < wide.length; j++) {
              if (!/^(painted|drew|sketched)$/.test(wide[j])) continue;
              if (!/^(a|an)$/.test(wide[j + 1])) continue;
              if (tailOk(wide.slice(j + 1)))
                return wide[j] === 'painted' ? 'IN THE PAINTING' : 'IN THE PICTURE';
            }
            return null;
          })();
          const afterHeadMarker = ((): string | null => {
            const nounMarker = (noun: string): string | null =>
              /^(imagination|mind|head)$/.test(noun) ? 'IMAGINED'
              : noun === 'memory' ? 'REMEMBERED'
              : /^(dream|dreams)$/.test(noun) ? 'DREAMED'
              : /^(legend|myth)$/.test(noun) ? 'LEGEND'
              : noun === 'paper' ? 'ON PAPER'
              : noun === 'theory' ? 'IN THEORY'
              : noun === 'story' ? 'IN THE STORY'
              : noun === 'film' ? 'IN THE FILM' : null;
            const only = afterWide.join(' ').match(
              /^(?:that |which )?(?:existed|lived|remained|was|were) only (?:in|on) (?:her |his |their |my |our |your |the |a |an )?(imagination|mind|head|memory|dream|dreams|legend|myth|paper|theory|story|film)\b/);
            if (only) return nounMarker(only[1]);
            const ofIn = afterWide.join(' ').match(
              /^(?:of|in) (?:her|his|their|my|our|your) (imagination|mind|head|memory|dream|dreams)\b/);
            if (ofIn) return nounMarker(ofIn[1]);
            if (/^of (legend|myth)\b/.test(afterWide.join(' '))) return 'LEGEND';
            if (!/^(she|he|they|we|i|you)$/.test(after[0] ?? '')) return null;
            const vi = /^(had|has)$/.test(after[1] ?? '') ? 2 : 1;
            const verb = after[vi] ?? '';
            const next = after[vi + 1] ?? '';
            if (/^(dreamed|dreamt|daydreamed)$/.test(verb)) return 'DREAMED';
            if (/^(hoped|wished|longed|pined)$/.test(verb)) return 'HOPED';
            if (/^(wanted|craved|demanded)$/.test(verb)) return 'WANTED';
            if (/^(feared|dreaded)$/.test(verb)) return 'FEARED';
            if (/^(expected|anticipated)$/.test(verb)) return 'EXPECTED';
            if (/^(remembered|recalled|recollected)$/.test(verb)) return 'REMEMBERED';
            if (verb === 'searched' && next === 'for') return 'SOUGHT';
            if (verb === 'waited' && next === 'for') return 'AWAITED';
            return null;
          })();
          let m: string | null = null;
          // Embedded questions and the wider unreal family
          // (blind probe: every one drew bare present):
          // wondered/asked whether, suppose/picture, in her
          // dream, feared, expected, planned, promised,
          // wanted, claimed/allegedly, searched/waited for,
          // remembered, might come.
          if (depictionMarker) m = depictionMarker;
          // Simile / as-though / example (blind probe):
          // "she moved like a boat", "as though a bridge
          // stood between them", "such as a boat" drew the
          // compared thing as present fact. The indefinite
          // article keeps "she liked the boat" (liked is
          // not like) and a present subject compared to
          // something else ("the boat moved like a
          // shadow" — head before the like) bare.
          else if (/(^| )like an?( \w+)?$/.test(before.join(' ')) ||
                   before.some((w, j) => w === 'as' && before[j + 1] === 'though'))
            m = 'AS IF';
          else if (/(^| )such as an?( \w+)?$/.test(before.join(' ')))
            m = 'EXAMPLE';
          // Metaphor (blind probe): "she was a lighthouse",
          // "her anger was a storm", "he became a bridge",
          // "she served as a bridge", "as a boat, she
          // drifted" drew the compared thing as present
          // fact. So did the named, definite and
          // place/abstract-subject forms: "Mira was a
          // lighthouse", "Old Tomas became a bridge", "she
          // was the lighthouse of the village", "her voice
          // was the storm", "the village was a boat", "the
          // harbour was a mirror", "time was a river". A
          // person-role head ("she was a teacher", "Mira
          // was the teacher"), a place-role head ("the
          // harbour was a port") and a compound occupation
          // ("a lighthouse keeper", "a boat captain") are
          // literal and stay bare, as does "it was a boat"
          // — a real boat identified, not a person compared
          // to one — and a literal classification whose
          // subject is a thing ("the lighthouse was a
          // tower"), which no pattern below reaches.
          else if (!/^(teacher|doctor|nurse|mother|father|sister|brother|keeper|builder|driver|farmer|singer|writer|artist|worker|leader|friend|woman|man|girl|boy|child|student|cook|baker|fisher|fisherman|sailor|captain|painter|poet|actor|actress|dancer|player|member|owner|maker|helper|guide|chief|queen|king|princess|prince|widow|orphan|stranger|guest|visitor|neighbour|neighbor|port|city|town|village|capital|home|house|school|hospital|market|station)$/.test(spoken[idx]) &&
                   !/^(keeper|builder|driver|maker|worker|owner|captain|operator|seller|painter)$/.test(after[0] ?? '') &&
                   (/(^| )(she|he|they|we|i|you) (was|were|is|are|became|becomes|become|turned into|turns into|served as|acted as|worked as|functioned as) (a|an|the)( \w+){0,2}$/.test(before.join(' ')) ||
                    /(^| )(her|his|their|my|our) (anger|voice|heart|love|grief|hope|fear|joy|silence|life|mind|soul|memory|laughter|tears) (was|is|became|becomes) (a|an|the)( \w+){0,2}$/.test(before.join(' ')) ||
                    /(^| )(the )?(village|harbour|harbor|town|city|time|life|silence|darkness|night|sea|river|house|room|road|world|winter|summer|morning|evening) (was|is|became|becomes|turned into) (a|an|the)( \w+){0,2}$/.test(before.join(' ')) ||
                    // A named person: capitalisation is the
                    // only signal the lowercased tokens lost,
                    // so read it back off the caption. The
                    // sentence-opener stopwords keep "The
                    // village was a boat" on the place
                    // pattern above and "She was a teacher"
                    // on the role guard.
                    (() => {
                      const named = caption.match(new RegExp(
                        `\\b((?:[A-Z][a-z]+\\s+){1,2})(?:was|were|is|are|became|becomes|turned into|served as|acted as)\\s+(?:a|an|the)\\s+(?:\\w+\\s+){0,2}${spoken[idx]}\\b`));
                      return !!named &&
                        !/^(The|She|He|It|Her|His|They|We|You|Time|In|On|As|But|Then)\b/.test(named[1]);
                    })() ||
                    (/^as an?( \w+)?$/.test(before.join(' ')) &&
                     /^(she|he|they|we|i|you)$/.test(after[0] ?? ''))))
            m = 'AS IF';
          // Unreal adjective / counterfactual frame / future
          // frame (blind probe: every one drew bare present):
          // "an imaginary/fictional/hypothetical/mythical/
          // make-believe/pretend/virtual boat", "in an ideal
          // or perfect world / another life / an alternate
          // universe, a bridge", inverted conditionals
          // "should a boat arrive" / "were she a lighthouse",
          // and "in the future / someday / one day / in years
          // to come, a bridge crosses". A toy boat and a
          // legendary boat (famous, possibly real) stay bare,
          // as does a past-tense "one day a bridge crossed".
          else if (adjBefore(/^(imaginary|pretend)$/) ||
                   phraseBefore(['make', 'believe'])) m = 'IMAGINED';
          else if (adjBefore(/^(fictional|fictitious)$/))
            m = 'IN FICTION';
          else if (adjBefore(/^(theoretical|notional|conceptual)$/)) m = 'IN THEORY';
          // Metaphorical/figurative (blind probe): the thing
          // is a comparison, not a present object; a literal
          // boat stays bare.
          else if (adjBefore(/^(metaphorical|figurative|symbolic|allegorical|emblematic)$/) ||
                   before.some(w => /^(metaphorically|figuratively|symbolically)$/.test(w)))
            m = 'AS IF';
          else if (adjBefore(/^(archetypal|prototypical)$/)) m = 'EXAMPLE';
          else if (adjBefore(/^abstract$/)) m = 'IN THE ABSTRACT';
          else if (adjBefore(/^hypothetical$/) ||
                   (before[0] === 'should' && /^(a|an|the)$/.test(before[1] ?? '')) ||
                   (before[0] === 'were' &&
                    /^(she|he|they|we|i|you)$/.test(before[1] ?? ''))) m = 'IF';
          else if (adjBefore(/^(mythical|fabled)$/)) m = 'LEGEND';
          // Apparition adjective (blind probe): "a phantom/
          // ghost boat crossed" drew an ordinary present
          // boat. It may be pictured, but not as plain fact.
          // Invisible is the same not-plain-fact claim.
          else if (adjBefore(/^(phantom|ghost|spectral|illusory|mirage|invisible)$/))
            m = 'APPARITION';
          else if (phraseBefore(['so', 'called'])) m = 'CLAIMED';
          else if (adjBefore(/^virtual$/))
            m = 'IN THE SIMULATION';
          else if (/(^| )in (an? )?(ideal|perfect) world\b/.test(before.join(' ')) ||
                   /(^| )in another life\b/.test(before.join(' ')) ||
                   /(^| )in an? (alternate|parallel) (universe|world)\b/.test(before.join(' ')))
            m = 'AS IF';
          else if (/(^| )in the future\b/.test(before.join(' ')) ||
                   /(^| )in years to come\b/.test(before.join(' ')) ||
                   (!/ed$/.test(after[0] ?? '') &&
                    !/^(was|were)$/.test(after[0] ?? '') &&
                    (before[0] === 'someday' ||
                     (before[0] === 'one' && before[1] === 'day'))))
            m = 'TO COME';
          else if (before.some(w => /^(wondered|wondering)$/.test(w)) &&
              before.some(w => /^(whether|if)$/.test(w))) m = 'WONDERED';
          else if (before.some(w => /^(asked|asking)$/.test(w)) &&
              before.some(w => /^(whether|if)$/.test(w))) m = 'ASKED';
          // Government AFTER the head (blind probe): "a boat
          // she dreamed of / hoped for / wanted waited", "a
          // boat existed only in her imagination", "a boat
          // of her imagination / in her head waited" and "a
          // boat that lived only in legend / on paper" all
          // drew bare present — the governing verb/noun sat
          // behind the head where no check looked. A present
          // neighbour ("a boat in her harbour") stays bare.
          else if (afterHeadMarker) m = afterHeadMarker;
          // Inner-life synonyms (blind probe): daydreamed/
          // fantasized/visualized/recalled drew bare present
          // while dreamed/imagined/remembered were marked —
          // same unreal thing, different verb.
          else if (before.some(w => /^(imagined|imagine|imagining|picture|pictured|fantasized|fantasised|fantasizing|fantasising|visualized|visualised|visualizing|visualising|envisioned|envisioning|conjured|conjuring|conjures|envisaged|envisaging|fancied|hallucinated|hallucinating|hallucinates)$/.test(w)) ||
                   // "She made up a boat" fabricates it;
                   // "made up with the boat crew" reconciles
                   // beside a present boat and stays bare.
                   before.some((w, j) => w === 'made' && before[j + 1] === 'up' &&
                     /^(a|an)$/.test(before[j + 2] ?? '')) ||
                   // "She conceived a boat" designs it in the
                   // mind; the indefinite object governs.
                   before.some((w, j) => /^(conceived|conceiving)$/.test(w) &&
                     (/^(a|an)$/.test(before[j + 1] ?? '') ||
                      (before[j + 1] === 'of' && /^(a|an)$/.test(before[j + 2] ?? ''))))) m = 'IMAGINED';
          else if (before.some(w => /^(suppose|supposing|supposed|assumed|assuming)$/.test(w))) m = 'SUPPOSED';
          else if (before.some(w => /^(dreamed|dreamt|dreaming|dream|dreams|daydreamed|daydreaming|daydreams)$/.test(w))) m = 'DREAMED';
          else if (before.some(w => /^(hoped|hoping|wished|wishing|wish|wishes|prayed|praying|longed|longing|yearned|yearning|pined|pining)$/.test(w))) m = 'HOPED';
          else if (before.some(w => /^(feared|fearing|afraid)$/.test(w)) ||
                   before.some((w, j) => /^(dreaded|dreading)$/.test(w) && /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'FEARED';
          else if (before.some(w => /^(expected|expecting|expects|anticipated|anticipating|anticipates)$/.test(w)) ||
                   adjBefore(/^scheduled$/)) m = 'EXPECTED';
          else if (before.some(w => /^(planned|planning|plans)$/.test(w)) ||
                   before.some((w, j) => /^(commissioned|commissioning)$/.test(w) &&
                     /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'PLANNED';
          else if (before.some(w => /^(promised|promising|promises)$/.test(w))) m = 'PROMISED';
          else if (before.some(w => /^(wanted|wanting|wants|demanded|demanding|craved|craving|craves)$/.test(w)) ||
                   adjBefore(/^desired$/) ||
                   // Requested (blind probe): asked-for thing not
                   // yet in hand; indefinite object governs.
                   before.some((w, j) => /^(requested|requesting|requests)$/.test(w) &&
                     /^(a|an)$/.test(before[j + 1] ?? '')) ||
                   (before.some(w => /^(asked|called)$/.test(w)) && before.includes('for'))) m = 'WANTED';
          else if (before.includes('reportedly')) m = 'REPORTED';
          else if (before.includes('apparently')) m = 'SEEMED';
          else if (before.some(w => /^(mistook|mistakes|mistaking)$/.test(w)) && before.includes('for')) m = 'AS IF';
          else if (before.some(w => /^(claimed|claims|allegedly|alleged|rumour|rumor|rumoured|rumored|supposedly)$/.test(w)) ||
                   adjBefore(/^(purported|reputed|ostensible)$/)) m = 'CLAIMED';
          else if (before.some(w => /^(searched|searching|seeking|looked|looking)$/.test(w)) &&
                   before.includes('for')) m = 'SOUGHT';
          else if ((before.some(w => /^(waited|waiting|waits)$/.test(w)) &&
                   before.includes('for')) ||
                   // Awaited (blind probe): same not-yet-arrived
                   // claim as waited-for; a long-awaited thing
                   // that crossed has arrived and stays bare.
                   before.some((w, j) => /^(awaited|awaiting|awaits)$/.test(w) &&
                     before[j - 1] !== 'long')) m = 'AWAITED';
          else if (before.some(w => /^(remembered|remembering|remembers|recalled|recalling|recalls|recollected|recollecting)$/.test(w))) m = 'REMEMBERED';
          // Belief / seeming / trailing government (blind
          // probe: every one drew bare present): she
          // believed/thought a boat waited, it seemed a
          // boat waited, a boat seemed to wait, a boat, she
          // imagined, waited, she saw a lighthouse in a
          // dream. A trailing thought with its own object
          // ("she thought of home") does not govern.
          else if (before.some(w => /^(believed|believes|believing)$/.test(w))) m = 'BELIEVED';
          else if (before.some(w => /^(thought|thinks|thinking|suspected|guessed|mused|musing)$/.test(w)) ||
                   // Thought synonyms (blind probe): contemplated/
                   // pondered/speculated/theorized/hypothesized/
                   // postulated/surmised/reckoned/inferred drew
                   // bare present. Indefinite object governs;
                   // "contemplated the boat beside her" presents
                   // it and stays bare.
                   before.some((w, j) =>
                     /^(contemplated|contemplating|pondered|pondering|speculated|speculating|theorized|theorised|theorizing|theorising|hypothesized|hypothesised|postulated|surmised|reckoned|inferred|deduced)$/.test(w) &&
                     (/^(a|an)$/.test(before[j + 1] ?? '') ||
                      (/^(about|that)$/.test(before[j + 1] ?? '') &&
                       /^(a|an)$/.test(before[j + 2] ?? ''))))) m = 'THOUGHT';
          else if (before.some(w => /^(seemed|seems)$/.test(w)) ||
                   /^(seemed|seems)$/.test(after[0] ?? '')) m = 'SEEMED';
          else if (/^(she|he|they|we|i)$/.test(after[0] ?? '') &&
                   /^(imagined|pretended|thought|believed|said|says)$/.test(after[1] ?? ''))
            m = after[1] === 'imagined' ? 'IMAGINED' : after[1] === 'pretended' ? 'PRETENDED'
              : after[1] === 'thought' ? 'THOUGHT' : after[1] === 'believed' ? 'BELIEVED' : 'REPORTED';
          else if (after.some((w, j) => /^(dream|dreams)$/.test(w) &&
                   /^(in|of|her|his|their|a|the)$/.test(after[j - 1] ?? ''))) m = 'DREAMED';
          // Reported / fictional / hedged / counterfactual
          // family (blind probe: every one drew bare present,
          // and "they lacked a bridge" drew it present too):
          // she said a boat would come, legend says, in the
          // film, perhaps/probably, pretended, needed, were
          // a bridge to cross, had there been a bridge. The
          // article before the head keeps "she said goodbye
          // to the boat" — a present boat — bare, and a
          // narrator confirmation ("and it did", "indeed")
          // presents a reported thing outright.
          // Hearsay-of and optative (blind probe): "she
          // spoke of a boat", "talk of a bridge", "she had
          // heard of a lighthouse", "the old people tell
          // of a lighthouse" drew bare present; so did
          // "may a boat come" and "let there be a bridge".
          // "She spoke to the boat" / "she heard the boat"
          // present it and stay bare — the "of" governs.
          else if (before.some((w, j) =>
              /^(sang|sings|singing|hummed|humming|hums)$/.test(w) &&
              /^(about|of)$/.test(before[j + 1] ?? ''))) m = 'IN THE SONG';
          else if (before.some((w, j) =>
              /^(spoke|spoken|talk|talked|talking|heard|tell|tells|told|joked|joking|gossiped|gossiping|boasted|boasting|complained|complaining|lectured|lecturing)$/.test(w) &&
              /^(of|about)$/.test(before[j + 1] ?? ''))) m = 'REPORTED';
          // Described/mentioned/read-about (blind probe):
          // the thing arrives through words, not presence.
          // The indefinite object governs; "described the
          // boat beside her" presents it and stays bare.
          else if (before.some((w, j) =>
              /^(photographed|photographing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PHOTO';
          // Made-depiction verbs (blind probe): "she
          // sculpted/carved/engraved/illustrated/depicted/
          // filmed/animated a boat" drew bare present like
          // painted/photographed did. Indefinite object
          // governs; "she filmed the boat beside her"
          // presents it and stays bare.
          else if (before.some((w, j) =>
              /^(sculpted|sculpting|carved|carving|whittled|whittling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SCULPTURE';
          else if (before.some((w, j) =>
              /^(engraved|engraving|etched|etching)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE ENGRAVING';
          else if (before.some((w, j) =>
              /^(illustrated|illustrating|depicted|depicting|portrayed|portraying|rendered|rendering)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE ILLUSTRATION';
          else if (before.some((w, j) =>
              /^(filmed|filming|animated|animating)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE FILM';
          else if (before.some((w, j) =>
              /^(recorded|recording)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE RECORDING';
          else if (before.some((w, j) =>
              /^(narrated|narrating|recited|reciting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE STORY';
          // Stitched/printed/tattooed depiction (blind
          // probe): "she embroidered/stitched/tattooed/
          // printed a boat" drew bare present like painted
          // did. Indefinite object governs; "she printed
          // the boat beside her" presents it and stays bare.
          else if (before.some((w, j) =>
              /^(embroidered|embroidering|stitched|stitching)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE EMBROIDERY';
          else if (before.some((w, j) =>
              /^(tattooed|tattooing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE TATTOO';
          else if (before.some((w, j) =>
              /^(printed|printing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PRINT';
          // Doodled/traced/knitted/crocheted depiction
          // (blind probe): same made-thing family.
          else if (before.some((w, j) =>
              /^(doodled|doodling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE DOODLE';
          else if (before.some((w, j) =>
              /^(traced|tracing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE DRAWING';
          else if (before.some((w, j) =>
              /^(knitted|knitting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE KNITTING';
          else if (before.some((w, j) =>
              /^(crocheted|crocheting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE CROCHET';
          // Streamed/uploaded/posted/discussed depiction
          // (blind probe): the boat arrives through a
          // screen or words, not standing present.
          // Indefinite object governs; "she streamed the
          // boat beside her" presents it and stays bare.
          else if (before.some((w, j) =>
              /^(streamed|streaming)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE LIVESTREAM';
          else if (before.some((w, j) =>
              /^(uploaded|uploading)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE UPLOAD';
          else if (before.some((w, j) =>
              /^(posted|posting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE POST';
          else if (before.some((w, j) =>
              /^(discussed|discussing|debated|debating)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'REPORTED';
          // Texted/emailed/messaged/tweeted/blogged/
          // podcasted/screenshotted depiction (blind probe):
          // the boat arrives through a message or screen,
          // not standing present. Indefinite object governs;
          // "she texted the boat beside her" stays bare.
          else if (before.some((w, j) =>
              /^(texted|texting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE TEXT';
          else if (before.some((w, j) =>
              /^(emailed|emailing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE EMAIL';
          else if (before.some((w, j) =>
              /^(messaged|messaging)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE MESSAGE';
          else if (before.some((w, j) =>
              /^(tweeted|tweeting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE POST';
          else if (before.some((w, j) =>
              /^(blogged|blogging)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE BLOG';
          else if (before.some((w, j) =>
              /^(podcasted|podcasting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PODCAST';
          else if (before.some((w, j) =>
              /^(screenshotted|screenshotting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SCREENSHOT';
          // Charted/listed/catalogued/filed/archived/
          // modelled/simulated depiction (blind probe):
          // the boat sits in a chart, list, file, model
          // or simulation, not standing present; designed/
          // drafted is planned, not yet built. Indefinite
          // object governs; "she charted the boat beside
          // her" presents it and stays bare.
          else if (before.some((w, j) =>
              /^(charted|charting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE CHART';
          else if (before.some((w, j) =>
              /^(listed|listing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE LIST';
          else if (before.some((w, j) =>
              /^(catalogued|cataloged|cataloguing|cataloging)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE CATALOGUE';
          else if (before.some((w, j) =>
              /^(filed|filing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE FILE';
          else if (before.some((w, j) =>
              /^(archived|archiving)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE ARCHIVE';
          else if (before.some((w, j) =>
              /^(modelled|modeled|modelling|modeling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE MODEL';
          else if (before.some((w, j) =>
              /^(simulated|simulating)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SIMULATION';
          else if (before.some((w, j) =>
              /^(designed|designing|drafted|drafting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'PLANNED';
          // Mapped/plotted/outlined/scheduled (blind
          // probe): the boat sits in a map, chart or
          // outline, or is only scheduled to come — not
          // standing present. Indefinite object governs;
          // "she mapped the boat beside her" stays bare.
          else if (before.some((w, j) =>
              /^(mapped|mapping)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE MAP';
          else if (before.some((w, j) =>
              /^(plotted|plotting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE CHART';
          else if (before.some((w, j) =>
              /^(outlined|outlining)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE OUTLINE';
          else if (before.some((w, j) =>
              /^(scheduled|scheduling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'EXPECTED';
          // Googled/pinned/snapped/moulded/stencilled/
          // embossed/screenprinted depiction (blind probe):
          // the boat arrives through a search, a post, a
          // photo or a made depiction, not standing
          // present. Indefinite object governs; "she
          // googled the boat beside her" stays bare.
          else if (before.some((w, j) =>
              /^(googled|googling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SEARCH';
          else if (before.some((w, j) =>
              /^(pinned|pinning)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE POST';
          else if (before.some((w, j) =>
              /^(snapped|snapping)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PHOTO';
          else if (before.some((w, j) =>
              /^(moulded|molded|moulding|molding)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SCULPTURE';
          else if (before.some((w, j) =>
              /^(stencilled|stenciled|stencilling|stenciling)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE STENCIL';
          else if (before.some((w, j) =>
              /^(embossed|embossing|screenprinted|screenprinting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PRINT';
          // Bookmarked/shortlisted/wishlisted/waitlisted
          // (blind probe): the boat sits in a saved list,
          // not standing present. Indefinite object
          // governs; definite stays bare.
          else if (before.some((w, j) =>
              /^(bookmarked|bookmarking)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE BOOKMARK';
          else if (before.some((w, j) =>
              /^(shortlisted|shortlisting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SHORTLIST';
          else if (before.some((w, j) =>
              /^(wishlisted|wishlisting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE WISHLIST';
          else if (before.some((w, j) =>
              /^(waitlisted|waitlisting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE WAITLIST';
          // Patented (blind probe): the boat sits in a
          // patent document, not standing present.
          // Indefinite object governs; definite stays bare.
          else if (before.some((w, j) =>
              /^(patented|patenting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PATENT';
          // Scripted/storyboarded (blind probe): the boat
          // sits in a script or storyboard, not standing
          // present. Indefinite object governs; definite
          // stays bare.
          else if (before.some((w, j) =>
              /^(scripted|scripting)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SCRIPT';
          else if (before.some((w, j) =>
              /^(storyboarded|storyboarding)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE STORYBOARD';
          // Composed/rhymed depiction (blind probe): the
          // boat sits in a song or poem, not standing
          // present. Indefinite object governs; definite
          // stays bare.
          else if (before.some((w, j) =>
              /^(composed|composing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE SONG';
          else if (before.some((w, j) =>
              /^(rhymed|rhyming)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE POEM';
          // Reviewed depiction (blind probe): the boat
          // sits in a review, not standing present.
          // Indefinite object governs; definite stays bare.
          else if (before.some((w, j) =>
              /^(reviewed|reviewing)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE REVIEW';
          // Staged depiction (blind probe): the boat is
          // put on stage in a performance, not standing
          // present. Indefinite object governs; definite
          // ("she staged the boat beside her") stays bare.
          else if (before.some((w, j) =>
              /^(staged|staging)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PERFORMANCE';
          // Parodied depiction (blind probe): the boat
          // exists inside a parody, not standing present.
          // Indefinite object governs; definite stays bare.
          else if (before.some((w, j) =>
              /^(parodied|parodying)$/.test(w) &&
              /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'IN THE PARODY';
          else if (before.some((w, j) =>
              (/^(described|describes|mentioned|mentions|referenced|references|cited|cites|invoked|invokes)$/.test(w) &&
               /^(a|an)$/.test(before[j + 1] ?? '')) ||
              (/^(alluded|alludes|hinted|hints)$/.test(w) &&
               /^(to|at)$/.test(before[j + 1] ?? '') &&
               /^(a|an)$/.test(before[j + 2] ?? '')) ||
              (w === 'read' && before[j + 1] === 'about' &&
               /^(a|an)$/.test(before[j + 2] ?? '')))) m = 'REPORTED';
          else if ((before[0] === 'may' && /^(a|an|the)$/.test(before[1] ?? '')) ||
                   (before.includes('let') && before.includes('there') &&
                    before.includes('be'))) m = 'HOPED';
          else if (before.some((w, j) => w === 'on' && before[j + 1] === 'paper'))
            m = 'ON PAPER';
          // "She painted/drew a boat" depicts one, modifier
          // and all ("painted a small boat" drew bare);
          // "she painted the boat red" presents the boat
          // itself and stays bare.
          else if (/(^| )(painted|drew|sketched) an?( \w+)?$/.test(before.join(' ')))
            m = before.includes('painted') ? 'IN THE PAINTING' : 'IN THE PICTURE';
          else if (before.some(w => /^(proposed|proposes)$/.test(w)) ||
                   before.some((w, j) => w === 'proposal' &&
                     /^(showed|shows|described|drew|draws)$/.test(before[j + 1] ?? '')))
            m = 'PROPOSED';
          else if (before.some(w => /^(predicted|predicts|forecast|foretold|prophesied|foresaw|foresee|foresees|foreseen)$/.test(w)))
            m = 'PREDICTED';
          // Former / used-to-be: the thing is gone now, so
          // a present drawing titled bare lies about now.
          // "She used to visit the lighthouse" keeps its
          // lighthouse — only used-to-BE governs.
          // Future / would-be / ex- adjectives (blind
          // probe): "a future lighthouse", "a would-be
          // lighthouse" and "an ex-lighthouse" drew bare
          // present while planned/former were marked. The
          // hyphen splits, so would-be arrives as two
          // tokens and ex- as its own token.
          else if (adjBefore(/^(future|upcoming|forthcoming|pending)$/) ||
                   phraseBefore(['would', 'be']) ||
                   phraseBefore(['soon', 'to', 'be']))
            m = 'TO COME';
          // Intended is planned, not standing; one-time and
          // the late (deceased) keeper are former, while a
          // late boat is merely tardy and stays bare.
          else if (adjBefore(/^intended$/)) m = 'PLANNED';
          // Cancelled/postponed (blind probe): the sailing
          // is off or pushed later — not a present crossing;
          // a merely delayed boat is present and stays bare.
          else if (adjBefore(/^(cancelled|canceled|aborted)$/)) m = 'CANCELLED';
          else if (adjBefore(/^(postponed|deferred|rescheduled)$/)) m = 'TO COME';
          else if (adjBefore(/^(former|ex|erstwhile|demolished|dismantled|razed|destroyed|collapsed|burnt|burned|retired|scrapped|decommissioned|mothballed|sunken|wrecked|gutted|shelved|defunct|extinct|dissolved|disbanded|discontinued|withdrawn|expired|revoked|lapsed|deceased|bygone|abolished|repealed|annulled|voided|terminated|bankrupt|insolvent|liquidated|shuttered|superseded|inoperative|deactivated)$/) ||
                   (phraseBefore(['one', 'time']) &&
                    !/^(trip|event|fee|payment|visit|offer)$/.test(spoken[idx])) ||
                   (adjBefore(/^late$/) &&
                    /^(keeper|teacher|doctor|nurse|mother|father|sister|brother|builder|driver|farmer|singer|writer|artist|worker|leader|friend|woman|man|girl|boy|child|student|cook|baker|fisher|fisherman|sailor|captain|painter|poet|actor|actress|dancer|player|member|owner|maker|helper|guide|chief|queen|king|princess|prince|widow|orphan|stranger|guest|visitor|neighbour|neighbor)$/.test(spoken[idx])) ||
                   /(^| )used to be( a| an| the)?$/.test(before.join(' ')))
            m = 'FORMER';
          else if (before.some((w, j) => w === 'in' && before[j + 1] === 'case'))
            m = 'IF';
          // Supposed/meant to, should have, about to: an
          // arrival the line schedules or expects but does
          // not assert happened (blind probe: all bare).
          // Passive reporting (blind probe): "a boat was
          // rumoured/said/believed/thought to wait" drew
          // bare present while was expected/supposed were
          // marked — hearsay in passive voice is still
          // hearsay, not the thing standing present.
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(rumoured|rumored|reputed|alleged)$/.test(after[1] ?? '') && after[2] === 'to')
            m = 'CLAIMED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(said|whispered|murmured)$/.test(after[1] ?? '') && after[2] === 'to')
            m = 'REPORTED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(believed|understood)$/.test(after[1] ?? '') && after[2] === 'to')
            m = 'BELIEVED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   after[1] === 'thought' && after[2] === 'to')
            m = 'THOUGHT';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(supposed|meant|presumed|assumed)$/.test(after[1] ?? '') && after[2] === 'to')
            m = 'SUPPOSED';
          // Passive unreal (blind probe): "a bridge was
          // planned", "a boat was envisioned / hoped for /
          // promised / booked" drew bare present — the
          // governing participle sat after the head with no
          // to-infinitive for the checks above.
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(planned|commissioned)$/.test(after[1] ?? '')) m = 'PLANNED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(envisioned|imagined|conceived)$/.test(after[1] ?? '')) m = 'IMAGINED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   after[1] === 'hoped' && after[2] === 'for') m = 'HOPED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   after[1] === 'promised') m = 'PROMISED';
          else if (/^(was|were|is|are)$/.test(after[0] ?? '') &&
                   /^(booked|reserved)$/.test(after[1] ?? '')) m = 'TO COME';
          // Booked/reserved indefinite (blind probe): an
          // arrangement for later, not a present boat;
          // "booked the boat beside her" stays bare.
          else if (before.some((w, j) => /^(booked|booking|reserved|reserving)$/.test(w) &&
                   /^(a|an)$/.test(before[j + 1] ?? ''))) m = 'TO COME';
          else if (after[0] === 'should' && after[1] === 'have') m = 'EXPECTED';
          else if (after[0] === 'about' && after[1] === 'to') m = 'TO COME';
          // Quoted speech with trailing attribution: '"A
          // boat is coming," she said' drew bare present.
          else if (after.some((w, j) => /^(she|he|they|we|i)$/.test(w) &&
                   /^(said|says|whispered|murmured|replied|answered)$/.test(after[j + 1] ?? '')))
            m = 'REPORTED';
          else if ((() => {
            // The article test missed most reported subjects
            // (blind probe): "said boats", "said the old
            // boat", "said Paris", "they say a boat", "word
            // came that a train" all drew bare present. A
            // reporting verb governs when only determiners,
            // modifiers or "that" sit between it and the
            // head; "said to the boat" addresses a present
            // boat and stays bare, as does a greeting.
            if (before.includes('according') || before.includes('news') ||
                (before.includes('word') && before.includes('that'))) return true;
            const vi = before.reduce((acc, w, j) =>
              /^(said|says|say|announced|reported|declared|noted|wrote|told|tells|whispered|murmured|shouted|cried|replied|answered|added|explained|admitted|confessed|warned|insisted|argued)$/.test(w) ? j : acc, -1);
            if (vi < 0) return false;
            const between = before.slice(vi + 1);
            if (/^(told|tells)$/.test(before[vi]))
              return between.length <= 3 &&
                between.some(w => /^(her|him|them|us|me|that|everyone|everybody)$/.test(w));
            return between.length <= 3 &&
              !between.some(w => /^(to|goodbye|hello|thanks|thank)$/.test(w));
          })() &&
                   !before.some(w => /^(goodbye|hello|thanks|thank)$/.test(w)) &&
                   !spoken.includes('indeed') &&
                   !spoken.some((w, j) => w === 'and' && spoken[j + 1] === 'it' &&
                     /^(did|was|had)$/.test(spoken[j + 2] ?? ''))) m = 'REPORTED';
          else if (before.includes('theoretically')) m = 'IN THEORY';
          else if (before.some(w => /^(perhaps|maybe|possibly)$/.test(w)) ||
                   after.slice(0, 2).some(w => /^(perhaps|maybe|possibly)$/.test(w))) m = 'MAYBE';
          else if (before.some(w => /^(probably|likely)$/.test(w)) ||
                   after.slice(0, 2).some(w => /^(probably|likely)$/.test(w))) m = 'PROBABLY';
          else if (before.some(w => /^(pretended|pretending|pretends)$/.test(w))) m = 'PRETENDED';
          else if (before.some(w => /^(needed|needs|need|required|requires)$/.test(w))) m = 'NEEDED';
          else if ((after[0] === 'would' && after[1] === 'have') ||
                   (before.includes('would') && before.includes('have'))) m = 'IF';
          else if ((before[0] === 'were' && after[0] === 'to') ||
                   (before.includes('had') && before.includes('there') &&
                    before.includes('been'))) m = 'IF';
          else if (before.some(w => /^(if|unless)$/.test(w)) &&
                   !before.some(w => /^(then|but)$/.test(w))) m = 'IF';
          else if (caption.includes('?')) m = '?';
          else if (before.includes('tomorrow') || after.includes('tomorrow')) m = 'TOMORROW';
          else if (before.some(w => /^(ordered|ordering)$/.test(w)) ||
                   (after[0] === 'due' && after[1] === 'to') ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    /^(due|set|about)$/.test(after[1] ?? '') && after[2] === 'to') ||
                   // "Next spring a bridge crosses" is scheduled,
                   // not present; past tense ("the next year a
                   // bridge crossed") is asserted story fact.
                   (!/ed$/.test(after[0] ?? '') &&
                    [...before, ...after].some((w, j, arr) => w === 'next' &&
                      /^(spring|summer|autumn|fall|winter|year|week|month)$/.test(arr[j + 1] ?? ''))))
            m = 'TO COME';
          // Modal / scheduled / infinitive family (blind
          // probe: every one drew bare present): going to /
          // is to / was to have come, would/could have,
          // ought/needs/has to, for a boat to come, was
          // expected/due/scheduled. Habitual must/should
          // ("must come every morning") and a present boat
          // going to a place stay bare; must have is an
          // inference (PROBABLY), not asserted fact.
          // The verb after going-to/is-to is ANY verb (blind
          // probe: "a bell is going to ring", "a storm is
          // going to break", "a bridge is going to be
          // built", "a bell is to ring" drew bare because
          // only arrival verbs were listed) — a destination
          // instead of a verb ("going to the pier / his
          // harbour / school / bed / sea") is a present
          // thing travelling and stays bare, as do the
          // idioms "is to blame / to let". Certain/bound/
          // sure to, yet/still to, gonna and the 'll
          // contraction are the same future claim.
          else if ((/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    after[1] === 'going' && after[2] === 'to' && !!after[3] &&
                    !/^(the|a|an|this|that|his|her|their|my|your|its|home|school|bed|work|sea|church|college|university|hospital|prison|court|town|war|sleep|market|office|class|pieces|waste|ruin|paris|london|rome|delhi|dhaka|kolkata|mumbai)$/.test(after[3]) &&
                    // A capitalised word after going-to is a
                    // destination name, however unlisted
                    // (blind probe: "going to Chittagong /
                    // Sylhet" was titled TO COME while listed
                    // Paris/Dhaka stayed bare) — capitalisation
                    // is the signal the lowercased tokens lost.
                    !(caption.match(/\bgoing to ([A-Z][a-z]+)\b/)?.[1]
                      ?.toLowerCase() === after[3])) ||
                   // Imminent forms (blind probe, all bare):
                   // poised/primed to, on the verge/brink/
                   // point/cusp of. A ready thing is a present
                   // state and stays bare; poised is the event
                   // about to happen.
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    /^(poised|primed|slated|geared|braced|destined|tipped|preparing)$/.test(after[1] ?? '') && after[2] === 'to') ||
                   // "is gearing up to open" (blind probe)
                   // drew bare present like poised did.
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    after[1] === 'gearing' && after[2] === 'up' && after[3] === 'to') ||
                   // "is on track to open" (blind probe) is a
                   // scheduled future, not a present bridge.
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    after[1] === 'on' && after[2] === 'track' && after[3] === 'to') ||
                   // "is in line / on course to open" (blind
                   // probe) is the same scheduled future.
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    ((after[1] === 'in' && after[2] === 'line') ||
                     (after[1] === 'on' && after[2] === 'course')) &&
                    after[3] === 'to') ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    after[1] === 'on' && after[2] === 'the' &&
                    /^(verge|brink|point|cusp)$/.test(after[3] ?? '')) ||
                   // A future duration frame (blind probe,
                   // all bare): "in two days a boat comes",
                   // "a boat arrives in two days", "within a
                   // week", "two days from now". A past verb
                   // makes it elapsed time ("was built in two
                   // days") and stays bare.
                   (!/ed$/.test(after[0] ?? '') &&
                    !/^(was|were|had)$/.test(after[0] ?? '') &&
                    // A habitual frame makes the duration a
                    // routine, not a future date: "every day
                    // in an hour she crosses", "each morning
                    // within an hour the ferry crosses" were
                    // titled TO COME.
                    !spoken.some((w, j, arr) =>
                      /^(daily|always|usually|regularly)$/.test(w) ||
                      (/^(every|each)$/.test(w) &&
                       /^(day|morning|evening|night|week|month|year|hour)$/
                         .test(arr[j + 1] ?? ''))) &&
                    [...before, ...after].some((w, j, arr) =>
                      ((w === 'in' || w === 'within') &&
                       /^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/.test(arr[j + 1] ?? '') &&
                       /^(hour|hours|day|days|week|weeks|month|months|year|years)$/.test(arr[j + 2] ?? '')) ||
                      (/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/.test(w) &&
                       /^(day|days|week|weeks|month|months|year|years)$/.test(arr[j + 1] ?? '') &&
                       arr[j + 2] === 'from' && arr[j + 3] === 'now'))) ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') && after[1] === 'to' &&
                    !!after[2] && !/^(blame|let)$/.test(after[2])) ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    /^(certain|bound|sure)$/.test(after[1] ?? '') && after[2] === 'to') ||
                   (/^(is|are|was|were|has|have|had)$/.test(after[0] ?? '') &&
                    after[1] === 'yet' && after[2] === 'to') ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                    after[1] === 'still' && after[2] === 'to') ||
                   (/^(is|are|was|were)$/.test(after[0] ?? '') && after[1] === 'gonna') ||
                   after[0] === 'gonna' ||
                   spoken[idx].endsWith("'ll"))
            m = 'TO COME';
          else if (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                   /^(expected|due|scheduled)$/.test(after[1] ?? ''))
            m = 'EXPECTED';
          else if (after[0] === 'must' && after[1] === 'have') m = 'PROBABLY';
          else if (after[0] === 'could' && after[1] === 'have') m = 'MIGHT';
          // Habitual would is past routine, not a
          // condition (blind probe): "the boat would wait
          // at the pier every dawn" was titled IF because
          // "every" sits past the 4-token after window.
          // The routine frame anywhere after the head,
          // with no "if" governing, stays bare.
          else if (after[0] === 'would' && !before.includes('if') &&
                   spoken.slice(idx).some((w, j, arr) =>
                     /^(daily|always|usually|regularly)$/.test(w) ||
                     (/^(every|each)$/.test(w) &&
                      /^(day|morning|evening|night|week|month|year|dawn|dusk)$/
                        .test(arr[j + 1] ?? '')))) m = null;
          else if (after[0] === 'would' && !after.includes('every')) m = 'IF';
          // Contracted 'd before a base verb is would
          // ("a boat'd come / be waiting" drew bare
          // present); before a past participle it is had
          // ("the boat'd crossed / been waiting" is past
          // fact and stays bare).
          else if (spoken[idx].endsWith("'d") && !!after[0] &&
                   !/ed$/.test(after[0]) &&
                   !/^(been|gone|done|seen|built)$/.test(after[0]) &&
                   !after.includes('every')) m = 'IF';
          else if (before[0] === 'had' &&
                   /^(she|he|they|we|i|you)$/.test(before[1] ?? '')) m = 'IF';
          else if (before[0] === 'for' && before.length <= 3 && after[0] === 'to')
            m = 'IF';
          else if (after[0] === 'ought' && after[1] === 'to') m = 'EXPECTED';
          else if (/^(needs|need|has|have|had)$/.test(after[0] ?? '') &&
                   after[1] === 'to') m = 'NEEDED';
          // A negated will is not a coming thing: "the boat
          // will not sink" is a present boat (a negated
          // arrival already demoted to typography above).
          else if (after.some((w, j) => /^(will|shall)$/.test(w) &&
                   !/^(not|never)$/.test(after[j + 1] ?? ''))) m = 'TO COME';
          // "is unlikely to open" (blind probe) drew the
          // bare asserted scene while "is likely to" took
          // PROBABLY — unlikely is a hedge the other way.
          else if (/^(is|are|was|were)$/.test(after[0] ?? '') &&
                   after[1] === 'unlikely' && after[2] === 'to') m = 'MAYBE';
          else if (after[0] === 'might' ||
                   // "A boat may/could come" is an arrival that
                   // has not happened; "could cross" is a
                   // capability of a present boat and stays bare.
                   // May + any verb is the same not-yet claim
                   // (blind probe): "the bridge may open at
                   // dawn" drew bare while might was marked.
                   after[0] === 'may' ||
                   (after[0] === 'could' &&
                    /^(come|arrive|appear|return|pass)$/.test(after[1] ?? ''))) m = 'MIGHT';
          if (!m) return null; // asserted occurrence presents it
          marker = marker ?? m;
        }
      }
      return marker;
    };
    // An absence demotion keeps its reality marker too:
    // "she searched for the missing boat" is "No boat" AND
    // SOUGHT — typography alone lost why it is absent.
    if (l.grammar !== 'typography' || absentDemoted) {
      const unreal = unrealSubjectMarker(l.subject, l.grammar === 'comparison') ??
        (l.items.length ? unrealSubjectMarker(l.items.join(' ')) : null);
      if (unreal === '?') {
        if (l.hero && !l.hero.trimEnd().endsWith('?')) l.hero = `${l.hero.trimEnd()}?`;
      } else if (unreal && !(absentDemoted &&
          /^(TO COME|TOMORROW|IF|MIGHT)$/.test(unreal)) &&
          !new RegExp(`\\b${unreal}\\b`, 'i').test(l.eyebrow)) {
        l.eyebrow = l.eyebrow ? `${unreal} · ${l.eyebrow}` : unreal;
      }
    }
    // Future leak in the interpretive fields: a subject naming
    // a thing only a later line introduces must not be drawn
    // early (owner rule). Demote to honest typography with the
    // subject/visual cleared so neither library art nor a
    // VectorForge illustration can resurrect it; a hero/eyebrow
    // naming the future thing in type leaks the same way and
    // clears for the brain's type. A visual brief that merely
    // mentions the future thing loses the brief, not the scene.
    const futureOnly = futureOnlyStems[l.i] ?? new Set<string>();
    const leaksFuture = (t: string | null) =>
      !!t && [...stemsOf(t)].some(w => futureOnly.has(w));
    if ((l.grammar === 'subject' || l.grammar === 'map' || l.grammar === 'concept') &&
        leaksFuture(l.subject)) {
      l.grammar = 'typography';
      l.subject = '';
      l.visual = '';
      l.sfx = null;
    } else if (leaksFuture(l.visual)) {
      // Brief falls back to the present subject alone: clearing
      // it outright would also cancel the beyond-library
      // illustration task that keys on the visual.
      l.visual = l.subject && !leaksFuture(l.subject) ? `a ${l.subject}` : '';
    }
    if (leaksFuture(l.hero)) l.hero = '';
    // A reality marker is not a future leak: "picture a
    // lighthouse" got IMAGINED, then cleared because the
    // word "imagined" first appears in a later line.
    if (leaksFuture(l.eyebrow))
      l.eyebrow = REALITY_EYEBROW.test(l.eyebrow)
        ? l.eyebrow.split('·')[0].trim() : '';
    if (leaksFuture(l.action)) l.action = '';
    if (l.sfx && leaksFuture(l.sfx)) l.sfx = null;
    // Invented proper nouns (blind probe left this open): the
    // interpretive fields are free, but a NAME is a fact —
    // subject "Paris tower" / visual "the Eiffel Tower over
    // Paris" over "the village slept under a quiet sky" put a
    // landmark the script never named on screen with model
    // authority, and VectorForge would faithfully draw it.
    // Subject/visual/action follow a lowercase convention, so
    // selective capitalisation marks a proper noun; it must be
    // spoken by this line (prefix, so a name introduced later
    // is also caught here). A lone title-case phrase ("Frozen
    // Harbour") is ambiguous at its first word only. Hero type
    // is title case throughout and cannot be judged alone, but
    // a hero repeating an invented name found elsewhere drops.
    const PROPER_ALIAS: Record<string, string> = {
      tv: 'television', ai: 'artificial', uk: 'britain', usa: 'america', us: 'america',
    };
    // Known place/landmark names are facts in ANY case: the
    // capitalisation guard alone let subject "paris tower" /
    // visual "the eiffel tower over paris" draw an invented
    // landmark, and hero/eyebrow type ("Paris", "PARIS") could
    // not be judged at all. A name the script has spoken by
    // this line is present and stays; an unspoken one drops.
    const KNOWN_PROPER = new Set(('paris london rome berlin madrid delhi mumbai dhaka kolkata ' +
      'tokyo beijing moscow cairo sydney toronto chicago boston venice athens dublin oslo ' +
      'stockholm helsinki amsterdam brussels vienna prague warsaw budapest lisbon reykjavik ' +
      'eiffel everest himalayas sahara nile amazon ganges thames danube alps andes pacific ' +
      'atlantic arctic antarctica africa europe asia america australia india bangladesh ' +
      'pakistan nepal japan france germany italy spain egypt brazil canada mexico russia ' +
      'ukraine israel palestine iran iraq afghanistan thailand vietnam indonesia malaysia ' +
      'singapore korea taiwan philippines nigeria kenya ethiopia morocco algeria peru chile ' +
      'argentina colombia cuba iceland ireland scotland wales england britain').split(' ').map(stem));
    const inventedProper = (t: string | null): string[] => {
      if (!t) return [];
      const words = t.split(/\s+/).filter(Boolean);
      const hasLower = words.some(w => /^[a-z]/.test(w.replace(/[^A-Za-z]/g, '')));
      const allowed = prefixStems[l.i] ?? new Set<string>();
      return words.flatMap((w, idx) => {
        const clean = w.replace(/[^A-Za-zÀ-ÿ'-]/g, '');
        const s = stem(clean);
        if (allowed.has(s) || (PROPER_ALIAS[s] && allowed.has(stem(PROPER_ALIAS[s])))) return [];
        if (KNOWN_PROPER.has(s)) return [s];
        if (!/^[A-Z][a-z]+$/.test(clean) && !/^[A-Z]{2,}$/.test(clean)) return [];
        if (idx === 0 && !hasLower) return [];
        return [s];
      });
    };
    const badProperSubject = inventedProper(l.subject);
    const badProper = new Set([
      ...badProperSubject, ...inventedProper(l.visual), ...inventedProper(l.action),
      // Hero/eyebrow are title/upper case throughout, so only a
      // KNOWN unspoken name can be judged there — but that name
      // in type is the same invented fact as in the drawing.
      ...inventedProper(l.hero).filter(w => KNOWN_PROPER.has(w)),
      ...inventedProper(l.eyebrow).filter(w => KNOWN_PROPER.has(w)),
    ]);
    if (badProper.size) {
      if (badProperSubject.length &&
          (l.grammar === 'subject' || l.grammar === 'map' || l.grammar === 'concept')) {
        l.grammar = 'typography';
        l.subject = '';
        l.visual = '';
        l.sfx = null;
      } else {
        // Data/list/comparison subject is only a label; the
        // grounded grammar content stands without the name.
        if (badProperSubject.length) l.subject = '';
        if (inventedProper(l.visual).length)
          l.visual = l.subject ? `a ${l.subject}` : '';
        if (inventedProper(l.action).length) l.action = '';
      }
      if (l.hero && [...stemsOf(l.hero)].some(w => badProper.has(w))) l.hero = '';
      if (l.eyebrow && [...stemsOf(l.eyebrow)].some(w => badProper.has(w))) l.eyebrow = '';
    }
    if (l.sfx && DECORATIVE_SFX.test(l.sfx) && !DECORATIVE_SFX.test(caption)) l.sfx = null;
    // SFX must be grounded in the SPOKEN line alone. The
    // model's own subject/action/visual cannot legitimise its
    // own sound: blind probe, "the harbour was quiet" with
    // action "bell rings" kept bell SFX, and a metaphor line
    // ("her hopes sank") with an anchor visual kept a splash —
    // exactly the illogical-SFX class. Natural neighbours of a
    // spoken word still count (below); invented fields do not.
    if (l.sfx) {
      const eventStems = stemsOf(caption);
      // Natural neighbours count (water for a tide mill, bell
      // for a ringing line); an unrelated event does not.
      const SYN: Record<string, string[]> = {
        water: ['sea', 'tide', 'river', 'lake', 'rain', 'swim', 'harbour', 'channel', 'wave'],
        splash: ['swim', 'water', 'sea', 'river'], bell: ['ring', 'rang'], ring: ['bell'],
        wind: ['storm', 'breeze', 'gale'], rain: ['storm', 'cloud', 'monsoon'],
        fire: ['flame', 'burn', 'ember'], train: ['rail', 'track', 'station'],
        bird: ['dawn', 'morning', 'nest'], thunder: ['storm', 'lightning'],
      };
      const sfxOk = [...stemsOf(l.sfx)].some(w => eventStems.has(w) ||
        (SYN[w] ?? []).some(s => eventStems.has(stem(s))));
      if (!sfxOk) l.sfx = null;
      // Grounded in the words is not asserted as happening:
      // blind probe, "imagine a bell ringing", "tomorrow the
      // bell will ring", "did the bell ring?" and "if the rain
      // fell…" all kept their SFX — a sound for an event the
      // line never says occurred. Sentence-scoped, so a real
      // event in another sentence of the same caption still
      // sounds; a marker far after the event ("the bell rang
      // so loud it would wake the dead") does not mute it.
      if (l.sfx) {
        const relevant = new Set<string>();
        [...stemsOf(l.sfx)].forEach(w => {
          relevant.add(w);
          (SYN[w] ?? []).forEach(s => relevant.add(stem(s)));
        });
        const sentences = splitSentences(caption);
        const asserted = sentences.some(sentence => {
          const toks = sentence.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ')
            .split(/\s+/).filter(Boolean);
          const at = toks.findIndex(t => relevant.has(stem(t)));
          if (at < 0) return false;
          if (/\?\s*$/.test(sentence.trim())) return false;
          if (/^(imagine|suppose|picture)$/.test(toks[0] ?? '') ||
              (toks[0] === 'what' && toks[1] === 'if')) return false;
          // A conditional clause mutes only its own event:
          // "if the bell rang, she smiled" never sounded, but
          // "if the rain stopped, the bell rang" asserts the
          // bell in the main clause — the old sentence-initial
          // "if" check muted both.
          const seg = sentence.split(/[,;]/).find(s =>
            s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/)
              .some(w => relevant.has(stem(w)))) ?? '';
          if (/^\s*(if|imagine|suppose|picture)\b/i.test(seg)) return false;
          // Dreamed/wished sounds are not events either ("she
          // dreamed the thunder cracked"), and a verb the line
          // says nearly/failed to happen ("water almost
          // splashed") never made its sound. Scoped to before
          // the event word, so an asserted event in the same
          // sentence after a dream clause still sounds.
          if (toks.slice(0, at).some((t, j) =>
            (/^(dreamed|dreamt|imagined|pictured|wished|hoped|hoping)$/.test(t) ||
            (t === 'dream' && toks.slice(Math.max(0, j - 3), j).includes('in'))) &&
            !toks.slice(j, at).includes('then'))) return false;
          // A depicted or read-about event is not happening
          // in the scene (blind probe): "in the picture, a
          // train crossed the bridge" whistled, "she read
          // about the storm in an old book" thundered. The
          // medium governs the event unless a real event
          // follows it ("she looked at the picture, then the
          // bell rang" still sounds).
          if (toks.slice(0, at).some((t, j) =>
            (/^(picture|photo|photograph|painting|poster|drawing|image|illustration)$/
              .test(t) ||
             (/^(read|reading|reads)$/.test(t) &&
              toks.slice(j, at).includes('about'))) &&
            !toks.slice(j, at).includes('then'))) return false;
          // An embedded question is still a question (blind
          // probe): "she asked if the bell had rung", "he
          // wondered whether the bell had rung", "nobody knew
          // if…", "it is unclear whether…" all kept their bell
          // — the direct-question check only saw a trailing
          // "?". A question verb/state governing if/whether
          // before the event mutes it; an asserted event after
          // "then" in the same sentence still sounds, and a
          // plain conditional clause ("if the rain stopped,
          // the bell rang") has no question verb and asserts.
          if (toks.slice(0, at).some((t, j) =>
            /^(if|whether)$/.test(t) && !toks.slice(j, at).includes('then') &&
            toks.slice(Math.max(0, j - 4), j).some(q =>
              /^(asked|wondered|questioned|doubted|knew|know|unsure|unclear|unknown)$/.test(q))))
            return false;
          // Unverified attribution does not assert the sound
          // (blind probe, same class as the claimed measure):
          // "the minister claimed the bell rang", "allegedly
          // the bell rang", "rumour said the bell rang", and
          // trailing "the bell rang, she claimed" all sounded.
          // A plain sourced report ("she said…", "the report
          // said…") stays asserted, and an attribution about
          // something else ("claimed victory, and the bell
          // rang") does not mute the asserted event after it.
          const CLAIM = /^(claimed|allegedly|alleged|rumour|rumor|supposedly)$/;
          if (toks.slice(0, at).some((t, j) => CLAIM.test(t) &&
              !toks.slice(j, at).some(x => x === 'and' || x === 'then'))) return false;
          if (toks.slice(at + 1, at + 4).some((t, j) => CLAIM.test(t) &&
              !toks.slice(at + 1, at + 1 + j).includes('and'))) return false;
          if (toks.slice(Math.max(0, at - 2), at).some(t =>
            /^(almost|nearly|failed)$/.test(t))) return false;
          const markerAt = toks.findIndex(t =>
            /^(would|could|might|will|shall|going)$/.test(t) || t.endsWith("'ll"));
          return markerAt < 0 || markerAt > at + 2;
        });
        if (!asserted) l.sfx = null;
      }
    }
    // SFX timing: the bridge times the sound on cueWord, so a
    // cue on the subject mentioned early ("The old harbour
    // bell waited in the fog, and then at last it rang") fired
    // the bell seconds before the ringing. When the sound's
    // event word sits later in the line, the cue moves to it —
    // layer and sound land on the event, never before it.
    if (l.sfx) {
      const SYN_CUE: Record<string, string[]> = {
        water: ['sea', 'tide', 'river', 'lake', 'rain', 'swim', 'harbour', 'channel', 'wave'],
        splash: ['swim', 'water', 'sea', 'river'], bell: ['ring', 'rang'], ring: ['bell'],
        wind: ['storm', 'breeze', 'gale'], rain: ['storm', 'cloud', 'monsoon'],
        fire: ['flame', 'burn', 'ember'], train: ['rail', 'track', 'station'],
        bird: ['dawn', 'morning', 'nest'], thunder: ['storm', 'lightning'],
      };
      const sfxWords = l.sfx.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
        .filter(w => w.length >= 3 && !STOP.has(w));
      const eventWord = sfxWords[sfxWords.length - 1] ?? '';
      if (eventWord) {
        // Direct event word first: synonyms are only a
        // fallback, or "bell" (synonym of ring) matches the
        // subject mention before "rang" and nothing moves.
        let eventAt = spoken.findIndex(w => stem(w) === stem(eventWord));
        // A subject-noun SFX ("bell") must land on its event
        // verb in the line ("…waited and then rang"), not on
        // the subject mention seconds earlier.
        // Only discrete-event nouns: a continuous subject
        // sound (rain, wind) lands on the subject mention.
        const EVENT_VERB: Record<string, string[]> = {
          bell: ['ring', 'rang'], thunder: ['rumble', 'rolled', 'clap'],
        };
        const evTargets = new Set((EVENT_VERB[stem(eventWord)] ?? []).map(stem));
        const evAt = spoken.findIndex(w => evTargets.has(stem(w)));
        if (evAt > eventAt && eventAt >= 0) eventAt = evAt;
        if (eventAt < 0) {
          const targets = new Set((SYN_CUE[stem(eventWord)] ?? []).map(stem));
          eventAt = spoken.findIndex(w => targets.has(stem(w)));
        }
        const cueAt = spoken.findIndex(w => stem(w) === stem(l.cueWord.split(/\s+/)[0] ?? ''));
        if (eventAt > cueAt && eventAt >= 0) l.cueWord = spoken[eventAt];
      }
    }
    // A near-white model background makes the white hero and
    // grammar type unreadable; drop it and let the brain world
    // carry the scene (accent/hero/emotion still direct).
    // Proper WCAG contrast, not raw luminance/RGB distance:
    // #999999 passed the old luminance gate yet white hero type
    // on it is only ~2.9:1 — unreadable at a glance. Large
    // designed type needs >=3:1 against the model background;
    // the accent (type + graphic) needs >=2.5:1 or it drops
    // and the brain accent carries the scene.
    const relLum = (h: string) => {
      const [r, g, b] = rgb(h).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (h1: string, h2: string) => {
      const [hi, lo] = [relLum(h1), relLum(h2)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    };
    if (l.bg && contrast('#FFFFFF', l.bg) < 3) l.bg = null;
    if (l.bg && l.accent && contrast(l.accent, l.bg) < 2.5) l.accent = null;
    // A washed near-white accent (#F2F0E6 on every line, the
    // lazy model's frozen accent) survived whenever bg was
    // null/dropped, then overrode the brain's emotion accent
    // in the bridge — faded type/graphic colour repeating
    // every scene (owner verdict live 9638a16: faded
    // whiteish, same thing repeating). Drop it and let the
    // designed emotion accent carry; a saturated pastel
    // accent is a real colour choice and stays.
    if (l.accent) {
      const a = rgb(l.accent);
      if (Math.min(...a) >= 225 && Math.max(...a) - Math.min(...a) <= 20)
        l.accent = null;
    }
    // Near-identical consecutive backgrounds read as the
    // same faded scene too (owner verdict live 9638a16:
    // random faded background repeating): a lazy model
    // nudges one hex digit per line (#1A2A3A, #1B2B3B...)
    // and exact-equality never fired. Drop a background
    // within a small RGB distance of the previous kept one
    // and let the brain world vary the scene; a genuinely
    // different designed world stays.
    if (l.bg && lastKeptBg) {
      const a = rgb(l.bg), b = rgb(lastKeptBg);
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      // A dropped near-twin must not re-arm the next one:
      // the reference stays the last KEPT background.
      if (dist < 24) l.bg = null;
    }
    if (l.bg) lastKeptBg = l.bg;
    // Same frozen-colour repair for the accent: a lazy model
    // that finally varies the background still repeats one
    // saturated accent (#FFB35C, or a one-digit nudge of it)
    // on every line, and the bridge lets it override the
    // designed emotion accent — same type/graphic colour
    // every scene (owner verdict live 9638a16: same thing
    // repeating). The prompt already requires consecutive
    // scenes to differ; drop a near-twin of the last kept
    // accent and let the emotion accent carry that scene.
    // A genuinely different accent is a real choice and stays.
    if (l.accent && lastKeptAccent) {
      const a = rgb(l.accent), b = rgb(lastKeptAccent);
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 24)
        l.accent = null;
    }
    if (l.accent) lastKeptAccent = l.accent;
    // Grammar must carry its content or it is only a label:
    // comparison without two distinct sides, data without the
    // line's own number, list without 2+ items, map without a
    // place all fall back to an honest subject scene. Model
    // sides count even without than/vs in the caption (old way
    // vs new way is a comparison the words may not spell out).
    // Sides must be two DIFFERENT things: "dog" vs "dogs"
    // passed the string check and drew the same animal twice
    // under two labels. Identity folds plurals/articles but
    // keeps old/new ("old boat" vs "new boat" is a real
    // comparison, and grounding already ignores old/new).
    const sideKey = (t: string | null) => (t ?? '').toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
      .filter(w => w && !/^(a|an|the)$/.test(w))
      .map(w => IRREGULAR[w] ?? w.replace(/ies$/, 'y').replace(/(ses|xes|zes|ches|shes)$/, 's').replace(/s$/, ''))
      .join(' ');
    // A negated side/item is absent, not a thing to draw:
    // "it was not a ferry but a train" compared ferry vs
    // train with the absent ferry pictured, and "no nets,
    // only hooks and lines" listed the nets it said were
    // not there. Negation repair covered the subject; the
    // grammar content it composes needs the same guard.
    if (l.grammar === 'comparison' &&
        (!l.left || !l.right || sideKey(l.left) === sideKey(l.right) ||
         !grounded(l.left, l.i) || !grounded(l.right, l.i) ||
         negatedPhrase(l.left) || negatedPhrase(l.right) ||
         neverCame(l.left) || neverCame(l.right)))
      l.grammar = 'subject';
    // A spoken range is the claim (blind probe): "between
    // forty and fifty percent" with value "fifty percent"
    // demoted the data scene outright (the amount run could
    // not drop the forty), and "rose from twenty percent to
    // fifty percent" kept the STARTING value as the scene's
    // number. When the caption speaks a range/change and the
    // model's value is one endpoint, the value becomes the
    // whole spoken span; the bar then draws solid to the low
    // end and light to the high end.
    const withRange = (v: string | null): string | null => {
      if (!v) return v;
      const target = parseMeasure(v);
      if (!target || target.low !== undefined) return v;
      const toks = measureTokens(caption);
      const isMeas = (t: string) => /^\d+(?:\.\d+)?$/.test(t) || t in WORD_NUM ||
        t in MULTIPLIER || t in UNIT || t === '%' ||
        /^(quarter|quarters|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|thirteenth|thirteenths|fourteenth|fourteenths|fifteenth|fifteenths|sixteenth|sixteenths|seventeenth|seventeenths|eighteenth|eighteenths|nineteenth|nineteenths|twentieth|twentieths|hundredth|hundredths|thousandth|thousandths|millionth|millionths|billionth|billionths|dozen|pair|pairs|score|point|minus|negative|of)$/.test(t);
      for (let i = 0; i < toks.length; i++) {
        if (toks[i] !== 'between' && toks[i] !== 'from') continue;
        let j = i + 1; const side1: string[] = [];
        while (j < toks.length && isMeas(toks[j])) side1.push(toks[j++]);
        if (!side1.length || !/^(and|to)$/.test(toks[j] ?? '')) continue;
        j++; const side2: string[] = [];
        while (j < toks.length && isMeas(toks[j])) side2.push(toks[j++]);
        const a = parseMeasure(side1.join(' ')), b = parseMeasure(side2.join(' '));
        if (!a || !b) continue;
        if (a.family !== 'count' && b.family !== 'count' && a.family !== b.family) continue;
        const family = a.family !== 'count' ? a.family : b.family;
        const factor = a.family !== 'count' ? a.factor : b.factor;
        const amtA = a.family === 'count' ? a.amount * factor : a.amount;
        const amtB = b.family === 'count' ? b.amount * factor : b.amount;
        const targetAmt = target.family === 'count' ? target.amount * factor : target.amount;
        if (target.family !== 'count' && target.family !== family) continue;
        if (Math.abs(targetAmt - amtA) > 1e-9 && Math.abs(targetAmt - amtB) > 1e-9) continue;
        const unitTok = [...side2, ...side1].find(t => t in UNIT || t === '%') ?? '';
        const fmt = (n: number) => String(Math.round((n / factor) * 1000) / 1000);
        // Expanding an endpoint to the span must not strip
        // its reality marker ("if fifty percent" over a
        // supposed range became the bare asserted span).
        const marker = /^(if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)\s+/i.exec(v)?.[0] ?? '';
        return `${marker}${fmt(amtA)} to ${fmt(amtB)}${unitTok ? ` ${unitTok === '%' ? 'percent' : unitTok}` : ''}`;
      }
      return v;
    };
    if (l.grammar === 'comparison') {
      l.leftValue = withRange(repairNegatedMeasure(l.leftValue, caption));
      l.rightValue = withRange(repairNegatedMeasure(l.rightValue, caption));
    }
    if (l.grammar === 'data') l.value = withRange(repairNegatedMeasure(l.value, caption));
    // Spoken measures size the sides; an invented measure would
    // draw a proportion the line never claimed — drop the
    // measure (honest equal sides), keep the comparison.
    if (l.grammar === 'comparison') {
      if (!measureGrounded(l.leftValue, caption)) l.leftValue = null;
      if (!measureGrounded(l.rightValue, caption)) l.rightValue = null;
      // Grounded is not the same as paired: blind probe, "the
      // old crane lifted two tonnes, the new crane twenty"
      // with the measures assigned to the wrong sides passed
      // every check and drew ratio 10 for a claim of 0.1 — the
      // comparison inverted the spoken claim. When both sides
      // and both measures sit in this line and each measure
      // stands nearer the OTHER side, the pairing is crossed;
      // swap the measures back. Ambiguous layouts (a side
      // grounded from an earlier line, measures bunched
      // together) are left exactly as the model paired them.
      if (l.left && l.right && l.leftValue && l.rightValue) {
        const capTokens = measureTokens(caption);
        const phrasePos = (phrase: string): number | null => {
          // Reality markers ("could twenty tonnes") are not
          // spoken next to the measure; locate the measure.
          const toks = measureTokens(phrase)
            .filter(t => !/^(a|an|the|if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)$/.test(t));
          if (!toks.length) return null;
          for (let s = 0; s + toks.length <= capTokens.length; s++)
            if (toks.every((t, j) => stem(capTokens[s + j]) === stem(t))) return s;
          return null;
        };
        const leftPos = phrasePos(l.left), rightPos = phrasePos(l.right);
        const lvPos = phrasePos(l.leftValue), rvPos = phrasePos(l.rightValue);
        if (leftPos !== null && rightPos !== null && lvPos !== null && rvPos !== null &&
            leftPos !== rightPos && lvPos !== rvPos &&
            Math.abs(lvPos - rightPos) < Math.abs(lvPos - leftPos) &&
            Math.abs(rvPos - leftPos) < Math.abs(rvPos - rightPos)) {
          [l.leftValue, l.rightValue] = [l.rightValue, l.leftValue];
        }
      }
    }
    // A measure's qualifier is part of the claim (blind probe
    // left this open): "more than fifty percent" with value
    // "fifty percent" drew a bar filled to exactly half under
    // type that dropped the "more than" — the scene stated a
    // precision the line never claimed. When the caption
    // qualifies the measure and the model's value does not,
    // the qualifier is restored onto the value (the grammar
    // SVG then draws the bar as a bound, not an exact fill).
    const withQualifier = (v: string | null): string | null => {
      if (!v || /^(more than|over|at least|nearly|almost|just under|under|less than|fewer than|about|around|roughly|estimated|up to|barely|scarcely)\b/i.test(v))
        return v;
      // A reality marker rides in front ("if fifty percent");
      // the qualifier search runs on the measure itself and
      // the marker is reattached, or "if more than fifty
      // percent" would lose its bound to its condition.
      const marker = /^(if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)\s+/i.exec(v)?.[0] ?? '';
      const core = marker ? v.slice(marker.length) : v;
      if (/^(more than|over|at least|nearly|almost|just under|under|less than|fewer than|about|around|roughly|estimated|up to|barely|scarcely)\b/i.test(core))
        return v;
      const capToks = measureTokens(caption);
      const valToks = measureTokens(core).filter(t => !/^(a|an|the)$/.test(t));
      if (!valToks.length) return v;
      // Distant qualifier through a relative word: "more than
      // half the wells — fifty percent of them" qualifies the
      // fifty from across the clause; the adjacent check below
      // cannot see it and the bar filled to exactly half.
      const relQual = /(more than|over|at least|nearly|almost|about|around|roughly|under|less than|fewer than)\s+(?:a\s+)?(half|quarter|three quarters|twice|double)\b/
        .exec(caption.toLowerCase());
      const parsed = parseMeasure(core);
      if (relQual && parsed?.family === 'share') {
        const relAmt = { half: 50, quarter: 25, 'three quarters': 75, twice: 200, double: 200 }[relQual[2]] ?? -1;
        if (Math.abs(parsed.amount - relAmt) < 1e-9) return `${marker}${relQual[1]} ${core}`;
      }
      for (let s = 0; s + valToks.length <= capToks.length; s++) {
        if (!valToks.every((t, j) => stem(capToks[s + j]) === stem(t))) continue;
        let j = s - 1;
        if (/^(a|an)$/.test(capToks[j] ?? '')) j--;
        // A negated bound flips direction (blind probe): "no
        // fewer than fifty percent" restored as "fewer than
        // fifty percent" — the bar drew the opposite bound.
        const three = capToks.slice(Math.max(0, j - 2), j + 1).join(' ');
        if (/^(no|not) (fewer|less) than$/.test(three)) return `${marker}at least ${core}`;
        if (/^(no|not) more than$/.test(three)) return `${marker}up to ${core}`;
        const two = capToks.slice(Math.max(0, j - 1), j + 1).join(' ');
        if (/^(more than|at least|just under|less than|fewer than|up to)$/.test(two))
          return `${marker}${two} ${core}`;
        // Approximation before the figure (blind probe): "an
        // estimated fifty percent", "upwards of fifty
        // percent", "some fifty percent" all drew the exact
        // counted bar.
        if (two === 'upwards of') return `${marker}more than ${core}`;
        if (two === 'close to') return `${marker}about ${core}`;
        if (/^(estimated|estimate)$/.test(capToks[j] ?? ''))
          return `${marker}estimated ${core}`;
        if (capToks[j] === 'some') return `${marker}about ${core}`;
        if (/^(approximately|approx)$/.test(capToks[j] ?? ''))
          return `${marker}about ${core}`;
        if (/^(over|nearly|almost|under|about|around|roughly|barely|scarcely)$/.test(capToks[j] ?? ''))
          return `${marker}${capToks[j]} ${core}`;
        // Trailing qualifier (blind probe): "fifty percent or
        // more / or so / at most / at least", "…ran dry, give
        // or take" — the bound sits after the figure, so the
        // before-only search drew exact precision.
        const after = capToks.slice(s + valToks.length, s + valToks.length + 8);
        if (after[0] === 'or' && after[1] === 'more') return `${marker}more than ${core}`;
        if (after[0] === 'or' && /^(less|fewer)$/.test(after[1] ?? ''))
          return `${marker}up to ${core}`;
        if (after[0] === 'or' && after[1] === 'so') return `${marker}about ${core}`;
        // "fifty percent, more or less / roughly, of the
        // wells…" — approximation after the figure.
        if (after[0] === 'more' && after[1] === 'or' && after[2] === 'less')
          return `${marker}about ${core}`;
        if (/^(roughly|approximately)$/.test(after[0] ?? ''))
          return `${marker}about ${core}`;
        if (after[0] === 'at' && after[1] === 'most') return `${marker}up to ${core}`;
        if (after[0] === 'at' && after[1] === 'least') return `${marker}at least ${core}`;
        if (after.some((t, k) => t === 'give' && after[k + 1] === 'or' && after[k + 2] === 'take'))
          return `${marker}about ${core}`;
        return v;
      }
      return v;
    };
    if (l.grammar === 'comparison') {
      l.leftValue = withQualifier(l.leftValue);
      l.rightValue = withQualifier(l.rightValue);
    }
    if (l.grammar === 'data' &&
        (!l.value || !measureGrounded(l.value, caption)))
      l.grammar = 'subject';
    if (l.grammar === 'data') l.value = withQualifier(l.value);
    // Odds direction is part of the claim (blind probe):
    // value "three to one" over "odds are three to one
    // against recovery" lost the "against", so the
    // proportion bar filled three quarters for a quarter
    // chance. Restore the spoken direction onto the value.
    if (l.grammar === 'data' && l.value &&
        /odds|ratio|chance/i.test(l.subject) &&
        !/\b(against|on|for)$/i.test(l.value.trim())) {
      const dir = new RegExp(
        `${l.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(against|on)\\b`, 'i')
        .exec(caption)?.[1];
      if (dir) l.value = `${l.value.trim()} ${dir.toLowerCase()}`;
    }
    // Designed type is a claim too (blind probe): value
    // carried "if fifty percent" / "goal fifty percent"
    // while hero "Fifty Percent" and eyebrow "FIFTY PERCENT"
    // still stated the supposed/goal figure as bare fact,
    // larger than the value. A measure hero/eyebrow gets the
    // same reality marker, bound and denied-measure repair
    // as the value; asserted measures stay bare.
    const markMeasureType = (t: string, upper = false): string => {
      const words = t.toLowerCase().replace(/[^a-z0-9% ]/g, ' ').split(/\s+/).filter(Boolean);
      if (!t || !words.some(w => /^\d/.test(w) || w in WORD_NUM || w in MULTIPLIER))
        return t;
      const repaired = withQualifier(repairNegatedMeasure(t, caption));
      if (!repaired) return '';
      if (repaired === t) return t;
      return upper ? repaired.toUpperCase()
        : repaired.replace(/^[a-z]/, c => c.toUpperCase());
    };
    l.hero = markMeasureType(l.hero);
    l.eyebrow = markMeasureType(l.eyebrow, true);
    if (l.grammar === 'list') {
      // Stem-duplicates ("net", "nets") are one card shown
      // twice; keep the first wording only.
      const seen = new Set<string>();
      l.items = l.items.filter(item => {
        if (!grounded(item, l.i) || negatedPhrase(item) || neverCame(item)) return false;
        const key = sideKey(item);
        if (seen.has(key)) return false;
        seen.add(key); return true;
      });
      // Spoken order is meaning (blind probe): "she packed
      // rope, lanterns and bread" with items [bread, rope,
      // lanterns] and "first came the drums, then the
      // banners, finally the riders" scrambled drew the cards
      // in an order the line never said — a procession/step
      // list read backwards. Items sort by where the script
      // first speaks them (earlier lines included, for a
      // summary list); a line that RANKS its items ("third
      // rope, first bread, second lanterns") sorts by rank,
      // not by mention. Rank can also trail its item
      // ("lanterns third, bread first", "the riders came
      // last, the drums came first") or be a step number
      // ("step two was the rope", "rope was step two") —
      // the old leading-only scan gave a trailing rank to
      // the NEXT item, drawing "lanterns third, bread
      // first, rope second" as rope, bread, lanterns.
      {
        // Ranks past fifth, digit ordinals and compound
        // ordinals count too (blind probe): "ninth bread,
        // seventh rope", "the 3rd bread", "twenty-first
        // rope" sorted by mention, scrambling the rank.
        const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3,
          fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9,
          tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13,
          fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
          eighteenth: 18, nineteenth: 19, twentieth: 20, finally: 99, last: 99 };
        const ordinalAt = (toks: string[], j: number): number | null => {
          const t = toks[j] ?? '';
          const digit = t.match(/^(\d+)(?:st|nd|rd|th)$/);
          if (digit) return Number(digit[1]);
          if (!(t in ORDINAL)) return null;
          // Compound: "twenty first" is 21, not 1.
          const tens: Record<string, number> = { twenty: 20, thirty: 30,
            forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
          const prev = toks[j - 1] ?? '';
          return prev in tens && ORDINAL[t] < 10 ? tens[prev] + ORDINAL[t] : ORDINAL[t];
        };
        const prefixToks = captions.slice(0, l.i + 1).map(c =>
          c.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean));
        const itemHeads = new Set(l.items.map(item => {
          const heads = [...stemsOf(item)];
          return heads[heads.length - 1] ?? '';
        }));
        const stepNum = (t: string) => /^\d+$/.test(t) ? Number(t)
          : (t in WORD_NUM && t !== 'a' && t !== 'an' ? WORD_NUM[t] : null);
        const rankAt = (toks: string[], ti: number): number | null => {
          // Trailing: "lanterns third", "riders came last",
          // "rope was step two".
          for (let j = ti + 1; j <= Math.min(toks.length - 1, ti + 3); j++) {
            const t = toks[j];
            if (/^(came|comes|was|were|is|are|went|goes)$/.test(t)) continue;
            // "finally" introduces the NEXT item ("then the
            // banners, finally the riders"), never trails.
            // A bare ordinal/step phrase right after this item
            // but before "the <next item>" leads that next
            // item ("third came the rope, first the bread",
            // "step two was the rope, step one the bread") —
            // it is not this item's trailing rank. After a
            // predicate verb it trails ("riders came last,
            // the drums…", "rope was step two, bread…").
            // An ordinal right after an item that already
            // carries its own leading rank leads the NEXT
            // item ("ninth bread, seventh rope"), it does
            // not trail this one.
            // …but an ordinal hard after the previous item
            // trails THAT item ("bread ninth, rope seventh"
            // — ninth is not the rope's rank), unless that
            // item already carries its own leading rank.
            // Adjectives may bridge rank and head noun by
            // more than two ("the third tall green wooden
            // bread, the first small red round rope", and
            // five adjectives ("third tall green wooden
            // heavy old bread") — the old short scan missed
            // the self rank and
            // gave the NEXT item's rank to this one.
            const selfRanked = (() => {
              for (let k = ti - 1; k >= Math.max(0, ti - 9); k--) {
                if (ordinalAt(toks, k) === null) continue;
                const between = toks.slice(k + 1, ti);
                if (!between.every(x => !itemHeads.has(stem(x)) &&
                    !/^(and|but|step|stage|phase|part)$/.test(x))) continue;
                const rankStart = /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/
                  .test(toks[k - 1] ?? '') && (ORDINAL[toks[k]] ?? 99) < 10 ? k - 1 : k;
                // An ordinal hard after the previous item
                // trails that item, unless it was ranked.
                if (itemHeads.has(stem(toks[rankStart - 1] ?? '')) &&
                    ordinalAt(toks, rankStart - 2) === null) continue;
                return true;
              }
              return false;
            })();
            const leadsNext = j === ti + 1 &&
              ((ordinalAt(toks, j) !== null &&
                ((toks[j + 1] === 'the' &&
                  itemHeads.has(stem(toks[j + 2] ?? ''))) ||
                 (selfRanked &&
                  [1, 2, 3, 4, 5, 6, 7, 8, 9].some(d => itemHeads.has(stem(toks[j + d] ?? '')) &&
                    toks.slice(j + 1, j + d).every(x =>
                      !itemHeads.has(stem(x)) && !/^(and|but)$/.test(x)))))) ||
               (/^(step|stage|phase|part)$/.test(t) && toks[j + 2] === 'the' &&
                itemHeads.has(stem(toks[j + 3] ?? ''))));
            if (leadsNext) break;
            if (t !== 'finally' && ordinalAt(toks, j) !== null) return ordinalAt(toks, j);
            // Compound trailing rank: "rope twenty first".
            if (/^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(t) &&
                ordinalAt(toks, j + 1) !== null && (ORDINAL[toks[j + 1]] ?? 99) < 10)
              return ordinalAt(toks, j + 1);
            if (/^(step|stage|phase|part)$/.test(t))
              return stepNum(toks[j + 1] ?? '');
            break;
          }
          // Leading: "third rope", "first came the drums",
          // "finally the riders", "step two was the rope".
          // An ordinal trailing the PREVIOUS item ("riders
          // came last, drums…") is that item's rank, never
          // this one's.
          for (let j = ti - 1; j >= Math.max(0, ti - 10); j--) {
            const t = toks[j];
            const between = toks.slice(j + 1, ti);
            if (/^(step|stage|phase|part)$/.test(t) &&
                between.length >= 1 && stepNum(between[0]) !== null &&
                between.slice(1).every(x => /^(was|were|is|are|the)$/.test(x)) &&
                // "bread was step one, lanterns…": a bare
                // step phrase hard against this item, with a
                // predicate before it, was the previous
                // item's rank — leading needs "the/was"
                // after the number or a clause opener.
                (between.length > 1 || j === 0 ||
                 /^(and|then)$/.test(toks[j - 1] ?? '')))
              return stepNum(between[0]);
            if (ordinalAt(toks, j) !== null &&
                // "the third green bread": an adjective (or
                // the item's own modifier) may sit between
                // rank and head noun.
                (between.every(x => /^(came|comes|was|were|is|are|the|then)$/.test(x)) ||
                 (between.length >= 1 && between.length <= 8 &&
                  between.every(x => !itemHeads.has(stem(x)) &&
                    !/^(and|but|step|stage|phase|part)$/.test(x) &&
                    ordinalAt(toks, toks.indexOf(x, j + 1)) === null)))) {
              // Only a bare ordinal hard against this item
              // can be the previous item's trailing rank;
              // "first the bread" / "first came the drums"
              // leads this item whoever came before. With an
              // adjective between, an ordinal hard after the
              // previous item ("lanterns third, green bread
              // first") still trails that item.
              const rankStart = /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/
                .test(toks[j - 1] ?? '') && (ORDINAL[t] ?? 99) < 10 ? j - 1 : j;
              // "first the bread" / "first came the drums"
              // leads this item whoever came before; a bare
              // or adjective-bridged ordinal hard after the
              // previous item trails that item — unless that
              // item already carries its own leading rank
              // ("ninth bread, seventh rope": seventh leads
              // the rope, ninth already ranks the bread).
              const structural = between.length > 0 &&
                between.every(x => /^(came|comes|was|were|is|are|the|then)$/.test(x));
              const prevRanked = ordinalAt(toks, rankStart - 2) !== null ||
                /^(step|stage|phase|part)$/.test(toks[rankStart - 3] ?? '') ||
                // "ninth tall green wooden bread, seventh
                // rope": the previous item's rank may sit
                // adjectives away from its head noun.
                [3, 4, 5, 6, 7, 8, 9, 10].some(d => ordinalAt(toks, rankStart - d) !== null &&
                  toks.slice(rankStart - d + 1, rankStart - 1)
                    .every(x => !/^(and|but)$/.test(x)));
              const prevHead = t !== 'finally' && !structural && !prevRanked &&
                (itemHeads.has(stem(toks[rankStart - 1] ?? '')) ||
                (/^(came|comes|was|were|is|are)$/.test(toks[rankStart - 1] ?? '') &&
                 itemHeads.has(stem(toks[rankStart - 2] ?? ''))));
              if (!prevHead) return ordinalAt(toks, j);
            }
          }
          return null;
        };
        const place = (item: string) => {
          const heads = [...stemsOf(item)];
          const head = heads[heads.length - 1] ?? '';
          // This line's own speaking order wins; an earlier
          // mention only places an item this line does not
          // name (a summary list), or "bread, rope and
          // lanterns were packed" would sort by where rope
          // and lanterns happened to appear lines earlier.
          const order = [l.i, ...prefixToks.map((_, ci) => ci).filter(ci => ci !== l.i)];
          for (const ci of order) {
            const ti = prefixToks[ci].findIndex(w => stem(w) === head);
            if (ti >= 0) {
              const rank = ci === l.i ? rankAt(prefixToks[ci], ti) : null;
              return { pos: ci === l.i ? ti : 10000 + ci * 10000 + ti, rank };
            }
          }
          return { pos: Number.MAX_SAFE_INTEGER, rank: null };
        };
        const placed = l.items.map((item, k) => ({ item, k, ...place(item) }));
        const ranked = placed.filter(p => p.rank !== null);
        const useRank = ranked.length >= 2 &&
          new Set(ranked.map(p => p.rank)).size === ranked.length;
        placed.sort((a, b) => useRank
          ? (a.rank ?? 50) - (b.rank ?? 50) || a.pos - b.pos || a.k - b.k
          : a.pos - b.pos || a.k - b.k);
        l.items = placed.map(p => p.item);
      }
      if (l.items.length < 2) l.grammar = 'subject';
    }
    if (l.grammar === 'map') {
      if (!grounded(l.subject, l.i)) l.grammar = 'subject';
      else {
        // A pin needs a place (blind probe left this open):
        // map subject "keeper" / "Mina" / "silence" drew a
        // route and a location pin on a person or an
        // abstraction. Person nouns and pronouns demote to a
        // subject scene, abstractions to concept; a proper
        // name the caption puts through a person verb ("Mina
        // walked…") is a person, while a spoken place name
        // ("Port Sable") keeps its pin.
        const headStems = phraseStems(l.subject);
        const head = headStems[headStems.length - 1] ?? '';
        const PERSON = new Set(('man woman girl boy child person farmer teacher mother father ' +
          'sister brother king queen worker driver porter keeper captain artist singer writer ' +
          'student doctor nurse priest monk nun shepherd fisherman baker tailor smith hunter ' +
          'trader merchant sailor soldier guard cook grandmother grandfather husband wife son ' +
          'daughter baby lady gentleman poet painter musician actor dancer leader chief elder ' +
          'widow orphan stranger friend neighbour neighbor guest visitor traveller traveler ' +
          'passenger customer owner maker builder fisher').split(' '));
        const ABSTRACT = new Set(('silence hope fear time memory love grief joy anger freedom ' +
          'truth death dream hunger poverty wealth power peace sorrow happiness courage ' +
          'patience kindness justice history future past childhood youth life').split(' '));
        const namePerson = /^[A-Z][a-z]+$/.test(l.subject.trim()) &&
          new RegExp(`\\b${l.subject.trim()}\\s+(walked|ran|said|smiled|laughed|cried|sang|` +
            'carried|worked|slept|woke|spoke|shouted|whispered|danced|played|prayed|cooked|' +
            'taught|remembered|hoped|waited|looked|watched)\\b').test(caption);
        // Morphology catches the unlisted ones (blind probe:
        // "beekeeper" and "loneliness" both kept their pins):
        // keeper/maker/smith/wife/man compounds and -ess/-maid
        // are people (fortress is not); -ness/-ity/-ance/-ence/
        // -ship/-hood/-ism are ideas (neighbourhood is a place).
        const rawHead = l.subject.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ')
          .split(/\s+/).filter(w => w && !/^(a|an|the)$/.test(w)).pop() ?? head;
        const personShape = /(keeper|maker|smith|wright|monger|wife|husband|maid|master|mistress)$/.test(rawHead) ||
          /(man|woman|boy|girl)$/.test(rawHead) && rawHead.length > 4 ||
          /ess$/.test(rawHead) && !/ness$/.test(rawHead) && rawHead !== 'fortress';
        const abstractShape = /(ness|ity|ance|ence|ship|ism)$/.test(rawHead) ||
          /hood$/.test(rawHead) && !/^(neighbourhood|neighborhood)$/.test(rawHead);
        if (PERSON.has(head) || personShape || namePerson ||
            /^(he|she|they|him|her|them)$/i.test(l.subject.trim()))
          l.grammar = 'subject';
        else if (ABSTRACT.has(head) || abstractShape) l.grammar = 'concept';
      }
    }
    if (l.grammar !== 'comparison') { l.left = null; l.right = null; l.leftValue = null; l.rightValue = null; }
    if (l.grammar !== 'data') l.value = null;
    if (l.grammar !== 'list') l.items = [];
    // Typography must belong to THIS scene (owner verdict
    // 2026-12-24: typography words random, lifted from
    // anywhere, not matching; illogical objects unrelated
    // to the audio). A hero whose content words relate to
    // nothing in the spoken script —
    // "Freedom" over the corporations line, "Celebration"
    // over interest rates — is a random word in huge type;
    // drop it and the subject/brain type takes over.
    // Interpretive type survives when it touches the line
    // ("Letting Go" over "let go", "Time Flies" over its
    // own words): prefix-stem match, so lett/let agree.
    // An adjective alone ("Beautiful" over the ferry) is
    // a modifier, not the named thing — drop that too;
    // "Frozen Harbour" keeps its noun.
    // The anchor is the SPOKEN script — this line and the
    // lines before it (pronoun continuity: "It sank" keeps
    // the Titanic named earlier) — plus grammar content
    // already grounded in it. The model's own subject /
    // visual / action cannot vouch for its hero/eyebrow:
    // mutually-invented fields ("festival market" subject,
    // "party balloons" visual, "Celebration" hero over the
    // corporations line) matched each other perfectly and
    // the audio not at all — exactly the illogical object
    // with random type she rejected.
    const relatedStems = new Set<string>(
      prefixStems[Math.min(l.i, prefixStems.length - 1)] ?? stemsOf(caption));
    [l.left ?? '', l.right ?? '', ...l.items]
      .forEach(t => stemsOf(t).forEach(w => relatedStems.add(w)));
    const touches = (t: string) => [...stemsOf(t)].some(w =>
      [...relatedStems].some(r => r === w ||
        (Math.min(r.length, w.length) >= 3 &&
          (r.startsWith(w) || w.startsWith(r)))));
    const HERO_ADJ = new Set(['beautiful', 'pretty', 'lovely', 'nice',
      'good', 'great', 'big', 'small', 'huge', 'tiny', 'quiet', 'loud',
      'happy', 'sad', 'lonely', 'angry', 'calm', 'wild', 'strange',
      'wonderful', 'amazing', 'incredible', 'important', 'special',
      'different', 'simple', 'easy', 'hard', 'dark', 'bright', 'deep',
      'high', 'low', 'long', 'short', 'young', 'old', 'new', 'free',
      'full', 'empty', 'real', 'true', 'sure', 'ready', 'alone']);
    if (l.hero) {
      const heroContent = l.hero.toLowerCase()
        .replace(/[^a-z ]/g, ' ').split(/\s+/)
        .filter(w => w && !HERO_STOP.has(w));
      if (heroContent.length &&
          (heroContent.every(w => HERO_ADJ.has(w)) || !touches(l.hero)))
        l.hero = '';
    }
    // Same for the eyebrow: "PARTY TIME" over interest
    // rates, "SOMEWHERE" over corporations, is the illogical
    // overlay she rejected. Reality markers and honest
    // story-position labels ("AT LAST", "THE TURN") stay;
    // an eyebrow touching the line/subject stays.
    // A reality marker prepended to a random eyebrow
    // ("REPORTED · SOMEWHERE") does not make the random
    // part belong; judge the part after the marker.
    const eyeTail = REALITY_EYEBROW.test(l.eyebrow) && l.eyebrow.includes('·')
      ? l.eyebrow.split('·').slice(1).join('·').trim() : l.eyebrow;
    if (eyeTail && !REALITY_EYEBROW.test(eyeTail)) {
      const POSITION = new Set(['last', 'first', 'then', 'now', 'finally',
        'turn', 'beginning', 'end', 'meanwhile', 'later', 'before',
        'after', 'chapter', 'part', 'stage', 'step', 'one', 'two',
        'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
        'second', 'third', 'fourth', 'fifth', 'next', 'closing',
        'opening', 'earlier', 'today', 'tonight', 'yesterday', 'dawn',
        'dusk', 'morning', 'evening', 'night', 'winter', 'summer',
        'spring', 'autumn', 'year', 'years', 'day', 'days']);
      const eyeWords = eyeTail.toLowerCase()
        .replace(/[^a-z ]/g, ' ').split(/\s+/)
        .filter(w => w.length >= 3 && !HERO_STOP.has(w));
      if (eyeWords.length && !eyeWords.every(w => POSITION.has(w)) &&
          !touches(eyeTail))
        l.eyebrow = REALITY_EYEBROW.test(l.eyebrow) && l.eyebrow.includes('·')
          ? l.eyebrow.split('·')[0].trim() : '';
    }
    // Same eyebrow as the previous scene reads as a stuck template;
    // drop it so the brain's section label takes over. An eyebrow
    // repeating the hero (or the whole caption) is the same
    // duplication in smaller type — drop that too.
    if (k > 0 && l.eyebrow && l.eyebrow === lines[k - 1].eyebrow &&
        !REALITY_EYEBROW.test(l.eyebrow)) l.eyebrow = '';
    if (l.eyebrow && (l.eyebrow.toLowerCase() === l.hero.toLowerCase() ||
        caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').trim() === l.eyebrow.toLowerCase()))
      l.eyebrow = '';
    // The illogical OBJECT itself (owner verdict: many objects
    // unrelated to the audio/script). Hero/eyebrow gates above
    // stop random type, but the bridge draws the model's
    // subject by name alone, so "festival market" over the
    // corporations line and "rocket" over interest rates still
    // reached the screen as market/rocket art. When subject,
    // visual AND action all touch nothing in the spoken
    // script, the object was invented whole — demote to
    // honest typography. A true symbol or synonym of a spoken
    // word survives: clock over time, mountain over Everest,
    // solar panel over clean energy, boat over ferry, chart
    // over rates. Continuity survives too, because the anchor
    // includes earlier lines ("It sank" keeps the Titanic).
    if (l.grammar === 'subject' && l.subject &&
        !touches(l.subject) && !touches(l.visual) && !touches(l.action)) {
      const subjHeads = [...stemsOf(l.subject)];
      const symbol = subjHeads.some(h =>
        (SYMBOL_OF[h] ?? []).some(w =>
          [...relatedStems].some(r => r === w ||
            (Math.min(r.length, w.length) >= 3 &&
              (r.startsWith(w) || w.startsWith(r))))));
      if (!symbol) {
        l.grammar = 'typography';
        l.subject = '';
        l.visual = '';
        l.action = '';
        l.sfx = null;
      }
    }
  });
  // Empty subject/visual cannot be drawn: honest typography
  // instead of a subject scene with nothing in it. A missing hero
  // falls back to the named subject (few words), never generic.
  // Generic "sound effect" is not a named event. Three identical
  // non-cut transitions / three moving cameras in a row read as
  // the same clip repeated — break the run, keep the first two.
  // Subjects already caught repeating stale (see below): the
  // lazy model returns to the same stuck subject after the
  // repaired line, so one repair must not re-arm the repeat.
  const staleSubjects = new Set<string>();
  const staleHeroes = new Set<string>();
  const usedSubjects = new Set<string>();
  const usedVisuals = new Set<string>();
  const usedHeroes = new Set<string>();
  const CONCRETE_THINGS = new Set(('boat ferry ship river lake sea ocean coast beach harbour harbor lighthouse bridge village town city market school hospital home house tree forest field farm garden road station train bus bicycle car mountain hill island pond well oven kitchen shop stall basket children farmers people women men girl boy dog cat bird horse elephant fish whale candle lamp book letter money coin rice bread rain cloud sun moon star snow ice fire smoke factory solar panel turbine battery phone computer robot clock bell key door window chair table pot jar bag box kite balloon plane rocket camera guitar piano drum').split(' '));
  // Hero stems are stemmed ("Children" -> child, "Women" ->
  // woman) while the concrete list carries the plural forms
  // captions speak; judge a hero against both.
  const CONCRETE_STEMS = new Set([...CONCRETE_THINGS].map(stem));
  // Frozen typography runs, marked before any repair mutates
  // grammar: three or more typography scenes in a row is the
  // lazy model sticking on type (see the stale-typography
  // repair below, which only caught a repeated UNSPOKEN
  // hero). A run is judged as a run, like frozen emotion.
  // Typography and concept are one type-grammar family
  // (probe after live 6cee87b): a lazy model sticking on
  // 'concept' — or alternating typography/concept so no
  // typography run ever forms — over joined lines rendered
  // the same one-word-of-type scene the frozen-typography
  // repair exists for, layers zeroed either way. The run
  // is judged across the family; a concept hero the
  // objects cannot say ("Freedom") still keeps its scene
  // in the repair below.
  const typeGrammar = (g: ModelGrammar) =>
    g === 'typography' || g === 'concept';
  const frozenTypo = new Set<number>();
  for (let k = 0; k < lines.length;) {
    let end = k + 1;
    while (end < lines.length && typeGrammar(lines[end].grammar)
      && lines[end].i === lines[end - 1].i + 1) end++;
    // The first scene of the run keeps its type (a hook
    // title card is a choice; frozen accent/background
    // repairs likewise keep the first). The rest of the
    // run is the freeze.
    if (typeGrammar(lines[k].grammar) && end - k >= 3)
      for (let j = k + 1; j < end; j++) frozenTypo.add(j);
    k = end;
  }
  lines.forEach((l, k) => {
    if (!l.subject && !l.visual && l.grammar === 'subject') l.grammar = 'typography';
    // Stale grammar content (owner verdict live 9638a16:
    // one thing repeating): a lazy model can rotate grammar
    // labels while keeping the same comparison sides / list
    // items / map subject ("boat vs river", items boat+river)
    // over lines naming farmers, children and trains — and
    // non-subject grammar zeroes layers, so those named
    // things never compose. Grammar whose content this
    // caption does not speak at all, over a line naming
    // concrete things, hands the scene to those things.
    // Spoken sides/items, a spoken data figure, and
    // interpretive sides sized by spoken measures stay.
    if (l.grammar !== 'subject' && l.grammar !== 'typography') {
      const capWords = (captions[l.i] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      const capStems = new Set(capWords.map(stem));
      const named = capWords.filter(w =>
        CONCRETE_THINGS.has(w) || CONCRETE_THINGS.has(stem(w)));
      const content = [l.left, l.right, ...l.items,
        l.grammar === 'map' ? l.subject : null]
        .filter(Boolean).join(' ');
      const contentSpoken = [...stemsOf(content)].some(h => capStems.has(h));
      const figureSpoken = [l.value, l.leftValue, l.rightValue]
        .filter(Boolean).some(v => figureValues(v as string)
          .some(n => figureValues(captions[l.i] ?? '').includes(n)));
      // One named thing is enough to reclaim the scene
      // (blind probe): the frozen rice/lentils/oil list
      // returned over "the school taught reading, writing
      // and arithmetic" because only "school" is a concrete
      // thing there — wholly unspoken items over a line
      // naming anything real are the repeat, not a summary.
      if (!contentSpoken && !figureSpoken && named.length >= 1 &&
          // Concept carries no structured content to be
          // stale: a lone concept line naming one thing
          // ("what does freedom mean to a caged bird?") is
          // a choice, not a frozen list/comparison/map.
          l.grammar !== 'concept' &&
          !/^(it|he|she|they|this|that)\b/.test(capWords[0] ?? '')) {
        l.grammar = 'subject';
        l.subject = named[0];
        l.visual = named.join(' ');
        l.cueWord = named[0];
        l.left = null; l.right = null; l.items = []; l.value = null;
        if (l.hero && ![...stemsOf(l.hero)].some(h => capStems.has(h)))
          l.hero = '';
      }
    }
    // Stale typography (owner verdict live 9638a16: one
    // thing repeating, no composition): a lazy model can
    // also stick on grammar 'typography' with the same hero
    // ("The Boat") over every later line, and non-subject
    // grammar zeroes the layers below, so the named things
    // never compose. A repeated hero this caption does not
    // speak, over a line naming concrete things, hands the
    // scene to those things; layer seeding then composes
    // them. A hero the line speaks, a number hero, and a
    // pronoun-continuity line keep their type.
    if (typeGrammar(l.grammar) && !/\d/.test(l.hero) &&
        (frozenTypo.has(k) ||
         (k > 0 && l.hero &&
          (l.hero.toLowerCase() === lines[k - 1].hero.toLowerCase() ||
           staleHeroes.has(l.hero.toLowerCase()) ||
           usedHeroes.has(l.hero.toLowerCase()) ||
           [...stemsOf(l.hero)].some(h => CONCRETE_THINGS.has(h)))))) {
      const capWords = (captions[l.i] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      const capStems = new Set(capWords.map(stem));
      const heroSpoken = [...stemsOf(l.hero)].some(h => capStems.has(h));
      const named = capWords.filter(w => CONCRETE_THINGS.has(w) || CONCRETE_THINGS.has(stem(w)));
      const pronounLine = /^(it|he|she|they|this|that)\b/.test(capWords[0] ?? '');
      if (l.hero && !heroSpoken && named.length >= 2 && !pronounLine) {
        staleHeroes.add(l.hero.toLowerCase());
        l.grammar = 'subject';
        l.subject = named[0];
        l.visual = named.join(' ');
        l.cueWord = named[0];
        l.hero = '';
        l.eyebrow = '';
      } else if (frozenTypo.has(k) && named.length >= 2 && !pronounLine &&
          !/\?/.test(captions[l.i] ?? '') &&
          // Frozen typography with a GROUNDED hero (probe:
          // Boat / Children / Train / Women over joined
          // lines) escaped the stale repair above because
          // each hero was spoken — yet typography grammar
          // zeroes the layers, so four joined lines still
          // rendered as one word of type each: the one
          // object + typography video she rejected. In a
          // frozen run, a hero that merely names a concrete
          // object the line joins with others hands the
          // scene to those objects; seeding below composes
          // them word by word. A number, question or
          // concept hero ("Forty Taka", "Clean?",
          // "Greenwashing") is type the objects cannot say
          // and keeps its scene, as does a lone typography
          // line outside a run.
          (!l.hero || [...stemsOf(l.hero)].every(h =>
            CONCRETE_THINGS.has(h) || CONCRETE_STEMS.has(h)))) {
        l.grammar = 'subject';
        l.subject = named[0];
        l.visual = named.join(' ');
        l.cueWord = named[0];
        l.hero = '';
      }
    }
    // Joined line under type/concept grammar (owner verdict
    // live 9638a16: one object + typography, no composition):
    // the prompt and the training data both teach layers
    // alongside every grammar, but the layer gate below
    // zeroes layers for non-subject grammar — so a single
    // typography/concept line joining named things ("the
    // children carried baskets of mangoes to the market",
    // hero "Children", four planned layers) rendered as one
    // word of type, the model's own composition discarded.
    // Data/list/comparison/map keep their grammar: their
    // graphic itself carries the value/items/sides/place.
    // Typography and concept carry no structured content,
    // so when the model itself planned 2+ layers this line
    // names, the scene hands to those objects; a number,
    // question or concept hero the layers do not name
    // ("Forty Taka", "Freedom") stays as needed type over
    // them, and a hero merely naming a layer drops below.
    if ((l.grammar === 'typography' || l.grammar === 'concept') &&
        l.layers.length >= 2) {
      const capStems = (captions[l.i] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
        .map(stem);
      const groundedLayers = l.layers.filter(layer =>
        [...stemsOf(layer.object)].some(h => capStems.some(c =>
          c === h || (Math.min(c.length, h.length) >= 3 &&
            (c.startsWith(h) || h.startsWith(c))))));
      if (groundedLayers.length >= 2) {
        l.grammar = 'subject';
        l.subject = groundedLayers[0].object;
        l.visual = groundedLayers.map(x => x.object).join(' ');
        l.cueWord = groundedLayers[0].cueWord;
      }
    }
    // Layer grounding (owner verdict: many separate object
    // layers, word-level relation, typography only needed):
    // a layer object must be a thing this line actually names
    // (an invented object is the illogical-object failure with
    // model authority), its cue must be a spoken word in this
    // line, and a negated thing ("no bridge") is not drawn as
    // a present layer. Survivors sort into spoken order so the
    // scene builds word by word. Grammar scenes compose
    // themselves; layers belong to subject scenes.
    if (l.grammar !== 'subject') l.layers = [];
    else {
      const capWords = (captions[l.i] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      // Irregular plurals are the same object (owner verdict
      // probe): layer "leaf" over "the leaves fell", "woman"
      // over "the women carried water" and "goose" over "the
      // geese crossed" were all dropped as invented because
      // grounding compared the object's stem (leaf/woman/
      // goose) against the caption's raw word (leaves/women/
      // geese), which share no prefix. Compare stems on both
      // sides, as subject grounding already does.
      const capStems = capWords.map(stem);
      const sameThing = (a: string, b: string) => a === b ||
        (Math.min(a.length, b.length) >= 3 &&
          (a.startsWith(b) || b.startsWith(a)));
      const seen = new Set<string>();
        const negatedAt = (ci: number) => {
          const before = capWords.slice(Math.max(0, ci - 6), ci);
          // "not only the boat but the train" asserts the
          // boat; only a bare negation removes it. Idioms
          // assert too: "no doubt the bell rang" demoted the
          // bell to typography and muted it, though the
          // negator belongs to doubt, not the bell.
          if (before.some((w, wi) => /^(no|not|never|without)$/.test(w) &&
              wi >= before.length - 3 &&
              !(w === 'not' && before[wi + 1] === 'only') &&
              !((w === 'no' || w === 'without') &&
                /^(doubt|wonder|question|sooner)$/.test(before[wi + 1] ?? '')) &&
              !(w === 'without' && before[wi + 1] === 'a' &&
                before[wi + 2] === 'doubt') &&
              !(w === 'never' && before[wi + 1] === 'mind'))) return true;
          // "without a single drop of electricity" — the
          // absence reaches further through its "of".
          const wo = before.lastIndexOf('without');
          return wo >= 0 && before.slice(wo + 1).includes('of');
        };
        // A metaphor's literal word is not a present
        // object ("a river of money", "money flowed like
        // a river", "her anger was a storm"): pictured
        // as the idea, not drawn as water/weather beside
        // the real things. Concrete "of" phrases stay
        // ("river of water", "bridge of stone").
        const ABSTRACT_OF = /^(money|anger|grief|sorrow|joy|hope|fear|love|hate|time|words|data|information|protest|faces|debt|work|tears|emails|messages|memories|dreams|pain|silence|noise|change|power)$/;
        const metaphorAt = (ci: number) => {
          const before = capWords.slice(Math.max(0, ci - 5), ci);
          const after = capWords.slice(ci + 1, ci + 4);
          if (before.some((w, wi) => w === 'like' &&
              before.slice(wi + 1).every(x => /^(a|an|the)$/.test(x)))) return true;
          if (after[0] === 'of' && ABSTRACT_OF.test(after[1] ?? '')) return true;
          // "<abstract> was/is/became a <thing>"
          return before.length >= 3 &&
            ABSTRACT_OF.test(before[before.length - 3]) &&
            /^(was|is|became|becomes|seemed)$/.test(before[before.length - 2]) &&
            /^(a|an|the)$/.test(before[before.length - 1]);
        };
        // A thing only awaited in a present scene ("the
        // village waited for the train that would come
        // tomorrow") is not standing in that scene yet —
        // composing it as a present layer beside the
        // village claims it arrived. A whole future-event
        // line ("tomorrow the ferry will cross") keeps
        // its layers: that event is the scene, and the
        // reality eyebrow carries its marker. An awaited
        // thing that then arrives in the line is present.
        const awaitedAt = (ci: number) => {
          const before = capWords.slice(Math.max(0, ci - 7), ci);
          const after = capWords.slice(ci + 1, ci + 8);
          if (after.some(w => /^(arrived|came|opened|reached|appeared|returned)$/.test(w)))
            return false;
          // "waited for finally arrived at the station" —
          // the arrival verb can govern the place before it.
          if (before.slice(-4).some(w =>
              /^(arrived|came|opened|reached|appeared|returned)$/.test(w)))
            return false;
          // The awaited thing is what follows "for"; a
          // place named after a locative ("wished for a
          // house beside the river") is present scenery,
          // not part of the wish.
          if (before.some((w, wi) => {
              if (!/^(waited|waiting|wait|waits|hoped|hoping|hope|wished|wishing|wish|expected|expecting|longed|searched|searching|looked|looking)$/.test(w))
                return false;
              const forAt = before.indexOf('for', wi + 1);
              if (forAt < 0) return false;
              return !before.slice(forAt + 1).some(x =>
                /^(beside|near|by|along|past|over|under|at|in|on|across|behind|beyond)$/.test(x));
            })) return true;
          if (before[before.length - 1] === 'until' ||
              (before[before.length - 2] === 'until' &&
               /^(a|an|the)$/.test(before[before.length - 1]))) return true;
          // "the train that would/will come tomorrow",
          // "the train is yet to come"
          if (/^(that|which)$/.test(after[0] ?? '') &&
              /^(would|will|shall|might|could)$/.test(after[1] ?? '') &&
              /^(come|arrive|reach|open|return|appear|be)$/.test(after[2] ?? '')) return true;
          return after.some((w, wi) => w === 'yet' && after[wi + 1] === 'to');
        };
        // A thing the line says is gone from a present
        // scene ("the bridge that once stood here is gone,
        // the river flows alone", "the old mill burned
        // down years ago, only the river remains") is not
        // standing beside the things that remain. The
        // destruction event itself stays pictured ("the
        // bridge burned down last night" is that scene);
        // only gone-with-ago/remains is absent now.
        const goneAt = (ci: number) => {
          const after = capWords.slice(ci + 1, ci + 9);
          if (after.some((w, wi) =>
              /^(is|was|are|were)$/.test(w) && after[wi + 1] === 'gone'))
            return true;
          if (after.some((w, wi) => w === 'no' && after[wi + 1] === 'longer' &&
              /^(stands|stood|exists|existed|remains|remained)$/.test(after[wi + 2] ?? '')))
            return true;
          const destroyed = after.some((w, wi) =>
            (w === 'burned' || w === 'burnt') && after[wi + 1] === 'down' ||
            /^(destroyed|demolished|collapsed)$/.test(w));
          return destroyed &&
            after.some(w => /^(ago|remains|remain|remained|only)$/.test(w));
        };
        // A conditional creation ("if the bridge were
        // built, the village would reach the market") is
        // not standing in the present scene beside the
        // village and market that do exist. A conditional
        // future event ("if the rain comes tomorrow...")
        // keeps its layers like a future-event line.
        const conditionalAt = (ci: number) => {
          const before = capWords.slice(Math.max(0, ci - 3), ci);
          const after = capWords.slice(ci + 1, ci + 4);
          return before.includes('if') &&
            after.some(w => /^(were|existed|exist)$/.test(w));
        };
        const unrealAt = (ci: number) =>
          negatedAt(ci) || metaphorAt(ci) || awaitedAt(ci) ||
          goneAt(ci) || conditionalAt(ci);
      l.layers = l.layers
        .map(layer => {
          const heads = [...stemsOf(layer.object)];
          const headAt = capStems.flatMap((c, ci) =>
            heads.some(h => sameThing(c, h)) ? [ci] : []);
          // A thing first absent then present ("no bridge
          // stood there then, but the bridge opened") is a
          // present layer landing on its present mention —
          // the early negation must not erase the arrival.
          const presentAt = headAt.find(ci => !unrealAt(ci));
          // The model often writes the cue as a phrase ("the
          // boat", "past the lighthouse"); matching the whole
          // phrase against single caption words dropped those
          // layers and collapsed the scene to one object.
          // Resolve to the spoken word inside the phrase: the
          // object word when the phrase names it, else the
          // phrase's last spoken word. No usable cue at all
          // falls back to the object's own present mention.
          const cueWords = layer.cueWord.toLowerCase()
            .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
          const cueHead = cueWords.find(w =>
            heads.some(h => sameThing(stem(w), h)));
          let cueAt = -1;
          if (cueHead && presentAt !== undefined) cueAt = presentAt;
          else if (cueHead) cueAt = capWords.indexOf(cueHead);
          else {
            const spoken = cueWords.filter(w => capWords.includes(w));
            if (spoken.length) cueAt = capWords.indexOf(spoken[spoken.length - 1]);
            else if (presentAt !== undefined) cueAt = presentAt;
          }
          // A stopword cue ("the" on every layer, the lazy
          // model's default) lands the object at the scene's
          // first word, before it is named; the object's own
          // present mention is its spoken landing word.
          if (cueAt >= 0 && presentAt !== undefined && cueAt !== presentAt &&
              /^(the|a|an|and|or|of|to|in|on|at|with|for|by|is|was|it|then|but|so|as)$/
                .test(capWords[cueAt] ?? ''))
            cueAt = presentAt;
          if (cueAt >= 0) layer.cueWord = capWords[cueAt];
          return { layer, cueAt, heads, presentAt,
            negated: headAt.length > 0 && presentAt === undefined };
        })
        // `negated` here means every mention is unreal in
        // this scene: absent, metaphor-literal, or only
        // awaited — none is drawn as a present layer.
        .filter(({ layer, cueAt, heads, negated }) => {
          if (cueAt < 0 || GENERIC_HERO.test(layer.object)) return false;
          // "leaf" and "leaves" are one layer, not two.
          const key = [...heads].sort().join(' ');
          if (seen.has(key)) return false;
          const named = heads.some(h => capStems.some(c => sameThing(c, h)));
          // A symbol layer stands for a spoken word the same
          // way a symbol subject does: solar panel over "clean
          // energy from the sun" is composed, not invented.
          const symbol = heads.some(h =>
            (SYMBOL_OF[h] ?? []).some(w => capStems.some(c =>
              sameThing(c, stem(w)))));
          if (!named && !symbol) return false;
          if (negated) return false;
          seen.add(key);
          return true;
        })
        .sort((a, b) => a.cueAt - b.cueAt)
        .slice(0, 5)
        // Layers sharing one cue word all land in the same
        // instant — the whole composition dumps at once
        // instead of building word by word (owner verdict:
        // layers enter on their spoken word, never all at
        // time zero). A layer whose own present mention
        // sits elsewhere re-cues to that mention; a symbol
        // layer with no mention of its own keeps the shared
        // spoken word it stands for.
        .map((entry, _i, all) => {
          // Tag before any re-cue mutates cueAt, or the last
          // layer of a shared cue would see itself alone.
          const e = entry as typeof entry & { sharedCue?: boolean };
          e.sharedCue = all.some(x => x !== entry && x.cueAt === entry.cueAt);
          return e;
        })
        .map(entry => {
          if (entry.sharedCue && entry.presentAt !== undefined &&
              entry.presentAt !== entry.cueAt) {
            entry.cueAt = entry.presentAt;
            entry.layer.cueWord = capWords[entry.presentAt];
          }
          return entry;
        })
        .sort((a, b) => a.cueAt - b.cueAt)
        .map(({ layer }) => layer);
      // Lazy-model layer seeding (owner verdict live
      // 9638a16: one illustration, no composition): the
      // small model often returns layers: [] even when the
      // line joins named things ("the boat crossed the
      // river past the lighthouse"), so the plan carried a
      // single subject and the scene collapsed to one
      // object. When the model gave fewer than two layers,
      // seed them from the concrete things the caption
      // itself names, in spoken order, present mentions
      // only — negated/metaphor/awaited/gone/conditional
      // things stay out through unrealAt, and abstract
      // words are never seeded. Model layers already given
      // are kept; seeding only fills the composition the
      // line already describes.
      if (l.layers.length < 2) {
        const have = new Set(l.layers.flatMap(x => [...stemsOf(x.object)]));
        const seeded: ModelPlanLayer[] = [];
        capWords.forEach((w, ci) => {
          const s = stem(w);
          if (!CONCRETE_THINGS.has(w) && !CONCRETE_THINGS.has(s)) return;
          if (have.has(s) || unrealAt(ci)) return;
          have.add(s);
          seeded.push({ object: w, cueWord: w, action: '' });
        });
        // Only a joined line composes: a lone named thing
        // stays the single subject it is.
        if (l.layers.length + seeded.length >= 2) {
          const at = (x: ModelPlanLayer) => capWords.indexOf(x.cueWord);
          l.layers = [...l.layers, ...seeded]
            .sort((a, b) => at(a) - at(b)).slice(0, 5);
        }
      }
      // Subject-level absence (owner verdict probe): the
      // layer gate dropped the absent thing, but when the
      // model also named it the SUBJECT ("bridge" over "if
      // the bridge were built...", "train" over the awaited
      // train, "river" over "a river of money") the bridge
      // still drew it as the main object and the hero
      // fallback stamped its name. A subject whose every
      // mention is unreal in this scene hands the scene to
      // the first present layer; with no present layer it
      // is honest typography. A subject mentioned present
      // anywhere ("no bridge then, but the bridge opened"),
      // a future-event or dream subject, and a symbol
      // subject the line never names all stay.
      const subjHeads = [...stemsOf(l.subject)];
      const subjAt = capStems.flatMap((c, ci) =>
        subjHeads.some(h => sameThing(c, h)) ? [ci] : []);
      if (subjAt.length && subjAt.every(ci => unrealAt(ci))) {
        if (l.hero && !/^(no|not|never|without)\b/i.test(l.hero) &&
            [...stemsOf(l.hero)].every(h => subjHeads.includes(h)))
          l.hero = '';
        if (l.layers.length) {
          l.subject = l.layers[0].object;
          l.visual = l.layers.map(x => x.object).join(' ');
          l.cueWord = l.layers[0].cueWord;
        } else {
          l.grammar = 'typography';
          l.subject = '';
          l.visual = '';
          l.sfx = null;
        }
      }
      // Stale repeat (owner verdict live 9638a16: ONE
      // illustration repeating every scene): a lazy small
      // model returns the same subject line after line, and
      // prefix grounding kept it because the thing was named
      // EARLIER — "boat" over the lighthouse, market and
      // train lines drew the boat six times. A subject
      // repeated from the previous scene, not mentioned in
      // this caption at all, while the caption names new
      // things, is not continuity — it is the model stuck.
      // Pronoun-led lines ("It sank") and captions that
      // mention the subject again keep it; a present layer
      // takes the scene, else the caption's first new named
      // thing does, else honest typography.
      const prev = k > 0 ? lines[k - 1] : null;
      // Alternating return is the same stuck model with a
      // step between (boat, market, boat, market over lines
      // naming other things), and a synonym swap (boat,
      // ferry, ship) never repeats the previous subject at
      // all. What condemns the subject is not adjacency: it
      // was already used, this caption never mentions it,
      // and the caption names concrete things of its own.
      const namedHere = capWords.filter(w =>
        (CONCRETE_THINGS.has(w) || CONCRETE_THINGS.has(stem(w))) &&
        !subjHeads.includes(stem(w)));
      const symbolSubject = subjHeads.some(h =>
        (SYMBOL_OF[h] ?? []).some(w => capStems.some(c =>
          sameThing(c, stem(w)))));
      if (l.grammar === 'subject' && l.subject &&
          ((prev && prev.i === l.i - 1 && prev.subject &&
            [...stemsOf(prev.subject)].join(' ') === subjHeads.join(' ')) ||
           staleSubjects.has(subjHeads.join(' ')) ||
           (usedSubjects.has(subjHeads.join(' ')) && namedHere.length >= 2) ||
           (namedHere.length >= 2 &&
            subjHeads.some(h => CONCRETE_THINGS.has(h)))) &&
          subjAt.length === 0 && !symbolSubject &&
          !/^(it|he|she|they|this|that)\b/.test(capWords[0] ?? '')) {
        const beforeStems = prefixStems[l.i - 1] ?? new Set<string>();
        const newWords = capWords.filter((w, wi) =>
          w.length >= 3 && !beforeStems.has(capStems[wi]));
        if (newWords.length >= 2) {
          staleSubjects.add(subjHeads.join(' '));
          if (l.hero && [...stemsOf(l.hero)].every(h => subjHeads.includes(h)))
            l.hero = '';
          const presentLayer = l.layers.find(x =>
            ![...stemsOf(x.object)].every(h => subjHeads.includes(h)));
          const ABSTRACT = /^(hope|fear|love|anger|grief|sorrow|joy|time|silence|memory|memories|dream|dreams|idea|future|past|change|power|truth|life|death|word|words|sound|light|darkness|morning|evening|night|winter|summer|dawn|dusk)$/;
          const candidate = newWords.find(w =>
            !/(ed|ing|ly)$/.test(w) && !ABSTRACT.test(w) &&
            !/^(the|and|but|with|from|into|over|under|past|through|toward|towards|above|below|beside|across|along|before|after|then|when|while|every|each|one|two|three|first|second|last|new|old|wet|dry|big|small|long|high|deep|dark|bright|quiet|loud|warm|cold|full|empty|single|whole|other|same|more|most|many|much|very|just|only|still|again|away|back|down|out|off)$/.test(w));
          if (presentLayer) {
            l.subject = presentLayer.object;
            l.visual = l.layers.map(x => x.object).join(' ');
            l.cueWord = presentLayer.cueWord;
          } else if (candidate) {
            l.subject = candidate;
            l.visual = candidate;
            l.action = '';
            l.cueWord = candidate;
            if (l.sfx && subjHeads.some(h => stemsOf(l.sfx!).has(h))) l.sfx = null;
          } else {
            l.grammar = 'typography';
            l.subject = '';
            l.visual = '';
            l.action = '';
            l.sfx = null;
          }
        }
      }
    }
    // Stale type/visual (owner verdict live 9638a16: one
    // illustration repeating, no composition): the subject
    // can be repaired while the model's hero ("The Boat")
    // and visual ("boat on river") repeat over every later
    // line — and visual is what beyond-library illustration
    // draws and caches, so the same picture returns even
    // with correct subjects and layers. A hero this caption
    // does not speak, repeated from an earlier line, drops;
    // a visual whose things this caption does not name,
    // while the scene's own subject/layers are named here,
    // is replaced by those named things. Spoken hero and
    // grounded visual stay.
    {
      const capWords = (captions[l.i] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      const capStems = new Set(capWords.map(stem));
      // An absence title ("No boat" over "a boatless
      // harbour") is grounded by the negation itself: the
      // head stem never appears bare in the caption, so
      // the unspoken-hero clear must not drop it — the
      // fallback below then re-stamped the absent thing.
      if (k > 0 && l.hero && !/\d/.test(l.hero) &&
          !/^(no|not|never|without)\b/i.test(l.hero) &&
          (l.hero.toLowerCase() === lines[k - 1].hero.toLowerCase() ||
           staleHeroes.has(l.hero.toLowerCase()) ||
           usedHeroes.has(l.hero.toLowerCase()) ||
           [...stemsOf(l.hero)].some(h => CONCRETE_THINGS.has(h))) &&
          ![...stemsOf(l.hero)].some(h => capStems.has(h))) {
        staleHeroes.add(l.hero.toLowerCase());
        l.hero = '';
      }
      const visualKey = l.visual.toLowerCase().replace(/\s+/g, ' ').trim();
      const visualHeads = [...stemsOf(l.visual)];
      const visualGrounded = visualHeads.some(h => capStems.has(h));
      const ownThings = l.layers.length
        ? l.layers.map(x => x.object).join(' ')
        : l.subject;
      if (l.visual && ownThings && !visualGrounded &&
          (usedVisuals.has(visualKey) || k > 0) &&
          [...stemsOf(ownThings)].some(h => capStems.has(h))) {
        l.visual = ownThings;
        if (l.action && ![...stemsOf(l.action)].some(h => capStems.has(h)) &&
            ![...stemsOf(ownThings)].some(h => stemsOf(l.action).has(h)))
          l.action = '';
      }
      if (l.hero) usedHeroes.add(l.hero.toLowerCase());
      if (l.subject) usedSubjects.add([...stemsOf(l.subject)].join(' '));
      if (l.visual) usedVisuals.add(l.visual.toLowerCase().replace(/\s+/g, ' ').trim());
    }
    // Typography only when needed, model-supplied too: a
    // hero that merely names an object already composed as
    // a layer ("Boat" over boat+river+lighthouse) is the
    // unnecessary type she called out — the objects say it.
    // A hero carrying a number, a negation or a concept the
    // layers do not name ("Clean Energy", "No Bridge")
    // still earns its place.
    if (l.layers.length >= 2 && l.hero &&
        !/\d/.test(l.hero) && !/^(no|not|never|without)\b/i.test(l.hero)) {
      const layerHeads = new Set(l.layers.flatMap(x => [...stemsOf(x.object)]));
      const heroHeads = [...stemsOf(l.hero)];
      if (heroHeads.length && heroHeads.every(h => layerHeads.has(h))) l.hero = '';
    }
    // Typography only when needed: a composed multi-object
    // scene whose model left hero empty stays empty — the
    // fallback must not stamp the subject name over objects
    // that already say it.
    if (!l.hero && l.layers.length < 2 && l.subject && !GENERIC_HERO.test(l.subject)) {
      const subjHero = l.subject.split(' ').slice(0, 3).join(' ');
      // The fallback must obey the same whole-caption rule the
      // model's own hero just failed (subject can be the line).
      const capWords = (captions[l.i] ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      const subjWords = subjHero.toLowerCase().split(/\s+/).filter(Boolean);
      const subjNums = figureValues(subjHero)
        .filter(n => !(n === 1 && /^(a|an|one)$/.test(subjWords[0] ?? '')));
      const capNums = figureValues(captions[l.i] ?? '');
      // Word-numbers too: subject "forty seedlings" over a line
      // that said ninety would put the invented figure on screen
      // through the fallback the model's own hero just failed.
      // The same figure in the other form ("forty taka" over
      // "40 taka") is spoken, not invented.
      const subjWordNumInvented = subjWords.some(w => (w in WORD_NUM || w in MULTIPLIER) &&
        !['a', 'an', 'one'].includes(w) && !capWords.includes(w) &&
        !subjNums.every(n => capNums.includes(n)));
      // Same anchor as the hero gate above: an invented
      // subject ("festival market" over corporations) must
      // not walk back in as fallback type. A subject named
      // in this or an earlier line (pronoun continuity)
      // still names the scene; a symbolic subject (clock
      // over "time flies") leaves type to the brain.
      const anchor = prefixStems[Math.min(l.i, prefixStems.length - 1)] ?? new Set<string>();
      const subjAnchored = [...stemsOf(subjHero)].some(w =>
        [...anchor].some(r => r === w ||
          (Math.min(r.length, w.length) >= 3 &&
            (r.startsWith(w) || w.startsWith(r)))));
      // A subject named only inside a -less compound
      // ("boatless harbour") is absent: the fallback
      // titles the absence, never the thing itself.
      const lessAbsent = subjWords.some(w =>
        capWords.includes(`${w}less`) && !capWords.includes(w));
      if (subjAnchored &&
          !(subjWords.length >= 2 && subjWords.length >= capWords.length - 1 &&
            subjWords.every(w => capWords.includes(w))) &&
          !subjNums.some(n => !capNums.includes(n)) && !subjWordNumInvented)
        l.hero = lessAbsent ? `No ${subjHero}` : subjHero;
    }
    if (l.sfx && /^(sound effect|sfx|audio|music|background music)$/i.test(l.sfx)) l.sfx = null;
    // Rest budget: two moving cameras in a row is already a lot;
    // a third consecutive move — same axis or alternating
    // push/pull/pan — is the forced animation the owner rejected
    // (2026-12-24: "forcibly animated... too much zoom"). The
    // third scene rests static; variety comes from composition.
    if (k >= 2 && l.camera !== 'static' &&
        lines[k - 1].camera !== 'static' && lines[k - 2].camera !== 'static')
      l.camera = 'static';
  });
  restModelTransitions(lines, captions);
  // All-static camera stays static: stillness the model chose is
  // a decision, and inventing alternating push/pull every third
  // line is exactly the forced animation the owner rejected
  // (2026-12-24). Variety comes from subject/composition change,
  // not from moving a camera the line did not earn.
  // Frozen emotion: a lazy model that repeats one emotion
  // (calm on every line) was never checked against the
  // caption, and the bridge lets model emotion drive BGM
  // sections, motion pace and accent — one calm/slow bed
  // under a disaster, a funeral and a celebration alike
  // (owner verdict: BGM does not match the scene). Only a
  // frozen run is repaired, and only where the caption
  // itself carries strong contrary evidence; a genuinely
  // calm script and a model that varies its emotion are
  // both left exactly as directed.
  for (let k = 0; k < lines.length;) {
    let end = k + 1;
    while (end < lines.length && lines[end].emotion === lines[k].emotion
      && lines[end].i === lines[end - 1].i + 1) end++;
    if (end - k >= 3) {
      for (let j = k; j < end; j++) {
        const cap = captions[lines[j].i] ?? '';
        const hit = EMOTION_EVIDENCE.find(([e, re]) =>
          e !== lines[j].emotion && re.test(cap));
        if (hit) lines[j].emotion = hit[0];
      }
    }
    k = end;
  }
  restAlternatingEmotion(lines, captions);
  restAlternatingTemplate(lines, captions);
  restFrozenAction(lines, captions);
  restFrozenGrammar(lines, captions);
  return { topic: str(r.topic, 120), arc: str(r.arc, 240), bgmMood: str(r.bgmMood, 80), lines, model };
}

/** Continuity repair across chunk boundaries. validateModelPlan
 * sees one chunk at a time, so a repeated eyebrow/bg or a
 * transition/camera run that straddles two chunks survived —
 * the exact same-clip feel at every 10-line seam of a long
 * video. Applied to the merged plan; first of a run is kept. */
export function repairModelContinuity(lines: ModelPlanLine[], captions: string[] = []): ModelPlanLine[] {
  const out = [...lines].sort((a, b) => a.i - b.i);
  // A plan cached before the dissolve/blur ban must not smuggle
  // them back in on reload.
  out.forEach(l => { l.transition = normalizeModelTransition(l.transition); });
  out.forEach((l, k) => {
    if (k === 0 || l.i !== out[k - 1].i + 1) return; // gap = brain lines between, no seam
    if (l.eyebrow && l.eyebrow === out[k - 1].eyebrow &&
        !REALITY_EYEBROW.test(l.eyebrow)) l.eyebrow = '';
    if (l.bg && l.bg === out[k - 1].bg) l.bg = null;
    // Frozen accent across the seam too: validate drops
    // near-twin accents inside a chunk, but a chunk opening
    // on the previous chunk's accent colour repeats the
    // type/graphic colour over the seam scene.
    if (l.accent && out[k - 1].accent) {
      const rgb = (h: string) => [1, 3, 5].map(x => parseInt(h.slice(x, x + 2), 16));
      const a = rgb(l.accent), b = rgb(out[k - 1].accent!);
      if (a.every(Number.isFinite) && b.every(Number.isFinite) &&
          Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 24)
        l.accent = null;
    }
    // Stale subject repeat across the seam (owner verdict
    // live 9638a16: one illustration repeating): validate
    // repairs repeats inside a chunk, but the first line of
    // a chunk repeating the previous chunk's subject over a
    // caption that never mentions it survived the merge.
    const cap = (captions[l.i] ?? '').toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
    const fold = (w: string) => w.replace(/ies$/, 'y').replace(/(ses|xes|zes|ches|shes)$/, 's').replace(/s$/, '');
    const subjWords = l.subject.toLowerCase().split(/\s+/).filter(Boolean);
    if (cap.length && l.grammar === 'subject' && l.subject &&
        l.subject.toLowerCase() === out[k - 1].subject.toLowerCase() &&
        !cap.some(w => subjWords.some(s => fold(w) === fold(s))) &&
        !/^(it|he|she|they|this|that)$/.test(cap[0])) {
      const prevCap = new Set((captions[l.i - 1] ?? '').toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean).map(fold));
      const fresh = cap.filter(w => w.length >= 3 && !prevCap.has(fold(w)));
      const candidate = fresh.find(w =>
        !/(ed|ing|ly)$/.test(w) &&
        !/^(the|and|but|with|from|into|over|under|past|through|toward|towards|above|below|beside|across|along|before|after|then|when|while|every|each|hope|fear|love|anger|grief|time|silence|memory|dream|future|change|power|morning|evening|night|winter|summer|dawn|dusk|wet|dry|big|small|long|high|deep|dark|bright|quiet|warm|cold|full|empty|single|whole|other|same|more|most|many|much|very|just|only|still|again|away|back|down|out|off)$/.test(w));
      if (fresh.length >= 2 && candidate) {
        if (l.hero && subjWords.includes(l.hero.toLowerCase())) l.hero = '';
        l.subject = candidate;
        l.visual = candidate;
        l.action = '';
        l.cueWord = candidate;
      }
    }
    // Same rest budget across the chunk seam: a third consecutive
    // moving camera rests static (see validateModelPlan).
    if (k >= 2 && l.camera !== 'static' &&
        out[k - 1].i === l.i - 1 && out[k - 2].i === l.i - 2 &&
        out[k - 1].camera !== 'static' && out[k - 2].camera !== 'static')
      l.camera = 'static';
  });
  // Frozen type-grammar across the seam too: two
  // typography scenes ending a chunk and two concept
  // scenes opening the next are one frozen run of four,
  // but each chunk validated a run of two and kept them
  // all — joined lines rendered as one word of type each
  // across the join. Same judgement as validate: first
  // of the run keeps its type, later joined lines whose
  // hero merely names a concrete object compose their
  // named things; a concept/figure/question hero the
  // objects cannot say keeps its scene.
  {
    const CONCRETE = new Set(('boat ferry ship river lake sea ocean coast beach harbour harbor lighthouse bridge village town city market school hospital home house tree forest field farm garden road station train bus bicycle car mountain hill island pond well oven kitchen shop stall basket children farmers people women men girl boy dog cat bird horse elephant fish whale candle lamp book letter money coin rice bread rain cloud sun moon star snow ice fire smoke factory solar panel turbine battery phone computer robot clock bell key door window chair table pot jar bag box kite balloon plane rocket camera guitar piano drum').split(' '));
    const fold = (w: string) => w.replace(/ies$/, 'y')
      .replace(/(ses|xes|zes|ches|shes)$/, 's').replace(/s$/, '');
    const typeGrammar = (g: ModelGrammar) =>
      g === 'typography' || g === 'concept';
    for (let k = 0; k < out.length;) {
      let end = k + 1;
      while (end < out.length && typeGrammar(out[end].grammar)
        && out[end].i === out[end - 1].i + 1) end++;
      if (typeGrammar(out[k].grammar) && end - k >= 3) {
        for (let j = k + 1; j < end; j++) {
          const l = out[j];
          const cap = (captions[l.i] ?? '').toLowerCase()
            .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
          const named = cap.filter((w, wi) =>
            (CONCRETE.has(w) || CONCRETE.has(fold(w))) &&
            !cap.slice(Math.max(0, wi - 3), wi)
              .some(x => /^(no|not|never|without)$/.test(x)));
          const heroWords = l.hero.toLowerCase()
            .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
          if (named.length < 2 || /\d/.test(l.hero) ||
              /\?/.test(captions[l.i] ?? '') ||
              /^(it|he|she|they|this|that)$/.test(cap[0] ?? '') ||
              (heroWords.length &&
               !heroWords.every(w => CONCRETE.has(w) || CONCRETE.has(fold(w)))))
            continue;
          const seen = new Set<string>();
          const objects = named.filter(w => {
            const key = fold(w);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          }).slice(0, 5);
          l.grammar = 'subject';
          l.subject = objects[0];
          l.visual = objects.join(' ');
          l.cueWord = objects[0];
          l.hero = '';
          l.layers = objects.map(object =>
            ({ object, cueWord: object, action: '' }));
        }
      }
      k = end;
    }
  }
  // Transition rest budget across the seam too: a frozen or
  // alternating transition run straddling chunks rested
  // inside each chunk but not across the join.
  restModelTransitions(out, captions);
  // Alternating eyebrow/background/accent template across
  // the seam too: a two-template cycle straddling chunks
  // rested inside each chunk but not across the join.
  restAlternatingTemplate(out, captions);
  // Alternating emotion across the seam too: joy/sad
  // ending a chunk and joy/sad opening the next is one
  // four-scene cycle flipping the BGM section at the join.
  restAlternatingEmotion(out, captions);
  // Frozen/alternating action across the seam too: a
  // "waits quietly" ending a chunk and opening the next
  // is one still pose straddling the join.
  restFrozenAction(out, captions);
  // Frozen structured grammar across the seam too: two
  // list scenes ending a chunk and two comparison
  // scenes opening the next are one four-scene template
  // straddling the join.
  restFrozenGrammar(out, captions);
  return out;
}

export function planPrompt(captions: string[], durations: number[], from: number, to: number, aspect = '16:9',
  seamPrev?: { topic: string; arc: string; last: ModelPlanLine | null }): string {
  const line = (i: number) => `${i}. (${(durations[i] ?? 3).toFixed(1)}s) ${captions[i]}`;
  // Long scripts (20-60 min = hundreds of lines) cannot ride whole
  // in every chunk prompt: at 8192 ctx the script alone overflows
  // and Ollama silently truncates the START, so late chunks would
  // lose the arc and early chunks the ending. Send opening +
  // local window + closing instead — arc still readable, prompt
  // size bounded however long the video is.
  let context: string;
  if (captions.length <= 40) {
    context = captions.map((_, i) => line(i)).join('\n');
  } else {
    const keep = new Set<number>();
    for (let i = 0; i < 3; i++) keep.add(i);
    for (let i = Math.max(0, from - 6); i < Math.min(captions.length, to + 6); i++) keep.add(i);
    for (let i = captions.length - 3; i < captions.length; i++) keep.add(i);
    const sorted = [...keep].sort((a, b) => a - b);
    const parts: string[] = [];
    let prev = -1;
    for (const i of sorted) {
      if (prev >= 0 && i > prev + 1) parts.push(`… (${i - prev - 1} lines omitted) …`);
      parts.push(line(i)); prev = i;
    }
    context = parts.join('\n');
  }
  const frame = aspect === '9:16' ? 'vertical: subject stacked above/below type, nothing important at the side edges'
    : aspect === '1:1' ? 'square: subject centred, type above or below, generous margins'
    : 'horizontal: subject and type side by side';
  // Chunk seams: tell the model what it already decided, or each
  // chunk restarts the story (new topic read, same eyebrow/bg).
  const seam = seamPrev?.last
    ? `\nAlready decided: topic "${seamPrev.topic}", arc "${seamPrev.arc}". Previous scene (line ${seamPrev.last.i}): emotion ${seamPrev.last.emotion}, hero "${seamPrev.last.hero}", eyebrow "${seamPrev.last.eyebrow}", bg ${seamPrev.last.bg ?? 'brain'}, transition ${seamPrev.last.transition}, camera ${seamPrev.last.camera}. Continue from there — do not repeat that eyebrow/bg, evolve the world.`
    : '';
  return `Script (${captions.length} lines total), native aspect ${aspect} — compose for ${frame}, never convert another aspect.\n${context}${seam}\n\nPlan ONLY lines ${from} to ${to - 1} (keep their i numbers). Read the opening, local context and closing for arc/emotion, but return lines ${from}-${to - 1} only.`;
}

/** Qwen3 sometimes wraps JSON in <think>…</think> or code fences
 * despite think:false + schema format, especially on CPU builds.
 * Extract the outermost JSON object instead of discarding a good
 * plan and paying for a second full CPU generation. */
export function extractPlanJson(content: string): unknown | null {
  if (!content) return null;
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

/** Salvage the complete line objects from a streamed reply that
 * stalled/timed out mid-JSON. On her CPU a 10-line chunk can
 * finish 9 lines then miss the cap; discarding those 9 and
 * re-planning both halves wastes minutes she already waited.
 * Only brace-complete objects inside "lines":[...] are kept
 * (string-aware, so a brace inside a visual cannot fake an
 * ending); the torn tail object is dropped and its range is
 * re-queued by the caller. Validation/repair still apply. */
export function salvagePartialPlan(content: string, captions: string[], model: string): ModelScenePlan | null {
  if (!content) return null;
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const linesAt = cleaned.indexOf('"lines"');
  if (linesAt < 0) return null;
  const bracket = cleaned.indexOf('[', linesAt);
  if (bracket < 0) return null;
  const objects: unknown[] = [];
  let i = bracket + 1;
  while (i < cleaned.length) {
    while (i < cleaned.length && /[\s,]/.test(cleaned[i])) i++;
    if (i >= cleaned.length || cleaned[i] === ']') break;
    if (cleaned[i] !== '{') break;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let j = i; j < cleaned.length; j++) {
      const c = cleaned[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) { end = j; break; }
    }
    if (end < 0) break; // torn tail object: not finished, not kept
    try { objects.push(JSON.parse(cleaned.slice(i, end + 1))); } catch { /* skip one bad object */ }
    i = end + 1;
  }
  if (!objects.length) return null;
  return validateModelPlan({ topic: '', arc: '', bgmMood: '', lines: objects }, captions, model);
}

interface OllamaTag { name?: string; size?: number; remote_model?: unknown; remote_host?: unknown }
/** Which installed model is the shared Qwen: a future fine-tuned
 * Kinocraft copy (training later, owner's sequence) outranks the
 * base, but only at 4B-class size (>=1.2GB even heavily
 * quantised) so a small experiment renamed kinocraft-qwen can
 * never shadow the real model. Cloud/remote copies never count:
 * the model must run on her own computer. */
function pickQwenModel(models: OllamaTag[]): string | null {
  const local = models.filter(m => m.name && !m.remote_model && !m.remote_host &&
    typeof m.size === 'number' && m.size > 100_000_000 && !/cloud/i.test(m.name));
  const tuned = local.find(m => /kinocraft/i.test(m.name!) && /qwen/i.test(m.name!) &&
    (m.size ?? 0) >= 1_200_000_000)?.name;
  if (tuned) return tuned;
  for (const want of QWEN_MODEL_PREFERENCE) {
    const hit = local.find(m => m.name === want || m.name === `${want}:latest` || m.name!.startsWith(`${want}-q`));
    if (hit) return hit.name!;
  }
  return local.find(m => /^qwen3:4b/i.test(m.name!))?.name ?? null;
}

export type QwenDiagnosis =
  | { state: 'ready'; model: string; hint: string }
  | { state: 'no-model' | 'origin-blocked' | 'not-running'; model: null; hint: string };

/** Why is the model not directing? The plain probe collapses
 * three different fixes into one silent null: Ollama not
 * installed/running, Ollama running but Kinocraft's origin not
 * allowed (OLLAMA_ORIGINS unset — the browser blocks the reply),
 * and Ollama reachable but qwen3:4b not pulled yet. She is
 * installing Ollama herself, so the exact missing step is what
 * she needs told, not the whole setup list again. A no-cors
 * fetch separates the middle case: it resolves (opaque) when
 * the server is up but CORS refuses, and rejects when nothing
 * is listening. Never throws. */
export async function diagnoseQwen(fetchFn: typeof fetch = fetch): Promise<QwenDiagnosis> {
  const timed = async (init: RequestInit) => {
    const ctl = new AbortController();
    // 6s, not ~1s: the first loopback fetch can sit behind
    // Chrome's "allow local network access" prompt while she
    // reads and clicks Allow. A refused connection (Ollama
    // absent) rejects instantly, so the long window costs
    // nothing in the common no-model case.
    const t = setTimeout(() => ctl.abort(), 6000);
    try { return await fetchFn(`${OLLAMA}/api/tags`, { credentials: 'omit', ...LOOPBACK, ...init, signal: ctl.signal }); }
    finally { clearTimeout(t); }
  };
  try {
    const res = await timed({});
    if (res.ok) {
      const list = await res.json() as { models?: OllamaTag[] };
      const model = pickQwenModel(list.models ?? []);
      if (model) return { state: 'ready', model, hint: `Qwen3 4B (${model}) is installed and reachable.` };
      return { state: 'no-model', model: null,
        hint: 'Ollama is running, but Qwen3 4B is not downloaded yet. If "ollama pull qwen3:4b" is still running, wait for it to finish (about 2.5 GB), then generate again.' };
    }
  } catch { /* fall through to the no-cors check */ }
  try {
    await timed({ mode: 'no-cors' });
    return { state: 'origin-blocked', model: null,
      hint: 'Ollama is running, but Kinocraft cannot talk to it yet. If Chrome asks to allow local network access, choose Allow. Otherwise set OLLAMA_ORIGINS=https://kinocraft.vercel.app, quit and restart Ollama, then generate again.' };
  } catch {
    return { state: 'not-running', model: null,
      hint: 'Ollama is not running on this computer. Install it from ollama.com and start it, run "ollama pull qwen3:4b", set OLLAMA_ORIGINS=https://kinocraft.vercel.app and restart Ollama.' };
  }
}

export const __resetProbeCache = () => { probeCache = null; };
let probeCache: { at: number; model: string | null } | null = null;
/** Fast, cached probe: is the shared Qwen3 4B installed in local
 * Ollama right now? Never throws; null means use the brain. */
export async function probeQwen(fetchFn: typeof fetch = fetch, signal?: AbortSignal): Promise<string | null> {
  // Positive result caches a minute; a negative only 15s — if she
  // starts Ollama and immediately generates, PulseCut must notice
  // instead of silently brain-falling-back for a full minute.
  if (probeCache && Date.now() - probeCache.at < (probeCache.model ? 60_000 : 15_000)) return probeCache.model;
  let model: string | null = null;
  try {
    if (signal?.aborted) return null;
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    // 6s window for Chrome's first-time local-network Allow
    // prompt (see diagnoseQwen); refused = instant, so an
    // absent Ollama never makes generation wait this out.
    const t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetchFn(`${OLLAMA}/api/tags`, { credentials: 'omit', ...LOOPBACK, signal: ctl.signal });
    // Timer stays armed through res.json(): headers arriving is
    // not the body arriving, and a stalled body would otherwise
    // hang the probe (and generation) past its budget.
    if (res.ok) {
      const list = await res.json() as { models?: OllamaTag[] };
      model = pickQwenModel(list.models ?? []);
    }
    clearTimeout(t);
  } catch { model = null; }
  // An aborted probe must not poison the cache with a
  // negative: she stopped the build, Ollama may be fine, and
  // the next build must probe for real instead of silently
  // brain-falling-back for 15s.
  if (signal?.aborted) return null;
  probeCache = { at: Date.now(), model };
  return model;
}

const cacheKey = (captions: string[], durations: number[] = [], aspect = '16:9') => {
  let h = 5381;
  const s = aspect + '|' + captions.join('\n') + '|' + durations.map(d => Math.round(d * 2) / 2).join(',');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `kinocraft-qwen-plan-${h.toString(36)}-${captions.length}`;
};

/** localStorage is ~5MB and art data-URLs are fat: without
 * pruning, old plans/art fill the quota and every new cache
 * write silently fails forever. On quota failure drop other
 * Qwen cache entries and retry once. */
function cacheSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); return; } catch { /* quota */ }
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== key && k.startsWith('kinocraft-qwen-')) stale.push(k);
    }
    stale.forEach(k => localStorage.removeItem(k));
    localStorage.setItem(key, value);
  } catch { /* cache is an optimisation, never a failure */ }
}

/** Synchronous cached plan (reload re-direct path): a plan the
 * model already made for these exact captions is re-applied
 * instantly, no model call, no waiting. Null when none cached. */
function readCachedQwenPlan(captions: string[], durations: number[], aspect = '16:9'): ModelScenePlan | null {
  try {
    const cached = localStorage.getItem(cacheKey(captions, durations, aspect));
    if (!cached) return null;
    const wrapped = JSON.parse(cached) as { v?: number; captions?: string[]; durations?: number[]; aspect?: string; plan?: unknown };
    // The key is a 32-bit hash: a collision would silently direct
    // this video with another script's plan. Verify the exact
    // captions/durations/aspect inside; legacy bare plans (no
    // wrapper) are dropped once and re-planned, never trusted.
    // v3 (owner verdict live 9638a16): v2 plans predate the
    // layers schema — revalidating them filled layers:[] and
    // the same script rebuilt one-object scenes forever from
    // cache, never re-planning. Old plans are dropped once
    // and re-planned with layers, never trusted.
    if (wrapped.v !== 3 || wrapped.aspect !== aspect ||
        JSON.stringify(wrapped.captions) !== JSON.stringify(captions) ||
        JSON.stringify(wrapped.durations) !== JSON.stringify(durations.map(d => Math.round(d * 2) / 2)))
      return null;
    // Provenance stays honest: a plan the future tuned model
    // made must not be re-labelled as base qwen3:4b on reload.
    const maker = typeof (wrapped.plan as any)?.model === 'string' && (wrapped.plan as any).model
      ? `${(wrapped.plan as any).model} (cached)` : 'qwen3:4b (cached)';
    const plan = validateModelPlan(wrapped.plan, captions, maker);
    return plan && plan.lines.length ? plan : null;
  } catch { return null; }
}

export function cachedQwenPlan(captions: string[], durations: number[], aspect = '16:9'): ModelScenePlan | null {
  const plan = readCachedQwenPlan(captions, durations, aspect);
  // Reload re-direct only trusts a COMPLETE cached plan; a
  // partial one is resume material for the next build (below),
  // never silently presented as full direction.
  return plan && plan.lines.length === captions.length ? plan : null;
}

/** Honest coverage line for the generation toast. Owner
 * 2026-12-24: scenes built, no visible change, and the toast
 * had claimed "plan ready — directing N scenes" even when
 * Qwen had only planned some lines and the brain quietly
 * covered the rest. A partial plan must say so, with counts. */
export function qwenPlanCoverageMessage(
  plan: ModelScenePlan, total: number, cached: boolean,
): string {
  const covered = Math.min(plan.lines.length, total);
  if (covered >= total)
    return cached
      ? `Qwen3 4B cached plan directing all ${total} scenes — same script, same Qwen direction as last build`
      : `Qwen3 4B plan ready — directing all ${total} scenes…`;
  return `Qwen3 4B planned only ${covered} of ${total} lines — brain directing the other ${total - covered}. Partial plan saved: build again and Qwen resumes only the missing lines`;
}

/** Read an Ollama chat reply, streaming when the body allows:
 * with stream:false a 10-line chunk on her CPU sends nothing
 * for minutes and the progress toast never moves — silence she
 * reads as "nothing is happening". Streaming NDJSON lets each
 * finished line object tick progress as it arrives, and lets
 * the caller tell a flowing generation from a stalled one.
 * Falls back to plain json() when there is no readable body
 * (older Ollama, test mocks). Throws on a broken body; the
 * caller degrades to brain fallback. */
async function readOllamaChatContent(
  res: Response, onPartial?: (contentSoFar: string) => void,
): Promise<string> {
  const body = (res as any).body as ReadableStream<Uint8Array> | undefined;
  if (!body?.getReader) {
    const data = await res.json() as { message?: { content?: string } };
    return data.message?.content ?? '';
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', content = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim(); buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        const part = JSON.parse(line) as { message?: { content?: string } };
        if (part.message?.content) { content += part.message.content; onPartial?.(content); }
      } catch { /* a torn NDJSON line must not kill the plan */ }
    }
  }
  if (buffer.trim()) {
    try {
      const part = JSON.parse(buffer.trim()) as { message?: { content?: string } };
      if (part.message?.content) content += part.message.content;
    } catch { /* trailing partial line: extraction decides */ }
  }
  return content;
}

/** Ask the shared model for a scene plan. Chunked so a long script
 * still finishes on CPU; cached so regeneration is instant.
 * Returns null (brain fallback) on any failure — never throws. */
async function planWithQwenInner(
  captions: string[], durations: number[],
  opts: { fetchFn?: typeof fetch; onProgress?: (done: number, total: number) => void; aspect?: string; deadlineMs?: number; chunkTimeoutMs?: number; ignoreCache?: boolean; signal?: AbortSignal } = {},
): Promise<ModelScenePlan | null> {
  const fetchFn = opts.fetchFn ?? fetch;
  // Whole-plan deadline: 240s per chunk with a retry, over the
  // dozens of chunks in a long video, could hold generation for
  // hours on her CPU. Past the deadline the finished chunks
  // direct and the brain covers the rest — never an endless wait.
  const deadline = Date.now() + (opts.deadlineMs ??
    Math.min(15 * 60_000, Math.max(4 * 60_000, captions.length * 45_000)));
  const cachedPlan = opts.ignoreCache ? null : cachedQwenPlan(captions, durations, opts.aspect);
  if (cachedPlan) return cachedPlan;
  const model = await probeQwen(fetchFn, opts.signal);
  if (!model || opts.signal?.aborted) return null;
  const CHUNK = 10;
  const all: ModelPlanLine[] = [];
  let topic = '', arc = '', bgmMood = '';
  let modelDied = false;
  // Resume, don't restart: a partial plan from the last build
  // (chunk died / deadline hit on her CPU) is cached, and this
  // build plans ONLY its missing lines. Before, partial plans
  // were thrown away, so pressing Build Scenes again re-ran
  // minutes of CPU planning from line 0 and could land on the
  // same partial result — built, but no change. Only the same
  // maker's lines seed; a different model's partial is stale.
  const partial = opts.ignoreCache ? null
    : readCachedQwenPlan(captions, durations, opts.aspect);
  if (partial && partial.lines.length < captions.length &&
      partial.model.replace(/ \(cached\)$/, '') === model) {
    all.push(...partial.lines);
    topic = partial.topic; arc = partial.arc; bgmMood = partial.bgmMood;
  }
  // Work queue, not a fixed stride: a chunk that times out on
  // her CPU is split in half and retried smaller (below), so
  // ranges are consumed in order but not always CHUNK wide.
  // Seeded lines are skipped: queue only missing ranges.
  const queue: [number, number][] = [];
  const seeded = new Set(all.map(l => l.i));
  for (let s = 0; s < captions.length;) {
    if (seeded.has(s)) { s++; continue; }
    let e = s;
    while (e < captions.length && !seeded.has(e) && e - s < CHUNK) e++;
    queue.push([s, e]); s = e;
  }
  let progressHigh = 0;
  const progress = (covered: number) => {
    // Covered-line count, not range end: with seeded/missing
    // ranges a range end would overstate lines actually done.
    progressHigh = Math.max(progressHigh, Math.min(captions.length, covered));
    opts.onProgress?.(progressHigh, captions.length);
  };
  if (all.length) progress(all.length);
  while (queue.length && !modelDied && !opts.signal?.aborted && Date.now() < deadline) {
      const [from, to] = queue.shift()!;
      let plan: ModelScenePlan | null = null;
      let timedOut = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        const covered = plan?.lines.filter(l => l.i >= from && l.i < to).length ?? 0;
        if (plan && covered >= Math.ceil((to - from) / 2)) break;
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        const ctl = new AbortController();
        const onUserAbort = () => ctl.abort();
        if (opts.signal?.aborted) ctl.abort();
        else opts.signal?.addEventListener('abort', onUserAbort, { once: true });
        // Budget scales with chunk width: 10 lines of schema
        // JSON is up to ~3.4k decode tokens, which a Ryzen 5
        // CPU may not finish inside a flat cap — that used to
        // abort, mark the model dead, and silently brain-
        // fallback the whole video (name-only again). A
        // timeout now splits the chunk instead (below).
        let t: ReturnType<typeof setTimeout> | undefined;
        const arm = (ms: number) => { clearTimeout(t); t = setTimeout(() => ctl.abort(), Math.max(1, ms)); };
        const chunkBudget = opts.chunkTimeoutMs ?? (60_000 + (to - from) * 18_000);
        // Absolute cap for this attempt: flowing tokens may earn
        // a stall-window extension (below), but a trickle must
        // not re-arm forever and hold generation to the whole-
        // plan deadline. Budget + one stall window of grace.
        const chunkDeadline = Date.now() + chunkBudget + Math.min(90_000, chunkBudget);
        arm(Math.min(chunkBudget, remaining));
        let res: Response;
        try {
        res = await fetchFn(`${OLLAMA}/api/chat`, {
          method: 'POST', credentials: 'omit', ...LOOPBACK, signal: ctl.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model, stream: true, think: false, format: PLAN_SCHEMA, keep_alive: '10m',
            // Per-line JSON (20 schema fields, visual up to 160
            // chars) can pass 260 tokens on a verbose line;
            // truncating mid-JSON fails extraction and the retry
            // truncates identically. Budget headroom costs
            // nothing when the model stops at the schema end;
            // the retry gets more still.
            options: { temperature: attempt ? 0.1 : 0.25, num_ctx: 8192, num_predict: (to - from) * (attempt ? 380 : 300) + 200 },
            messages: [
              { role: 'system', content: QWEN_SYSTEM_PROMPT + (attempt ? '\nYour previous reply was not valid plan JSON. Return ONLY the JSON object.' : '') },
              { role: 'user', content: planPrompt(captions, durations, from, to, opts.aspect, { topic, arc, last: all.length ? all[all.length - 1] : null }) },
            ],
          }),
        });
        } catch {
          clearTimeout(t);
          opts.signal?.removeEventListener('abort', onUserAbort);
          // She pressed Stop: not a timeout to split/retry and
          // not a dead model — leave the loop with whatever
          // finished lines are already seeded/cached.
          if (opts.signal?.aborted) break;
          // Our own abort = chunk too slow, not a dead model:
          // split and retry smaller. A real connection failure
          // (refused/reset) will fail every chunk identically.
          if (ctl.signal.aborted) timedOut = true; else modelDied = true;
          break;
        }
        // Timer stays armed through the body read below (and
        // re-arms as a stall window while tokens flow): a
        // stalled stream must not hang past the deadline.
        if (!res.ok) {
          clearTimeout(t);
          // Model gone / origin refused will fail identically on
          // every chunk — stop instead of hammering Ollama for
          // the whole script. A 500 may be chunk-local; move on.
          if ([401, 403, 404].includes(res.status)) modelDied = true;
          break;
        }
        // A truncated/malformed body must degrade to brain
        // fallback for this chunk, never throw out of generation
        // (the caller has no catch — a throw would kill the whole
        // PulseCut run, the opposite of seamless fallback).
        let got: ModelScenePlan | null = null;
        let lastPartial = '';
        try {
          const content = await readOllamaChatContent(res, partial => {
            lastPartial = partial;
            // Tokens flowing = generation alive: re-arm as a
            // 90s stall window instead of aborting a chunk that
            // is merely slow, and tick progress per finished
            // line object so the toast visibly moves.
            arm(Math.min(90_000, chunkBudget, chunkDeadline - Date.now(), deadline - Date.now()));
            const lines = (partial.match(/"i"\s*:/g) ?? []).length;
            if (lines) progress(all.length + Math.min(to - from, lines));
          });
          got = validateModelPlan(extractPlanJson(content), captions, model)
            ?? salvagePartialPlan(content, captions, model);
        } catch {
          got = null;
          if (ctl.signal?.aborted) {
            // Timeout OR Stop: complete line objects already
            // streamed are kept either way (resume seed); only
            // a timeout earns the split/re-queue below.
            timedOut = !opts.signal?.aborted;
            // The stream died mid-JSON, but complete line
            // objects already arrived: keep them, re-queue
            // only what is missing (below).
            got = salvagePartialPlan(lastPartial, captions, model);
          }
        }
        clearTimeout(t);
        opts.signal?.removeEventListener('abort', onUserAbort);
        // Keep whichever attempt covered more of THIS chunk; a
        // thin reply (few lines) earns one cooler retry. Lines
        // outside the chunk (context the model echoed back) must
        // not outvote a retry that actually planned the chunk.
        const cover = (pl: ModelScenePlan | null) =>
          pl?.lines.filter(l => l.i >= from && l.i < to).length ?? 0;
        if (got && cover(got) > cover(plan)) plan = got;
        if (timedOut) break; // stalled body: re-queue missing, don't re-wait
      }
      // A chunk failing on CPU must not throw away finished
      // direction NOR the chunks after it: keep going (bridge
      // falls back to the brain per missing line). Only a dead
      // connection stops the loop, keeping what is finished.
      // Partial plans are cached as resume seed (below).
      const coveredHere = plan?.lines.filter(l => l.i >= from && l.i < to).length ?? 0;
      if (opts.signal?.aborted) {
        // Stop pressed mid-chunk: salvaged finished lines are
        // cached as the resume seed below, missing lines are
        // NOT re-queued — her CPU is freed now, not after
        // another chunk.
        if (plan && coveredHere > 0) {
          topic ||= plan.topic; arc ||= plan.arc; bgmMood ||= plan.bgmMood;
          all.push(...plan.lines.filter(l => l.i >= from && l.i < to));
          progress(all.length);
        }
        break;
      }
      if (timedOut && coveredHere < to - from && Date.now() < deadline) {
        if (plan && coveredHere > 0) {
          // Salvaged complete lines stay directed; only the
          // missing ranges go back on the queue — never redo
          // lines her CPU already finished.
          topic ||= plan.topic; arc ||= plan.arc; bgmMood ||= plan.bgmMood;
          const have = new Set(plan.lines.filter(l => l.i >= from && l.i < to).map(l => l.i));
          all.push(...plan.lines.filter(l => l.i >= from && l.i < to));
          const missing: [number, number][] = [];
          for (let i = from; i < to; i++) {
            if (have.has(i)) continue;
            const start = i;
            while (i + 1 < to && !have.has(i + 1)) i++;
            missing.push([start, i + 1]);
          }
          queue.unshift(...missing);
          progress(all.length);
          continue;
        }
        if (to - from > 2) {
          // Nothing usable arrived: too slow at this width
          // (cold model load counts too). Halves decode roughly
          // half the tokens each, so the same CPU that missed
          // the cap can finish them.
          const mid = from + Math.ceil((to - from) / 2);
          queue.unshift([from, mid], [mid, to]);
          continue;
        }
      }
      if (!plan) { progress(all.length); continue; }
      topic ||= plan.topic; arc ||= plan.arc; bgmMood ||= plan.bgmMood;
      all.push(...plan.lines.filter(l => l.i >= from && l.i < to));
      progress(all.length);
  }
  if (!all.length) return null;
  const result: ModelScenePlan = { topic, arc, bgmMood, lines: repairModelContinuity(all, captions), model };
  // Cache partial plans too: they are the next build's resume
  // seed (missing lines only), and cachedQwenPlan still only
  // trusts a complete plan for reload re-direct.
  cacheSet(cacheKey(captions, durations, opts.aspect), JSON.stringify({ v: 3, captions, durations: durations.map(d => Math.round(d * 2) / 2), aspect: opts.aspect ?? '16:9', plan: result }));
  return result;
}

/** One plan at a time per script. A double-clicked generate (or
 * PulseCut and script flow together) used to start two full
 * plans on the one CPU model: Ollama queues them, both crawl,
 * both toasts tick over each other, and the chunk budgets were
 * sized for a model that has the CPU to itself. A concurrent
 * call for the same captions/durations/aspect now shares the
 * in-flight promise and still receives its progress ticks.
 * Settled entries are dropped, so a later regeneration plans
 * (or cache-hits) exactly as before. */
const planInFlight = new Map<string, {
  promise: Promise<ModelScenePlan | null>;
  listeners: Set<(done: number, total: number) => void>;
  signal?: AbortSignal;
}>();
export function planWithQwen(
  captions: string[], durations: number[],
  opts: { fetchFn?: typeof fetch; onProgress?: (done: number, total: number) => void; aspect?: string; deadlineMs?: number; chunkTimeoutMs?: number; ignoreCache?: boolean; signal?: AbortSignal } = {},
): Promise<ModelScenePlan | null> {
  // Full text as key, not the 32-bit cache hash: a hash
  // collision here would direct one script with another's
  // in-flight plan, and the cache's verify-inside guard
  // cannot run on a promise.
  const key = JSON.stringify([opts.aspect ?? '16:9', captions,
    durations.map(d => Math.round(d * 2) / 2)]);
  const existing = planInFlight.get(key);
  if (existing) {
    // The in-flight plan was Stopped: joining it would hand
    // this build the aborted plan's partial/null and silently
    // brain-fallback instead of resuming. Wait for it to
    // settle (the abort settles fast), then plan fresh.
    if (existing.signal?.aborted)
      return existing.promise.catch(() => null).then(() => planWithQwen(captions, durations, opts));
    if (opts.onProgress) existing.listeners.add(opts.onProgress);
    return existing.promise;
  }
  const listeners = new Set<(done: number, total: number) => void>(
    opts.onProgress ? [opts.onProgress] : []);
  const promise = planWithQwenInner(captions, durations, {
    ...opts,
    onProgress: (done, total) => listeners.forEach(fn => {
      try { fn(done, total); } catch { /* a toast must not kill planning */ }
    }),
  }).finally(() => {
    if (planInFlight.get(key)?.promise === promise) planInFlight.delete(key);
  });
  planInFlight.set(key, { promise, listeners, signal: opts.signal });
  return promise;
}

/** Generation entry point: a cached plan is usable even when
 * Ollama is not running right now (plan applied, no new art);
 * otherwise probe + plan. Returns the model name only when the
 * live model is actually there for illustration work. */
export async function resolveQwenPlan(
  captions: string[], durations: number[],
  opts: { fetchFn?: typeof fetch; onProgress?: (done: number, total: number) => void; aspect?: string; signal?: AbortSignal } = {},
): Promise<{ plan: ModelScenePlan | null; model: string | null; cached: boolean }> {
  const cached = cachedQwenPlan(captions, durations, opts.aspect);
  const model = await probeQwen(opts.fetchFn ?? fetch, opts.signal);
  if (cached && !model) return { plan: cached, model, cached: true };
  if (!model) {
    // A saved partial plan still directs its finished lines
    // (brain covers the rest) instead of being thrown away
    // just because Ollama is stopped right now.
    const partial = readCachedQwenPlan(captions, durations, opts.aspect);
    if (partial && partial.lines.length < captions.length)
      return { plan: partial, model: null, cached: true };
    return { plan: null, model: null, cached: false };
  }
  // A cached plan must not block a better model forever: when
  // the future fine-tuned Kinocraft copy is installed, scripts
  // planned earlier by base qwen3:4b would otherwise keep the
  // old direction and the trained weights would never direct
  // them. Maker mismatch re-plans once (and re-caches under the
  // new maker); if that re-plan fails, the cached plan still
  // directs — never worse than before.
  const maker = cached?.model.replace(/ \(cached\)$/, '');
  if (cached && maker === model) return { plan: cached, model, cached: true };
  const plan = await planWithQwen(captions, durations, { ...opts, ignoreCache: !!cached });
  if (!plan && cached) return { plan: cached, model, cached: true };
  // A partial re-plan (a chunk died on CPU) must not replace a
  // complete cached plan: the missing lines would lose model
  // direction they already had. Keep the cached plan directing;
  // the live model is still returned so illustration can run.
  if (plan && cached && plan.lines.length < cached.lines.length)
    return { plan: cached, model, cached: true };
  return { plan, model: plan ? model : null, cached: false };
}

/** BGM plan FROM the model: its per-line emotion arc groups into
 * sections, the dominant section (by screen time, landing wins a
 * mixed story) picks the bed, gains breathe per section. Shape
 * matches the brain's BgmPlan so the bridge/music director use it
 * unchanged; bgmMood is carried as the reason. Null = brain plan. */
export interface ModelBgmPlan {
  trackId: string; profile: string; baseVolume: number; duckDepth: number;
  sections: { fromSec: number; toSec: number; emotion: ModelEmotion; mood: string; tempo: string; duckDb: number; gain: number }[];
  reason: string; dominantShare: number;
}
const MODEL_TRACK: Record<ModelEmotion, [string, string, number, number]> = {
  // trackId, profile, baseVolume, section gain — same beds the
  // brain uses, chosen here by the model's emotion read.
  wonder: ['track-ambient-glass', 'cinema-swell', 0.26, 0.95],
  fear: ['track-cinematic-rise', 'cinema-swell', 0.18, 0.8],
  joy: ['track-warm-studio', 'broadcast-duck', 0.28, 1],
  sad: ['track-lofi-focus', 'podcast-pocket', 0.18, 0.82],
  urgent: ['track-kinetic-spark', 'beat-sync', 0.22, 0.92],
  calm: ['track-lofi-focus', 'ambient-breathe', 0.22, 0.9],
};
export function modelBgmPlan(plan: ModelScenePlan, durations: number[]): ModelBgmPlan | null {
  if (!plan.lines.length || durations.length < plan.lines.length) return null;
  const starts: number[] = []; let t = 0;
  for (const d of durations) { starts.push(t); t += Math.max(0, d); }
  if (t <= 0) return null;
  const sections: ModelBgmPlan['sections'] = [];
  // Partial plan (a chunk failed): sections still cover the whole
  // timeline — a missing line holds the previous emotion (the
  // first known emotion reaches back to 0), never a silent gap
  // where gain lookup falls off the end.
  const emotionAt = new Map(plan.lines.map(l => [l.i, l.emotion]));
  let held: ModelEmotion = plan.lines[0].emotion;
  for (let i = 0; i < durations.length; i++) {
    const emotion = emotionAt.get(i) ?? held; held = emotion;
    const l = { i, emotion };
    const fromSec = starts[i], toSec = fromSec + Math.max(0, durations[i]);
    const last = sections[sections.length - 1];
    if (last && last.emotion === l.emotion && Math.abs(last.toSec - fromSec) < 0.01) last.toSec = toSec;
    else sections.push({ fromSec, toSec, emotion: l.emotion, mood: plan.bgmMood || l.emotion,
      tempo: l.emotion === 'urgent' ? 'driving' : l.emotion === 'sad' || l.emotion === 'calm' ? 'slow' : 'steady',
      duckDb: l.emotion === 'fear' || l.emotion === 'sad' ? -14 : -11, gain: MODEL_TRACK[l.emotion][3] });
  }
  const byEmotion = new Map<ModelEmotion, number>();
  for (const s of sections) byEmotion.set(s.emotion, (byEmotion.get(s.emotion) ?? 0) + (s.toSec - s.fromSec));
  const ranked = [...byEmotion.entries()].sort((a, b) => b[1] - a[1]);
  let dominant = ranked[0][0];
  const landing = sections[sections.length - 1].emotion;
  if (landing !== dominant && ranked[0][1] / t < 0.45 && (byEmotion.get(landing) ?? 0) / t >= 0.2)
    dominant = landing;
  const [trackId, profile, baseVolume] = MODEL_TRACK[dominant];
  return { trackId, profile, baseVolume, duckDepth: dominant === 'fear' || dominant === 'sad' ? 0.7 : 0.55,
    sections, dominantShare: (byEmotion.get(dominant) ?? 0) / t,
    reason: `Qwen BGM: ${plan.bgmMood || dominant} (dominant ${dominant}, ${sections.length} section(s))` };
}

/** Subject art beyond the built-in library: lines whose model
 * subject the library cannot draw get a fresh VectorForge
 * illustration from the SAME shared Qwen model (dog-not-in-105
 * class). Orchestration only — `known` is the library check,
 * `draw` is VectorForge's generateVectorGraphic via the caller,
 * so this stays testable and engine files stay untouched.
 * Sequential (one CPU model), capped, cached by visual text;
 * any failure simply leaves that line to the brain fallback. */
export interface ModelArt {
  imageUrl: string; label: string;
  /** Comparison-side art (grammar='comparison'): each side the
   * library cannot draw specifically gets its own drawing, so
   * dog vs wolf never both become the generic animal (cat). */
  left?: ModelArt; right?: ModelArt;
}
/** Library kinds that are a category, not the named thing: a
 * dog maps to generic 'animal' (the art is a cat face), children
 * to 'people', a cottage to 'home'. Counting those as "known"
 * meant the beyond-library illustration never ran for exactly
 * the subjects it exists for. The SUBJECT alone decides —
 * searching subject+visual let setting words outvote the named
 * thing (axolotl in a library tank drew the library; a tide
 * mill beside a channel drew a mountain). Visual is the
 * illustration brief, never library search text. */
export const GENERIC_SUBJECT_KINDS = new Set(['animal', 'people', 'home', 'chart', 'time']);
export function modelSubjectIsKnown(
  subject: string,
  lookup: (text: string) => { kind: string } | null,
): boolean {
  const hit = lookup(subject);
  return !!hit && !GENERIC_SUBJECT_KINDS.has(hit.kind);
}
const artCacheKey = (visual: string) =>
  `kinocraft-qwen-art-${[...visual].reduce((h, c) => ((h << 5) + h + c.charCodeAt(0)) >>> 0, 5381).toString(36)}`;
function readCachedArt(visual: string): ModelArt | null {
  try {
    const hit = localStorage.getItem(artCacheKey(visual));
    if (!hit) return null;
    const w = JSON.parse(hit) as { v?: number; visual?: string; art?: ModelArt };
    // Exact visual match (hash collisions never direct), and
    // only a data-URL image the app itself cached.
    if (w.v === 2 && w.visual === visual && typeof w.art?.imageUrl === 'string' &&
        /^data:image\/(svg\+xml|png|jpeg|webp)[;,]/.test(w.art.imageUrl))
      return { imageUrl: w.art.imageUrl, label: String(w.art.label ?? visual).slice(0, 80) };
  } catch { /* no cache */ }
  return null;
}
/** Art already drawn for this plan, read synchronously: a
 * cached plan directing on reload / with Ollama stopped must
 * keep its beyond-library subjects (the dog) instead of
 * silently losing them because fresh illustration needs the
 * live model. */
export function cachedModelArt(plan: ModelScenePlan): Record<number, ModelArt> {
  const art: Record<number, ModelArt> = {};
  for (const l of plan.lines) {
    if (l.grammar === 'subject' && l.visual) {
      const hit = readCachedArt(l.visual);
      if (hit) art[l.i] = hit;
    } else if (l.grammar === 'comparison') {
      const left = l.left ? readCachedArt(`comparison side: ${l.left}`) : null;
      const right = l.right ? readCachedArt(`comparison side: ${l.right}`) : null;
      if (left || right)
        art[l.i] = { imageUrl: '', label: 'comparison sides',
          ...(left ? { left } : {}), ...(right ? { right } : {}) };
    }
  }
  return art;
}
export async function illustrateMissingSubjects(
  plan: ModelScenePlan,
  opts: {
    known: (subject: string, visual: string) => boolean;
    /** Signal aborts on timeout so the orphaned Ollama call is
     * actually cancelled, not left holding the one CPU model. */
    draw: (prompt: string, signal: AbortSignal) => Promise<ModelArt | null>;
    cap?: number;
    drawTimeoutMs?: number;
    /** Whole-illustration budget; cap x per-draw timeout alone
     * could hold generation ~18 minutes after planning. */
    deadlineMs?: number;
    onProgress?: (done: number, total: number) => void;
    /** Stop button: abort the in-flight draw and start no
     * further draws; art already finished is kept/cached. */
    signal?: AbortSignal;
  },
): Promise<Record<number, ModelArt>> {
  // Dedupe by SUBJECT, not visual text: the model rephrases the
  // visual every line ("a loyal dog by the gate", "the dog
  // waiting in rain"), so visual-keyed dedupe redrew the same
  // dog differently each time — broken continuity and the cap
  // burned on repeats instead of distinct subjects. Head noun
  // (last word before a preposition, plural-folded) is the
  // identity: "loyal dog"/"the dogs" one drawing, reused.
  const subjectKey = (l: ModelPlanLine): string => {
    const words = l.subject.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
      .filter(w => w && !/^(a|an|the)$/.test(w));
    const prepAt = words.findIndex(w => /^(of|in|on|under|over|by|at|with|for)$/.test(w));
    const headWords = prepAt > 0 ? words.slice(0, prepAt) : words;
    const head = headWords[headWords.length - 1] ?? '';
    const folded = head.replace(/ies$/, 'y').replace(/(ses|xes|zes|ches|shes)$/, 's').replace(/s$/, '');
    // Subject identity only when the visual actually shows
    // that subject: a line whose subject field still says
    // "dog" but whose visual is rain over salt pans is a rain
    // scene, not another appearance of the dog.
    const visualWords = l.visual.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
      .map(w => w.replace(/ies$/, 'y').replace(/s$/, ''));
    return folded && visualWords.includes(folded)
      ? folded : l.visual.toLowerCase().replace(/\s+/g, ' ').trim();
  };
  // One drawing task per distinct named thing, wherever it is
  // shown: a subject scene, or one side of a comparison. Other
  // grammar scenes compose their own content, so illustrating
  // them would burn the cap on art never displayed — but a
  // comparison side IS displayed, and a generic library kind
  // there (dog/wolf both -> 'animal' cat art) showed the same
  // wrong animal twice with two labels.
  interface ArtTask {
    brief: string; subject: string; action: string;
    targets: { i: number; slot: 'subject' | 'left' | 'right' }[];
    cacheVisuals: string[];
  }
  const headKey = (text: string): string => {
    const words = text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
      .filter(w => w && !/^(a|an|the)$/.test(w));
    const prepAt = words.findIndex(w => /^(of|in|on|under|over|by|at|with|for)$/.test(w));
    const headWords = prepAt > 0 ? words.slice(0, prepAt) : words;
    return (headWords[headWords.length - 1] ?? '')
      .replace(/ies$/, 'y').replace(/(ses|xes|zes|ches|shes)$/, 's').replace(/s$/, '');
  };
  const groups = new Map<string, ArtTask>();
  const addTask = (key: string, task: Omit<ArtTask, 'targets' | 'cacheVisuals'>,
    target: ArtTask['targets'][number], cacheVisual: string) => {
    const g = groups.get(key) ?? { ...task, targets: [], cacheVisuals: [] };
    g.targets.push(target);
    if (!g.cacheVisuals.includes(cacheVisual)) g.cacheVisuals.push(cacheVisual);
    groups.set(key, g);
  };
  for (const l of plan.lines) {
    if (l.grammar === 'subject' && l.visual && !opts.known(l.subject, l.visual))
      addTask(subjectKey(l),
        { brief: l.visual, subject: l.subject, action: l.action },
        { i: l.i, slot: 'subject' }, l.visual);
    if (l.grammar === 'comparison') {
      for (const slot of ['left', 'right'] as const) {
        const side = l[slot];
        if (side && !opts.known(side, side))
          addTask(headKey(side) || side.toLowerCase(),
            { brief: side, subject: side, action: '' },
            { i: l.i, slot }, `comparison side: ${side}`);
      }
    }
  }
  // Cap spent where it shows: things that return most often
  // first (continuity), then earliest appearance — not simply
  // the first lines, which starved the end of a long video.
  // The cap is on FRESH draws (CPU time), not on groups: a
  // cached drawing costs nothing, so cached groups must not
  // eat cap slots and starve a fresh subject later in the
  // video that the model could have drawn.
  const wanted = [...groups.values()]
    .sort((a, b) => b.targets.length - a.targets.length || a.targets[0].i - b.targets[0].i);
  const art: Record<number, ModelArt> = {};
  const deadline = Date.now() + (opts.deadlineMs ?? 8 * 60_000);
  // After a draw timeout the orphaned CPU call is STILL running
  // in the one shared Ollama: starting the next draw queues
  // behind it, so every remaining subject would burn its full
  // timeout in turn. Stop fresh draws after a timeout (cached
  // art still serves); brain visuals cover the rest.
  let modelBusy = false;
  let freshDraws = 0;
  let done = 0;
  // Report the stage BEFORE the first draw: a fresh draw can
  // take minutes on CPU, and until now the first progress tick
  // came only after it finished — the bar sat at the plan's
  // "12/12" over the editor the whole time (Alisha 2026-12-24).
  if (wanted.length) opts.onProgress?.(0, wanted.length);
  for (const group of wanted) {
    const assign = (a: ModelArt) => {
      for (const t of group.targets) {
        if (t.slot === 'subject') art[t.i] = a;
        else art[t.i] = { ...art[t.i], imageUrl: '', label: 'comparison sides', [t.slot]: a };
      }
    };
    // Any target's visual may hold the cached drawing (the
    // group is one named thing, visuals are rephrasings); cache
    // under every visual so reload/Ollama-closed lookup
    // (cachedModelArt) finds it from whichever line asks.
    const visuals = group.cacheVisuals;
    const hit = visuals.map(readCachedArt).find(Boolean) ?? null;
    if (hit) { assign(hit); done++; opts.onProgress?.(done, wanted.length); continue; }
    const remaining = deadline - Date.now();
    if (opts.signal?.aborted) break;
    if (modelBusy || remaining <= 0 || freshDraws >= (opts.cap ?? 6)) { done++; opts.onProgress?.(done, wanted.length); continue; }
    freshDraws++;
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      const ctl = new AbortController();
      const onUserAbort = () => ctl.abort();
      if (opts.signal?.aborted) ctl.abort();
      else opts.signal?.addEventListener('abort', onUserAbort, { once: true });
      const drawn = await Promise.race([
        opts.draw(`Flat simple icon illustration, clean shapes, no text: ${group.brief}. Subject: ${group.subject}.${group.action ? ` Action: ${group.action}.` : ''}`, ctl.signal),
        new Promise<null>(resolve => {
          timer = setTimeout(() => { timedOut = true; ctl.abort(); resolve(null); },
            Math.min(opts.drawTimeoutMs ?? 180_000, remaining));
          // Stop resolves the race at once even if the draw
          // ignores its signal; ctl.abort() above is what
          // actually cancels the Ollama call and frees CPU.
          opts.signal?.addEventListener('abort', () => resolve(null), { once: true });
        }),
      ]).finally(() => { clearTimeout(timer); opts.signal?.removeEventListener('abort', onUserAbort); });
      if (timedOut) modelBusy = true;
      if (drawn?.imageUrl) {
        assign(drawn);
        for (const visual of visuals)
          cacheSet(artCacheKey(visual), JSON.stringify({ v: 2, visual, art: drawn }));
      }
    } catch { /* line falls back to brain visual */ }
    done++; opts.onProgress?.(done, wanted.length);
  }
  return art;
}

const escSvg = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Designed composition for model-decided data/list/map grammar:
 * the model chose the content (value/items/place), this draws it
 * as flat designed type/cards/route — never a random object.
 * Null for other grammars. */
export function modelGrammarSvg(l: ModelPlanLine, accent: string, soft: string): string | null {
  let svg = '';
  // Type inside the 100-unit frame must fit its box: shrink by
  // length instead of letting long model text spill off-frame.
  const fit = (text: string, box: number, max: number) =>
    Math.max(3.5, Math.min(max, box / Math.max(1, text.length * 0.58)));
  if (l.grammar === 'data' && l.value) {
    // Word measures count too: "fifty percent" parsed as 0 drew
    // an empty bar under a half-full claim.
    const measured = parseMeasure(l.value);
    // An odds/ratio value is a proportion (blind probe):
    // "three to one" against recovery and "one to three"
    // drew the identical decorative rule, no proportion at
    // all. The bar fills the spoken share — the second part
    // when the odds are against, the first when they are on.
    const odds = (() => {
      // Even odds fill half the bar (blind probe): the
      // value carried no number, so the bar drew empty
      // under an even chance.
      if (/^even( money)?$/i.test(l.value.trim()) &&
          /odds|ratio|chance/i.test(l.subject)) return 50;
      if (!/odds|ratio|chance/i.test(l.subject) &&
          !/\bagainst\b/i.test(l.value)) return null;
      const m = l.value.toLowerCase()
        .replace(/^(if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)\s+/, '')
        .match(/^(.+?)(?:\s+to\s+|\s*:\s*)(.+?)(?:\s+(against|on|for))?\s*$/);
      if (!m) return null;
      const a = parseMeasure(m[1]), b = parseMeasure(m[2]);
      if (a?.family !== 'count' || b?.family !== 'count' ||
          a.amount <= 0 || b.amount <= 0) return null;
      return (m[3] === 'against' ? b.amount : a.amount) /
        (a.amount + b.amount) * 100;
    })();
    const num = odds ?? (measured?.family === 'share' ? measured.amount
      : parseFloat(l.value.replace(/[^\d.]/g, '')) || 0);
    const isPct = odds !== null || /%|percent/i.test(l.value) || measured?.family === 'share';
    // A proportion bar only means something for a percent. For
    // "8,848 metres" a full bar would invent a proportion the
    // line never said — designed rule under the number instead.
    // A qualified percent is a bound, not an exact fill:
    // "more than fifty percent" filled to precisely half
    // stated what the line did not. The solid fill reaches
    // the spoken number; a lighter segment carries the
    // qualifier — beyond it for more-than, the last stretch
    // for nearly, straddling the end for about.
    // A reality marker may precede the qualifier ("if more
    // than fifty percent", "goal about fifty percent"); the
    // bound segment must still draw, not an exact fill.
    const qualText = l.value.replace(/^(if|could|might|would|will|forecast|imagined|hoped|goal|claimed|maybe)\s+/i, '');
    const qual = /^(more than|over|at least)\b/i.test(qualText) ? 'more'
      : /^(nearly|almost|just under|under|less than|fewer than|up to|barely|scarcely)\b/i.test(qualText) ? 'less'
      : /^(about|around|roughly|estimated)\b/i.test(qualText) ? 'about' : null;
    // An odds value parses as a range span; its proportion
    // above is the claim, not the span's low end.
    const isRange = odds === null &&
      measured?.low !== undefined && measured?.high !== undefined;
    const fillW = isRange
      ? 72 * Math.max(0, Math.min(100, measured!.low!)) / 100
      : 72 * Math.max(0, Math.min(100, num)) / 100;
    const seg = Math.min(7.2, fillW);
    const bound = isRange
      ? `<rect x="${(14 + fillW).toFixed(1)}" y="54" width="${Math.max(0, 72 * Math.max(0, Math.min(100, measured!.high!)) / 100 - fillW).toFixed(1)}" height="7" rx="3.5" fill="${accent}" opacity="0.45"/>`
      : !qual ? ''
      : qual === 'more'
        ? (fillW < 72 ? `<rect x="${(14 + fillW).toFixed(1)}" y="54" width="${Math.min(72 - fillW, seg).toFixed(1)}" height="7" rx="3.5" fill="${accent}" opacity="0.45"/>` : '')
        : qual === 'less'
          ? `<rect x="${(14 + fillW - seg).toFixed(1)}" y="54" width="${seg.toFixed(1)}" height="7" rx="3.5" fill="${accent}" opacity="0.45"/>`
          : `<rect x="${(14 + fillW - seg / 2).toFixed(1)}" y="54" width="${seg.toFixed(1)}" height="7" rx="3.5" fill="${accent}" opacity="0.45"/>`;
    const solidW = !isRange && qual === 'less' ? fillW - seg : fillW;
    const bar = isPct
      ? `<rect x="14" y="54" width="72" height="7" rx="3.5" fill="${soft}" opacity="0.35"/>`
        + `<rect x="14" y="54" width="${solidW.toFixed(1)}" height="7" rx="3.5" fill="${accent}"/>`
        + bound
      : `<rect x="32" y="56" width="36" height="3" rx="1.5" fill="${accent}"/>`;
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
      + `<text x="50" y="42" text-anchor="middle" font-size="${fit(l.value, 84, 17).toFixed(1)}" font-weight="800" fill="#fff">${escSvg(l.value)}</text>`
      + bar
      + `<text x="50" y="74" text-anchor="middle" font-size="${fit(l.subject, 84, 6.5).toFixed(1)}" font-weight="700" fill="#fff">${escSvg(l.subject)}</text></svg>`;
  } else if (l.grammar === 'list' && l.items.length >= 2) {
    const h = 15, gap = 3, top = 50 - (l.items.length * (h + gap) - gap) / 2;
    // Ink follows the card fill: a dark model/world accent with
    // fixed near-black text was unreadable on its own card.
    const inkFor = (fill: string) => {
      const m = /^#([0-9a-f]{6})$/i.exec(fill.trim());
      if (!m) return '#0B0B10';
      const [r, g, b] = [0, 2, 4].map(k => parseInt(m[1].slice(k, k + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.42 ? '#FFFFFF' : '#0B0B10';
    };
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` + l.items.map((item, k) => {
      const fill = k % 2 ? soft : accent;
      return `<rect x="16" y="${top + k * (h + gap)}" width="68" height="${h}" rx="4" fill="${fill}" opacity="0.92"/>`
      + `<text x="50" y="${top + k * (h + gap) + 10}" text-anchor="middle" font-size="${fit(item, 62, 7).toFixed(1)}" font-weight="800" fill="${inkFor(fill)}">${escSvg(item)}</text>`;
    }).join('') + `</svg>`;
  } else if (l.grammar === 'map' && l.subject) {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
      + `<path d="M14 78 C34 60 40 66 52 50 S76 30 84 22" fill="none" stroke="${soft}" stroke-width="2.5" stroke-dasharray="4 3" stroke-linecap="round"/>`
      + `<circle cx="14" cy="78" r="4" fill="${soft}"/>`
      + `<path d="M84 8c-6 0-10 4-10 9 0 7 10 15 10 15s10-8 10-15c0-5-4-9-10-9z" fill="${accent}"/>`
      + `<circle cx="84" cy="17" r="3.6" fill="#0B0B10"/>`
      + `<text x="50" y="92" text-anchor="middle" font-size="${fit(l.subject, 88, 7.5).toFixed(1)}" font-weight="800" fill="#fff">${escSvg(l.subject)}</text></svg>`;
  } else return null;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}


/** Size ratio (left/right) from the model's spoken measures.
 * Word numbers and unit conversion ("an hour" vs "six
 * minutes" = 10) — the claim sizes the two sides. Only same
 * unit families compare; anything else is honestly 1 (equal),
 * never an invented proportion. */
const WORD_NUM: Record<string, number> = { zero: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, half: 0.5, twice: 2 };
/** Scale words multiply the running amount: hundred/thousand
 * and the Indian-English lakh/crore her scripts actually use.
 * Missing these, "five lakh vs fifty thousand" drew at 0.1
 * instead of 10 — the comparison inverted the claim. */
const MULTIPLIER: Record<string, number> = { hundred: 100, thousand: 1_000, k: 1_000, lakh: 100_000,
  million: 1_000_000, crore: 10_000_000, billion: 1_000_000_000,
  // Larger scales a script speaks (blind probe): "one
  // trillion" against one thousand billion drew 0.083 —
  // trillion was an unknown counted noun, not a scale.
  trillion: 1_000_000_000_000, quadrillion: 1_000_000_000_000_000,
  quintillion: 1_000_000_000_000_000_000,
  sextillion: 1_000_000_000_000_000_000_000,
  septillion: 1_000_000_000_000_000_000_000_000 };
const UNIT: Record<string, [string, number]> = {
  second: ['time', 1], seconds: ['time', 1], sec: ['time', 1], minute: ['time', 60], minutes: ['time', 60],
  hour: ['time', 3600], hours: ['time', 3600], day: ['time', 86400], days: ['time', 86400],
  week: ['time', 604800], weeks: ['time', 604800], fortnight: ['time', 1209600], fortnights: ['time', 1209600],
  month: ['time', 2629800], months: ['time', 2629800], year: ['time', 31557600], years: ['time', 31557600],
  decade: ['time', 315576000], decades: ['time', 315576000], century: ['time', 3155760000], centuries: ['time', 3155760000],
  // A millennium dropped outright (blind probe): decade and
  // century converted, the thousand-year wait drew equal
  // against five hundred years. Colloquial spoken units did
  // the same: quid/bucks/kilos/cc/klicks drew honest-equal
  // against pounds sterling/dollars/kilograms/millilitres/
  // kilometres per hour for want of a conversion.
  millennium: ['time', 31557600000], millennia: ['time', 31557600000],
  quid: ['gbp', 1], buck: ['usd', 1], bucks: ['usd', 1],
  // Colloquial money (blind probe): "a grand" against five
  // hundred dollars, "a tenner" against five pounds and
  // "a fiver" against ten pounds all drew honest-equal.
  // Grand is guarded in parseMeasure/grounding so a grand
  // piano never becomes a thousand dollars.
  grand: ['usd', 1000], tenner: ['gbp', 10], fiver: ['gbp', 5],
  kilo: ['mass', 1], kilos: ['mass', 1],
  cc: ['volume', 0.001],
  klick: ['length', 1000], klicks: ['length', 1000],
  metre: ['length', 1], metres: ['length', 1], meter: ['length', 1], meters: ['length', 1],
  centimetre: ['length', 0.01], centimetres: ['length', 0.01], centimeter: ['length', 0.01], centimeters: ['length', 0.01], cm: ['length', 0.01],
  millimetre: ['length', 0.001], millimetres: ['length', 0.001], mm: ['length', 0.001],
  inch: ['length', 0.0254], inches: ['length', 0.0254], yard: ['length', 0.914], yards: ['length', 0.914],
  kilometre: ['length', 1000], kilometres: ['length', 1000], kilometer: ['length', 1000], kilometers: ['length', 1000],
  km: ['length', 1000], mile: ['length', 1609], miles: ['length', 1609], foot: ['length', 0.305], feet: ['length', 0.305],
  kg: ['mass', 1], kilogram: ['mass', 1], kilograms: ['mass', 1], gram: ['mass', 0.001], grams: ['mass', 0.001],
  tonne: ['mass', 1000], tonnes: ['mass', 1000], ton: ['mass', 1000], tons: ['mass', 1000],
  pound: ['mass', 0.454], pounds: ['mass', 0.454], lb: ['mass', 0.454], lbs: ['mass', 0.454],
  litre: ['volume', 1], litres: ['volume', 1], liter: ['volume', 1], liters: ['volume', 1],
  millilitre: ['volume', 0.001], millilitres: ['volume', 0.001], ml: ['volume', 0.001],
  gallon: ['volume', 3.785], gallons: ['volume', 3.785],
  imperialgallons: ['volume', 4.54609], imperialpints: ['volume', 0.568261],
  imperialquarts: ['volume', 1.13652],
  // Everyday spoken units (blind probe): kitchen volume,
  // South Asian land/weight and colloquial data had no
  // conversion, so "two tablespoons" against three
  // teaspoons, "two cups" against 240 millilitres, "two
  // quintals" against a hundred kilograms, "ten grams"
  // against one tola, "forty katha" against one bigha and
  // "250 megs" against a gigabyte all drew honest-equal.
  // Kitchen: teaspoon 5ml, tablespoon 15ml, cup 240ml.
  // Bengal land: katha 720 sq ft, bigha twenty katha.
  // Tola/bhori 11.6638g; maund forty seer of 933.1g.
  tablespoon: ['volume', 0.015], tablespoons: ['volume', 0.015], tbsp: ['volume', 0.015],
  teaspoon: ['volume', 0.005], teaspoons: ['volume', 0.005], tsp: ['volume', 0.005],
  cup: ['volume', 0.24], cups: ['volume', 0.24],
  quintal: ['mass', 100], quintals: ['mass', 100],
  tola: ['mass', 0.0116638], tolas: ['mass', 0.0116638],
  bhori: ['mass', 0.0116638], bhoris: ['mass', 0.0116638],
  maund: ['mass', 37.3242], maunds: ['mass', 37.3242],
  seer: ['mass', 0.933105], seers: ['mass', 0.933105],
  katha: ['area', 66.8903], kathas: ['area', 66.8903],
  bigha: ['area', 1337.806], bighas: ['area', 1337.806],
  meg: ['data', 1_000_000], megs: ['data', 1_000_000],
  gig: ['data', 1_000_000_000], gigs: ['data', 1_000_000_000],
  acre: ['area', 4047], acres: ['area', 4047], hectare: ['area', 10000], hectares: ['area', 10000],
  rupee: ['inr', 1], rupees: ['inr', 1], rs: ['inr', 1],
  taka: ['bdt', 1], dollar: ['usd', 1], dollars: ['usd', 1],
  euro: ['eur', 1], euros: ['eur', 1], gbp: ['gbp', 1],
  // Subunits are the same money (blind probe): "fifty cents"
  // against "two dollars" drew equal, a quarter claim lost.
  cent: ['usd', 0.01], cents: ['usd', 0.01],
  // "Fifty euro cents" against "one euro" dropped outright
  // (blind probe): plain cent is the dollar subunit, so the
  // euro compound is its own token in the euro family.
  eurocents: ['eur', 0.01],
  pence: ['gbp', 0.01], penny: ['gbp', 0.01],
  paise: ['inr', 0.01], paisa: ['inr', 0.01], poisha: ['bdt', 0.01],
  // Knots and stone are spoken measures too: ten knots
  // against twenty km/h and ten stone against seventy kg
  // both drew equal for want of a conversion.
  knot: ['length-per-time', 1852 / 3600], knots: ['length-per-time', 1852 / 3600],
  stone: ['mass', 6.35029], stones: ['mass', 6.35029],
  // Percentage/basis points sit on the percent scale:
  // "up ten percentage points", "fifty basis points" kept
  // the words with no bar at all.
  percentage: ['share', 1], basis: ['share', 0.01],
  // Spoken units a script actually uses (blind probe):
  // horsepower against kilowatts, carats/milligrams/ounces
  // against grams/pounds, fathoms/light-years/parsecs
  // against metres, fluid ounces/pints against litres and
  // food calories against kilojoules all drew honest-equal
  // for want of a conversion; "ten light years" was dropped
  // outright (compound unit, "light" not measure vocab).
  // A food "calorie" is a kilocalorie on every label.
  horsepower: ['power', 745.7], hp: ['power', 745.7],
  milligram: ['mass', 0.000001], milligrams: ['mass', 0.000001], mg: ['mass', 0.000001],
  microgram: ['mass', 0.000000001], micrograms: ['mass', 0.000000001],
  carat: ['mass', 0.0002], carats: ['mass', 0.0002],
  ounce: ['mass', 0.0283495], ounces: ['mass', 0.0283495], oz: ['mass', 0.0283495],
  fathom: ['length', 1.8288], fathoms: ['length', 1.8288],
  lightyears: ['length', 9.4607e15], parsec: ['length', 3.0857e16], parsecs: ['length', 3.0857e16],
  astronomicalunits: ['length', 1.496e11],
  fluidounces: ['volume', 0.0295735],
  pint: ['volume', 0.473176], pints: ['volume', 0.473176],
  quart: ['volume', 0.946353], quarts: ['volume', 0.946353],
  joule: ['energy', 1], joules: ['energy', 1],
  kilojoule: ['energy', 1000], kilojoules: ['energy', 1000], kj: ['energy', 1000],
  calorie: ['energy', 4184], calories: ['energy', 4184],
  kilocalorie: ['energy', 4184], kilocalories: ['energy', 4184], kcal: ['energy', 4184],
  watt: ['power', 1], watts: ['power', 1], kilowatt: ['power', 1000], kilowatts: ['power', 1000],
  // Data measures (blind probe): no byte/bit units at all,
  // so "five hundred megabytes" against "two gigabytes"
  // parsed as bare counts 500 vs 2 and drew at the clamp,
  // INVERTING the claim; "one terabyte" against "five
  // hundred gigabytes" inverted too, and "ten megabits
  // per second" dropped outright. One data family in
  // bytes (decimal, as labels speak); bits are eighths.
  bit: ['data', 0.125], bits: ['data', 0.125],
  kilobit: ['data', 125], kilobits: ['data', 125],
  megabit: ['data', 125_000], megabits: ['data', 125_000],
  gigabit: ['data', 125_000_000], gigabits: ['data', 125_000_000],
  byte: ['data', 1], bytes: ['data', 1],
  kilobyte: ['data', 1_000], kilobytes: ['data', 1_000], kb: ['data', 1_000],
  megabyte: ['data', 1_000_000], megabytes: ['data', 1_000_000], mb: ['data', 1_000_000],
  gigabyte: ['data', 1_000_000_000], gigabytes: ['data', 1_000_000_000], gb: ['data', 1_000_000_000],
  terabyte: ['data', 1_000_000_000_000], terabytes: ['data', 1_000_000_000_000], tb: ['data', 1_000_000_000_000],
  petabyte: ['data', 1_000_000_000_000_000], petabytes: ['data', 1_000_000_000_000_000],
  // Explicit binary units are not decimal labels (blind
  // probe): "five hundred twelve mebibytes" against "one
  // gibibyte" parsed as 512 against 1 and drew at the clamp,
  // inverting a half claim; gibibytes/tebibytes likewise.
  kibibyte: ['data', 1_024], kibibytes: ['data', 1_024], kib: ['data', 1_024],
  mebibyte: ['data', 1_048_576], mebibytes: ['data', 1_048_576], mib: ['data', 1_048_576],
  gibibyte: ['data', 1_073_741_824], gibibytes: ['data', 1_073_741_824], gib: ['data', 1_073_741_824],
  tebibyte: ['data', 1_099_511_627_776], tebibytes: ['data', 1_099_511_627_776], tib: ['data', 1_099_511_627_776],
  pebibyte: ['data', 1_125_899_906_842_624], pebibytes: ['data', 1_125_899_906_842_624], pib: ['data', 1_125_899_906_842_624],
  kibibit: ['data', 128], kibibits: ['data', 128],
  mebibit: ['data', 131_072], mebibits: ['data', 131_072],
  gibibit: ['data', 134_217_728], gibibits: ['data', 134_217_728],
  tebibit: ['data', 137_438_953_472], tebibits: ['data', 137_438_953_472],
  kbps: ['data-per-time', 125], mbps: ['data-per-time', 125_000], gbps: ['data-per-time', 125_000_000],
  // Frequency (blind probe): hertz drew right only by
  // count coincidence; "revolutions per minute" truncated
  // at the value cap and dropped, "sixty times per
  // second" dropped. rpm/bpm are sixtieths of a hertz.
  hertz: ['frequency', 1], hz: ['frequency', 1],
  kilohertz: ['frequency', 1_000], megahertz: ['frequency', 1_000_000],
  gigahertz: ['frequency', 1_000_000_000], ghz: ['frequency', 1_000_000_000],
  rpm: ['frequency', 1 / 60], bpm: ['frequency', 1 / 60],
  // Spelled compound rates (blind probe): frames/dots/
  // pixels/words/breaths per… dropped for want of a family;
  // fps is a frequency, dpi/ppi one print density.
  fps: ['frequency', 1],
  dpi: ['print-density', 1], ppi: ['print-density', 1],
  wpm: ['word-rate', 1], breathrate: ['breath-rate', 1],
  // Battery charge (blind probe): "five thousand milliamp
  // hours" against "five amp hours" dropped outright.
  mah: ['charge', 3.6], amphours: ['charge', 3_600],
  coulomb: ['charge', 1], coulombs: ['charge', 1],
  kilowatthours: ['energy', 3_600_000], kwh: ['energy', 3_600_000],
  watthours: ['energy', 3_600], milliwatthours: ['energy', 3.6],
  megawatthours: ['energy', 3_600_000_000],
  gigawatthours: ['energy', 3_600_000_000_000],
  megawatt: ['power', 1_000_000], megawatts: ['power', 1_000_000],
  // Physical/science units a script speaks (blind probe):
  // pressure, angle, voltage, current, resistance and force
  // had no family at all, so "ten psi" against "one bar",
  // "five hundred millivolts" against "one volt" and "five
  // hundred newtons" against "one kilonewton" parsed as bare
  // counts and drew at the clamp or inverted. SI prefixes on
  // the units already here (decilitres, micrometres,
  // milliwatts, milliseconds) did the same.
  millisecond: ['time', 0.001], milliseconds: ['time', 0.001], ms: ['time', 0.001],
  microsecond: ['time', 0.000001], microseconds: ['time', 0.000001],
  nanosecond: ['time', 0.000000001], nanoseconds: ['time', 0.000000001],
  decimetre: ['length', 0.1], decimetres: ['length', 0.1],
  decilitre: ['volume', 0.1], decilitres: ['volume', 0.1],
  deciliter: ['volume', 0.1], deciliters: ['volume', 0.1],
  centilitre: ['volume', 0.01], centilitres: ['volume', 0.01],
  centiliter: ['volume', 0.01], centiliters: ['volume', 0.01],
  microlitre: ['volume', 0.000001], microlitres: ['volume', 0.000001],
  microliter: ['volume', 0.000001], microliters: ['volume', 0.000001],
  hectolitre: ['volume', 100], hectolitres: ['volume', 100],
  hectoliter: ['volume', 100], hectoliters: ['volume', 100],
  micrometre: ['length', 0.000001], micrometres: ['length', 0.000001],
  micrometer: ['length', 0.000001], micrometers: ['length', 0.000001],
  nanometre: ['length', 0.000000001], nanometres: ['length', 0.000000001],
  nanometer: ['length', 0.000000001], nanometers: ['length', 0.000000001],
  picometre: ['length', 0.000000000001], picometres: ['length', 0.000000000001],
  picometer: ['length', 0.000000000001], picometers: ['length', 0.000000000001],
  nanogram: ['mass', 0.000000000001], nanograms: ['mass', 0.000000000001],
  picogram: ['mass', 0.000000000000001], picograms: ['mass', 0.000000000000001],
  milliwatt: ['power', 0.001], milliwatts: ['power', 0.001],
  gigawatt: ['power', 1_000_000_000], gigawatts: ['power', 1_000_000_000],
  terawatt: ['power', 1_000_000_000_000], terawatts: ['power', 1_000_000_000_000],
  millijoule: ['energy', 0.001], millijoules: ['energy', 0.001],
  megajoule: ['energy', 1_000_000], megajoules: ['energy', 1_000_000],
  gigajoule: ['energy', 1_000_000_000], gigajoules: ['energy', 1_000_000_000],
  terajoule: ['energy', 1_000_000_000_000], terajoules: ['energy', 1_000_000_000_000],
  pascal: ['pressure', 1], pascals: ['pressure', 1], pa: ['pressure', 1],
  hectopascal: ['pressure', 100], hectopascals: ['pressure', 100], hpa: ['pressure', 100],
  kilopascal: ['pressure', 1_000], kilopascals: ['pressure', 1_000], kpa: ['pressure', 1_000],
  megapascal: ['pressure', 1_000_000], megapascals: ['pressure', 1_000_000], mpa: ['pressure', 1_000_000],
  bar: ['pressure', 100_000], bars: ['pressure', 100_000],
  millibar: ['pressure', 100], millibars: ['pressure', 100],
  atmosphere: ['pressure', 101_325], atmospheres: ['pressure', 101_325], atm: ['pressure', 101_325],
  psi: ['pressure', 6_894.757], mmhg: ['pressure', 133.322], inhg: ['pressure', 3_386.39],
  newton: ['force', 1], newtons: ['force', 1],
  millinewton: ['force', 0.001], millinewtons: ['force', 0.001],
  kilonewton: ['force', 1_000], kilonewtons: ['force', 1_000],
  meganewton: ['force', 1_000_000], meganewtons: ['force', 1_000_000],
  volt: ['voltage', 1], volts: ['voltage', 1],
  millivolt: ['voltage', 0.001], millivolts: ['voltage', 0.001],
  microvolt: ['voltage', 0.000001], microvolts: ['voltage', 0.000001],
  kilovolt: ['voltage', 1_000], kilovolts: ['voltage', 1_000],
  megavolt: ['voltage', 1_000_000], megavolts: ['voltage', 1_000_000],
  amp: ['current', 1], amps: ['current', 1],
  ampere: ['current', 1], amperes: ['current', 1],
  milliamp: ['current', 0.001], milliamps: ['current', 0.001],
  milliampere: ['current', 0.001], milliamperes: ['current', 0.001],
  microamp: ['current', 0.000001], microamps: ['current', 0.000001],
  microampere: ['current', 0.000001], microamperes: ['current', 0.000001],
  kiloamp: ['current', 1_000], kiloamps: ['current', 1_000],
  kiloampere: ['current', 1_000], kiloamperes: ['current', 1_000],
  ohm: ['resistance', 1], ohms: ['resistance', 1],
  milliohm: ['resistance', 0.001], milliohms: ['resistance', 0.001],
  kiloohm: ['resistance', 1_000], kiloohms: ['resistance', 1_000],
  kilohm: ['resistance', 1_000], kilohms: ['resistance', 1_000],
  megaohm: ['resistance', 1_000_000], megaohms: ['resistance', 1_000_000],
  mpssq: ['acceleration', 1], fpssq: ['acceleration', 0.3048],
  gforce: ['acceleration', 9.80665],
  // Concentration shares sit on the percent scale:
  // "five hundred parts per million" dropped outright and
  // drew at the clamp against "one percent" (a 0.05 claim).
  ppm: ['share', 0.0001], ppb: ['share', 0.0000001],
  percent: ['share', 1], '%': ['share', 1],
  // Abbreviated/compound forms a script actually speaks:
  // "36 km/h", "10 m/s", "60 mph" are speeds, one family.
  m: ['length', 1], h: ['time', 3600], hr: ['time', 3600], hrs: ['time', 3600],
  s: ['time', 1], mph: ['length-per-time', 0.44704],
  kmph: ['length-per-time', 1000 / 3600], kph: ['length-per-time', 1000 / 3600],
  sqm: ['area', 1], sqkm: ['area', 1_000_000],
  degree: ['degree', 1], degrees: ['degree', 1],
  radian: ['degree', 57.29577951308232], radians: ['degree', 57.29577951308232],
  arcminute: ['degree', 1 / 60], arcminutes: ['degree', 1 / 60],
  arcsecond: ['degree', 1 / 3600], arcseconds: ['degree', 1 / 3600],
  gradian: ['degree', 0.9], gradians: ['degree', 0.9],
  revolution: ['degree', 360], revolutions: ['degree', 360],
  // One temperature family, amount in Celsius: separate
  // celsius/fahrenheit families drew every cross-scale
  // comparison honest-equal ("ten degrees celsius" against
  // "eighty-six degrees fahrenheit" at the same size).
  // Fahrenheit/Kelvin carry an offset, applied in
  // parseMeasure — a bare factor cannot express it.
  celsius: ['temperature', 1], fahrenheit: ['temperature', 5 / 9],
  kelvin: ['temperature', 1],
  // Torque, luminance, illuminance, density, Mach and fuel
  // use (blind probe): none had a family, so newton metres
  // dropped, nits/candela-per-square-metre and lux/foot-
  // candles drew equal, density inverted at the clamp, and
  // "mach two" against km/h drew equal. Fuel economy is an
  // inverse pair — mpg and km/litre convert reciprocally to
  // litres per hundred kilometres in parseMeasure, like the
  // temperature offset; a bare factor cannot express it.
  newtonmetres: ['torque', 1], poundfeet: ['torque', 1.35582],
  nit: ['luminance', 1], nits: ['luminance', 1],
  candelapersqm: ['luminance', 1],
  footlambert: ['luminance', 3.426], footlamberts: ['luminance', 3.426],
  lux: ['illuminance', 1], footcandles: ['illuminance', 10.7639],
  gpcubiccm: ['density', 1000], kgcubicm: ['density', 1],
  lbcubicft: ['density', 16.0185], gpl: ['density', 1], kgpl: ['density', 1000],
  // Prefixed concentration (blind probe): "five milligrams
  // per litre" against "five grams per litre" drew equal
  // for a thousandfold claim.
  mgpl: ['density', 0.001], ugpl: ['density', 0.000001],
  mgpcubicm: ['density', 0.000001], gpcubicm: ['density', 0.001],
  mach: ['length-per-time', 340.3],
  mpgfuel: ['fuel-use', 1], lphundredkm: ['fuel-use', 1], kmpl: ['fuel-use', 1],
  // Log-scale units (blind probe): the entries exist so the
  // grounding scan sees the words; parseMeasure converts
  // them exponentially, like the temperature offset — a
  // bare factor cannot express a logarithm.
  decibel: ['sound-intensity', 1], decibels: ['sound-intensity', 1],
  db: ['sound-intensity', 1], ph: ['acidity', 1],
  // Named scales (blind probe): entries so the grounding
  // scan sees the words; parseMeasure converts each to its
  // underlying quantity (quake energy, aperture light,
  // wind speed, pixel area) — a bare factor cannot.
  richter: ['quake-energy', 1], beaufort: ['wind-speed', 1],
  fstop: ['aperture-light', 1], pixelheight: ['pixel-area', 1],
  // Context-named scales (blind probe): entries so the
  // grounding scan sees the words; parseMeasure converts
  // star magnitude to brightness (inverse log), photographic
  // stops to a light/darkness factor (each stop doubles),
  // and hurricane category to representative wind speed.
  starmagnitude: ['star-brightness', 1],
  stopbright: ['exposure-light', 1], stopdark: ['exposure-darkness', 1],
  hurricanecategory: ['hurricane-wind', 1],
  // Lumens and candela are different quantities (blind
  // probe): bare counts drew "five hundred lumens" against
  // "one candela" at the clamp. Separate families draw
  // cross-quantity comparisons honest-equal; same-unit
  // ratios stay exact. Dioptres likewise.
  lumen: ['luminous-flux', 1], lumens: ['luminous-flux', 1],
  candela: ['luminous-intensity', 1],
  dioptre: ['lens-power', 1], dioptres: ['lens-power', 1],
  diopter: ['lens-power', 1], diopters: ['lens-power', 1],
  // Count-noun rates (blind probe): "five hundred people
  // per square kilometre", "ten homes per hectare" and
  // "ten deaths per hundred thousand people" dropped
  // outright and drew equal — the head noun was not measure
  // vocab, so no spoken span could reassemble the claim.
  // Each counted thing is its own family, so people-per-area
  // never sizes against homes-per-area, and a per-capita
  // figure never sizes against a per-household one; capita
  // and person are the same denominator.
  people: ['people-count', 1], person: ['people-count', 1],
  persons: ['people-count', 1], capita: ['people-count', 1],
  resident: ['residents-count', 1], residents: ['residents-count', 1],
  inhabitant: ['inhabitants-count', 1], inhabitants: ['inhabitants-count', 1],
  household: ['households-count', 1], households: ['households-count', 1],
  home: ['homes-count', 1], homes: ['homes-count', 1],
  house: ['homes-count', 1], houses: ['homes-count', 1],
  family: ['families-count', 1], families: ['families-count', 1],
  student: ['students-count', 1], students: ['students-count', 1],
  pupil: ['students-count', 1], pupils: ['students-count', 1],
  teacher: ['teachers-count', 1], teachers: ['teachers-count', 1],
  doctor: ['doctors-count', 1], doctors: ['doctors-count', 1],
  nurse: ['nurses-count', 1], nurses: ['nurses-count', 1],
  patient: ['patients-count', 1], patients: ['patients-count', 1],
  child: ['children-count', 1], children: ['children-count', 1],
  worker: ['workers-count', 1], workers: ['workers-count', 1],
  job: ['jobs-count', 1], jobs: ['jobs-count', 1],
  car: ['cars-count', 1], cars: ['cars-count', 1],
  vehicle: ['vehicles-count', 1], vehicles: ['vehicles-count', 1],
  tree: ['trees-count', 1], trees: ['trees-count', 1],
  death: ['deaths-count', 1], deaths: ['deaths-count', 1],
  birth: ['births-count', 1], births: ['births-count', 1],
  case: ['cases-count', 1], cases: ['cases-count', 1],
  infection: ['infections-count', 1], infections: ['infections-count', 1],
  hospital: ['hospitals-count', 1], hospitals: ['hospitals-count', 1],
  school: ['schools-count', 1], schools: ['schools-count', 1],
  classroom: ['classrooms-count', 1], classrooms: ['classrooms-count', 1],
  bed: ['beds-count', 1], beds: ['beds-count', 1],
  passenger: ['passengers-count', 1], passengers: ['passengers-count', 1],
  visitor: ['visitors-count', 1], visitors: ['visitors-count', 1],
  tourist: ['tourists-count', 1], tourists: ['tourists-count', 1],
  farmer: ['farmers-count', 1], farmers: ['farmers-count', 1],
  adult: ['adults-count', 1], adults: ['adults-count', 1],
  baby: ['babies-count', 1], babies: ['babies-count', 1],
  shop: ['shops-count', 1], shops: ['shops-count', 1],
  business: ['businesses-count', 1], businesses: ['businesses-count', 1],
  company: ['companies-count', 1], companies: ['companies-count', 1],
  book: ['books-count', 1], books: ['books-count', 1],
  phone: ['phones-count', 1], phones: ['phones-count', 1],
  man: ['men-count', 1], men: ['men-count', 1],
  woman: ['women-count', 1], women: ['women-count', 1],
};
const RELATIVE_MEASURE: Record<string, number> = { twice: 2, double: 2, doubled: 2, triple: 3, tripled: 3, quadrupled: 4, half: 0.5, halved: 0.5, quarter: 0.25, once: 1 };
function parseMeasure(v: string | null): { family: string; amount: number; relative: boolean;
  factor: number; low?: number; high?: number; temp?: string } | null {
  const toCelsius = (amt: number, scale?: string) =>
    scale === 'fahrenheit' ? (amt - 32) * 5 / 9
    : scale === 'kelvin' ? amt - 273.15 : amt;
  if (!v) return null;
  // Hyphens split ("twenty-five" is two number words); a digit
  // may carry its unit ("5kg", "3.5%").
  let tokens: string[] = normalizeCompoundUnits(expandDashRange(v.toLowerCase(), 'to').replace(/,/g, '')
    .replace(/\bper\s+cent\b/g, 'percent').replace(/\//g, ' per ')
    .replace(/(^|\s)-\s*(?=\d)/g, '$1minus '))
    .replace(/₹/g, ' rupee ').replace(/\$/g, ' dollar ')
    .replace(/€/g, ' euro ').replace(/£/g, ' gbp ')
    .match(/[a-z]+|\d+(?:\.\d+)?|%/g) ?? [];
  // "Ten below zero" is a signed temperature, not a count
  // of ten plus a zero (blind probe): it sized by count
  // luck against five below zero and drew equal against
  // five degrees celsius. No scale spoken reads Celsius,
  // the scale below-zero narration uses; an explicit
  // fahrenheit/celsius tail keeps its own scale.
  if (tokens.length >= 3 && tokens[tokens.length - 2] === 'below' &&
      tokens[tokens.length - 1] === 'zero') {
    tokens = tokens.slice(0, -2);
    if (!tokens.some(t => /^(celsius|fahrenheit|kelvin)$/.test(t))) {
      if (tokens[tokens.length - 1] === 'degrees' ||
          tokens[tokens.length - 1] === 'degree')
        tokens = [...tokens, 'celsius'];
      else tokens = [...tokens, 'degrees', 'celsius'];
    }
    if (tokens[0] !== 'minus' && tokens[0] !== 'negative')
      tokens = ['minus', ...tokens];
  }
  // A grand is a thousand dollars only as money (blind
  // probe): "a grand piano" must never parse as a price,
  // so grand counts only closing the measure (dollars may
  // follow) after a plain amount or half/quarter of one.
  if (tokens.includes('grand')) {
    const at = tokens.indexOf('grand');
    const tail = tokens.slice(at + 1);
    const head = tokens.slice(0, at);
    const headOk = /^(half|quarter)( a| an)?$/.test(head.join(' ')) ||
      (() => { const h = parseMeasure(head.join(' '));
        return h?.family === 'count' && h.amount > 0; })();
    if (!headOk || !(tail.length === 0 ||
        (tail.length === 1 && /^(dollars?|bucks?)$/.test(tail[0]))))
      return null;
  }
  // Log scales are not linear amounts (blind probe):
  // "thirty decibels" against "sixty decibels" drew 0.5 for
  // a sound-intensity ratio of 1/1000, "magnitude six"
  // against "magnitude seven" drew 0.941 (the order-of-
  // magnitude branch added ten to each) for an energy ratio
  // of 1/31.6, and "pH three" against "pH six" drew 0.5
  // when the lower pH is a thousand times more acidic —
  // the claim's direction itself lost. Convert to the
  // underlying quantity, like the temperature offset.
  // "Six orders of magnitude" is not an earthquake: the
  // magnitude word must lead its number, with no "orders".
  {
    // Named scales share the same trap (blind probe):
    // "six on the Richter scale" against seven drew 0.857
    // linear and equal against "magnitude six" (different
    // family), "f two point eight" against "f five point
    // six" drew 0.5 when the smaller f-number admits four
    // times the light, "beaufort six" against twelve drew
    // 0.5 for a wind-speed ratio of 0.354, and "720p"
    // against "1080p" drew 0.667 linear for a pixel-area
    // claim of 0.444 ("seven twenty p" summed to 27).
    const logKind = tokens.some(t => t === 'decibel' || t === 'decibels' || t === 'db')
      ? 'sound-intensity'
      : tokens.includes('starmagnitude') ? 'star-brightness'
      : tokens.includes('stopbright') ? 'exposure-light'
      : tokens.includes('stopdark') ? 'exposure-darkness'
      : tokens.includes('hurricanecategory') ? 'hurricane-wind'
      : tokens.includes('ph') ? 'acidity'
      : tokens.includes('richter') ||
        (tokens.includes('magnitude') && !tokens.includes('orders') &&
          (tokens[0] === 'magnitude' ||
           tokens.some(t => t === 'earthquake' || t === 'quake'))) ? 'quake-energy'
      : tokens.includes('beaufort') ? 'wind-speed'
      : tokens.includes('fstop') ? 'aperture-light'
      : tokens.includes('pixelheight') || tokens[tokens.length - 1] === 'p'
        ? 'pixel-area'
      : null;
    if (logKind) {
      // Spoken pixel height ("seven twenty p", "ten eighty
      // p", "twenty one sixty p"): the head is hundreds,
      // the trailing tens word is the remainder — summing
      // the words gave 27 against 90.
      if (logKind === 'pixel-area' && tokens[tokens.length - 1] === 'p' &&
          !tokens.includes('pixelheight')) {
        const head = tokens.slice(0, -2), tail = tokens[tokens.length - 2];
        const tailVal = tail in WORD_NUM ? WORD_NUM[tail] : NaN;
        const headParsed = head.length ? parseMeasure(head.join(' ')) : null;
        const height = headParsed?.family === 'count' &&
            headParsed.amount >= 1 && headParsed.amount <= 30 &&
            tailVal >= 20 && tailVal <= 90 && tailVal % 10 === 0
          ? headParsed.amount * 100 + tailVal
          : parseMeasure(tokens.slice(0, -1).join(' '))?.amount;
        if (height && height > 0)
          return { family: logKind, relative: false, factor: 1,
            amount: height * height };
        return null;
      }
      const numToks = tokens.filter(t =>
        !/^(decibels?|db|ph|magnitude|richter|beaufort|fstop|pixelheight|starmagnitude|stopbright|stopdark|hurricanecategory|earthquake|quake|of)$/.test(t));
      const n = numToks.length ? parseMeasure(numToks.join(' ')) : null;
      // A hurricane category is one to five; anything else
      // is not the scale and must not size as wind.
      if (logKind === 'hurricane-wind' &&
          !(n?.family === 'count' && Number.isInteger(n.amount) &&
            n.amount >= 1 && n.amount <= 5))
        return null;
      if (n?.family === 'count' && Number.isFinite(n.amount) &&
          (logKind !== 'aperture-light' || n.amount > 0))
        return { family: logKind, relative: false, factor: 1,
          amount: logKind === 'sound-intensity' ? 10 ** (n.amount / 10)
            // Star brightness is an inverse log: five
            // magnitudes are a hundredfold, smaller is
            // brighter — linear drew the claim backwards.
            : logKind === 'star-brightness' ? 10 ** (-0.4 * n.amount)
            // Each photographic stop doubles the light (or
            // the darkness): three stops against one is a
            // fourfold claim, not threefold.
            : logKind === 'exposure-light' || logKind === 'exposure-darkness'
              ? 2 ** n.amount
            // Representative sustained wind (mph) per
            // Saffir–Simpson category; category five is
            // open-ended, taken at 170.
            : logKind === 'hurricane-wind'
              ? [0, 85, 103, 120, 143, 170][n.amount]
            : logKind === 'acidity' ? 10 ** -n.amount
            : logKind === 'quake-energy' ? 10 ** (1.5 * n.amount)
            : logKind === 'wind-speed' ? Math.abs(n.amount) ** 1.5
            : logKind === 'aperture-light' ? 1 / (n.amount * n.amount)
            : n.amount * n.amount };
      return null;
    }
  }
  // A spoken span ("forty to fifty percent", "minus five to
  // five degrees") is a range, not a sum: parse each end and
  // carry low/high; amount is the midpoint for sizing. The
  // "between forty and fifty percent" form summed to ninety
  // here, so a denied range was never even located.
  // A spoken power is a count, not a range (blind probe):
  // "ten to the sixth power" hit the "to" range branch and
  // drew at the clamp against one million, inverting an
  // equal claim; "two to the power of ten" likewise.
  // Scientific notation is the same claim with a coefficient
  // (blind probe): "three times ten to the eighth" against
  // three hundred million drew at the clamp, "three times
  // ten to the power of eight" at the opposite clamp,
  // "ten to the minus three" against one thousandth drew
  // 3.5 (a range midpoint), and with a unit — "three times
  // ten to the eighth metres per second", the speed of
  // light as scripts speak it — drew 3. Bare squared/cubed
  // and roots did the same: "ten squared" against one
  // hundred drew 0.1, "cube root of twenty seven" against
  // three drew 9. A unit after the exponent sizes in that
  // unit's family; "five metres squared" is untouched
  // (the unit leads, the shape branch below owns it).
  {
    const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4,
      fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
      eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15,
      sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19,
      twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, hundredth: 100 };
    const ORD_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40,
      fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
    // Exponent at tokens[at]: ordinal ("eighth", "twenty
    // third"), signed number ("minus three", "eight",
    // "three point five"). Returns value and tokens used.
    const exponentAt = (at: number): { exp: number; used: number } | null => {
      let i = at, sign = 1;
      if (tokens[i] === 'minus' || tokens[i] === 'negative') { sign = -1; i++; }
      if (tokens[i] in ORD_TENS && tokens[i + 1] in ORD && ORD[tokens[i + 1]] < 10)
        return { exp: sign * (ORD_TENS[tokens[i]] + ORD[tokens[i + 1]]), used: i - at + 2 };
      if (tokens[i] in ORD)
        return { exp: sign * ORD[tokens[i]], used: i - at + 1 };
      const numish = (t: string | undefined) => t !== undefined &&
        (/^\d+(?:\.\d+)?$/.test(t) || t in MULTIPLIER || t === 'point' ||
         (t in WORD_NUM && !/^(a|an|half|twice)$/.test(t)));
      let end = i;
      while (end < tokens.length && end - i < 6 && numish(tokens[end])) end++;
      if (end === i) return null;
      const p = parseMeasure(tokens.slice(i, end).join(' '));
      return p?.family === 'count' && Number.isFinite(p.amount)
        ? { exp: sign * p.amount, used: end - at } : null;
    };
    const withTail = (amount: number, tail: string[]) => {
      if (!tail.length)
        return { family: 'count', amount, relative: false, factor: 1 };
      const t = parseMeasure(['one', ...tail].join(' '));
      return t && t.amount > 0
        ? { family: t.family, amount: amount * t.amount, relative: false, factor: t.factor }
        : null;
    };
    // Roots: "(the) square/cube root of <count>".
    const rootAt = tokens.indexOf('root');
    if (rootAt > 0 && tokens[rootAt + 1] === 'of' &&
        /^(square|cube)$/.test(tokens[rootAt - 1]) &&
        (rootAt === 1 || (rootAt === 2 && tokens[0] === 'the'))) {
      const inner = parseMeasure(tokens.slice(rootAt + 2).join(' '));
      if (inner?.family === 'count' && inner.amount > 0)
        return { family: 'count', relative: false, factor: 1,
          amount: tokens[rootAt - 1] === 'square'
            ? Math.sqrt(inner.amount) : Math.cbrt(inner.amount) };
      return null;
    }
    // Bare squared/cubed: "<count> squared|cubed".
    if (/^(squared|cubed)$/.test(tokens[tokens.length - 1]) && tokens.length > 1) {
      const inner = parseMeasure(tokens.slice(0, -1).join(' '));
      if (inner?.family === 'count' && inner.amount > 0)
        return { family: 'count', relative: false, factor: 1,
          amount: inner.amount ** (tokens[tokens.length - 1] === 'squared' ? 2 : 3) };
    }
    // Power, with an optional coefficient: "[coeff times]
    // base to the [power of] exponent [power] [unit tail]".
    const toAtPow = tokens.findIndex((t, i) => t === 'to' && tokens[i + 1] === 'the');
    if (toAtPow > 0) {
      const timesAt = tokens.indexOf('times');
      const coeffToks = timesAt > 0 && timesAt < toAtPow
        ? tokens.slice(0, timesAt) : null;
      const baseToks = coeffToks ? tokens.slice(timesAt + 1, toAtPow)
        : tokens.slice(0, toAtPow);
      const coeff = coeffToks ? parseMeasure(coeffToks.join(' ')) : null;
      const base = parseMeasure(baseToks.join(' '));
      let at = toAtPow + 2;
      if (tokens[at] === 'power' && tokens[at + 1] === 'of') at += 2;
      const ex = exponentAt(at);
      if (base?.family === 'count' && base.amount > 0 && ex &&
          (!coeffToks || (coeff?.family === 'count' && coeff.amount > 0))) {
        let tailAt = at + ex.used;
        if (tokens[tailAt] === 'power') tailAt++;
        const amount = (coeff?.amount ?? 1) * base.amount ** ex.exp;
        if (Number.isFinite(amount) && amount > 0)
          return withTail(amount, tokens.slice(tailAt));
        return null;
      }
    }
  }
  // A spoken "X by Y" is an aspect or a dimension, never a
  // sum (blind probe): "sixteen by nine" against "four by
  // three" added 25 against 7 and drew 3.571 for a 1.333
  // claim, "nine by sixteen" against "sixteen by nine" drew
  // equal, and unit dimensions ("ten by eight inches"
  // against "five by four inches") dropped outright. Small
  // unitless sides are an aspect (width/height, like the
  // colon and spoken-to forms); a length unit makes it an
  // area in square metres; large unitless sides are pixel
  // dimensions and size by their area.
  const byAt = tokens.indexOf('by');
  if (byAt > 0 && byAt < tokens.length - 1 &&
      !/^(multiplied|divided)$/.test(tokens[byAt - 1])) {
    const a = parseMeasure(tokens.slice(0, byAt).join(' '));
    const b = parseMeasure(tokens.slice(byAt + 1).join(' '));
    if (a && b && a.amount > 0 && b.amount > 0) {
      if (a.family === 'count' && b.family === 'count')
        return a.amount <= 32 && b.amount <= 32
          ? { family: 'aspect', amount: a.amount / b.amount, relative: false, factor: 1 }
          : { family: 'dimension-area', amount: a.amount * b.amount, relative: false, factor: 1 };
      if (a.family === 'length' && b.family === 'length')
        return { family: 'area', amount: a.amount * b.amount, relative: false, factor: 1 };
      if (a.family === 'count' && b.family === 'length')
        return { family: 'area', amount: a.amount * b.factor * b.amount, relative: false, factor: 1 };
      if (a.family === 'length' && b.family === 'count')
        return { family: 'area', amount: a.amount * b.amount * a.factor, relative: false, factor: 1 };
    }
  }
  const betweenAt = tokens.indexOf('between');
  if (betweenAt >= 0 && betweenAt <= 2) {
    const andAt = tokens.indexOf('and', betweenAt + 1);
    if (andAt > betweenAt + 1 && andAt < tokens.length - 1) {
      const a = parseMeasure(tokens.slice(betweenAt + 1, andAt).join(' '));
      const b = parseMeasure(tokens.slice(andAt + 1).join(' '));
      if (a && b && (a.family === 'count' || b.family === 'count' || a.family === b.family)) {
        const family = a.family !== 'count' ? a.family : b.family;
        const factor = a.family !== 'count' ? a.factor : b.factor;
        const amtA = a.family === 'count'
          ? (family === 'temperature' ? toCelsius(a.amount, b.temp) : a.amount * factor)
          : a.amount;
        const amtB = b.family === 'count'
          ? (family === 'temperature' ? toCelsius(b.amount, a.temp) : b.amount * factor)
          : b.amount;
        return { family, amount: (amtA + amtB) / 2, relative: false, factor,
          temp: a.temp ?? b.temp,
          low: Math.min(amtA, amtB), high: Math.max(amtA, amtB) };
      }
    }
  }
  const toAt = tokens.indexOf('to');
  if (toAt > 0 && toAt < tokens.length - 1) {
    const a = parseMeasure(tokens.slice(0, toAt).join(' '));
    const b = parseMeasure(tokens.slice(toAt + 1).join(' '));
    if (a && b && (a.family === 'count' || b.family === 'count' || a.family === b.family)) {
      const family = a.family !== 'count' ? a.family : b.family;
      const factor = a.family !== 'count' ? a.factor : b.factor;
      const amtA = a.family === 'count'
        ? (family === 'temperature' ? toCelsius(a.amount, b.temp) : a.amount * factor)
        : a.amount;
      const amtB = b.family === 'count'
        ? (family === 'temperature' ? toCelsius(b.amount, a.temp) : b.amount * factor)
        : b.amount;
      return { family, amount: (amtA + amtB) / 2, relative: false, factor,
        temp: a.temp ?? b.temp,
        low: Math.min(amtA, amtB), high: Math.max(amtA, amtB) };
    }
  }
  // A spoken fraction is a share (blind probe): "one in five"
  // added one and five into a count of six, "three out of
  // four" into seven — the data scene showed the words with
  // no proportion bar, and against "fifty percent" the sides
  // drew equal. Fraction words with a numerator ("three
  // quarters", "one fifth") are shares too; with a unit
  // ("three quarters of a metre") they stay lengths below.
  const inAt = tokens.indexOf('in');
  const outAt = tokens.indexOf('out');
  const fracAt = inAt > 0 ? inAt : (outAt > 0 && tokens[outAt + 1] === 'of' ? outAt : -1);
  if (fracAt > 0) {
    // A counted noun may close either side (blind probe):
    // "three out of four people" against one out of two
    // summed to seven against three (2.333 for a 1.5 claim)
    // because people is a count unit and blocked the share
    // branch; "three out of ten wells" likewise summed.
    // Both sides must still be counts of the same thing —
    // a length denominator stays a length below.
    const numSide = parseMeasure(tokens.slice(0, fracAt).join(' '));
    const denSide = parseMeasure(tokens.slice(fracAt + (tokens[fracAt] === 'out' ? 2 : 1)).join(' '));
    const isCount = (f: string | undefined) =>
      f === 'count' || (f?.endsWith('-count') ?? false);
    // A verb between the amount and "in" is not a counted
    // noun phrase: "one well stood in five villages" is a
    // distribution, not a one-in-five share, and its span
    // truncated at "five" grounded the invented share. Two
    // or more words after the amount must end in a plural
    // (or count-unit) head — "three dairy goats out of…".
    const sideOk = (side: string[]) => {
      const words = side.filter(t => /^[a-z]+$/.test(t) &&
        !(t in WORD_NUM) && !(t in MULTIPLIER) && t !== 'every' && t !== 'and');
      if (words.length < 2) return true;
      const head = words[words.length - 1];
      return /(?:s|people|men|women|children)$/.test(head) ||
        (head in UNIT && UNIT[head][0].endsWith('-count'));
    };
    if (numSide && denSide && isCount(numSide.family) && isCount(denSide.family) &&
        sideOk(tokens.slice(0, fracAt)) &&
        sideOk(tokens.slice(fracAt + (tokens[fracAt] === 'out' ? 2 : 1))) &&
        (numSide.family === 'count' || denSide.family === 'count' ||
          numSide.family === denSide.family) &&
        numSide.amount > 0 && denSide.amount >= numSide.amount)
      return { family: 'share', amount: numSide.amount / denSide.amount * 100,
        relative: false, factor: 1 };
  }
  // Every ordinal denominator a script speaks, not just the
  // common ones (blind probe): "a sixth/seventh/ninth of
  // that" was dropped or drew equal, "five sixths" and
  // "seven eighths" parsed as bare counts against mass and
  // drew equal, "a sixth of the wells" demoted the data
  // scene — only half/quarter/third/fifth/tenth existed.
  const DENOM: Record<string, number> = { half: 2, halves: 2, quarter: 4, quarters: 4,
    third: 3, thirds: 3, fourth: 4, fourths: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6,
    seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9, tenth: 10, tenths: 10,
    eleventh: 11, elevenths: 11, twelfth: 12, twelfths: 12, thirteenth: 13, thirteenths: 13,
    fourteenth: 14, fourteenths: 14, fifteenth: 15, fifteenths: 15, sixteenth: 16, sixteenths: 16,
    seventeenth: 17, seventeenths: 17, eighteenth: 18, eighteenths: 18,
    nineteenth: 19, nineteenths: 19, twentieth: 20, twentieths: 20,
    hundredth: 100, hundredths: 100, thousandth: 1000, thousandths: 1000,
    millionth: 1000000, millionths: 1000000, billionth: 1000000000, billionths: 1000000000 };
  // A computed quantity is a product/quotient, not a sum
  // (blind probe): "five packs of six bottles" against
  // thirty bottles added 5 + 6 and drew 0.367 for an equal
  // claim, "four rows of five seats" 0.45, "half of twenty"
  // and "a quarter of one hundred" drew at the clamp,
  // "ten percent of two hundred" against ten drew 1.2 for
  // a twofold claim, "three times four" dropped outright,
  // "four multiplied by five" hit the aspect branch, and
  // "twenty divided by four" summed to 24. Grouped things
  // multiply their contents, a fraction/percent of a stated
  // quantity takes that part of it, and spoken arithmetic
  // computes. A share of an unstated whole ("a quarter of
  // that") still falls through as a factor below.
  {
    const ofAt = tokens.indexOf('of');
    if (ofAt > 0 && ofAt < tokens.length - 1) {
      const CONTAINER = /^(packs?|rows?|groups?|box(?:es)?|crates?|bags?|baskets?|sets?|bundles?|stacks?|piles?|teams?|class(?:es)?|shelves|shelf|trays?|cartons?|cases?|bottles?|jars?|tins?|cans?|buckets?|barrels?|sacks?)$/;
      if (CONTAINER.test(tokens[ofAt - 1])) {
        const head = parseMeasure(tokens.slice(0, ofAt - 1).join(' '));
        const inner = parseMeasure(tokens.slice(ofAt + 1).join(' '));
        if (head && (head.family === 'count' || head.family.endsWith('-count')) &&
            head.amount > 0 && inner && inner.family !== 'share' &&
            !inner.relative && inner.amount > 0)
          return { family: inner.family, amount: head.amount * inner.amount,
            relative: false, factor: inner.factor };
      }
      const shareSide = parseMeasure(tokens.slice(0, ofAt).join(' '));
      const whole = parseMeasure(tokens.slice(ofAt + 1).join(' '));
      const frac = shareSide?.family === 'share' ? shareSide.amount / 100
        : shareSide?.relative && shareSide.amount > 0 && shareSide.amount < 1
          ? shareSide.amount : null;
      if (frac !== null && whole && whole.amount > 0 && !whole.relative)
        return { family: whole.family, amount: frac * whole.amount,
          relative: false, factor: whole.factor };
    }
    const arithAt = tokens.findIndex((t, i) =>
      (t === 'times' && !/^(a|an|per|every|each|as|the|daily|weekly|monthly|yearly|annually|hourly)$/.test(tokens[i + 1] ?? '')) ||
      ((t === 'multiplied' || t === 'divided') && tokens[i + 1] === 'by'));
    if (arithAt > 0) {
      const divide = tokens[arithAt] === 'divided';
      const left = parseMeasure(tokens.slice(0, arithAt).join(' '));
      const right = parseMeasure(tokens.slice(arithAt + (tokens[arithAt] === 'times' ? 1 : 2)).join(' '));
      if (left && right && left.amount > 0 && right.amount > 0 &&
          !left.relative && !right.relative &&
          !tokens.slice(arithAt).includes('to')) {
        if (divide) {
          if (right.family === 'count')
            return { family: left.family, amount: left.amount / right.amount,
              relative: false, factor: left.factor };
        } else if (left.family === 'count' || left.family.endsWith('-count')) {
          return { family: right.family, amount: left.amount * right.amount,
            relative: false, factor: right.factor };
        } else if (right.family === 'count') {
          return { family: left.family, amount: left.amount * right.amount,
            relative: false, factor: left.factor };
        }
      }
    }
    // Elliptical compound units (blind probe): "six foot
    // two" against three feet one inch drew 2.595 and "ten
    // stone seven" against five stone 3.4 — the trailing
    // bare number is inches/pounds understood.
    const ellip = tokens.length === 3 &&
      /^(foot|feet|stone)$/.test(tokens[1])
      ? { head: parseMeasure(tokens[0]), tail: parseMeasure(tokens[2]),
          unit: tokens[1] } : null;
    if (ellip?.head?.family === 'count' && ellip.tail?.family === 'count' &&
        ellip.head.amount > 0 && ellip.tail.amount > 0 &&
        ellip.tail.amount < (ellip.unit === 'stone' ? 14 : 12)) {
      const [family, factor] = UNIT[ellip.unit];
      const sub = ellip.unit === 'stone' ? UNIT.pounds[1] : UNIT.inches[1];
      return { family, amount: ellip.head.amount * factor + ellip.tail.amount * sub,
        relative: false, factor };
    }
  }
  // A count group plus a fraction of that group (blind
  // probe): "a dozen and a half eggs" against nine drew
  // 1.389 (twelve and a half, not eighteen), "one and a
  // half dozen" drew at the clamp, "a pair and a half of
  // shoes" 0.833 against three, "a score and a half men"
  // 0.683 against thirty — the fraction was half an item,
  // never half the group it names. The group may lead
  // ("a dozen and a half") or follow the fraction ("one
  // and a half dozen"); either way it multiplies.
  {
    const GROUP: Record<string, number> = { couple: 2, pair: 2, pairs: 2,
      dozen: 12, bakersdozen: 13, gross: 144, threescore: 60,
      fourscore: 80, score: 20 };
    const andAt = tokens.indexOf('and');
    if (andAt > 0 && andAt + 1 < tokens.length) {
      let num = 0, denomAt = -1;
      if (/^(a|an)$/.test(tokens[andAt + 1]) && tokens[andAt + 2] in DENOM) {
        num = 1; denomAt = andAt + 2;
      } else if (tokens[andAt + 2] in DENOM) {
        const n = parseMeasure(tokens[andAt + 1]);
        if (n?.family === 'count') { num = n.amount; denomAt = andAt + 2; }
      }
      const den = denomAt > 0 ? DENOM[tokens[denomAt]] : 0;
      if (den && num > 0 && num < den) {
        const frac = num / den;
        const groupAfter = tokens[denomAt + 1] in GROUP
          ? tokens[denomAt + 1] : null;
        const groupBefore = tokens[andAt - 1] in GROUP
          ? tokens[andAt - 1] : null;
        const base = parseMeasure(tokens.slice(0, andAt).join(' '));
        let items: number | null = null, tailAt = denomAt + 1;
        if (groupAfter && base?.family === 'count' && base.amount > 0) {
          items = (base.amount + frac) * GROUP[groupAfter];
          tailAt = denomAt + 2;
        } else if (groupBefore && base?.family === 'count' && base.amount > 0) {
          items = base.amount + frac * GROUP[groupBefore];
        }
        if (items !== null) {
          const tail = tokens.slice(tailAt).filter(t => t !== 'of');
          const tailTok = tail[tail.length - 1];
          if (tailTok && tailTok in UNIT && !UNIT[tailTok][0].endsWith('-count'))
            return { family: UNIT[tailTok][0],
              amount: items * UNIT[tailTok][1], relative: false,
              factor: UNIT[tailTok][1] };
          const family = tailTok && tailTok in UNIT
            ? UNIT[tailTok][0]
            : tailTok && /^[a-z]+$/.test(tailTok) && !COUNT_NOUN_STOP.has(tailTok)
              ? `${stemCountNoun(tailTok)}-count` : 'count';
          return { family, amount: items, relative: false, factor: 1 };
        }
      }
    }
  }
  // A unit plus a fraction of that unit (blind probe):
  // "an hour and a half" divided the whole amount by the
  // denominator in the loop below and drew as half an hour
  // (ratio 4 against two hours, claim 1.333); "an hour and
  // three quarters" summed the numerator in then divided.
  // The fraction adds that part of the unit to the base.
  {
    const tailUnit = tokens[tokens.length - 1] in UNIT ? tokens[tokens.length - 1] : null;
    const denomAt = tailUnit ? tokens.length - 2 : tokens.length - 1;
    const andAt = denomAt - 2;
    if (andAt > 0 && tokens[andAt] === 'and' && tokens[denomAt] in DENOM) {
      // "hour and a half" (the grounding scan's unit-first
      // phrase) has a bare unit for a base: one of it.
      const baseToks = tokens.slice(0, andAt);
      const base = parseMeasure(baseToks.join(' ')) ??
        (baseToks.length === 1 && baseToks[0] in UNIT
          ? { family: UNIT[baseToks[0]][0], amount: UNIT[baseToks[0]][1],
              relative: false, factor: UNIT[baseToks[0]][1] }
          : null);
      const numSide = parseMeasure(tokens[andAt + 1]);
      const den = DENOM[tokens[denomAt]];
      const baseUnit = [...tokens.slice(0, andAt)].reverse().find(t => t in UNIT);
      if (base && base.family !== 'count' && numSide?.family === 'count' &&
          numSide.amount > 0 && numSide.amount < den && (tailUnit || baseUnit)) {
        const unitFactor = UNIT[tailUnit ?? baseUnit!][1];
        return { family: base.family,
          amount: base.amount + (numSide.amount / den) * unitFactor,
          relative: false, factor: base.factor };
      }
    }
  }
  // A mixed number is a count, not a share (blind probe):
  // "one and a half times as much" parsed through the share
  // branch below as 50% and drew equal for a 1.5x claim;
  // "two and a quarter times" inverted to ratio 2, "one and
  // three quarters times" drew equal. With a unit ("three
  // and a half tonnes") it already summed right — only the
  // unitless form was hijacked. The integer part before
  // "and" plus the fraction after it is the amount.
  // Mixed number with a unit after the fraction: "three and
  // a half tonnes", "two and three quarters of a metre".
  // The denominator loop below would divide the whole
  // running amount (3 / 2) or the summed numerator
  // ((2 + 3) / 4) — integer part plus fraction is the amount.
  {
    const andAt = tokens.indexOf('and');
    if (andAt > 0 && andAt + 2 < tokens.length && tokens[andAt + 2] in DENOM) {
      const intSide = parseMeasure(tokens.slice(0, andAt).join(' '));
      const numSide = parseMeasure(tokens[andAt + 1]);
      const den = DENOM[tokens[andAt + 2]];
      const unitTok = tokens.slice(andAt + 3).find(t => t in UNIT || t === '%');
      if (intSide?.family === 'count' && numSide?.family === 'count' &&
          intSide.amount >= 1 && Number.isInteger(intSide.amount) &&
          numSide.amount > 0 && numSide.amount < den) {
        const amount = intSide.amount + numSide.amount / den;
        // A scale after the fraction scales the mixed number
        // (blind probe): "one and a half lakh people" against
        // seventy-five thousand drew 0.083 — the lakh was
        // dropped and 1.5 sized against 75000.
        const scaleTok = tokens[andAt + 3];
        if (scaleTok in MULTIPLIER) {
          const tailTok = tokens[andAt + 4];
          const family = tailTok && tailTok in UNIT ? UNIT[tailTok][0]
            : tailTok && /^[a-z]+$/.test(tailTok) && !COUNT_NOUN_STOP.has(tailTok)
              ? `${stemCountNoun(tailTok)}-count` : 'count';
          const unitFactor = tailTok && tailTok in UNIT ? UNIT[tailTok][1] : 1;
          return { family, amount: amount * MULTIPLIER[scaleTok] * unitFactor,
            relative: false, factor: unitFactor };
        }
        if (!unitTok) return { family: 'count', amount, relative: false, factor: 1 };
        const [unitFamily, unitFactor] = unitTok === '%' ? ['share', 1] as [string, number] : UNIT[unitTok];
        return { family: unitFamily, amount: amount * unitFactor,
          relative: false, factor: unitFactor };
      }
    }
  }
  if (tokens.length >= 4 && tokens[tokens.length - 1] in DENOM &&
      !tokens.some(t => t in UNIT || t === '%')) {
    const andAt = tokens.indexOf('and');
    if (andAt > 0 && andAt < tokens.length - 2) {
      const intSide = parseMeasure(tokens.slice(0, andAt).join(' '));
      const fracSide = parseMeasure(tokens.slice(andAt + 1, -1).join(' '));
      const den = DENOM[tokens[tokens.length - 1]];
      if (intSide?.family === 'count' && fracSide?.family === 'count' &&
          intSide.amount >= 1 && Number.isInteger(intSide.amount) &&
          fracSide.amount > 0 && fracSide.amount < den)
        return { family: 'count', amount: intSide.amount + fracSide.amount / den,
          relative: false, factor: 1 };
    }
  }
  if (tokens.length >= 2 && tokens[tokens.length - 1] in DENOM &&
      !tokens.some(t => t in UNIT || t === '%')) {
    const numSide = parseMeasure(tokens.slice(0, -1).join(' '));
    if (numSide?.family === 'count' && numSide.amount > 0 &&
        numSide.amount <= DENOM[tokens[tokens.length - 1]])
      return { family: 'share',
        amount: numSide.amount / DENOM[tokens[tokens.length - 1]] * 100,
        relative: false, factor: 1 };
  }
  // A compound mixed-unit measure is a sum of segments, each
  // in its own unit (blind probe): "one hour fifteen
  // minutes" against seventy-five minutes added the bare
  // numbers (16) and sized by the last unit alone, drawing
  // 0.213 for an equal claim; "two hours fifteen minutes"
  // against one hour drew 0.283 for 2.25, "one dollar fifty
  // cents" against three dollars 0.17 for a half, "five
  // feet six inches" against sixty-six inches 0.167, and
  // "ten stone seven pounds" against five stone 0.243 for
  // 2.1. Split on the unit tokens: every segment must parse
  // to the same family and the amounts add in base units.
  // A shape (square/cubic) or a trailing word is not this
  // form and falls through untouched. A compound numerator
  // over a rate denominator ("one hour fifteen minutes per
  // day" against seventy-five minutes per day, drawn 0.213
  // for an equal claim) sums first, then divides.
  {
    if (!tokens.some(t => /^(minus|negative)$/.test(t)) &&
        tokens.filter(t => t === 'per').length <= 1) {
      const perAt = tokens.indexOf('per');
      const head = perAt > 0 ? tokens.slice(0, perAt) : tokens;
      if (!head.some(t => /^(square|cubic|squared|cubed)$/.test(t))) {
      const segments: string[][] = [];
      let seg: string[] = [];
      for (const t of head) {
        if (seg.length === 0 && t === 'and' && segments.length) continue;
        seg.push(t);
        if (t in UNIT || t === '%') { segments.push(seg); seg = []; }
      }
      if (segments.length >= 2 && seg.length === 0) {
        let family: string | null = null, amount = 0, ok = true;
        for (let si = 0; si < segments.length; si++) {
          const s = segments[si];
          const unit = s[s.length - 1];
          // Pounds before pence are sterling, not mass:
          // "two pounds fifty pence" against five pounds
          // sterling drew 0.104 for a half claim.
          const nextUnit = segments[si + 1]?.[segments[si + 1].length - 1];
          const parsed = (unit === 'pound' || unit === 'pounds') &&
              (nextUnit === 'pence' || nextUnit === 'penny')
            ? (() => { const n = parseMeasure(s.slice(0, -1).join(' '));
                return n?.family === 'count'
                  ? { family: 'gbp', amount: n.amount, relative: false, factor: 1 }
                  : null; })()
            : parseMeasure(s.join(' '));
          if (!parsed || parsed.family === 'count' || parsed.amount <= 0 ||
              (family !== null && parsed.family !== family)) { ok = false; break; }
          family = parsed.family; amount += parsed.amount;
        }
        if (ok && family) {
          if (perAt < 0) return { family, amount, relative: false, factor: 1 };
          const denomToks = tokens.slice(perAt + 1);
          const denom = parseMeasure(denomToks.join(' ')) ??
            parseMeasure(['one', ...denomToks].join(' '));
          if (denom && denom.amount > 0)
            return { family: `${family}-per-${denom.family}`,
              amount: amount / denom.amount, relative: false, factor: 1 };
        }
      }
      }
    }
  }
  let total = 0, current: number | null = null, family = 'count', factor = 1, relative = false;
  let sign = 1;
  // Rate/compound units (blind probe): "five litres per day"
  // vs "ten litres per week" parsed as time amounts and was
  // then dropped entirely — sides drawn equal for a claim of
  // 3.5x. "per" divides by the denominator unit; square/cubic
  // turn a length into area/volume ("five thousand square
  // metres" against a hectare, "two cubic metres" against
  // litres), so both sides land in one family and convert.
  let perPending = false;
  // A denominator can carry its own amount (blind probe):
  // "ten deaths per hundred thousand people" — the hundred
  // thousand belongs under the line, not multiplied into
  // the ten. Numbers after "per" build the denominator
  // until its unit arrives.
  let denomCurrent: number | null = null, denomTotal = 0;
  // Largest scale banked so far, each side of "per": a
  // bigger scale after a smaller one multiplies the whole
  // grouped amount (see the multiplier branch below).
  let lastScale = 0, denomLastScale = 0;
  let shape: 'square' | 'cubic' | null = null;
  // Spoken decimals: "three point five percent" added three
  // and five into an 8% bar. After "point", single digits are
  // decimal places, not addends.
  let decimalPlace = 0;
  // An article before a real figure is not an addend (blind
  // probe): "a fifty percent loss" parsed as 51 and the
  // grounded data scene demoted to subject; "a half" as 1.5.
  // a/an carries the amount only when nothing else does
  // ("a month"); a following number replaces it.
  let articleAmount = false;
  let tempScale: string | undefined;
  let fuelKind: string | undefined;
  // "Three times a day" / "twice a second" is a frequency,
  // the same quantity hertz/bpm name (blind probe): it
  // parsed count-per-time and drew equal against hertz.
  let frequencyForm = false;
  for (let ti = 0; ti < tokens.length; ti++) {
    const t = tokens[ti];
    if (t === 'minus' || t === 'negative') {
      sign = -1;
    } else if (t === 'point') {
      decimalPlace = 0.1;
    } else if (decimalPlace > 0 &&
        (/^\d$/.test(t) || (t in WORD_NUM && WORD_NUM[t] < 10 && t !== 'a' && t !== 'an'))) {
      const digit = /^\d$/.test(t) ? Number(t) : WORD_NUM[t];
      current = (current ?? 0) + digit * decimalPlace;
      decimalPlace /= 10;
    } else if (/^\d+(?:\.\d+)?$/.test(t)) {
      decimalPlace = 0;
      const n = parseFloat(t);
      if (perPending) denomCurrent = denomCurrent === null ? n : denomCurrent + n;
      else current = current === null || articleAmount ? n : current + n;
      articleAmount = false;
    } else if (t in MULTIPLIER) {
      decimalPlace = 0;
      // hundred scales the running group ("one hundred and
      // twenty" = 100 + 20); thousand and up bank the group
      // ("fifty thousand", "five lakh", "two crore"). After
      // "per" the same arithmetic builds the denominator.
      // A bigger scale after a smaller one multiplies the
      // whole group (blind probe): "one thousand five
      // hundred million" against one point five billion drew
      // 0.333 — the thousand banked, then million scaled
      // only the five hundred. Descending scales still add
      // ("one million five hundred thousand" = 1.5 million).
      if (perPending) {
        if (MULTIPLIER[t] === 100) denomCurrent = (denomCurrent ?? 1) * 100;
        else if (MULTIPLIER[t] >= denomLastScale && denomTotal > 0) {
          denomTotal = (denomTotal + (denomCurrent ?? 0)) * MULTIPLIER[t];
          denomCurrent = null; denomLastScale = MULTIPLIER[t];
        } else {
          denomTotal += (denomCurrent ?? 1) * MULTIPLIER[t]; denomCurrent = null;
          denomLastScale = Math.max(denomLastScale, MULTIPLIER[t]);
        }
      } else if (MULTIPLIER[t] === 100) current = (current ?? 1) * 100;
      else if (MULTIPLIER[t] >= lastScale && total > 0) {
        total = (total + (current ?? 0)) * MULTIPLIER[t];
        current = null; lastScale = MULTIPLIER[t];
      } else {
        total += (current ?? 1) * MULTIPLIER[t]; current = null;
        lastScale = Math.max(lastScale, MULTIPLIER[t]);
      }
      articleAmount = false;
    } else if (t === 'per') {
      perPending = true;
    } else if (t === 'square' || t === 'sq') {
      shape = 'square';
    } else if (t === 'cubic') {
      shape = 'cubic';
    } else if ((t === 'squared' || t === 'cubed') && family === 'length') {
      // "metres squared/cubed": the shape follows the unit.
      if (t === 'squared') { family = 'area'; factor = factor * factor; }
      else { family = 'volume'; factor = factor ** 3 * 1000; }
    } else if (t === 'magnitude' && total === 0) {
      // "an order of magnitude" is a tenfold claim, "two
      // orders of magnitude" a hundredfold (blind probe):
      // it parsed to the article alone and drew equal.
      current = 10 ** (current === null || articleAmount ? 1 : current);
      relative = true; articleAmount = false;
    } else if (t === 'times' && tokens[ti + 1] === 'per' &&
        UNIT[tokens[ti + 2]]?.[0] === 'time') {
      frequencyForm = true;
    } else if (/^(couple|pair|pairs|dozen|bakersdozen|gross|threescore|fourscore|score)$/.test(t)) {
      // Count groups: "a couple of hours" is two hours (the
      // article must not leave it at one), "a pair of shoes"
      // two shoes, a baker's dozen thirteen, a gross 144, a
      // score twenty — each drew equal or half its claim
      // before. After "per" the group is the denominator
      // (blind probe): "sixty rupees per dozen" against ten
      // per egg and "twenty dollars per pair" against five
      // per shoe drew equal, the group multiplying the
      // numerator instead of dividing by it.
      const n = ({ couple: 2, pair: 2, pairs: 2, dozen: 12,
        bakersdozen: 13, gross: 144, threescore: 60,
        fourscore: 80, score: 20 } as Record<string, number>)[t];
      if (perPending) denomCurrent = (denomCurrent ?? 1) * n;
      else current = t === 'couple' ? 2 : (current ?? 1) * n;
      articleAmount = false;
    } else if (/^(quarter|quarters)$/.test(t)) {
      current = (current ?? 1) * 0.25; relative = true; articleAmount = false;
    } else if (/^(third|thirds)$/.test(t)) {
      current = (current ?? 1) / 3; relative = true; articleAmount = false;
    } else if (t in DENOM) {
      // Fraction of a unit ("five sixths of a metre"): the
      // unitless share branch above cannot take it (a unit is
      // present), and ignoring the denominator left a bare
      // count of five metres for a five-sixths claim.
      current = (current ?? 1) / DENOM[t]; relative = true; articleAmount = false;
    } else if (/^(two|three|four|five|six|seven|eight|nine|ten|hundred)fold$/.test(t) &&
        (current === null || articleAmount) && total === 0) {
      // "traffic grew tenfold": a relative factor, not an
      // unparseable word that demoted the data scene.
      current = WORD_NUM[t.replace(/fold$/, '')] ?? (t === 'hundredfold' ? 100 : 0);
      relative = true; articleAmount = false;
    } else if (t in RELATIVE_MEASURE && (current === null || articleAmount) && total === 0) {
      current = RELATIVE_MEASURE[t]; relative = true; articleAmount = false;
      if (/^(twice|once)$/.test(t) && tokens[ti + 1] === 'per' &&
          UNIT[tokens[ti + 2]]?.[0] === 'time') frequencyForm = true;
    } else if (t in WORD_NUM) {
      // Compound numbers add within the group: twenty + five,
      // (one hundred) + twenty. a/an only counts when nothing
      // else carries the amount ("a month", not "half an hour"
      // double-counting the article). After "per" they build
      // the denominator amount instead.
      if (perPending) {
        if (t === 'a' || t === 'an') {
          if (denomCurrent === null && denomTotal === 0) denomCurrent = 1;
        } else denomCurrent = (denomCurrent ?? 0) + WORD_NUM[t];
        articleAmount = false;
      } else if (t === 'a' || t === 'an') {
        if (current === null && total === 0) { current = 1; articleAmount = true; }
      } else {
        current = articleAmount ? WORD_NUM[t] : (current ?? 0) + WORD_NUM[t];
        articleAmount = false;
      }
    } else if (t in UNIT) {
      const [unitFamily, unitFactor] = UNIT[t];
      if (unitFamily === 'temperature') tempScale = t;
      if (unitFamily === 'fuel-use') fuelKind = t;
      if (perPending) {
        // The denominator divides by its amount and, when a
        // shape precedes its length, by area/volume: "people
        // per square kilometre" is per area, not per length,
        // so it converts against per square mile and hectare.
        const denomAmount = denomTotal + (denomCurrent ?? (denomTotal ? 0 : 1));
        const denomFamily = shape && unitFamily === 'length'
          ? (shape === 'square' ? 'area' : 'volume') : unitFamily;
        const denomFactor = shape && unitFamily === 'length'
          ? (shape === 'square' ? unitFactor * unitFactor : unitFactor ** 3 * 1000)
          : unitFactor;
        family = `${family}-per-${denomFamily}`;
        factor = factor / (denomFactor * denomAmount);
        perPending = false; denomCurrent = null; denomTotal = 0; shape = null;
      } else if (shape && unitFamily === 'length') {
        family = shape === 'square' ? 'area' : 'volume';
        factor = shape === 'square' ? unitFactor * unitFactor : unitFactor ** 3 * 1000;
        shape = null;
      } else {
        family = unitFamily; factor = unitFactor; shape = null;
      }
    } else if (/^[a-z]+$/.test(t) && !COUNT_NOUN_STOP.has(t)) {
      // An unknown counted noun names its own family
      // (blind probe): the curated table cannot list every
      // thing a script counts. "Ten goats per hectare"
      // dropped and drew equal against twenty; "dollars
      // per goat" against dollars per sheep sized as one
      // claim; plain "ten goats" against "twenty sheep"
      // sized cross-thing at 0.5. Only the counted
      // positions count: the noun just before "per", the
      // noun closing a "per" denominator (an adjective may
      // lead either), or the noun closing a bare count.
      // A noun after a real unit ("tonnes of wheat per
      // hectare") is a qualifier, not the measure.
      const next = tokens[ti + 1];
      // Adjectives may lead the counted noun ("ten small
      // dairy goats per day" sized as a bare count-per-time,
      // so dairy cows and dairy goats compared as one claim).
      const amountBefore = (() => {
        for (let j = ti - 1; j >= Math.max(0, ti - 4); j--) {
          const w = tokens[j];
          if (/^\d+(?:\.\d+)?$/.test(w) || w in WORD_NUM || w in MULTIPLIER)
            return true;
          if (!/^[a-z]+$/.test(w) || w in UNIT || COUNT_NOUN_STOP.has(w))
            return false;
        }
        return false;
      })();
      if (perPending && (next === undefined || next === 'per')) {
        const denomAmount = denomTotal + (denomCurrent ?? (denomTotal ? 0 : 1));
        family = `${family}-per-${stemCountNoun(t)}-count`;
        factor = factor / denomAmount;
        perPending = false; denomCurrent = null; denomTotal = 0; shape = null;
      } else if (!perPending && family === 'count' && amountBefore &&
          (next === 'per' || next === undefined)) {
        family = `${stemCountNoun(t)}-count`;
      }
    }
  }
  // A bare population denominator ("ten cases per million")
  // has no unit after its amount; it still divides.
  if (perPending) {
    const denomAmount = denomTotal + (denomCurrent ?? 0);
    if (denomAmount > 0) { family = `${family}-per-count`; factor = factor / denomAmount; }
    perPending = false;
  }
  if (frequencyForm && family === 'count-per-time') family = 'frequency';
  const amount = sign * (total + (current ?? 0));
  // A relative word with a unit ("half an hour") is absolute.
  if (family !== 'count') relative = false;
  // Temperature converts with its offset ("eighty-six
  // degrees fahrenheit" is thirty Celsius, not 86 x 5/9);
  // an explicit zero is a measure too ("zero degrees
  // celsius" against thirty drew equal when dropped).
  const explicitZero = tokens.some(t => t === 'zero' || t === '0');
  if (amount === 0 && !explicitZero) return null;
  if (family === 'fuel-use' && amount !== 0)
    // Amount in litres per hundred kilometres: mpg and
    // km-per-litre are reciprocals of consumption, so a
    // bigger spoken number is a SMALLER amount.
    return { family, relative, factor: 1,
      amount: fuelKind === 'mpgfuel' ? 235.214583 / amount
        : fuelKind === 'kmpl' ? 100 / amount : amount };
  return family === 'temperature'
    ? { family, amount: toCelsius(amount, tempScale), relative, factor, temp: tempScale }
    : { family, amount: amount * factor, relative, factor };
}
export function modelComparisonRatio(l: ModelPlanLine): number {
  const clamp = (r: number) => Math.min(12, Math.max(1 / 12, +r.toFixed(3)));
  // A percent delta is a relative factor, not a share (blind
  // probe): "ten tonnes" against "fifty percent more" parsed
  // as mass vs share and drew equal for a 1.5x claim; "fifty
  // percent less" likewise. The delta side is that factor of
  // the other side, whichever side carries it.
  const deltaFactor = (v: string | null): number | null => {
    if (!v) return null;
    const s = v.toLowerCase().trim();
    // Change-by measures (blind probe): "up by half" parsed
    // as the relative half and INVERTED the claim (ratio 2
    // for 1.5x), "down by a third" and "grew/fell by fifty
    // percent" drew equal. Direction is part of the claim;
    // the amount is a percent, a fraction share, or a
    // relative word — a bare count ("up by ten") is an
    // absolute change, not a factor, and stays out.
    const changeAmount = (text: string): number | null => {
      const p = parseMeasure(text);
      if (!p) return null;
      if (p.family === 'share') return p.amount / 100;
      if (p.relative) return p.amount;
      return null;
    };
    let m = s.match(/^(up|down|grew|grow|grows|rose|rise|rises|increased|increase|increases|climbed|jumped|surged|fell|fall|falls|dropped|drop|drops|declined|shrank|slid)\s+(?:by\s+)?(.+)$/);
    if (m) {
      const amt = changeAmount(m[2]);
      if (amt === null) return null;
      const up = /^(up|grew|grow|grows|rose|rise|rises|increased|increase|increases|climbed|jumped|surged)$/.test(m[1]);
      const f = up ? 1 + amt : 1 - amt;
      return f > 0 ? f : null;
    }
    m = s.match(/^(.+?)\s+(more|less|higher|lower|greater|smaller|bigger|heavier|lighter|faster|slower)$/);
    if (!m) return null;
    const up = /^(more|higher|greater|bigger|heavier|faster)$/.test(m[2]);
    // "half more" / "a third less" carry the same factor
    // without the percent word.
    const frac = changeAmount(m[1]);
    if (frac !== null && !/(?:percent|%)$/.test(m[1].trim())) {
      const f = up ? 1 + frac : 1 - frac;
      return f > 0 ? f : null;
    }
    const pm = m[1].match(/^(.+?)\s*(?:percent|%)$/);
    if (!pm) return null;
    const p = parseMeasure(pm[1]);
    if (!p || p.family !== 'count') return null;
    const f = up ? 1 + p.amount / 100 : 1 - p.amount / 100;
    return f > 0 ? f : null;
  };
  // Odds are probabilities, not ratios (blind probe):
  // "five to two against" against "five to two on" drew
  // equal (both sized 2.5), and against fifty percent it
  // drew 0.4 for a 1.75 claim — the direction word was
  // ignored. Against pays the second part, on/for the
  // first, even is half; a plain ratio with no direction
  // on either side stays a ratio below.
  const oddsProb = (v: string | null): number | null => {
    if (!v) return null;
    const s = v.toLowerCase()
      .replace(/^(if|could|might|would|will|forecast|goal|claimed|maybe)\s+/, '').trim();
    if (/^even( money)?$/.test(s)) return 0.5;
    const m = s.match(/^(.+?)(?:\s+to\s+|\s*:\s*)(.+?)(?:\s+(against|on|for))?$/);
    if (m) {
      const a = parseMeasure(m[1]), b = parseMeasure(m[2]);
      if (a?.family === 'count' && b?.family === 'count' &&
          a.amount > 0 && b.amount > 0 && a.amount <= 1000 && b.amount <= 1000)
        return (m[3] === 'against' ? b.amount : a.amount) / (a.amount + b.amount);
      return null;
    }
    const p = parseMeasure(s);
    return p?.family === 'share' ? p.amount / 100 : null;
  };
  const hasOddsDirection = (v: string | null) =>
    !!v && (/\b(against|on|for)$/i.test(v.trim()) ||
      /^even( money)?$/i.test(v.trim()));
  if (hasOddsDirection(l.leftValue) || hasOddsDirection(l.rightValue)) {
    const pa = oddsProb(l.leftValue), pb = oddsProb(l.rightValue);
    if (pa !== null && pb !== null && pa > 0 && pb > 0)
      return clamp(pa / pb);
  }
  const da = deltaFactor(l.leftValue), db = deltaFactor(l.rightValue);
  if (da !== null && db !== null) return clamp(da / db);
  if (da !== null) return clamp(da);
  if (db !== null) return clamp(1 / db);
  // Multiplicative factors (blind probe): "three times as
  // much" and "four times the weight" parsed as bare counts
  // against no measure and drew equal; "half again as much"
  // parsed as half and INVERTED the claim (ratio 2 for 1.5x);
  // "a third as much" drew equal. The factor is relative to
  // the other side, whichever side carries it. Frequency
  // ("three times a day") is absolute, not a factor.
  const multFactor = (v: string | null): number | null => {
    if (!v) return null;
    const s = v.toLowerCase()
      .replace(/^(if|could|might|would|will|forecast|goal|claimed|maybe)\s+/, '').trim();
    // A spoken ratio is a factor (blind probe): "three to
    // one", "three-to-one", "one to three" and "3:1" / "2:3"
    // parsed as a range or a bare count sum and drew equal
    // for a threefold claim. The ratio sizes its side
    // against the other, whichever side carries it. A range
    // with a unit ("one to five tonnes") is not a ratio —
    // the far side must parse as a bare count.
    // A spoken power is a count (see parseMeasure), never a
    // ratio: "ten to the sixth power" sized as 10 / (1/6).
    // Scientific notation likewise: "three times ten to
    // the eighth" hit the bare-ratio branch and drew at
    // the clamp; squared/cubed/root are amounts, not factors.
    if (/\bpower\b/.test(s) || /\bto the\b/.test(s) ||
        /\broot of\b/.test(s) || /\b(squared|cubed)\b/.test(s)) return null;
    let m = s.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\b/);
    if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
    // The by-form aspect is the same factor ("sixteen by
    // nine" against a colon "4:3" sized by the colon side
    // alone and drew 1.778 for a 1.333 claim). Unit
    // dimensions parse with a length family and stay areas.
    m = s.match(/^(.+?)[\s-]+by[\s-]+(.+)$/);
    if (m) {
      const a = parseMeasure(m[1]), b = parseMeasure(m[2]);
      if (a?.family === 'count' && b?.family === 'count' &&
          a.amount > 0 && b.amount > 0 && a.amount <= 32 && b.amount <= 32)
        return a.amount / b.amount;
    }
    m = s.match(/^(.+?)[\s-]+to[\s-]+(?:one|1)\b/);
    if (m) {
      const p = parseMeasure(m[1]);
      if (p?.family === 'count' && p.amount > 0) return p.amount;
    }
    m = s.match(/^(?:one|1)[\s-]+to[\s-]+(.+)$/);
    if (m) {
      const p = parseMeasure(m[1]);
      if (p?.family === 'count' && p.amount > 0) return 1 / p.amount;
    }
    // Any bare spoken ratio, not just to-one (blind probe):
    // "the ratio of new to old is two to three" kept its
    // value and still drew equal. Both sides bare counts —
    // a unit range ("one to five tonnes") parses with a
    // family and stays a range, never a ratio.
    m = s.match(/^(.+?)[\s-]+to[\s-]+(.+)$/);
    if (m) {
      const a = parseMeasure(m[1]), b = parseMeasure(m[2]);
      // Spoken ratios are small ("two to three"); a bare
      // "forty to fifty" is a range and sizes by midpoint
      // below, not as a 0.8 factor of the other side.
      if (a?.family === 'count' && b?.family === 'count' &&
          a.amount > 0 && b.amount > 0 && a.amount <= 20 && b.amount <= 20 &&
          a.low === undefined && b.low === undefined)
        return a.amount / b.amount;
    }
    m = s.match(/^(half|quarter) (?:as much )?again\b/);
    if (m) return 1 + (m[1] === 'half' ? 0.5 : 0.25);
    // Bare "as much again" doubles (blind probe): no number
    // word at all, so it fell through to honest-equal.
    if (/^as (much|many) again\b/.test(s)) return 2;
    m = s.match(/^(two|three|four|five|six|seven|eight|nine|ten|hundred)fold\b/);
    if (m) return WORD_NUM[m[1]] ?? 100;
    m = s.match(/^(a|an|one|two|three|four|five|six|seven|eight|nine) (third|thirds|quarter|quarters|half|halves|fifth|fifths|sixth|sixths|seventh|sevenths|eighth|eighths|ninth|ninths|tenth|tenths|eleventh|elevenths|twelfth|twelfths|twentieth|twentieths) as\b/);
    if (m) {
      const den: Record<string, number> = { third: 3, thirds: 3, quarter: 4,
        quarters: 4, half: 2, halves: 2, fifth: 5, fifths: 5, sixth: 6, sixths: 6,
        seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9,
        tenth: 10, tenths: 10, eleventh: 11, elevenths: 11, twelfth: 12, twelfths: 12,
        twentieth: 20, twentieths: 20 };
      return (WORD_NUM[m[1]] ?? 1) / den[m[2]];
    }
    if (/\btimes (?:(?:a|an|per|every|each) (?:second|minute|hour|day|week|month|year)|daily|weekly|monthly|yearly|annually|hourly)\b/.test(s)) return null;
    m = s.match(/^(.+?) times\b\s*(.*)$/);
    if (m) {
      // "Three times four" is a product, not a factor of the
      // other side; parseMeasure computes it below.
      const rest = m[2] ? parseMeasure(m[2]) : null;
      if (rest && rest.amount > 0 && !rest.relative &&
          !/^(as|the|a|an|per|every|each)\b/.test(m[2])) return null;
      const p = parseMeasure(m[1]);
      if (p && p.family === 'count' && p.amount > 0) return p.amount;
    }
    return null;
  };
  const ma = multFactor(l.leftValue), mb = multFactor(l.rightValue);
  if (ma !== null && mb !== null) return clamp(ma / mb);
  if (ma !== null) return clamp(ma);
  if (mb !== null) return clamp(1 / mb);
  const a = parseMeasure(l.leftValue), b = parseMeasure(l.rightValue);
  // "Twice as fast as the old boat": the relative measure IS
  // the ratio — with no absolute measure on the other side it
  // used to fall through to honest-equal, drawing a claim of
  // double at the same size.
  if (a?.relative && (!b || b.relative)) return clamp(a.amount / (b?.amount ?? 1));
  if (b?.relative && !a) return clamp(1 / b.amount);
  // A relative share against an absolute share is two shares:
  // "three quarters" vs "half" is 75 against 50 (ratio 1.5),
  // not the relative word standing alone as the whole ratio.
  if (a?.family === 'share' && b?.relative) return clamp(a.amount / (b.amount * 100));
  if (b?.family === 'share' && a?.relative) return clamp((a.amount * 100) / b.amount);
  // A fraction/percent share against no measure or an
  // absolute other side is a factor of that side (blind
  // probe): "a quarter of that", "three quarters of that"
  // and "fifty percent of that" against ten tonnes drew
  // equal — the share family never matched mass, and with
  // no other side it fell through to honest-equal.
  // A share against a plain count is two dimensionless
  // amounts (blind probe): "ten to the minus three"
  // against "one thousandth" drew at the clamp — the
  // share-as-factor branch below assumed the other side
  // was a thing being fractioned ("a quarter of that"
  // against ten tonnes), but a bare count is the same
  // kind of amount as the fraction itself.
  if (a?.family === 'share' && b?.family === 'count' && b.amount !== 0)
    return clamp((a.amount / 100) / b.amount);
  if (b?.family === 'share' && a?.family === 'count' && b.amount !== 0)
    return clamp(a.amount / (b.amount / 100));
  if (a?.family === 'share' && b?.family !== 'share') return clamp(a.amount / 100);
  if (b?.family === 'share' && a?.family !== 'share') return clamp(100 / b.amount);
  // "Six orders of magnitude" against "one million" is two
  // absolute counts (blind probe): the relative branch drew
  // it at the clamp, inverting an equal claim. A magnitude
  // amount against a plain count sizes by both amounts; a
  // small relative word (twice/half) stays a factor.
  if (a?.relative && b?.family === 'count' && a.amount >= 1000)
    return clamp(a.amount / b.amount);
  if (b?.relative && a?.family === 'count' && b.amount >= 1000)
    return clamp(a.amount / b.amount);
  if (a?.relative) return clamp(a.amount);
  if (b?.relative) return clamp(1 / b.amount);
  if (!a || !b) return 1;
  if (a.family !== b.family) {
    // An elliptical side that omits the counted noun
    // ("ten goats per hectare" against "twenty per
    // hectare", "ten goats" against "twenty") is the same
    // claim with the noun understood; a different noun on
    // each side (goats against sheep) never is.
    const segA = a.family.split('-per-'), segB = b.family.split('-per-');
    const compatible = segA.length === segB.length && segA.every((s, i) =>
      s === segB[i] ||
      (s === 'count' && segB[i].endsWith('-count')) ||
      (segB[i] === 'count' && s.endsWith('-count')));
    if (!compatible) return 1;
  }
  // Signed measures size by magnitude ("minus ten degrees"
  // against "minus five" is the bigger cold); a signed ratio
  // would clamp to the smallest side and invert the claim.
  return clamp(Math.abs(a.amount) / Math.abs(b.amount));
}

/** Camera poses for a model camera choice. Owner verdict
 * 2026-12-24: forced animation and too much zoom make the video
 * odd; objects must not fill the screen. So one move = one axis
 * (the old push-in dragged x, y and zoom together — the diagonal
 * pull), zoom stays inside the motion track's caps (push-in
 * <= 1.045), and pan/tilt travel is small at a fixed gentle
 * overscan so the frame never exposes empty background.
 * comfortCamera later only limits pan speed; it does not cap
 * zoom, so the caps must hold here. `flip` no longer mirrors a
 * diagonal drift — direction variety comes from the model's own
 * pan/tilt choice, not from alternating a pull. */
export function modelCameraPose(camera: ModelCamera, flip: boolean) {
  void flip;
  const base = { enabled: camera !== 'static', easing: 'smooth' as const, start: 0, end: 100 };
  switch (camera) {
    case 'push-in': return { ...base, from: { x: 50, y: 50, zoom: 1.01 }, to: { x: 50, y: 50, zoom: 1.04 } };
    case 'pull-out': return { ...base, from: { x: 50, y: 50, zoom: 1.04 }, to: { x: 50, y: 50, zoom: 1.01 } };
    case 'pan-left': return { ...base, from: { x: 52, y: 50, zoom: 1.03 }, to: { x: 48, y: 50, zoom: 1.03 } };
    case 'pan-right': return { ...base, from: { x: 48, y: 50, zoom: 1.03 }, to: { x: 52, y: 50, zoom: 1.03 } };
    case 'tilt-up': return { ...base, from: { x: 50, y: 52.5, zoom: 1.03 }, to: { x: 50, y: 47.5, zoom: 1.03 } };
    case 'tilt-down': return { ...base, from: { x: 50, y: 47.5, zoom: 1.03 }, to: { x: 50, y: 52.5, zoom: 1.03 } };
    default: return { ...base, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1 } };
  }
}

export const QWEN_SETUP_STEPS =
  'Qwen3 4B (one-time): install Ollama from ollama.com, run "ollama pull qwen3:4b" and let it finish, ' +
  'set OLLAMA_ORIGINS=https://kinocraft.vercel.app, restart Ollama, and choose Allow if Chrome asks ' +
  'for local network access. PulseCut then uses it automatically.';
