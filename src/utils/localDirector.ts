/**
 * Optional Qwen3-1.7B local director (benchmark winner 2026-12-22;
 * Qwen2.5-0.5B removed at owner request after 0/4 usable,
 * 2026-12-22; removable if it does not work).
 *
 * OFF by default. Nothing downloads until the user enables it in
 * PulseCut; then the quantized model (~1426 MB q4f16 WebGPU / ~1742 MB q8 WASM) is fetched once
 * and runs entirely on-device in a worker (localDirector.worker.ts,
 * same CDN Transformers.js pattern as inbuilt Whisper — no bundle
 * cost, no external AI API, script never leaves the device).
 * Toggle off = worker terminated, model cache entries deleted,
 * rule-based direction exactly as before. Any failure, timeout or
 * invalid JSON falls back to rules; generation never blocks on local model.
 *
 * This module is pure: prompt building, strict validation of the
 * model's JSON, and mapping direction onto camera/illustration hints.
 */

export type LocalCamera = 'locked' | 'zoom-in' | 'zoom-out' | 'slide-down' | 'slide-up' | 'slide-side';

export interface LocalSceneDirection {
  index: number;
  /** What the sentence actually means, in context of the whole script. */
  meaning: string;
  emotion: string;
  intention: string;
  /** Concrete visual subject to draw. */
  subject: string;
  /**
   * Proposition — what the sentence CLAIMS, not just its noun
   * (owner verdict 2026-12-23: visuals did not represent the audio;
   * audit: schema was noun-only, so "Everest" drew a mountain and
   * lost UNDER the waterline). Reads as one phrase:
   *   subject + action + relation + secondary
   *   "Mount Everest peak sits submerged under the waterline"
   *   "Mars surface map is charted better than the ocean floor"
   * action: verb phrase that reads after the subject (never empty).
   * secondary: the second concrete thing; relation: the short link
   * before it (under / better than / inside / against / toward…).
   * secondary and relation are BOTH '' when the sentence truly has
   * no second thing — never invent one to fill the field.
   */
  action: string;
  secondary: string;
  relation: string;
  setting: string;
  style: string;
  camera: LocalCamera;
  /**
   * Detailed scene plan (owner 2026-12-23: "is Qwen not integrated
   * properly?" — audit found the schema asked only for a proposition
   * plus short engine fields, and most of those fields were parsed
   * then discarded; VectorForge received a noun/hint). The plan is
   * what Qwen actually designs: layers back-to-front with role,
   * colour, size, position and movement, plus scene colours. It is
   * applied in cleanComposition (recolour / scale / place / loop),
   * not flattened into a keyword hint.
   */
  plan?: ScenePlan;
  /** Per-engine tuned decisions from the SAME shared model run
   *  (owner 2026-12-23: model in every engine, PulseCut directs).
   *  Absent/null engine = that engine gives nothing (need-based). */
  engines?: EngineModelDecisions;
}

export type PlanRole = 'background' | 'midground' | 'hero' | 'secondary' | 'foreground';
export type PlanMovement = 'still' | 'drift' | 'sway' | 'bob' | 'pulse' | 'spin' | 'shimmer';
export interface ScenePlanLayer {
  /** Concrete thing, e.g. "orange diver with torch", "coral reef". */
  name: string;
  role: PlanRole;
  /** Dominant colour of this layer, hex. */
  colour: string;
  size: 'small' | 'medium' | 'large';
  position: 'left' | 'centre' | 'right' | 'top' | 'bottom';
  movement: PlanMovement;
}
export interface ScenePlan {
  backgroundColour: string;
  heroColour: string;
  /** One line: how the frame is composed. */
  composition: string;
  layers: ScenePlanLayer[];
}

export interface EngineModelDecisions {
  vector?: { draw: string; avoid: string; background: 'clean' | 'place' } | null;
  motion?: { how: string; speed: 'slow' | 'normal' | 'fast' } | null;
  camera?: { move: LocalCamera; reason: string } | null;
  chroma?: { palette: string[]; warmth: number; saturation: number } | null;
  caption?: { emphasis: string } | null;
  type?: { headline: string; effect: string } | null;
  evidence?: { kind: string; figure: string } | null;
  template?: { layout: string } | null;
  documentary?: { card: string } | null;
  asset?: { icon: string } | null;
  audio?: { cue: string; word: string } | null;
  renderer?: { kind: 'vector' | 'three3d' | 'd3-data' | 'typographic'; reason: string } | null;
}

// External-data re-save of the same weights (verified on HF
// 2026-12-23): the onnx-community q4f16/quantized files are single
// 1.4/1.7 GB .onnx files and onnxruntime-web throws
// RuntimeError: Aborted() loading them — Qwen never loaded on
// Alisha's PC and every build silently fell back to rules. This
// repo holds identical graphs with weights in .onnx_data side
// files, declared via transformers.js_config.use_external_data_format.
export const LOCAL_MODEL_ID = 'Agentic-Company/Qwen3-1.7B-ONNX-external-data';
/** Previous model ids whose cache entries must still be cleaned. */
export const LOCAL_MODEL_LEGACY_IDS = ['onnx-community/Qwen3-1.7B-ONNX'] as const;
export const LOCAL_MODEL_CACHE_NAMES = [LOCAL_MODEL_ID, ...LOCAL_MODEL_LEGACY_IDS]
  .map(id => id.split('/').pop() ?? '');
export const LOCAL_MODEL_SIZE_MB = 1426;
export const LOCAL_MODEL_NAME = 'Qwen3 1.7B';
export const LOCAL_DIRECTOR_ENABLED_KEY = 'kinocraft.localDirector.enabled';

/** True when the model's ONNX weights are already in Cache Storage.
 * Transformers.js fires progress events for cached files too (fast),
 * so the UI must say "loading from cache", not "downloading". */
export function modelWeightsCached(cacheUrls: readonly string[]): boolean {
  // Weights live in the .onnx_data side file now; the small graph
  // .onnx alone does not mean the model is downloaded.
  const name = LOCAL_MODEL_ID.split('/').pop() ?? '';
  return cacheUrls.some((u) => u.includes(name) && /\.onnx_data/i.test(u));
}

export function modelLoadProgressLabel(cached: boolean, percent: number): string {
  return cached
    ? `Loading ${LOCAL_MODEL_NAME} model from cache… ${Math.round(percent)}%`
    : `Downloading ${LOCAL_MODEL_NAME} model (one time only)… ${Math.round(percent)}%`;
}

const CAMERAS = new Set<LocalCamera>(['locked', 'zoom-in', 'zoom-out', 'slide-down', 'slide-up', 'slide-side']);
const INTENTIONS = new Set(['statement','question','warning','reveal','contrast','cause','conclusion','negation','metaphor']);
const clean = (v: unknown, max = 160): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Whole script in once; one compact JSON object per scene out. */
export function buildLocalDirectorPrompt(
  captions: readonly string[],
  range?: { from: number; to: number },
): { system: string; user: string } {
  const lines = captions.map((c, i) => `${i + 1}. ${c.trim()}`).join('\n');
  const from = range?.from ?? 0;
  const to = range?.to ?? captions.length;
  // Batch bug (audit 2026-12-23): the prompt asked for one object per
  // sentence of the WHOLE script even in a batch, while the worker
  // expected only the batch — the model was told two different counts.
  // Whole script stays as context; objects only for this batch.
  return {
    system:
      'You are a film director for flat vector explainer videos. Read the WHOLE script first: ' +
      'story arc, continuity of place and subject, the emotion journey, and what each sentence really means in context — not word by word. ' +
      'Reply with ONLY a JSON array, no markdown, no explanation. One object per numbered sentence, in order, ' +
      'with exactly these keys: "meaning" (what it means in the story), "emotion", "intention" ' +
      '(statement/question/warning/reveal/contrast/cause/conclusion/negation/metaphor), ' +
      '"subject" (one concrete thing to draw), ' +
      '"action" (verb phrase that reads after the subject — what it DOES or how it stands; never empty, never a noun), ' +
      '"secondary" (the second concrete thing in the claim, or "" when the sentence truly has none — never invent one), ' +
      '"relation" (short link that reads before secondary: under/above/inside/against/toward/better than/bigger than…; "" exactly when secondary is ""), ' +
      '"setting" (where), "style" (visual style fitting this script), ' +
      'PROPOSITION, not noun: subject+action+relation+secondary must read as the claim the sentence makes. ' +
      'A noun alone fails: for "its peak would still be 2 km underwater" subject "Mount Everest peak", action "sits submerged", relation "under", secondary "the waterline" — the peak UNDER the waterline is the picture, not a mountain. ' +
      'For "we know Mars better than our own ocean floor" subject "Mars surface map", action "is charted in detail", relation "better than", secondary "the ocean floor" — both maps, one clearly better known. ' +
      'Use those examples only as format; never copy their content into a script that does not say it. ' +
      '"camera" (locked/zoom-in/zoom-out/slide-down/slide-up/slide-side). ' +
      'Camera moves only where meaning earns it; most scenes are "locked". Never invent facts, numbers or names not in the script. ' +
      'ALSO give "engines": one tuned decision for EACH engine of the video app, or null when that engine is not needed for this scene (need-based: an unneeded engine gives nothing). ' +
      '"vector":{"draw":exactly what to draw so a viewer understands the sentence in 1 second — the whole proposition in one clear scene (subject doing action, in relation to secondary when there is one), a real logical subject, never the subject alone when the claim is about where it stands or what it beats, never random joined shapes,"avoid":what NOT to draw,"background":"clean" (default quiet colour field) or "place" only when the place itself is part of the meaning} or null when illustration is NOT needed because typographic/data/type treatment carries this scene — VectorForge is not mandatory in every video. PulseCut selects only the engines this script needs and assigns each its specific work. ' +
      '"motion":{"how":fade/rise/sink/drift/push-in/pull-back/still,"speed":slow/normal/fast} — animate the hero meaningfully, no random small objects. ' +
      '"camera":{"move":same camera enum,"reason":short} ' +
      '"chroma":{"palette":[2-3 hex colours fitting emotion/world, hero must contrast background],"warmth":-40..40,"saturation":60..140} ' +
      '"caption":{"emphasis":one word copied exactly from the sentence, or null} ' +
      '"type":{"headline":short headline using ONLY words from the sentence,"effect":rise/focus/wipe/type/counter} or null unless typographic treatment fits ' +
      '"evidence":{"kind":"figure","figure":number copied exactly from sentence} or null when no literal figure ' +
      '"template":{"layout":"illustration" or "typographic"} ' +
      '"documentary":{"card":chapter/quote/source text copied exactly from sentence} or null ' +
      '"asset":{"icon":one simple icon name} or null unless an icon layout fits ' +
      '"audio":{"cue":sync-word/pause/swell/duck,"word":word copied from sentence} or null. ' +
      '"renderer":{"kind":"vector" (flat illustration) or "three3d" (Three.js depth/rotation scene) or "d3-data" (D3 chart, only literal figures) or "typographic","reason":short} — choose what this scene truly needs; not everything is vector graphics. ' +
      '"plan":{"backgroundColour":hex for the scene field/sky/water,"heroColour":hex the hero is mainly coloured (must contrast background),"composition":one short line how the frame is arranged,"layers":[3 to 6 layers back-to-front, each {"name":concrete thing in the scene,"role":"background"|"midground"|"hero"|"secondary"|"foreground","colour":hex dominant colour of that layer,"size":"small"|"medium"|"large","position":"left"|"centre"|"right"|"top"|"bottom","movement":"still"|"drift"|"sway"|"bob"|"pulse"|"spin"|"shimmer"}]} — design the actual picture: exactly one hero layer (the subject, large, readable), a secondary layer when the claim has a second thing, background/midground/foreground layers that belong to this place (trees, water, buildings, ground) with real colours from the world of the script, movement only where the thing truly moves (fish sway, smoke drift, water shimmer; buildings still). Colours must be designed together like a professional illustration palette for THIS script, hero clearly separated from background. ' +
      'MUTED TEST: with sound off, a viewer must guess what the audio says from the visual alone — the proposition, not just the topic. A mountain alone does not say "underwater"; a planet alone does not say "better known than the ocean floor". Draw subject+action+relation+secondary so the claim itself is visible. Subject/draw must be a REAL logical object that belongs in that world (underwater: fish/submersible/wreck/diver; village: farmer/goat/hut; space: rocket/astronaut/planet) drawn recognisably — a fish must look like a fish (body, tail fin, eye). NEVER abstract shapes, joined random shapes, patterns, corner frames, or decoration. Background clean colour unless place is meaning. ' + 'Keep every value very short. ' +
      'Example for 2 sentences (EVERY object has exactly this full shape, engines and plan included — never omit them): [{"meaning":"A farmer starts work at dawn","emotion":"calm","intention":"statement","subject":"farmer with plough","action":"ploughs","secondary":"field furrows","relation":"across","setting":"green field at sunrise","style":"warm earthy flat vector","camera":"locked",' +
      '"engines":{"vector":{"draw":"farmer ploughing furrows across a green field at sunrise","avoid":"city buildings","background":"place"},"motion":{"how":"drift","speed":"slow"},"camera":{"move":"locked","reason":"calm start"},"chroma":{"palette":["#f7c873","#4d7c3a","#2e4a22"],"warmth":20,"saturation":105},"caption":{"emphasis":"dawn"},"type":null,"evidence":null,"template":{"layout":"illustration"},"documentary":null,"asset":null,"audio":{"cue":"sync-word","word":"dawn"},"renderer":{"kind":"vector","reason":"place scene"}},' +
      '"plan":{"backgroundColour":"#f7c873","heroColour":"#8a4b2a","composition":"Farmer centre, furrows leading to sunrise","layers":[{"name":"sunrise sky","role":"background","colour":"#f7c873","size":"large","position":"top","movement":"still"},{"name":"green field with furrows","role":"midground","colour":"#4d7c3a","size":"large","position":"bottom","movement":"still"},{"name":"farmer with plough","role":"hero","colour":"#8a4b2a","size":"large","position":"centre","movement":"sway"}]}},' +
      '{"meaning":"Rain threatens the crop","emotion":"worry","intention":"warning","subject":"dark storm cloud","action":"gathers","secondary":"the crop field","relation":"over","setting":"field under grey sky","style":"stark flat vector","camera":"zoom-in",' +
      '"engines":{"vector":{"draw":"dark storm cloud gathering over the crop field","avoid":"sunshine","background":"place"},"motion":{"how":"push-in","speed":"normal"},"camera":{"move":"zoom-in","reason":"threat grows"},"chroma":{"palette":["#5b6672","#7d9b4e","#2f3a2a"],"warmth":-15,"saturation":80},"caption":{"emphasis":"Rain"},"type":null,"evidence":null,"template":{"layout":"illustration"},"documentary":null,"asset":null,"audio":{"cue":"swell","word":"Rain"},"renderer":{"kind":"vector","reason":"weather scene"}},' +
      '"plan":{"backgroundColour":"#5b6672","heroColour":"#333c46","composition":"Cloud top, crop field below","layers":[{"name":"grey storm sky","role":"background","colour":"#5b6672","size":"large","position":"top","movement":"drift"},{"name":"dark storm cloud","role":"hero","colour":"#333c46","size":"large","position":"centre","movement":"drift"},{"name":"green crop field","role":"foreground","colour":"#7d9b4e","size":"large","position":"bottom","movement":"sway"}]}}]',
    user: `/no_think\nWhole script (${captions.length} sentences, context):\n${lines}\n\nDirect ONLY sentences ${from + 1} to ${to}. JSON array of exactly ${to - from} objects, in order:`,
  };
}

const PLACEHOLDER = /^(none|n\/?a|null|undefined|unknown|nothing|[-–—])$/i;
const GENERIC_NOUN = /abstract|shape|pattern|background|decoration|landmark|disc|blob|object$/i;

/**
 * Strict validation. Returns null on anything unusable — caller then
 * uses rule-based direction. Accepts a bare array or {"scenes":[...]}.
 * Scene count must match exactly; every field must be present text;
 * camera must be a known enum (unknown -> locked, not failure).
 * Proposition is strict: action must be a real verb phrase (a
 * noun-only row is the failure this schema exists to prevent), and
 * secondary/relation must be both present or both empty — half a
 * proposition (a second thing with no link, or a link to nothing)
 * is unusable, as is a secondary that just repeats the subject.
 */
function parseDirectionRow(row: unknown, index: number): LocalSceneDirection | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const meaning = clean(r.meaning);
  const subject = clean(r.subject, 80);
  const setting = clean(r.setting, 80);
  if (!meaning || !subject || !setting) return null;
  if (GENERIC_NOUN.test(subject)) return null;
  if (/farmer with plough/i.test(subject)) return null; // copied prompt example
  const action = clean(r.action, 60);
  if (!action || PLACEHOLDER.test(action)) return null;
  let secondary = clean(r.secondary, 80);
  let relation = clean(r.relation, 40);
  if (PLACEHOLDER.test(secondary)) secondary = '';
  if (PLACEHOLDER.test(relation)) relation = '';
  if (Boolean(secondary) !== Boolean(relation)) return null;
  if (secondary && (GENERIC_NOUN.test(secondary)
    || secondary.toLowerCase() === subject.toLowerCase())) return null;
  const cameraRaw = clean(r.camera, 20).toLowerCase().replace(/[\s_]+/g, '-') as LocalCamera;
  const intentionRaw = clean(r.intention, 40).toLowerCase();
  return {
    index, meaning,
    emotion: clean(r.emotion, 40) || 'neutral',
    intention: INTENTIONS.has(intentionRaw) ? intentionRaw : 'statement',
    subject, action, secondary, relation, setting,
    style: clean(r.style, 80) || 'flat vector illustration',
    camera: CAMERAS.has(cameraRaw) ? cameraRaw : 'locked',
    plan: parseScenePlan(r.plan),
    engines: parseEngineDecisions(r.engines),
  };
}

function directionRows(raw: unknown): unknown[] | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
    const start = stripped.indexOf('[');
    const end = stripped.lastIndexOf(']');
    if (start < 0 || end <= start) return null;
    try { data = JSON.parse(stripped.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1')); } catch { return null; }
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    data = (data as Record<string, unknown>).scenes;
  }
  return Array.isArray(data) ? data : null;
}

/**
 * Per-scene salvage (2026-12-23): one bad row or a short batch used
 * to discard the WHOLE direction. Now each scene is validated on
 * its own; unusable scenes come back null and rule direction fills
 * exactly those scenes. Exact repeats after the first are dropped.
 */
export function parseLocalDirectionSalvage(
  raw: unknown, expected: number,
): (LocalSceneDirection | null)[] {
  const rows = directionRows(raw) ?? [];
  const seen = new Set<string>();
  return Array.from({ length: expected }, (_, i) => {
    const d = parseDirectionRow(rows[i], i);
    if (!d) return null;
    const key = `${d.subject}|${d.action}|${d.secondary}|${d.setting}|${d.meaning}|${d.camera}|${d.style}`.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    return d;
  });
}

export function parseLocalDirection(raw: unknown, expected: number): LocalSceneDirection[] | null {
  if (expected === 0) return null;
  const rows = directionRows(raw);
  if (!rows || rows.length !== expected) return null;
  const out = parseLocalDirectionSalvage(rows, expected);
  return out.every((d): d is LocalSceneDirection => d !== null) ? out : null;
}

/**
 * The claim as one phrase: subject + action + relation + secondary.
 * Built from fields (not stored) so a named-entity subject override
 * in mergeLocalWithRule rewrites the proposition too. Empty action
 * (rule direction with no verb found) degrades to the bare subject.
 */
export function localProposition(d: LocalSceneDirection): string {
  const claim = [d.subject, d.action].filter(Boolean).join(' ');
  return d.secondary && d.relation ? `${claim} ${d.relation} ${d.secondary}` : claim;
}

/** Illustration hint fed to the hero matcher: proposition first
 *  (the claim, not just the noun), then setting + style. */
export function localVisualHint(d: LocalSceneDirection): string {
  const draw = d.engines?.vector?.draw;
  const proposition = localProposition(d);
  // Plan layer names lead the hint: the hero Qwen designed (not a
  // keyword in the caption) is what the matcher must draw.
  const planLayers = d.plan?.layers.map(l => l.name).join(', ');
  const head = [planLayers, draw].filter(Boolean).join(' — ');
  return head
    ? `${head} — ${proposition} in ${d.setting}, ${d.style}`
    : `${proposition} in ${d.setting}, ${d.style}`;
}

export interface LocalCameraMotion {
  enabled: true;
  easing: 'smooth';
  start: number;
  end: number;
  from: { x: number; y: number; zoom: number };
  to: { x: number; y: number; zoom: number };
}

/** Camera enum -> whole-frame move. Locked = undefined (no camera). */
export function localCameraMotion(camera: LocalCamera): LocalCameraMotion | undefined {
  const base = { enabled: true as const, easing: 'smooth' as const, start: 0, end: 100 };
  switch (camera) {
    case 'zoom-in': return { ...base, from: { x: 50, y: 50, zoom: 1.02 }, to: { x: 50, y: 49, zoom: 1.13 } };
    case 'zoom-out': return { ...base, from: { x: 50, y: 49, zoom: 1.13 }, to: { x: 50, y: 50, zoom: 1.03 } };
    case 'slide-down': return { ...base, from: { x: 50, y: 45, zoom: 1.10 }, to: { x: 50, y: 55, zoom: 1.17 } };
    case 'slide-up': return { ...base, from: { x: 50, y: 55, zoom: 1.17 }, to: { x: 50, y: 45, zoom: 1.10 } };
    case 'slide-side': return { ...base, from: { x: 45, y: 50, zoom: 1.14 }, to: { x: 55, y: 50, zoom: 1.17 } };
    default: return undefined;
  }
}

/**
 * Merge model direction WITH rule/world direction (owner 2026-12-23:
 * AI was on, video unchanged — direction was only a keyword hint and
 * replaced world logic). Model is authoritative for subject, setting,
 * emotion, style, camera; rule direction contributes world continuity
 * and named entities actually in the caption (Titanic/Everest/Mars in
 * the sentence beat a drifting model subject). Never random.
 */
const NAMED_ENTITIES: [RegExp, string][] = [
  [/\bmount everest\b/i, 'Mount Everest peak underwater'],
  [/\btitanic\b/i, 'Titanic wreck on the ocean floor'],
  [/\bsnailfish\b/i, 'pale snailfish in the deep ocean'],
  [/\bchallenger deep\b/i, 'Challenger Deep trench floor'],
  [/\bmars\b/i, 'Mars map compared with unmapped ocean floor'],
  [/\bblack hole\b/i, 'black hole'],
  [/\bcoral reef\b/i, 'coral reef'],
];
export function mergeLocalWithRule(
  local: readonly (LocalSceneDirection | null)[],
  rule: readonly LocalSceneDirection[],
  captions: readonly string[],
): LocalSceneDirection[] {
  return local.map((d0, i) => {
    // Salvage gap: this scene's Qwen row was unusable, rule direction
    // fills exactly this scene; Qwen scenes around it stay Qwen.
    if (!d0) return rule[i] ?? {
      index: i, meaning: captions[i] ?? '', emotion: 'neutral', intention: 'statement',
      subject: 'scene subject', action: 'appears', secondary: '', relation: '',
      setting: 'scene setting', style: 'flat vector illustration', camera: 'locked' as LocalCamera,
    };
    const d = d0;
    const r = rule[i];
    const caption = captions[i] ?? '';
    const named = NAMED_ENTITIES.find(([rx]) => rx.test(caption))?.[1];
    const worldSetting = r && /world|underwater|ocean|abyss|deep/i.test(r.setting) ? r.setting : '';
    const setting = worldSetting && !/ocean|underwater|sea|abyss|deep|trench/i.test(d.setting)
      ? `${d.setting}, ${worldSetting}` : d.setting;
    const oceanWorld = /ocean|underwater|abyss|trench|deep sea/i.test(`${setting} ${worldSetting} ${caption}`);
    return {
      ...d,
      subject: named ?? d.subject,
      // Proposition survives the merge (spread) and follows the
      // named subject; rule proposition only fills a model gap,
      // secondary/relation together or not at all.
      action: d.action || r?.action || '',
      secondary: d.secondary || (r?.secondary && r?.relation ? r.secondary : ''),
      relation: d.relation || (r?.secondary && r?.relation ? r.relation : ''),
      setting,
      style: oceanWorld && !/ocean|underwater|deep|dark blue/i.test(d.style)
        ? 'dark ocean depth gradient, underwater, deepening blue'
        : d.style,
      camera: d.camera,
      emotion: d.emotion || r?.emotion || 'neutral',
      intention: d.intention || r?.intention || 'statement',
    };
  });
}

/* ---------------- per-engine model decisions ----------------
 * Same shared Qwen run, tuned per engine. Every field is validated
 * against an enum / hex / range; anything invalid becomes null for
 * that engine only (need-based: it gives nothing), never a failure
 * of the whole direction. Literal-copy fields (caption emphasis,
 * evidence figure, documentary card, type headline, audio word) are
 * additionally checked against the actual caption at apply time in
 * pulseEngineSelection — the model can never invent a fact. */
const rec2 = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const HEX6_PLAN = /^#[0-9a-f]{6}$/i;
const PLAN_ROLES = new Set(['background','midground','hero','secondary','foreground']);
const PLAN_MOVES = new Set(['still','drift','sway','bob','pulse','spin','shimmer']);
/** Plan validation: a malformed plan drops to undefined (rules draw
 *  as before) — it never invalidates the whole direction. A usable
 *  plan needs valid scene colours and at least a hero layer. */
export function parseScenePlan(raw: unknown): ScenePlan | undefined {
  const p = rec2(raw);
  if (!p) return undefined;
  const bg = clean(p.backgroundColour, 7);
  const hero = clean(p.heroColour, 7);
  if (!HEX6_PLAN.test(bg) || !HEX6_PLAN.test(hero)) return undefined;
  if (!Array.isArray(p.layers)) return undefined;
  const layers: ScenePlanLayer[] = [];
  for (const item of p.layers.slice(0, 6)) {
    const l = rec2(item);
    if (!l) continue;
    const name = clean(l.name, 60);
    const colour = clean(l.colour, 7);
    const role = clean(l.role, 12).toLowerCase();
    if (!name || !HEX6_PLAN.test(colour) || !PLAN_ROLES.has(role)) continue;
    const movement = clean(l.movement, 10).toLowerCase();
    layers.push({
      name, colour, role: role as PlanRole,
      size: l.size === 'small' || l.size === 'large' ? l.size : 'medium',
      position: ['left','right','top','bottom'].includes(clean(l.position, 8).toLowerCase())
        ? clean(l.position, 8).toLowerCase() as ScenePlanLayer['position'] : 'centre',
      movement: PLAN_MOVES.has(movement) ? movement as PlanMovement : 'still',
    });
  }
  if (!layers.some(l => l.role === 'hero')) return undefined;
  return { backgroundColour: bg, heroColour: hero, composition: clean(p.composition, 120), layers };
}

const MOTION_HOW = new Set(['fade','rise','sink','drift','push-in','pull-back','still']);
const TYPE_EFFECTS = new Set(['rise','focus','wipe','type','counter','slide','drop','gradient','scale']);
const AUDIO_CUES = new Set(['sync-word','pause','swell','duck']);
const HEX6 = /^#[0-9a-f]{6}$/i;
const rec = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const clampN = (v: unknown, lo: number, hi: number, fb: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fb;

export function parseEngineDecisions(raw: unknown): EngineModelDecisions | undefined {
  const e = rec(raw);
  if (!e) return undefined;
  const out: EngineModelDecisions = {};
  const vector = rec(e.vector);
  out.vector = vector && clean(vector.draw, 200)
    ? { draw: clean(vector.draw, 200), avoid: clean(vector.avoid, 60),
        background: vector.background === 'place' ? 'place' : 'clean' }
    : null;
  const motion = rec(e.motion);
  const how = clean(motion?.how, 20).toLowerCase();
  out.motion = motion && MOTION_HOW.has(how)
    ? { how, speed: motion.speed === 'slow' || motion.speed === 'fast' ? motion.speed : 'normal' }
    : null;
  const camera = rec(e.camera);
  const move = clean(camera?.move, 20).toLowerCase().replace(/[\s_]+/g, '-') as LocalCamera;
  out.camera = camera && CAMERAS.has(move) ? { move, reason: clean(camera.reason, 60) } : null;
  const chroma = rec(e.chroma);
  const palette = Array.isArray(chroma?.palette)
    ? chroma.palette.filter((c): c is string => typeof c === 'string' && HEX6.test(c)).slice(0, 3)
    : [];
  out.chroma = chroma && palette.length >= 2
    ? { palette, warmth: clampN(chroma.warmth, -40, 40, 0), saturation: clampN(chroma.saturation, 60, 140, 100) }
    : null;
  const caption = rec(e.caption);
  out.caption = caption && clean(caption.emphasis, 40) ? { emphasis: clean(caption.emphasis, 40) } : null;
  const type = rec(e.type);
  const effect = clean(type?.effect, 20).toLowerCase();
  out.type = type && clean(type.headline, 60)
    ? { headline: clean(type.headline, 60), effect: TYPE_EFFECTS.has(effect) ? effect : 'rise' }
    : null;
  const evidence = rec(e.evidence);
  out.evidence = evidence && clean(evidence.figure, 30)
    ? { kind: 'figure', figure: clean(evidence.figure, 30) } : null;
  const template = rec(e.template);
  out.template = template
    ? { layout: template.layout === 'typographic' ? 'typographic' : 'illustration' } : null;
  const documentary = rec(e.documentary);
  out.documentary = documentary && clean(documentary.card, 80) ? { card: clean(documentary.card, 80) } : null;
  const asset = rec(e.asset);
  out.asset = asset && clean(asset.icon, 30) ? { icon: clean(asset.icon, 30).toLowerCase() } : null;
  const audio = rec(e.audio);
  const cue = clean(audio?.cue, 20).toLowerCase();
  out.audio = audio && AUDIO_CUES.has(cue) ? { cue, word: clean(audio.word, 40) } : null;
  const renderer = rec(e.renderer);
  const kind = clean(renderer?.kind, 20).toLowerCase();
  out.renderer = renderer && ['vector','three3d','d3-data','typographic'].includes(kind)
    ? { kind: kind as 'vector' | 'three3d' | 'd3-data' | 'typographic', reason: clean(renderer.reason, 60) }
    : null;
  return out;
}
