import { D, L, type Composition, type Layer } from './sentenceDraw';
import type { VectorPath } from './vectorForge';
import { HEROES, matchGeneral } from './sentenceGeneral';
import type { ScenePlan } from './localDirector';

/** Qwen's detailed scene plan + per-engine decisions, applied to the
 *  drawing itself (owner audit 2026-12-23: plan fields were parsed
 *  then discarded; VectorForge got only a noun/hint). */
export interface ModelSceneInput {
  plan?: ScenePlan;
  avoid?: string;
  motion?: { how: string; speed: 'slow' | 'normal' | 'fast' };
  palette?: string[];
}

/** Recolour a layer toward the plan colour, preserving its internal
 *  shading: every fill keeps its luminance relative to the layer's
 *  dominant fill, hue/saturation come from the plan colour. Skin,
 *  eyes and whites stay (a person does not turn orange). */
function recolourToPlan(paths: VectorPath[], target: string): VectorPath[] {
  const t = parse(target);
  if (!t) return paths;
  const lum = (c: [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const counts = new Map<string, number>();
  for (const p of paths) if (p.fill && parse(p.fill)) counts.set(p.fill, (counts.get(p.fill) ?? 0) + pathArea(p));
  if (!counts.size) return paths;
  const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const domLum = Math.max(24, lum(parse(dominant)!));
  const keep = /skin|face|eye|pupil|white|teeth|hair/i;
  return paths.map(p => {
    if (!p.fill || keep.test(p.name)) return p;
    const c = parse(p.fill);
    if (!c) return p;
    const ratio = Math.min(1.7, Math.max(0.3, lum(c) / domLum));
    const out = t.map(v => Math.round(Math.min(255, v * ratio)));
    return { ...p, fill: `#${out.map(v => v.toString(16).padStart(2, '0')).join('')}` };
  });
}

/**
 * Rich layered composition (owner verdicts 2026-12-23, three rounds):
 *
 * 1. A single centred icon fails the muted test: the sentence is a
 *    PROPOSITION (Everest still UNDER water, Titanic AT 3,800 m, maps
 *    of Mars BETTER THAN our ocean), and stripping the scene to one
 *    hero deletes the second object and the relation itself.
 * 2. Flat single-shape objects read as child hand-drawing: heroes need
 *    professional density — layered gradient shading, drawn detail parts,
 *    consistent outline line, soft shadow, ground shadow.
 * 3. "Clean" never meant an empty single-colour background with one
 *    object. A scene is a rich layered place: quiet readable place
 *    background, multiple logical objects in balanced hierarchy,
 *    foreground / midground / background depth. Balance, not clutter:
 *    background value is quieted toward the field, scatter/noise is
 *    deleted, object count is capped, the hero stays dominant.
 *
 * Whatever engine built the scene (world / general / specific family),
 * this layer re-composes it as:
 *   place background (quiet) -> midground context + secondary/support
 *   objects + ground shadow -> enriched hero -> foreground depth ->
 *   relation visual (waterline / depth gauge / split / scale bars /
 *   arrow path / container) when the caption or direction states a
 *   relation. The caption itself is never touched.
 */

type BBox = { x0: number; y0: number; x1: number; y1: number };
const bboxOf = (paths: VectorPath[]): BBox | null => {
  let b: BBox | null = null;
  for (const p of paths) {
    for (const contour of [p.nodes, ...(p.contours ?? [])]) {
      for (const n of contour) {
        const pts: [number, number][] = [[n.x, n.y]];
        if (n.in) pts.push(n.in);
        if (n.out) pts.push(n.out);
        for (const [x, y] of pts) {
          if (!b) b = { x0: x, y0: y, x1: x, y1: y };
          else {
            b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y);
            b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
          }
        }
      }
    }
  }
  return b;
};
const area = (b: BBox | null) => (b ? Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0) : 0);
const pathArea = (p: VectorPath) => area(bboxOf([p]));

function parse(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(c ?? '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hex = (rgb: [number, number, number]) =>
  `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
function mix(a: string, b: string, t: number): string {
  const pa = parse(a), pb = parse(b);
  if (!pa || !pb) return a;
  return hex([0, 1, 2].map(i => pa[i] + (pb[i] - pa[i]) * t) as [number, number, number]);
}
function luminance(c: string): number {
  const p = parse(c);
  if (!p) return 0.5;
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
}

/** Decorative noise: never carries sentence meaning. Logical place /
 *  object shapes are NOT noise — they are the rich scene. */
const NOISE = /circuit|arrow|gauge|ruler|scale bar|split divider|common baseline|motion path|height line|dashed border|question mark|depth marker|composed setting (landmark|opening|disc)|abstract|generic shape|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|column silhouette|neon window|leaf drift|ambient|foreground (branch|twig|leaf)|window (frame|sill)|doorway|reveal curtain|milky way|landmark rock|caustic|bubble column|speck|sparkle|grain|marine snow|bubble|particle|frost|plankton|starfield|shimmer|bunting|road dash|produce heap|awning stripe|floor lamp|picture (sun|hill)|cushion|rug|plant pot|side table|book on table|seabed rock|coral silhouette|vent glow|passing asteroid|dry grass|desert rock|cave drip|snow speck|glow speck|inquiry dot|reveal ray|metaphor ring|glow halo|pressure ring|warning pulse|conclusion (sun|step|light)|ground shadow|tabletop|over-shoulder/i;
const KEEP_SMALL = /eye|porthole|window$|lure|beak|knob/i;

function cleanPaths(paths: VectorPath[]): VectorPath[] {
  return paths.filter(p => {
    // Data-meaning marks stay: a chart's growth/fall arrow and a UI
    // send icon are content, not relation clutter.
    if (NOISE.test(p.name) && !/growth arrow|fall arrow|send arrow/i.test(p.name)) return false;
    const b = bboxOf([p]);
    if (!b) return false;
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (w < 12 && h < 12 && !KEEP_SMALL.test(p.name)) return false;
    if (p.fill === 'none' && /ring|circle|halo/i.test(p.name)) return false;
    return true;
  });
}

/** Cap a depth layer by dropping its smallest shapes (order kept), so a
 *  rich place stays balanced instead of cluttered. */
function capPaths(paths: VectorPath[], cap: number): VectorPath[] {
  if (paths.length <= cap) return paths;
  // Texture smalls (stars, motes, grass) are the place's grain: area
  // ranking alone deletes every one and leaves empty field again.
  const texture = paths.map((p, i) => ({ p, i }))
    .filter(r => /distant star|water mote|grass blade|sediment ripple/i.test(r.p.name))
    .slice(0, Math.floor(cap * 0.45));
  const keep = new Set(texture.map(r => r.i));
  const ranked = paths.map((p, i) => ({ i, a: pathArea(p) }))
    .filter(r => !keep.has(r.i))
    .sort((a, b) => b.a - a.a).slice(0, cap - keep.size).map(r => r.i);
  return [...keep, ...ranked].sort((a, b) => a - b).map(i => paths[i]);
}

/** Value separation: hero fills too close to the background are pushed
 *  away in value (hue preserved) so silhouette never blends in. */
function separate(paths: VectorPath[], bg: string): VectorPath[] {
  const bgL = luminance(bg);
  const toward = bgL > 0.32 ? '#000000' : '#ffffff';
  return paths.map(p => {
    const fix = (c: string) => {
      if (!parse(c)) return c;
      return Math.abs(luminance(c) - bgL) < 0.13 ? mix(c, toward, 0.2) : c;
    };
    return { ...p, fill: fix(p.fill), stroke: p.stroke === 'none' ? p.stroke : fix(p.stroke) };
  });
}

/** Quiet a depth plane toward the field colour: place stays readable,
 *  hero hierarchy stays clear. Amount grows with distance. */
function quiet(paths: VectorPath[], bg: string, amount: number): VectorPath[] {
  return paths.map(p => ({
    ...p,
    fill: parse(p.fill) ? mix(p.fill, bg, amount) : p.fill,
    stroke: parse(p.stroke) ? mix(p.stroke, bg, amount) : p.stroke,
    gradient: undefined,
  }));
}

function transform(paths: VectorPath[], scale: number, dx: number, dy: number, cx: number, cy: number, scaleX = scale): VectorPath[] {
  const tx = (x: number) => Math.min(1000, Math.max(0, Math.round((cx + (x - cx) * scaleX + dx) * 10) / 10));
  const ty = (y: number) => Math.min(1000, Math.max(0, Math.round((cy + (y - cy) * scale + dy) * 10) / 10));
  return paths.map(p => ({
    ...p,
    width: Math.round(p.width * scale * 10) / 10,
    nodes: p.nodes.map(n => ({
      x: tx(n.x), y: ty(n.y),
      ...(n.in ? { in: [tx(n.in[0]), ty(n.in[1])] as [number, number] } : {}),
      ...(n.out ? { out: [tx(n.out[0]), ty(n.out[1])] as [number, number] } : {}),
    })),
    ...(p.contours ? {
      contours: p.contours.map(c => c.map(n => ({
        x: tx(n.x), y: ty(n.y),
        ...(n.in ? { in: [tx(n.in[0]), ty(n.in[1])] as [number, number] } : {}),
        ...(n.out ? { out: [tx(n.out[0]), ty(n.out[1])] as [number, number] } : {}),
      }))),
    } : {}),
  }));
}

/** Fit paths into a frame-fraction box, aspect preserved, centred. */
function placeInBox(
  paths: VectorPath[], frame: BBox, box: { x0: number; y0: number; x1: number; y1: number },
  stretchX = 1,
): VectorPath[] {
  const b = bboxOf(paths);
  if (!b || b.x1 <= b.x0 || b.y1 <= b.y0) return paths;
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const tw = (box.x1 - box.x0) * fw, th = (box.y1 - box.y0) * fh;
  const scale = Math.min(tw / (b.x1 - b.x0), th / (b.y1 - b.y0));
  // Wide cinematic subjects (wreck, massif, light shafts) may widen
  // up to stretchX so they fill a 16:9 frame instead of floating
  // small in its centre; proportions stay believable below 1.35.
  const scaleX = Math.min(tw / (b.x1 - b.x0), scale * stretchX);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const tx = frame.x0 + ((box.x0 + box.x1) / 2) * fw - cx;
  const ty = frame.y0 + ((box.y0 + box.y1) / 2) * fh - cy;
  return transform(paths, scale, tx, ty, cx, cy, scaleX);
}

const fade = (paths: VectorPath[], opacity: number): VectorPath[] =>
  paths.map(p => ({ ...p, appearance: { ...p.appearance, opacity } }));

/**
 * Style emerges from the script (owner 2026-12-23: forcing a style on
 * graphics ruins them). The whole script's topic/tone/era/place/
 * emotion chooses a profile (sentenceStyle); this layer only follows
 * it — flat folk/archival/minimal work stays flat with warm ink,
 * cosmic/urban work gets luminous shading, editorial stays crisp.
 * No single house gradient+outline is stamped on every video.
 */
export interface SceneStyle {
  id: string;
  palette: { sky: string; far: string; mid: string; ground: string; accent: string; wall: string };
  detail: { accent: string; accentDark: string; ink: string; lineScale: number };
  density: number;
  /** Hash of the whole script: each video distinct, scenes coherent. */
  scriptSeed: number;
}
const FLAT_STYLES = /folk|archival|minimal|warm-home|natural/;
const LUMINOUS_STYLES = /cosmic|urban|ocean/;

function enrich(paths: VectorPath[], bg: string, level = 1, style?: SceneStyle): VectorPath[] {
  const flat = style ? FLAT_STYLES.test(style.id) : false;
  const luminous = style ? LUMINOUS_STYLES.test(style.id) : false;
  const ink = style?.detail.ink ?? '#10151d';
  const lineScale = style?.detail.lineScale ?? 1;
  const gradAmt = flat ? 0.1 : luminous ? 0.34 : 0.22;
  const ranked = paths.map((p, i) => ({ i, a: pathArea(p) }))
    .filter(r => r.a > 6000 && paths[r.i].closed && parse(paths[r.i].fill))
    .sort((a, b) => b.a - a.a);
  const shadowIdx = ranked[0]?.i;
  const out: VectorPath[] = [];
  paths.forEach((p, i) => {
    const a = pathArea(p);
    let q = p;
    if (p.closed && parse(p.fill) && a > 900 && !/sky|background|field|plane/i.test(p.name)) {
      const light = mix(p.fill, '#ffffff', gradAmt * level);
      const shade = mix(p.fill, ink, gradAmt * 0.85 * level);
      q = {
        ...q,
        // Flat styles keep their flat colour planes; shading comes
        // from the drawing's own facets, not a stamped gradient.
        ...(flat && a <= 20000 ? {} : {
          gradient: {
            kind: 'linear' as const, angle: luminous ? 115 : 135,
            stops: [
              { offset: 0, color: light }, { offset: 0.55, color: p.fill },
              { offset: 1, color: shade },
            ],
          },
        }),
        stroke: mix(p.fill, ink, flat ? 0.42 : 0.5),
        width: Math.max(p.width, (a > 6000 ? 2.6 : 1.8) * lineScale),
      };
    } else if (p.closed && parse(p.fill) && a > 240) {
      q = { ...q, stroke: mix(p.fill, ink, 0.42), width: Math.max(p.width, 1.8 * lineScale) };
    }
    if (i === shadowIdx && level >= 1) {
      q = {
        ...q,
        shadow: {
          color: mix(bg, '#000000', 0.65), offsetX: 10, offsetY: 16,
          blur: 14, opacity: 0.3,
        },
      };
    }
    out.push(q);
  });
  return out;
}

/* ---------------- relation detection (general, not sea-hardcoded) -- */

export type RelationKind =
  | 'depth' | 'under' | 'above' | 'scale' | 'compare'
  | 'becomes' | 'causes' | 'contains' | 'moves';

export interface Relation {
  kind: RelationKind;
  /** Depth in metres when the caption states a depth number. */
  depthMetres: number | null;
  /** True when a water/medium surface is named (waterline, not ground). */
  medium: boolean;
  /** For scale/compare: hero is the smaller side. */
  heroSmaller: boolean;
}

export function analyzeRelation(caption: string, directionText = ''): Relation | null {
  const text = `${caption} ${directionText}`.toLowerCase();
  const cap = caption.toLowerCase();
  const medium = /\b(water|ocean|sea|underwater|river|lake|pond|surface of the)\b/.test(text);
  // Depth number: "at 3,800 meters", "2 km underwater", "11,000 meters deep".
  const num = cap.match(/([\d][\d,]*\.?\d*)\s*(km|kilometres?|kilometers?|metres?|meters?|m\b|feet|ft\b)/);
  let depthMetres: number | null = null;
  if (num) {
    const v = parseFloat(num[1].replace(/,/g, ''));
    const unit = num[2];
    depthMetres = /^k/.test(unit) ? v * 1000
      : /^(feet|ft)/.test(unit) ? v * 0.3048 : v;
  }
  const depthWords = /\b(underwater|under water|beneath|below the surface|deep|depth|down here|trench|abyss|seabed|ocean floor)\b/.test(text);
  const base = { depthMetres, medium, heroSmaller: false };
  if (depthMetres !== null && (depthWords || /\b(at|below|under|down)\b[^.?!]*\d|\d[^.?!]*\b(under|below|deep|down)\b/.test(cap))) {
    return { ...base, kind: 'depth' };
  }
  if (/\b(becomes?|became|turns? into|turned into|transform\w*|changes? into|grows? into|evolves? into)\b/.test(text)) {
    return { ...base, kind: 'becomes' };
  }
  if (/\b(contains?|inside|within|full of|holds?|holding|filled with)\b/.test(text)) {
    return { ...base, kind: 'contains' };
  }
  if (/\b(bigger|larger|smaller|taller|shorter|heavier|lighter|greater|richer|poorer|stronger|weaker|faster|slower|twice|double|half the|more than|less than|fewer than)\b/.test(text)) {
    return { ...base, kind: 'scale', heroSmaller: /\b(smaller|shorter|lighter|poorer|weaker|slower|less than|fewer than|half)\b/.test(text) };
  }
  if (/\b(compared|comparison|versus|vs\.?|better|worse|stronger|weaker|faster|slower|than)\b/.test(text)
    && /\bthan\b|\bversus\b|\bvs\.?\b|\bcompared\b/.test(text)) {
    return { ...base, kind: 'compare', heroSmaller: /\b(worse|weaker|slower)\b/.test(text) };
  }
  if (/\b(causes?|caused|because|leads? to|led to|results? in|makes? .{0,30}(flood|grow|fall|rise|crush|die|change)|so that|therefore)\b/.test(text)) {
    return { ...base, kind: 'causes' };
  }
  if (/\b(under|beneath|below|underwater|underground|buried)\b/.test(text)) {
    return { ...base, kind: depthWords ? 'depth' : 'under' };
  }
  if (/\b(above|over the|higher than|on top of|in the sky|orbit)\b/.test(text)) {
    return { ...base, kind: 'above' };
  }
  if (/\b(moves?|moving|travel\w*|goes|went|falls?|falling|dropped|drops?|rises?|rising|climbs?|descends?|sinks?|sinking|drifts?|passes?|passing|cross\w*|walks?|walking|flies|flying|swims?|sails?|carried|carries)\b/.test(text)) {
    return { ...base, kind: 'moves' };
  }
  return null;
}

/** Proposition fields from the director (localDirector): the claim is
 *  subject + action + relation + secondary. When present they are
 *  authoritative for the relation kind and the secondary object. */
export interface Proposition {
  action?: string;
  secondary?: string;
  relation?: string;
}

function relationFromProposition(
  caption: string, directionText: string, prop?: Proposition,
): Relation | null {
  const fromCaption = analyzeRelation(caption, directionText);
  const word = (prop?.relation ?? '').toLowerCase().trim();
  if (!word || !prop?.secondary) return fromCaption;
  const depthMetres = fromCaption?.depthMetres ?? null;
  const medium = fromCaption?.medium
    ?? /\b(water|ocean|sea|river|lake|surface)\b/.test(`${caption} ${prop.secondary}`.toLowerCase());
  const base = { depthMetres, medium, heroSmaller: false };
  if (/^(under|beneath|below|underneath|deep under)/.test(word)) {
    return { ...base, kind: depthMetres !== null || medium ? 'depth' : 'under' };
  }
  if (/^(above|over|on top|higher)/.test(word)) return { ...base, kind: 'above' };
  if (/^(inside|within|in|into|contains|holding)/.test(word)) return { ...base, kind: 'contains' };
  if (/^(becomes|into|turns)/.test(word)) return { ...base, kind: 'becomes' };
  if (/^(because|causes|causing|so)/.test(word)) return { ...base, kind: 'causes' };
  if (/(smaller|shorter|lighter|poorer|less|fewer)/.test(word)) {
    return { ...base, kind: 'scale', heroSmaller: true };
  }
  if (/(bigger|larger|taller|heavier|richer|more|greater)/.test(word)) {
    return { ...base, kind: 'scale' };
  }
  if (/than|against|versus|vs/.test(word)) return { ...base, kind: 'compare' };
  if (/^(toward|towards|across|past|through|along|to|from|over)/.test(word)) {
    return { ...base, kind: 'moves' };
  }
  return fromCaption;
}

/** Draw the proposition's secondary object from the hero catalogue.
 *  Surface/ground secondaries (waterline, ocean floor) are already
 *  drawn by the relation visual itself — no duplicate object. */
function propositionSecondaryPaths(
  d: D, landscape: boolean, prop?: Proposition, kind?: RelationKind,
): VectorPath[] | null {
  const secondary = prop?.secondary?.trim();
  if (!secondary) return null;
  if ((kind === 'depth' || kind === 'under' || kind === 'above')
    && /waterline|surface|ocean floor|seabed|sea floor|the ground|the sky|atmosphere/i.test(secondary)) {
    return null;
  }
  const m = matchGeneral(secondary);
  if (!m.hero || !HEROES[m.hero]) return null;
  return cataloguePaths(d, landscape, m.hero, 'Proposition secondary');
}

/** Canonical variant per catalogue hero when it stands for a named
 *  proposition object: plain rain cloud (not tornado/umbrella), phone
 *  with apps, desktop computer, classic satellite, coin stacks. */
const CATALOGUE_VARIANT: Record<string, number> = {
  'storm-rain': 0, smartphone: 0, computer: 0, satellite: 0,
  'money-coins': 0, caterpillar: 0, butterfly: 0, 'river-flood': 0,
  box: 0, earth: 0, mars: 0, 'ocean-floor': 0,
};
function cataloguePaths(
  d: D, landscape: boolean, key: string, prefix: string,
): VectorPath[] | null {
  if (!HEROES[key]) return null;
  return HEROES[key](d, 0.5, 0.92, landscape ? 0.62 : 0.46, CATALOGUE_VARIANT[key] ?? 1)
    .map(p => ({ ...p, name: `${prefix} ${p.name}` }));
}

/**
 * Objects the caption itself names, in caption order, mapped to hero
 * catalogue keys. A relational caption naming two objects ("phone
 * smaller than computer", "caterpillar becomes butterfly", "rain
 * causes the river to flood the village", "box contains coins",
 * "satellite above the Earth", "maps of Mars than the ocean floor")
 * must draw THOSE two objects — never a generic chip/abstract shape
 * duplicated, and never an engine companion (submersible) the caption
 * never mentions.
 */
const CAPTION_NOUNS: [RegExp, string][] = [
  [/\b(smartphone|mobile phone|phone)\b/i, 'smartphone'],
  [/\b(computer|laptop|desktop computer)\b/i, 'computer'],
  [/\bcaterpillars?\b/i, 'caterpillar'],
  [/\bbutterfl(?:y|ies)\b/i, 'butterfly'],
  [/\b(box|crate|chest)\b/i, 'box'],
  [/\b(coins?|gold coins?)\b/i, 'money-coins'],
  [/\bsatellites?\b/i, 'satellite'],
  [/\bearth\b/i, 'earth'],
  [/\bmars\b/i, 'mars'],
  [/\b(bottom of (?:our |the )?(?:own )?ocean|ocean floor|sea floor|seabed)\b/i, 'ocean-floor'],
  [/\brain\b/i, 'storm-rain'],
  [/\briver\b[^.?!]*\bflood\w*\b|\bflood\w*\b[^.?!]*\bvillage\b/i, 'river-flood'],
  [/\bvillage\b/i, 'village-home'],
];
export function captionObjects(caption: string): string[] {
  const found: { key: string; at: number }[] = [];
  for (const [rx, key] of CAPTION_NOUNS) {
    const m = rx.exec(caption);
    if (m) found.push({ key, at: m.index });
  }
  found.sort((a, b) => a.at - b.at);
  const out: string[] = [];
  for (const f of found) if (!out.includes(f.key)) out.push(f.key);
  return out;
}

/** Synonyms that count as the caption naming an engine object layer. */
const OBJECT_SYNONYMS: Record<string, RegExp> = {
  submersible: /\b(submersible|submarine|bathyscaphe)\b/i,
  diver: /\b(diver|diving|scuba)\b/i,
  fish: /\b(fish|snailfish|whale|shark|dolphin)\b/i,
  'farm-crop': /\b(farm\w*|crop|field|paddy|harvest)\b/i,
  'village-home': /\b(village|home|house|hut|courtyard)\b/i,
  'storm-rain': /\b(rain|storm|cloud|monsoon|flood)\b/i,
  'money-coins': /\b(coin|money|gold|cash)\b/i,
  satellite: /\bsatellite\b/i,
  planet: /\b(mars|planet|moon|venus|jupiter)\b/i,
  mars: /\bmars\b/i,
  earth: /\bearth\b/i,
  'ship-boat': /\b(ship|boat|titanic|wreck|sail)\b/i,
  mountain: /\b(mountain|everest|peak)\b/i,
  person: /\b(farmer|mother|father|child|woman|man|girl|boy|teacher|worker|villager|people|family)\b/i,
  rocket: /\b(rocket|spacecraft|launch)\b/i,
  astronaut: /\bastronaut\b/i,
  goat: /\bgoat\b/i,
};
/** True when the caption (or director text) actually names this layer's
 *  object. Secondary/support objects are drawn only then, or when the
 *  proposition/caption relation needs a second side (owner 2026-12-23:
 *  a submersible in every sea scene, named in none, is wrong). */
function objectNamed(layerName: string, caption: string, directionText: string): boolean {
  const text = `${caption} ${directionText}`;
  const kind = layerName.replace(/^(Hero|Subject|World focus|Sentence details|Relation|Panel)\s+/i, '')
    .toLowerCase().trim();
  const syn = OBJECT_SYNONYMS[kind];
  if (syn) return syn.test(text);
  return kind.split(/[-\s]+/).filter(t => t.length > 3)
    .some(t => new RegExp(`\\b${t}s?\\b`, 'i').test(text));
}

/* ---------------- scene assembly ---------------------------------- */

const BG_LAYER = /background|midground|far terrain|setting|world feeling|environment detail|paper grain|foreground frame|particles|modifiers|sky|backdrop|ground|hills|front$|meadow$|street$|behind/i;
const BACK_LAYER = /background|sky|backdrop|far terrain|behind/i;
const FRONT_LAYER = /foreground|front$|meadow$|street$/i;
const PERSON_SUBJECT = /\b(farmer|mother|father|children|child|woman|man|girl|boy|teacher|student|worker|diver|astronaut|climber|villager|king|queen)\b/i;

/* ---------------- layered place environment -----------------------
 * Owner verdict 2026-12-23 (later round): scenes were sparse and
 * childish — one flat object on an empty field, stray arrows / rulers
 * / lines explaining the relation like a diagram. A professional
 * frame is a PLACE: light-graded field, far silhouette plane,
 * midground ground with texture and logical props at the edges,
 * foreground framing silhouettes, and the hero staged inside it.
 * The relation is staged physically (surface above the peak, objects
 * ordered/scaled, contents spilling from the box) — never drawn as
 * arrows, gauges, dividers or baselines unless the caption is data.
 */

export type PlaceKind =
  | 'deepwater' | 'water' | 'space' | 'mountain' | 'field' | 'forest'
  | 'desert' | 'city' | 'interior' | 'generic';

export function inferPlaceKind(text: string, bg: string): PlaceKind {
  const t = text.toLowerCase();
  if (/\b(underwater|ocean|sea|trench|abyss|seabed|titanic|snailfish|jellyfish|deep|depth|diver|submersible|whale|shark|coral|kelp)\b/.test(t)) return 'deepwater';
  if (/\b(river|lake|pond|boat|ship|sail|harbour|harbor|flood|shore|beach|wave)\b/.test(t)) return 'water';
  if (/\b(space|rocket|satellite|planet|mars|moon|star|astronaut|orbit|galaxy|earth)\b/.test(t)) return 'space';
  if (/\b(mountain|peak|everest|summit|climb|himalaya|alps|valley|pass)\b/.test(t)) return 'mountain';
  if (/\b(desert|dune|sand|camel|caravan|oasis)\b/.test(t)) return 'desert';
  if (/\b(forest|jungle|tree|woodland|rainforest)\b/.test(t)) return 'forest';
  if (/\b(field|farm|village|paddy|rice|crop|garden|farmer|goat|hut|rain|butterfly|caterpillar|hens?|courtyard)\b/.test(t)) return 'field';
  if (/\b(city|street|traffic|building|market|shop|office|school|hospital|station|train|bus|car)\b/.test(t)) return 'city';
  if (/\b(phone|computer|kitchen|room|home|house|table|box|coins|money|book|desk)\b/.test(t)) return 'interior';
  return luminance(bg) < 0.08 ? 'space' : 'generic';
}

interface PlaceArt { back: VectorPath[]; mid: VectorPath[]; front: VectorPath[] }

const gradField = (d: D, bg: string, topAmt: number, botAmt: number): VectorPath => ({
  ...d.poly('Place light field', [[-0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3]], bg),
  gradient: {
    kind: 'linear' as const, angle: 90,
    stops: [
      { offset: 0, color: mix(bg, '#ffffff', topAmt) },
      { offset: 0.55, color: bg },
      { offset: 1, color: mix(bg, '#000000', botAmt) },
    ],
  },
});

/** Deterministic pseudo-random in [0,1) for texture placement. */
const rnd = (seed: number, i: number) => {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function placeEnvironment(
  d: D, bg: string, kind: PlaceKind, seed = 0, depthMetres: number | null = null,
  style?: SceneStyle,
): PlaceArt {
  const dark = luminance(bg) <= 0.32;
  const density = style?.density ?? 0.65;
  // Place colours come from the script's own palette family, blended
  // with the scene field — a sepia history and a neon city must not
  // share one grey-blue template place.
  const palFar = style?.palette.far ?? (dark ? '#000000' : '#5a6b7a');
  const palMid = style?.palette.mid ?? (dark ? '#000000' : '#42586b');
  const palGround = style?.palette.ground ?? '#000000';
  const far = kind === 'desert'
    ? mix(bg, '#d9a05b', 0.62)
    : mix(palFar, bg, dark ? 0.18 : 0.3);
  const farLight = mix(bg, '#ffffff', dark ? 0.14 : 0.22);
  const mid = kind === 'desert'
    ? mix(bg, '#b57a3d', 0.66)
    : mix(palMid, bg, dark ? 0.12 : 0.2);
  const fore = mix(palGround, '#000000', dark ? 0.3 : 0.18);
  const tex = mix(bg, dark ? '#ffffff' : '#000000', 0.28);
  const shift = (seed % 5) * 0.02;
  const skyBase = style && !dark && kind !== 'interior' && kind !== 'city'
    ? mix(style.palette.sky, bg, 0.35) : bg;
  const back: VectorPath[] = [gradField(d, skyBase, dark ? 0.2 : 0.34, dark ? 0.42 : 0.24)];
  const midP: VectorPath[] = [];
  const front: VectorPath[] = [];
  const ridge = (name: string, y: number, amp: number, color: string, ph: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      pts.push([-0.05 + (i / 14) * 1.1,
        y + Math.sin(i * 1.35 + ph) * amp + Math.sin(i * 3.1 + ph * 2) * amp * 0.4]);
    }
    pts.push([1.05, 1.05], [-0.05, 1.05]);
    return d.poly(name, pts, color);
  };
  const groundTexture = (y: number, n: number, name: string) => {
    for (let i = 0; i < n; i++) {
      const x = 0.03 + rnd(seed, i * 3) * 0.94;
      const yy = y + rnd(seed, i * 3 + 1) * (0.98 - y);
      const w = 0.02 + rnd(seed, i * 3 + 2) * 0.045;
      midP.push(...fade([d.line(`${name} stroke ${i}`,
        [[x, yy], [x + w, yy - 0.006], [x + w * 1.8, yy]], tex, 0.004)], 0.4));
    }
  };
  const rockCluster = (cx: number, baseY: number, s: number, color: string, name: string) => [
    d.poly(`${name} rock main`, [[cx - 0.07 * s, baseY], [cx - 0.045 * s, baseY - 0.07 * s],
      [cx + 0.01 * s, baseY - 0.1 * s], [cx + 0.06 * s, baseY - 0.05 * s], [cx + 0.075 * s, baseY]], color),
    d.poly(`${name} rock facet`, [[cx + 0.01 * s, baseY - 0.1 * s], [cx + 0.06 * s, baseY - 0.05 * s],
      [cx + 0.075 * s, baseY], [cx + 0.02 * s, baseY]], mix(color, '#000000', 0.25)),
    d.poly(`${name} rock small`, [[cx + 0.07 * s, baseY], [cx + 0.1 * s, baseY - 0.04 * s],
      [cx + 0.14 * s, baseY]], mix(color, '#ffffff', 0.12)),
  ];

  // Layered foliage cluster: overlapping leaf lobes in three values,
  // the foreground framing professional illustrations use — corners
  // only, never over the hero.
  const foliage = (cx: number, baseY: number, s: number, cDark: string, cLight: string, name: string) => {
    const out: VectorPath[] = [];
    const lobes: [number, number, number][] = [
      [-0.05, 0.03, 0.045], [0, 0.07, 0.055], [0.05, 0.035, 0.045],
      [-0.025, 0.11, 0.04], [0.03, 0.1, 0.038], [0, 0.145, 0.032],
    ];
    lobes.forEach(([dx, dy, r], i) => {
      out.push(d.ellipse(`${name} leaf lobe ${i}`, cx + dx * s, baseY - dy * s,
        r * s, r * 0.82 * s, i % 2 ? cLight : cDark));
    });
    for (let i = 0; i < 5; i++) {
      const x = cx + (i - 2) * 0.028 * s;
      out.push(d.poly(`${name} grass tuft ${i}`,
        [[x - 0.008 * s, baseY], [x + (i - 2) * 0.006 * s, baseY - (0.07 + (i % 3) * 0.025) * s],
         [x + 0.008 * s, baseY]], cDark));
    }
    return out;
  };
  const bushRow = (y: number, cDark: string, cLight: string, name: string, n = 6) => {
    const out: VectorPath[] = [];
    for (let i = 0; i < n; i++) {
      const x = 0.05 + (i / Math.max(1, n - 1)) * 0.9 + (rnd(seed, i * 7) - 0.5) * 0.04;
      const r = 0.028 + rnd(seed, i * 7 + 1) * 0.02;
      out.push(d.ellipse(`${name} bush ${i}`, x, y - r * 0.4, r, r * 0.72, i % 2 ? cLight : cDark));
      out.push(d.ellipse(`${name} bush top ${i}`, x - r * 0.3, y - r * 0.75, r * 0.62, r * 0.5, cLight));
    }
    return out;
  };

  if (kind === 'deepwater' || kind === 'water') {
    const deep = kind === 'deepwater'
      && (depthMetres === null || depthMetres >= 200);
    // Light falls from above and dies with depth: broad soft shafts
    // only in the lit zone, never in the abyss.
    if (!deep || (depthMetres !== null && depthMetres < 1200)) {
      for (let i = 0; i < 3; i++) {
        const x = 0.16 + i * 0.3 + shift;
        back.push(...fade([d.poly(`Place light shaft ${i}`,
          [[x, -0.05], [x + 0.09, -0.05], [x + 0.24, 0.85], [x + 0.05, 0.85]],
          mix(bg, '#ffffff', 0.5))], deep ? 0.1 : 0.2));
      }
    }
    // Distant rock walls / trench sides frame the place.
    back.push(d.poly('Place far trench wall left',
      [[-0.05, 0.18], [0.1, 0.3], [0.06, 0.62], [0.13, 1.05], [-0.05, 1.05]], far));
    back.push(d.poly('Place far trench wall right',
      [[1.05, 0.14], [0.92, 0.34], [0.96, 0.66], [0.9, 1.05], [1.05, 1.05]], far));
    back.push(ridge('Place far seabed ridge', 0.8, 0.03, far, seed));
    midP.push(ridge('Place midground seabed', 0.88, 0.025, mid, seed + 3));
    groundTexture(0.9, Math.round(6 + density * 8), 'Place sediment');
    midP.push(...rockCluster(0.09, 0.99, 1.1, mid, 'Place seabed left'));
    midP.push(...rockCluster(0.9, 1.0, 1.3, mid, 'Place seabed right'));
    // Suspended motes: tiny, sparse, low opacity — water texture.
    for (let i = 0; i < Math.round(6 + density * 12); i++) {
      const x = 0.05 + rnd(seed + 9, i * 2) * 0.9;
      const y = 0.08 + rnd(seed + 9, i * 2 + 1) * 0.78;
      back.push(...fade([d.ellipse(`Place water mote ${i}`, x, y,
        0.004 + rnd(seed, i) * 0.004, 0.004 + rnd(seed, i) * 0.004,
        mix(bg, '#ffffff', 0.65))], 0.35));
    }
    // Coral / plant clusters + (surface water) reflection streaks and
    // reeds: the medium has inhabitants and texture, not empty blue.
    midP.push(...foliage(0.14, 0.99, 0.9, mix(mid, '#1d7a6b', 0.55), mix(mid, '#e8836b', 0.45), 'Place coral cluster left'));
    midP.push(...foliage(0.87, 1.0, 1.05, mix(mid, '#1d7a6b', 0.5), mix(mid, '#d96a8a', 0.4), 'Place coral cluster right'));
    if (kind === 'water') {
      for (let i = 0; i < 14; i++) {
        const x = 0.06 + rnd(seed + 21, i * 2) * 0.85;
        const y = 0.55 + rnd(seed + 21, i * 2 + 1) * 0.4;
        const w = 0.03 + rnd(seed, i) * 0.07;
        midP.push(...fade([d.line(`Place reflection streak ${i}`, [[x, y], [x + w, y]], mix(bg, '#ffffff', 0.7), 0.005)], 0.5));
      }
    }
    // Foreground kelp/rock silhouettes at the corners only.
    for (const [cx, flip] of [[0.035, 1], [0.965, -1]] as const) {
      for (let i = 0; i < 3; i++) {
        const x = cx + flip * i * 0.022;
        front.push(...fade([d.blob(`Place foreground kelp ${cx < 0.5 ? 'left' : 'right'} ${i}`,
          [[x - 0.012, 1.05], [x - 0.02, 0.9 - i * 0.04], [x + flip * 0.012, 0.8 - i * 0.05],
           [x + 0.014, 0.92 - i * 0.03], [x + 0.012, 1.05]], fore)], 0.82));
      }
    }
    front.push(...rockCluster(0.02, 1.06, 1.6, fore, 'Place foreground left'));
    front.push(...rockCluster(0.99, 1.07, 1.8, fore, 'Place foreground right'));
  } else if (kind === 'space') {
    if (!dark) {
      back[0] = gradField(d, mix(bg, '#101a38', 0.78), 0.16, 0.3);
    }
    for (let i = 0; i < Math.round(20 + density * 40); i++) {
      const x = rnd(seed + 4, i * 2), y = rnd(seed + 4, i * 2 + 1) * 0.92;
      const r = 0.0022 + rnd(seed, i) * 0.0042;
      back.push(...fade([d.ellipse(`Place distant star ${i}`, x, y, r, r,
        mix(bg, '#ffffff', 0.85))], 0.35 + rnd(seed, i + 50) * 0.55));
    }
    // Nebula wash + a distant planet limb low in frame: depth, not clutter.
    back.push(...fade([d.ellipse('Place nebula wash', 0.82, 0.2, 0.3, 0.17,
      mix(bg, '#7d5ca8', 0.7))], 0.18));
    back.push(...fade([d.ellipse('Place nebula wash two', 0.14, 0.72, 0.26, 0.15,
      mix(bg, '#2c6b8a', 0.7))], 0.16));
    back.push(d.ellipse('Place distant planet limb', 0.5, 1.32, 0.62, 0.42,
      mix(bg, '#3d6b94', 0.6)));
    back.push(...fade([d.ellipse('Place planet limb light', 0.5, 1.3, 0.62, 0.42,
      'none', mix(bg, '#bfe3f5', 0.7), 0.006)], 0.7));
    midP.push(...fade([d.ellipse('Place small moon', 0.88, 0.16, 0.045, 0.045,
      mix(bg, '#e8e2d4', 0.75))], 0.9));
    front.push(...rockCluster(0.03, 1.08, 1.5, fore, 'Place foreground left'));
    front.push(...rockCluster(0.98, 1.09, 1.7, fore, 'Place foreground right'));
  } else if (kind === 'interior') {
    // A room: back wall with window light, wainscot line, floorboards
    // in perspective, skirting — objects sit IN a place, not on void.
    const wall = mix(bg, '#ffffff', dark ? 0.1 : 0.16);
    back.push(d.poly('Place room back wall', [[-0.05, -0.05], [1.05, -0.05], [1.05, 0.72], [-0.05, 0.72]], wall));
    back.push(...fade([d.rect('Place window light', 0.74, 0.1, 0.17, 0.34, 0.012,
      mix(bg, '#bfe0f2', 0.65))], 0.8));
    back.push(...fade([d.rect('Place window light frame', 0.74, 0.1, 0.17, 0.34, 0.012,
      'none', mix(bg, '#000000', 0.35), 0.006)], 0.6));
    back.push(...fade([d.line('Place window light mullion', [[0.825, 0.1], [0.825, 0.44]],
      mix(bg, '#000000', 0.35), 0.005)], 0.6));
    back.push(d.rect('Place wall picture frame', 0.07, 0.14, 0.17, 0.24, 0.01,
      mix(bg, '#6b4a35', 0.55)));
    back.push(d.rect('Place wall picture scene', 0.085, 0.16, 0.14, 0.2, 0.008,
      mix(bg, '#a8c8dc', 0.6)));
    back.push(d.poly('Place wall picture hills', [[0.085, 0.36], [0.13, 0.27], [0.17, 0.32],
      [0.2, 0.28], [0.225, 0.36]], mix(bg, '#5d8a5c', 0.55)));
    midP.push(d.poly('Place room floor', [[-0.05, 0.72], [1.05, 0.72], [1.05, 1.05], [-0.05, 1.05]], mid));
    for (let i = 0; i < 7; i++) {
      const x = 0.06 + i * 0.15;
      midP.push(...fade([d.line(`Place floorboard ${i}`,
        [[x, 0.72], [x - 0.06 + i * 0.02, 1.05]], tex, 0.004)], 0.45));
    }
    midP.push(...fade([d.line('Place skirting line', [[-0.05, 0.72], [1.05, 0.72]],
      mix(bg, '#000000', 0.4), 0.006)], 0.7));
    // Shelf with books + a potted plant: a lived-in room, layered.
    back.push(d.rect('Place shelf board', 0.06, 0.46, 0.2, 0.014, 0.004, mix(bg, '#6b4a35', 0.55)));
    ['#b5523c', '#2e6b8a', '#e0a93e', '#47894e', '#7d5ca8'].forEach((c, i) => {
      back.push(d.rect(`Place shelf book ${i}`, 0.075 + i * 0.032, 0.46 - 0.085 - (i % 2) * 0.018, 0.024, 0.085 + (i % 2) * 0.018, 0.003, mix(bg, c, 0.75)));
    });
    midP.push(...foliage(0.93, 0.88, 0.85, mix(mid, '#2e7d4f', 0.6), mix(mid, '#58a65c', 0.6), 'Place room plant'));
    midP.push(d.poly('Place plant pot', [[0.885, 0.88], [0.975, 0.88], [0.955, 0.97], [0.905, 0.97]], mix(bg, '#b5523c', 0.65)));
    midP.push(d.ellipse('Place rug', 0.5, 0.93, 0.34, 0.045, mix(bg, style?.palette.accent ?? '#b8432f', 0.4)));
    midP.push(d.ellipse('Place rug inner', 0.5, 0.93, 0.24, 0.03, mix(bg, '#ffffff', 0.35)));
    // Desk/table surface the objects actually sit on.
    midP.push(d.poly('Place desk surface', [[-0.05, 0.86], [1.05, 0.86], [1.05, 0.9], [-0.05, 0.9]],
      mix(bg, '#8a6a4a', 0.5)));
    midP.push(d.poly('Place desk front', [[-0.05, 0.9], [1.05, 0.9], [1.05, 1.05], [-0.05, 1.05]],
      mix(bg, '#5d4630', 0.5)));
    front.push(d.poly('Place foreground floor shade',
      [[-0.05, 0.94], [0.3, 0.9], [0.7, 0.93], [1.05, 0.9], [1.05, 1.05], [-0.05, 1.05]], fore));
  } else if (kind === 'city') {
    // Skyline far, street mid, kerb foreground.
    let x = -0.04;
    for (let i = 0; x < 1.04; i++) {
      const w = 0.07 + rnd(seed, i) * 0.07;
      const h = 0.34 + rnd(seed, i + 20) * 0.34;
      back.push(d.rect(`Place skyline block ${i}`, x, 0.78 - h, w, h, 0.004, far));
      for (let wy = 0; wy < 4; wy++) for (let wx = 0; wx < 2; wx++) {
        if (rnd(seed, i * 9 + wy * 2 + wx) > 0.45) {
          back.push(...fade([d.rect(`Place skyline window ${i}-${wy}-${wx}`,
            x + 0.012 + wx * w * 0.42, 0.78 - h + 0.03 + wy * h * 0.22,
            w * 0.24, h * 0.12, 0.002, mix(bg, '#ffd98a', 0.7))], 0.75));
        }
      }
      x += w + 0.012;
    }
    midP.push(d.poly('Place street', [[-0.05, 0.78], [1.05, 0.78], [1.05, 1.05], [-0.05, 1.05]], mid));
    groundTexture(0.82, 8, 'Place street');
    // Nearer street trees + lamps frame the street in depth.
    midP.push(...d.roundTree('Place street tree left', 0.07, 0.94, 0.34, mix(mid, '#2e7d4f', 0.55), mix(mid, '#58a65c', 0.55)));
    midP.push(...d.roundTree('Place street tree right', 0.94, 0.95, 0.38, mix(mid, '#2e7d4f', 0.55), mix(mid, '#6da87d', 0.55)));
    for (const lx of [0.2, 0.8]) {
      midP.push(d.line(`Place lamp post ${lx}`, [[lx, 0.95], [lx, 0.62]], mix(bg, '#000000', 0.55), 0.007));
      midP.push(d.ellipse(`Place lamp globe ${lx}`, lx, 0.6, 0.022, 0.022, mix(bg, '#ffd98a', 0.85)));
    }
    front.push(d.poly('Place foreground kerb',
      [[-0.05, 0.95], [1.05, 0.92], [1.05, 1.05], [-0.05, 1.05]], fore));
  } else {
    // Land places: mountain / field / forest / desert / generic.
    const sunX = 0.14 + rnd(seed, 77) * 0.72;
    if (rnd(seed, 78) > 0.25) {
      back.push(...fade([d.ellipse('Place sun glow disc', sunX, 0.17, 0.11, 0.11,
        mix(bg, style?.palette.accent ?? '#ffe9a8', 0.55))], 0.35));
      back.push(d.ellipse('Place sun disc', sunX, 0.17, 0.052, 0.052,
        mix(bg, '#ffd98a', 0.85)));
    }
    const cloudCount = Math.round(density * 3);
    for (let i = 0; i < cloudCount; i++) {
      back.push(...fade([d.cloud(`Place far cloud ${i}`,
        0.14 + rnd(seed, 80 + i) * 0.72, 0.08 + rnd(seed, 90 + i) * 0.14,
        0.5 + rnd(seed, 95 + i) * 0.45, farLight)], 0.6 + rnd(seed, i) * 0.3));
    }
    back.push(...d.birds('Place distant birds', 0.3 + rnd(seed, 66) * 0.4, 0.16, 0.9, mix(far, '#000000', 0.35)));
    if (kind === 'mountain') {
      const peaks: [number, number][] = [[-0.05, 0.78], [0.1, 0.44], [0.2, 0.6], [0.34, 0.34],
        [0.47, 0.58], [0.62, 0.4], [0.76, 0.62], [0.9, 0.46], [1.05, 0.7], [1.05, 1.05], [-0.05, 1.05]];
      back.push(d.poly('Place far mountain range', peaks, far));
      for (const [px, py] of [[0.1, 0.44], [0.34, 0.34], [0.62, 0.4], [0.9, 0.46]] as const) {
        back.push(d.poly(`Place far snow cap ${px}`,
          [[px - 0.035, py + 0.07], [px, py], [px + 0.035, py + 0.07],
           [px + 0.012, py + 0.05], [px, py + 0.08], [px - 0.014, py + 0.05]],
          mix(bg, '#ffffff', 0.85)));
      }
    } else if (kind === 'forest') {
      back.push(ridge('Place far treeline hill', 0.62, 0.035, far, seed));
      for (let i = 0; i < 9; i++) {
        const tx = 0.04 + i * 0.115 + rnd(seed, i) * 0.03;
        back.push(...d.pine(`Place far pine ${i}`, tx, 0.72, 0.2 + rnd(seed, i + 9) * 0.1, far, farLight));
      }
    } else if (kind === 'desert') {
      back.push(ridge('Place far dune ridge', 0.58, 0.05, far, seed));
      back.push(ridge('Place far dune ridge two', 0.7, 0.04, mix(far, mid, 0.5), seed + 5));
    } else {
      back.push(ridge('Place far hills', 0.64, 0.04, far, seed));
      if (kind === 'field') {
        for (let i = 0; i < 5; i++) {
          const tx = 0.06 + i * 0.22 + rnd(seed, i) * 0.04;
          back.push(...d.roundTree(`Place far tree ${i}`, tx, 0.74,
            0.16 + rnd(seed, i + 7) * 0.07, mix(far, '#3d7d4d', 0.5), mix(far, '#6da87d', 0.5)));
        }
      }
    }
    midP.push(ridge('Place midground ground', 0.82, 0.028, mid, seed + 3));
    // Midground tree clusters at both sides + a bush row on the
    // horizon: layered depth like the reference landscapes, hero
    // centre stays clear.
    if (kind !== 'desert') {
      const treeDark = mix(mid, '#24563a', 0.55), treeLight = mix(mid, '#4d9161', 0.55);
      midP.push(...d.pine('Place mid pine left', 0.06, 0.92, 0.42, treeDark, treeLight));
      midP.push(...d.roundTree('Place mid tree left', 0.16, 0.9, 0.3, treeDark, treeLight));
      midP.push(...d.pine('Place mid pine right', 0.95, 0.93, 0.46, treeDark, treeLight));
      midP.push(...d.roundTree('Place mid tree right', 0.85, 0.9, 0.32, treeDark, treeLight));
      midP.push(...bushRow(0.86, treeDark, treeLight, 'Place horizon'));
      for (let i = 0; i < Math.round(6 + density * 10); i++) {
        const x = 0.05 + rnd(seed + 31, i * 2) * 0.9;
        const y = 0.87 + rnd(seed + 31, i * 2 + 1) * 0.1;
        midP.push(d.ellipse(`Place meadow flower ${i}`, x, y, 0.008, 0.008,
          mix(bg, ['#e8834f', '#ef8fb0', '#f6c453', '#ffffff'][i % 4], 0.8)));
      }
    }
    groundTexture(0.85, Math.round(6 + density * 10), 'Place ground');
    if (kind === 'field' || kind === 'forest' || kind === 'generic') {
      // Furrow / path strokes converging: ground has direction.
      for (let i = 0; i < 5; i++) {
        const x0 = 0.14 + i * 0.18;
        midP.push(...fade([d.line(`Place ground furrow ${i}`,
          [[x0, 0.84], [x0 - 0.1 + i * 0.05, 1.02]], tex, 0.005)], 0.4));
      }
      midP.push(...d.grass('Place midground grass', 0.97, mix(mid, '#000000', 0.25), seed));
    }
    if (kind === 'desert') {
      midP.push(...rockCluster(0.1, 0.98, 1, mid, 'Place desert left'));
      midP.push(...rockCluster(0.92, 0.99, 1.2, mid, 'Place desert right'));
    }
    // Foreground framing: dark ground lip + corner plants/rocks.
    front.push(ridge('Place foreground ground lip', 0.96, 0.018, fore, seed + 8));
    if (kind === 'forest' || kind === 'field' || kind === 'generic' || kind === 'mountain') {
      front.push(...d.grass('Place foreground grass', 1.02, fore, seed + 4));
      front.push(...foliage(0.03, 1.04, 1.25, fore, mix(fore, '#4d9161', 0.45), 'Place foreground foliage left'));
      front.push(...foliage(0.98, 1.05, 1.4, fore, mix(fore, '#4d9161', 0.4), 'Place foreground foliage right'));
    } else {
      front.push(...rockCluster(0.03, 1.06, 1.5, fore, 'Place foreground left'));
      front.push(...rockCluster(0.98, 1.07, 1.7, fore, 'Place foreground right'));
    }
  }
  return { back, mid: midP, front };
}

/** Layered soft ground shadow anchoring the hero in the place. */
function groundShadow(d: D, frame: BBox, heroBox: BBox, bg: string): VectorPath[] {
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const cx = ((heroBox.x0 + heroBox.x1) / 2 - frame.x0) / fw;
  const cy = Math.min(0.97, (heroBox.y1 - frame.y0) / fh + 0.012);
  const rx = Math.max(0.1, ((heroBox.x1 - heroBox.x0) / fw) * 0.42);
  const color = mix(bg, '#000000', 0.55);
  return [1, 0.72, 0.46].map((s, i) => ({
    ...d.ellipse(`Hero ground shadow ${i + 1}`, cx, cy, rx * s, rx * s * 0.16, color),
    appearance: { opacity: 0.16 - i * 0.04 },
  }));
}

interface RelationArt { back: VectorPath[]; front: VectorPath[] }

/**
 * Physical staging only (owner 2026-12-23): the surface the hero sits
 * under, the ground it stands over, the container it is inside.
 * Order/scale/placement of the two objects states scale, compare,
 * becomes, causes and moves — no arrows, gauges, dividers, baselines
 * or scale bars are drawn; those read as diagram clutter, and a depth
 * number is stated by the caption + darkening place, not a ruler.
 */
function relationArt(
  d: D, rel: Relation, bg: string, accent: string,
  opts: { containerObject?: boolean; earthBelow?: boolean; hasSecondary?: boolean; medium?: boolean; surface?: boolean } = {},
): RelationArt {
  const back: VectorPath[] = [];
  const front: VectorPath[] = [];
  void accent; void opts.hasSecondary;
  if (rel.kind === 'depth' || rel.kind === 'under') {
    const y = 0.3;
    // Surface band only near the surface (audit 2026-12-23: a lit
    // waterline sat at the top of every deep scene). Deep scenes get
    // the darkening veil only.
    if ((rel.medium || opts.medium)
      && (opts.surface || (rel.depthMetres !== null && rel.depthMetres < 200))) {
      // Lit water above the surface line, deepening below it: the
      // hero is visibly UNDER a real surface, not under a rule.
      back.push({
        ...d.poly('Relation surface field', [[-0.05, -0.05], [1.05, -0.05], [1.05, y], [-0.05, y]],
          mix(bg, '#bfe3f5', 0.42)),
        gradient: {
          kind: 'linear' as const, angle: 90,
          stops: [
            { offset: 0, color: mix(bg, '#dff2fb', 0.62) },
            { offset: 1, color: mix(bg, '#7fc4de', 0.4) },
          ],
        },
      });
      const wave: [number, number][] = [];
      for (let i = 0; i <= 28; i++) {
        wave.push([-0.02 + (i / 28) * 1.04, y + Math.sin(i * 1.45) * 0.009]);
      }
      wave.push([1.02, y + 0.035], [-0.02, y + 0.035]);
      front.push(...fade([d.poly('Relation waterline surface band', wave,
        mix(bg, '#ffffff', 0.55))], 0.85));
      // Depth darkening: two translucent veils, deeper = darker.
      const p = rel.depthMetres !== null
        ? Math.min(1, Math.log10(rel.depthMetres + 1) / Math.log10(11000)) : 0.55;
      back.push(...fade([d.poly('Relation depth veil',
        [[-0.05, y], [1.05, y], [1.05, 1.05], [-0.05, 1.05]], '#04121e')], 0.08 + p * 0.3));
    } else if (opts.medium) {
      // Deep water: no surface in frame, only darkening with depth.
      const p = rel.depthMetres !== null
        ? Math.min(1, Math.log10(rel.depthMetres + 1) / Math.log10(11000)) : 0.55;
      back.push(...fade([d.poly('Relation depth veil',
        [[-0.05, -0.05], [1.05, -0.05], [1.05, 1.05], [-0.05, 1.05]], '#04121e')], 0.08 + p * 0.3));
    } else {
      back.push(d.poly('Relation earth field', [[-0.05, -0.05], [1.05, -0.05], [1.05, y], [-0.05, y]],
        mix(bg, '#ffffff', 0.2)));
      front.push(d.poly('Relation ground surface band',
        [[-0.05, y - 0.012], [1.05, y - 0.012], [1.05, y + 0.03], [-0.05, y + 0.03]],
        mix(bg, '#000000', 0.35)));
    }
  } else if (rel.kind === 'above' && !opts.earthBelow) {
    back.push(d.poly('Relation ground field',
      [[-0.05, 0.7], [0.3, 0.66], [0.65, 0.7], [1.05, 0.66], [1.05, 1.05], [-0.05, 1.05]],
      mix(bg, '#000000', 0.28)));
  } else if (rel.kind === 'contains' && !opts.containerObject) {
    back.push(d.rect('Relation container field', 0.17, 0.15, 0.66, 0.74, 0.04,
      mix(bg, '#ffffff', 0.12)));
    front.push(d.rect('Relation container outline', 0.17, 0.15, 0.66, 0.74, 0.04,
      'none', mix(bg, '#000000', 0.45), 0.008));
    front.push(...fade([d.rect('Relation container rim', 0.14, 0.1, 0.72, 0.05, 0.025,
      mix(bg, '#000000', 0.3))], 0.8));
  }
  return { back, front };
}

export function cleanComposition(
  comp: Composition, caption: string, landscape: boolean, sceneIndex = 0,
  backgroundMode?: 'clean' | 'place', directionText = '',
  proposition?: Proposition, styleIn?: SceneStyle, scriptText = '',
  model?: ModelSceneInput,
): Composition {
  const d = new D(landscape);
  const plan = model?.plan;
  // Plan colours drive the scene: background field + style palette
  // (sky/far/mid/ground/accent) come from Qwen's design for THIS
  // script, blended with the script style so place shading survives.
  const bg = plan?.backgroundColour ?? comp.background;
  const style: SceneStyle | undefined = styleIn && (plan || model?.palette?.length)
    ? { ...styleIn, palette: {
        ...styleIn.palette,
        sky: plan?.backgroundColour ?? model!.palette![0],
        far: plan?.layers.find(l => l.role === 'background')?.colour
          ?? model?.palette?.[1] ?? styleIn.palette.far,
        mid: plan?.layers.find(l => l.role === 'midground')?.colour
          ?? model?.palette?.[1] ?? styleIn.palette.mid,
        ground: plan?.layers.find(l => l.role === 'foreground')?.colour
          ?? styleIn.palette.ground,
        accent: plan?.heroColour ?? model?.palette?.[2] ?? styleIn.palette.accent,
      } }
    : styleIn;
  const frame: BBox = landscape
    ? { x0: 0, y0: 219, x1: 1000, y1: 781 }
    : { x0: 219, y0: 0, x1: 781, y1: 1000 };
  const layers = comp.layers.map(l => ({ ...l, paths: cleanPaths(l.paths) }))
    .filter(l => l.paths.length > 0);
  if (!layers.length) {
    return { ...comp, layers: [L('Place background', placeEnvironment(d, bg, inferPlaceKind(caption, bg), (style?.scriptSeed ?? sceneIndex) + sceneIndex * 13, null, style).back, 'fade', 0)] };
  }

  const byName = (rx: RegExp) => layers.find(l => rx.test(l.name));
  const focus = byName(/^World focus/i);
  const details = byName(/^Sentence details/i);
  const hero = byName(/^Hero /i);
  const subject = byName(/^Subject /i);
  const relationLayer = byName(/^Relation /i);
  const people = byName(/^Foreground and people/i);
  const intention = byName(/^Intention (warning|negation)/i);
  const panels = layers.filter(l => /^Panel /i.test(l.name));

  const twoPeople = /\b(children|family|parents|friends|villagers|people)\b/i.test(caption);
  const witnessPaths = people?.paths.filter(p =>
    twoPeople ? /^Witness/i.test(p.name) : /^Witness(?! two)/i.test(p.name)) ?? [];
  const personLayer: Layer | null = witnessPaths.length && people
    ? { ...people, name: 'Hero person', paths: witnessPaths } : null;
  let detailLayer: Layer | null = null;
  if (details) {
    const paths = details.paths.filter(p => !/tabletop|over-shoulder|ground shadow/i.test(p.name));
    if (paths.length) detailLayer = { ...details, paths: capPaths(paths, 36) };
  }
  // The other side of a general-engine relation (divider/arrow stripped;
  // the relation visual is redrawn generally below).
  const relationOther: Layer | null = relationLayer
    ? {
      ...relationLayer, name: 'Relation secondary',
      paths: relationLayer.paths.filter(p => !/divider|badge|arrow|inquiry/i.test(p.name)),
    }
    : null;

  // Hero: caption-named subject/focus wins in worlds; person subject
  // beats a generic object; named detail beats generic hero. Everything
  // else logical becomes secondary/support — never deleted.
  let heroLayer: Layer;
  const subjectNamed = subject && new RegExp(`\\b${subject.name.replace(/^Subject\\s+/i, '')}\\b`, 'i').test(caption);
  // A hero the caption names itself (satellite, Titanic) beats a
  // companion detail object (rocket window) — detail is support then.
  const heroNamed = hero && hero.name.replace(/^Hero\s+/i, '').split('-')
    .some(tok => tok.length > 3 && new RegExp(`\\b${tok}s?\\b`, 'i').test(caption));
  if (heroNamed && hero && !focus) heroLayer = hero;
  else if (personLayer && PERSON_SUBJECT.test(caption) && !focus) heroLayer = personLayer;
  else if (detailLayer && !focus) heroLayer = detailLayer;
  else if (subjectNamed && subject) heroLayer = subject;
  else if (focus) heroLayer = focus;
  else if (hero) heroLayer = hero;
  else if (subject) heroLayer = subject;
  else if (personLayer) heroLayer = personLayer;
  else if (panels.length) heroLayer = panels[panels.length - 1];
  else {
    const cand = layers.filter(l => !BG_LAYER.test(l.name));
    const pool = cand.length ? cand : layers;
    heroLayer = pool.reduce((a, b) => (area(bboxOf(b.paths)) > area(bboxOf(a.paths)) ? b : a));
  }

  const rel = relationFromProposition(caption, directionText, proposition);
  // Caption-named proposition objects (owner 2026-12-23): when a
  // relational caption names two catalogue objects, those exact two
  // are hero and secondary — phone/computer, caterpillar/butterfly,
  // rain/river-flood, box/coins, satellite/Earth, Mars/ocean floor.
  const namedObjects = rel ? captionObjects(caption) : [];
  let captionHeroKey: string | null = null;
  let captionSecondaryKey: string | null = null;
  if (rel && namedObjects.length >= 2 && !proposition?.secondary
    && ['scale', 'compare', 'becomes', 'causes', 'contains', 'above'].includes(rel.kind)) {
    const [first, second] = namedObjects;
    if (['becomes', 'causes', 'contains'].includes(rel.kind)) {
      captionHeroKey = second; captionSecondaryKey = first;
    } else {
      captionHeroKey = first; captionSecondaryKey = second;
    }
    heroLayer = { ...heroLayer, name: `Hero ${captionHeroKey}` };
  }
  const used = new Set<Layer>([heroLayer]);
  if (people) used.add(people); // witness extracted; rest is foreground
  const objectCandidates: (Layer | null | undefined)[] = [
    relationOther && relationOther.paths.length ? relationOther : null,
    focus, subject, detailLayer, personLayer, hero,
    ...panels.filter(p => p !== heroLayer),
  ];
  const objects: Layer[] = [];
  for (const c of objectCandidates) {
    if (c && c !== heroLayer && !objects.includes(c) && c.paths.length) objects.push(c);
  }
  for (const l of layers) {
    if (l !== heroLayer && !BG_LAYER.test(l.name) && !objects.includes(l)
      && l !== relationLayer && l !== details && !/^Intention/i.test(l.name)) {
      objects.push(l);
    }
  }
  const secondary: Layer | null = objects[0] ?? null;
  const kindOf = (l: Layer) => l.name.replace(/^(Hero|Subject|World focus|Sentence details|Relation)\s+/i, '').toLowerCase();
  const support: Layer[] = objects.slice(1)
    .filter(l => kindOf(l) !== kindOf(heroLayer) && (!secondary || kindOf(l) !== kindOf(secondary)))
    .slice(0, 2);
  objects.forEach(o => used.add(o));
  if (relationLayer) used.add(relationLayer);
  if (details) used.add(details);

  const backPaths: VectorPath[] = [];
  const midPaths: VectorPath[] = [];
  const frontPaths: VectorPath[] = [];
  for (const l of layers) {
    if (used.has(l) || l === heroLayer || /^Intention/i.test(l.name)) continue;
    if (l === people) {
      const rest = l.paths.filter(p => !witnessPaths.includes(p));
      frontPaths.push(...rest);
    } else if (FRONT_LAYER.test(l.name)) frontPaths.push(...l.paths);
    else if (BACK_LAYER.test(l.name)) backPaths.push(...l.paths);
    else if (BG_LAYER.test(l.name)) midPaths.push(...l.paths);
  }
  void backgroundMode;
  if (captionHeroKey && captionSecondaryKey) {
    // The caption objects are the scene; an engine place from another
    // domain (library behind a box, office behind a satellite, street
    // behind a caterpillar) is wrong context. Keep only a quiet back
    // plane from the objects' own domain, drop mid/front place clutter.
    const keys = [captionHeroKey, captionSecondaryKey];
    const domain = keys.some(k => ['smartphone', 'computer'].includes(k))
      ? /circuit|tech|background sky/i
      : keys.some(k => ['storm-rain', 'river-flood', 'caterpillar', 'butterfly', 'village-home'].includes(k))
        ? /field|garden|riverbank|meadow|sky|hills|treeline|hedge/i
        : keys.some(k => ['satellite', 'earth', 'mars', 'ocean-floor'].includes(k))
          ? /night|space|star|moon|world field|ocean|sea/i
          : /$^/;
    const kept = backPaths.filter(p => domain.test(p.name)
      && !/station|street|library|office|city|shop|rooftop|market/i.test(p.name)
      && !(keys.includes('storm-rain') && /sun|birds/i.test(p.name)));
    backPaths.splice(0, backPaths.length, ...kept);
    midPaths.splice(0, midPaths.length);
    frontPaths.splice(0, frontPaths.length);
  }

  const accent = style?.detail.accent ?? (luminance(bg) > 0.32 ? '#176b6b' : '#e8a13a');

  // Secondary only when the proposition/caption needs it: a director
  // secondary, a caption-named second object, the general engine's
  // relation other-side, or an engine object the caption names.
  // Otherwise no secondary and no duplicate of the hero (owner
  // 2026-12-23: submersible in every sea scene; chip twice).
  let heroPaths = captionHeroKey
    ? (cataloguePaths(d, landscape, captionHeroKey, 'Caption hero') ?? heroLayer.paths)
    : separate(heroLayer.paths, bg);
  if (rel && ['depth', 'under', 'compare'].includes(rel.kind) && !captionHeroKey) {
    // Companion creatures/vehicles baked into a focus hero are a
    // secondary too: keep only when the caption names them.
    const text = `${caption} ${directionText}`;
    heroPaths = heroPaths.filter(p =>
      !((/distant fish|fish beside|companion fish/i.test(p.name)) && !/\b(fish|snailfish|whale|shark|dolphin)\b/i.test(text))
      && !(/submersible/i.test(p.name) && !/\b(submersible|submarine)\b/i.test(text)));
  }
  const drawnSecondary = rel
    ? propositionSecondaryPaths(d, landscape, proposition, rel.kind) : null;
  const secondaryNeeded = Boolean(captionSecondaryKey || drawnSecondary
    || (secondary && (secondary === relationOther
      || objectNamed(secondary.name, caption, directionText))));
  let secondaryPaths: VectorPath[] | null = captionSecondaryKey
    ? (cataloguePaths(d, landscape, captionSecondaryKey, 'Caption secondary') ?? [])
    : drawnSecondary
      ? drawnSecondary
      : secondaryNeeded && secondary ? separate(secondary.paths, bg) : null;
  if (secondaryPaths && !secondaryPaths.length) secondaryPaths = null;
  // Support likewise: in a relational scene only caption-named support
  // stays; a caption-object scene needs no extra object at all.
  // Support only when caption/direction names it (audit 2026-12-23:
  // unnamed support layers put a city skyline behind a piggy bank).
  const supportKept = captionHeroKey ? []
    : support.filter(s => s === relationOther
        || objectNamed(s.name, caption, directionText)).slice(0, 1);
  const supportPaths: VectorPath[] = supportKept
    .flatMap(s => capPaths(enrich(separate(capPaths(s.paths, 26), bg), bg, 0.5, style), 32));
  const avoidWords = (model?.avoid ?? '').toLowerCase().split(/[^a-z]+/)
    .filter(w => w.length > 3 && !/^(with|from|that|this|scene|draw|avoid|never|objects?)$/.test(w));
  const supportAvoided = avoidWords.length
    ? supportPaths.filter(p => !avoidWords.some(w => p.name.toLowerCase().includes(w)))
    : supportPaths;
  const supportFinal = rel ? fade(supportAvoided, 0.75) : supportAvoided;
  const placeText = `${caption} ${directionText} ${heroLayer.name} `
    + `${captionHeroKey ?? ''} ${captionSecondaryKey ?? ''}`;
  let placeKind = inferPlaceKind(placeText, bg);
  // A depth/fragment caption inside a sea script is still underwater:
  // whole-script world beats a land guess from one caption (trees
  // were growing on the seabed at 30 meters).
  const scriptKind = scriptText ? inferPlaceKind(scriptText, bg) : 'generic';
  if ((scriptKind === 'deepwater' || scriptKind === 'space')
    && !/\b(village|field|forest|school|home|house|market|city|street)\b/i.test(caption)) {
    placeKind = scriptKind;
  }
  if (captionHeroKey && captionSecondaryKey) {
    const keys = [captionHeroKey, captionSecondaryKey];
    placeKind = keys.some(k => ['smartphone', 'computer', 'box', 'money-coins'].includes(k))
      ? 'interior'
      : keys.some(k => ['satellite', 'earth', 'mars'].includes(k)) ? 'space'
      : keys.includes('ocean-floor') ? 'deepwater'
      : keys.some(k => ['storm-rain', 'river-flood', 'village-home'].includes(k)) ? 'field'
      : 'field';
  }
  const art = rel ? relationArt(d, rel, bg, accent, {
    medium: placeKind === 'deepwater' || placeKind === 'water',
    surface: /\b(surface|waterline|dropped|falls? into|splash|above the water|into the (ocean|sea|water))\b/i.test(`${caption} ${directionText}`),
    containerObject: captionSecondaryKey === 'box',
    earthBelow: captionSecondaryKey === 'earth',
    hasSecondary: Boolean(secondaryPaths),
  }) : { back: [], front: [] };

  if (rel) {
    const boxes = {
      depth: { hero: { x0: 0.08, y0: 0.34, x1: 0.86, y1: 0.92 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
      under: { hero: { x0: 0.08, y0: 0.34, x1: 0.86, y1: 0.92 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
      above: { hero: { x0: 0.22, y0: 0.06, x1: 0.78, y1: 0.52 }, sec: { x0: 0.3, y0: 0.68, x1: 0.7, y1: 0.95 } },
      // Caption order left to right: subject/hero left, secondary right.
      scale: { hero: { x0: 0.1, y0: 0.16, x1: 0.46, y1: 0.88 }, sec: { x0: 0.54, y0: 0.16, x1: 0.9, y1: 0.88 } },
      compare: { hero: { x0: 0.08, y0: 0.14, x1: 0.46, y1: 0.88 }, sec: { x0: 0.54, y0: 0.14, x1: 0.92, y1: 0.88 } },
      becomes: { hero: { x0: 0.54, y0: 0.16, x1: 0.92, y1: 0.86 }, sec: { x0: 0.05, y0: 0.3, x1: 0.42, y1: 0.88 } },
      causes: { hero: { x0: 0.5, y0: 0.16, x1: 0.94, y1: 0.88 }, sec: { x0: 0.03, y0: 0.16, x1: 0.38, y1: 0.84 } },
      contains: { hero: { x0: 0.28, y0: 0.2, x1: 0.72, y1: 0.82 }, sec: { x0: 0.56, y0: 0.56, x1: 0.8, y1: 0.84 } },
      moves: { hero: { x0: 0.52, y0: 0.12, x1: 0.86, y1: 0.58 }, sec: { x0: 0.04, y0: 0.52, x1: 0.36, y1: 0.9 } },
    }[rel.kind];
    if (rel.kind === 'scale' || rel.kind === 'compare') {
      if (rel.heroSmaller) {
        boxes.hero = { x0: 0.16, y0: 0.52, x1: 0.4, y1: 0.88 };
        boxes.sec = { x0: 0.5, y0: 0.12, x1: 0.94, y1: 0.88 };
      } else if (rel.kind === 'compare') {
        boxes.sec = { x0: 0.52, y0: 0.18, x1: 0.96, y1: 0.92 };
      }
    }
    if (rel.kind === 'contains' && captionSecondaryKey === 'box') {
      // Coins spill from the open box: box large behind, contents over
      // its opening — not an outline over a city/library background.
      boxes.sec = { x0: 0.16, y0: 0.26, x1: 0.84, y1: 0.95 };
      boxes.hero = { x0: 0.31, y0: 0.06, x1: 0.71, y1: 0.64 };
    }
    if (rel.kind === 'above' && captionSecondaryKey === 'earth') {
      boxes.hero = { x0: 0.18, y0: 0.02, x1: 0.82, y1: 0.48 };
      boxes.sec = { x0: 0.29, y0: 0.54, x1: 0.71, y1: 0.98 };
    }
    if (rel.kind === 'depth' || rel.kind === 'under') {
      heroPaths = heroPaths.filter(p => !/waterline/i.test(p.name));
    }
    const secondaryInHero = Boolean(secondary && secondaryPaths && !drawnSecondary
      && !captionSecondaryKey
      && heroPaths.some(p => p.name.toLowerCase().includes(
        secondary.name.replace(/^(Subject|Hero)\s+/i, '').toLowerCase())));
    if (secondaryInHero) secondaryPaths = null;
    if (!secondaryPaths) {
      // No second object is needed: the relation visual itself is the
      // other side (waterline/gauge, horizon, container), and the hero
      // takes the frame. Never a synthesized person, never a hero copy.
      if (rel.kind !== 'above' && rel.kind !== 'contains') {
        boxes.hero = { ...boxes.hero, x0: rel.kind === 'depth' || rel.kind === 'under' ? 0.08 : 0.14, x1: rel.kind === 'depth' || rel.kind === 'under' ? 0.86 : 0.86 };
      }
    }
    if ((rel.kind === 'depth' || rel.kind === 'under') && !rel.medium) {
      boxes.hero = { ...boxes.hero, y0: 0.08 };
    }
    heroPaths = placeInBox(heroPaths, frame, boxes.hero,
      rel.kind === 'depth' || rel.kind === 'under' ? 1.12 : 1.0);
    if (rel.kind === 'moves' && /\b(mountain|peak|hill|summit)\b/i.test(caption)) {
      const hb2 = bboxOf(heroPaths);
      const fh2 = frame.y1 - frame.y0;
      if (hb2 && (hb2.y1 - frame.y0) / fh2 < 0.86) {
        heroPaths = transform(heroPaths, 1, 0,
          (0.92 - (hb2.y1 - frame.y0) / fh2) * fh2, (hb2.x0 + hb2.x1) / 2, hb2.y1);
      }
    }
    if ((rel.kind === 'depth' || rel.kind === 'under') && secondaryPaths) {
      // A named secondary travels down with the stated depth.
      const p = rel.depthMetres !== null
        ? Math.min(0.96, Math.max(0.06, Math.log10(rel.depthMetres + 1) / Math.log10(11000)))
        : 0.55;
      const cy = 0.3 + p * 0.5;
      boxes.sec = { x0: 0.62, y0: Math.max(0.32, cy - 0.13), x1: 0.87, y1: Math.min(0.88, cy + 0.13) };
    }
    if (secondaryPaths) secondaryPaths = placeInBox(secondaryPaths, frame, boxes.sec);
  } else {
    // Hero dominance + grounding: scale the hero to a readable
    // fraction of frame height and set its base on the place ground
    // (0.94) — never floating small in the sky, never oversized.
    const hb = bboxOf(heroPaths);
    const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
    if (hb && !/space|deepwater/.test(placeKind)) {
      const planHero = plan?.layers.find(l => l.role === 'hero');
      const targetH = fh * (planHero?.size === 'large' ? 0.72
        : planHero?.size === 'small' ? 0.44 : 0.6);
      const curH = Math.max(1, hb.y1 - hb.y0);
      const curW = Math.max(1, hb.x1 - hb.x0);
      let scale = Math.min(targetH / curH, (fw * 0.74) / curW);
      // Narrow heroes (a standing person) must still read: enforce a
      // minimum width unless that would overflow the frame height.
      if (curW * scale < fw * 0.2) {
        scale = Math.min((fw * 0.2) / curW, (fh * 0.8) / curH);
      }
      scale = Math.min(2.2, Math.max(0.82, scale));
      const cx = (hb.x0 + hb.x1) / 2;
      const groundY = frame.y0 + fh * 0.94;
      const dy = groundY - (hb.y1 + (hb.y1 - hb.y1) * scale) - (hb.y1 - hb.y1);
      // transform scales about (cx, hb.y1): base stays, then shift to ground
      const planDx = planHero?.position === 'left' ? -fw * 0.16
        : planHero?.position === 'right' ? fw * 0.16 : 0;
      heroPaths = transform(heroPaths, scale, planDx, groundY - hb.y1, cx, hb.y1);
      void dy;
    }
  }

  if (plan) {
    heroPaths = recolourToPlan(heroPaths, plan.heroColour);
    const secColour = plan.layers.find(l => l.role === 'secondary')?.colour;
    if (secondaryPaths && secColour) secondaryPaths = recolourToPlan(secondaryPaths, secColour);
  }
  heroPaths = enrich(heroPaths, bg, 1, style);
  if (secondaryPaths) secondaryPaths = enrich(secondaryPaths, bg, 0.65, style);
  const heroBox = bboxOf(heroPaths);

  // Layered place for THIS sentence's world (owner 2026-12-23): far
  // silhouette plane, textured midground, foreground framing — the
  // engine's own place paths join it, quieted less than before so
  // the place actually reads instead of washing into the field.
  const place = placeEnvironment(d, bg, placeKind,
    (style?.scriptSeed ?? caption.length) + sceneIndex * 13,
    rel?.depthMetres ?? null, style);

  // Retained engine place paths are NOT kept (audit 2026-12-23,
  // render-watch): the general/world engines' background/midground
  // templates put a train behind the Titanic, a bank behind a piggy
  // bank, a factory in a village sunset and a palm in the deep sea.
  // placeEnvironment above is the one place, built for this
  // sentence's world; hero/secondary/support carry the objects.
  void backPaths; void midPaths;
  const out: Layer[] = [
    L('Place background', capPaths([
      ...place.back,
      ...art.back,
    ], 130), 'fade', 0),
    L('Midground context', capPaths([
      ...place.mid,
      ...(secondaryPaths ?? []),
      ...supportFinal,
      ...(heroBox && placeKind !== 'deepwater' && placeKind !== 'space' ? groundShadow(d, frame, heroBox, bg) : []),
    ], 120), 'slide-up', 0.1),
    {
      name: heroLayer.name, paths: capPaths(heroPaths, 100),
      animation: heroLayer.animation === 'bounce-in' ? 'zoom-in' : heroLayer.animation,
      delay: Math.min(Math.max(heroLayer.delay, 0.16), 0.3),
      // Character/object life (owner 2026-12-23: no character animation):
      // living/moving subjects breathe/drift individually (phase+speed are
      // per-layer downstream); still objects stay still. Never generic
      // bounce/pulse on everything.
      ...(heroLayer.loop === 'heartbeat' ? { loop: heroLayer.loop }
        : /\b(person|people|man|woman|girl|boy|child|farmer|worker|diver|character|carrier|vendor|teacher|mother|father|fish|whale|shark|dolphin|bird|goat|cow|horse|dog|cat|butterfly|jellyfish|snailfish|boat|ship|submersible|submarine|tree|plant)\b/i
            .test(`${heroLayer.name} ${caption}`) ? { loop: 'float' as const } : {}),
    },
  ];
  void frontPaths;
  const fg = capPaths([...place.front], 60);
  if (fg.length) out.push(L('Foreground depth', fg, 'slide-up', 0.26));
  const relationPaths = [...art.front];
  if (intention) {
    relationPaths.push(...intention.paths.filter(p => /slash/i.test(p.name)));
  }
  if (relationPaths.length) {
    out.push(L(relationLayer?.name
      ?? `Relation ${rel?.kind ?? intention?.name.replace(/^Intention\s+/i, '') ?? 'visual'}`,
      relationPaths, 'pop', 0.34));
  }
  // Plan movement + MotionForge decision: each planned layer moves
  // the way Qwen designed it (still = no loop, even for living
  // subjects the model chose to hold). Motion how/speed sets the
  // hero entrance.
  if (plan || model?.motion) {
    const loopFor = (m?: string) => m === 'sway' ? 'sway' as const
      : m === 'bob' ? 'bob' as const
      : m === 'pulse' ? 'pulse' as const
      : m === 'spin' ? 'spin-slow' as const
      : m === 'shimmer' ? 'shimmer' as const
      : m === 'drift' ? 'float' as const : undefined;
    for (const layer of out) {
      const role = /place background/i.test(layer.name) ? 'background'
        : /midground/i.test(layer.name) ? 'midground'
        : /foreground/i.test(layer.name) ? 'foreground'
        : /relation/i.test(layer.name) ? 'secondary' : 'hero';
      const planned = plan?.layers.find(l => l.role === role);
      if (planned) {
        const loop = loopFor(planned.movement);
        if (loop) layer.loop = loop; else delete layer.loop;
      }
      if (role === 'hero' && model?.motion) {
        layer.animation = model.motion.how === 'rise' ? 'slide-up'
          : model.motion.how === 'sink' ? 'slide-down'
          : model.motion.how === 'push-in' ? 'zoom-in'
          : model.motion.how === 'fade' ? 'fade'
          : model.motion.how === 'still' ? 'none' : layer.animation;
        layer.delay = model.motion.speed === 'fast' ? 0.08
          : model.motion.speed === 'slow' ? 0.4 : layer.delay;
      }
    }
  }
  return { background: bg, texts: comp.texts, layers: out.filter(l => l.paths.length > 0) };
}

/** Muted test QC (owner core logic): with sound off, the frame must
 *  state the sentence — a readable hero, a rich layered place (not an
 *  empty field), multiple logical objects, and, when the caption
 *  states a relation, the secondary/context object plus the relation
 *  visual that makes the proposition visible. */
export function mutedTestQc(caption: string, comp: Composition): { pass: boolean; issues: string[] } {
  const issues: string[] = [];
  const names = comp.layers.flatMap(l => l.paths.map(p => p.name)).join(' ');
  if (/darkness|vignette|light ray|pattern|composed setting|abstract/i.test(names)) {
    issues.push('pattern/generic shape present');
  }
  // Diagram clutter is a failure, not an explanation (owner 2026-12-23).
  if (/\b(gauge|ruler|scale bar|split divider|common baseline|motion path|height line)\b/i.test(names)
    || /(?<!growth |fall |send )\barrow\b/i.test(names)) {
    issues.push('stray diagram mark (arrow/gauge/line) present');
  }
  const placePaths = comp.layers
    .filter(l => /place background|midground|foreground/i.test(l.name))
    .reduce((n, l) => n + l.paths.length, 0);
  if (placePaths < 14) issues.push(`place too sparse (${placePaths} place paths)`);
  const layerNames = comp.layers.map(l => l.name);
  if (!layerNames.some(n => /place background/i.test(n))) issues.push('no place background layer');
  if (!layerNames.some(n => /midground/i.test(n))) issues.push('no midground depth layer');
  const hero = comp.layers.find(l => !/place background|midground|foreground|relation/i.test(l.name));
  if (!hero || !hero.paths.length) issues.push('no visible hero layer (black/empty scene)');
  else {
    const b = bboxOf(hero.paths);
    if (!b || b.x1 - b.x0 < 120 || b.y1 - b.y0 < 80) issues.push('hero too small to identify muted');
  }
  const mid = comp.layers.find(l => /midground/i.test(l.name));
  const objectPaths = (mid?.paths ?? []).filter(p =>
    !/ground plane|depth plane|ground shadow/i.test(p.name));
  const rel = analyzeRelation(caption);
  // A secondary is required only when the caption/proposition names a
  // second object; a depth/above/contains relation visual is itself
  // the other side (owner 2026-12-23: no unnamed submersible).
  const named = captionObjects(caption);
  if (rel && named.length >= 2
    && ['scale', 'compare', 'becomes', 'causes', 'contains', 'above'].includes(rel.kind)) {
    if (!/Caption hero/.test(names) || !/Caption secondary/.test(names)) {
      issues.push('caption names two objects but both are not drawn');
    }
  } else if (!rel && objectPaths.length < 2
    && !/foreground/i.test(layerNames.join(' '))) {
    issues.push('single object on empty field: no secondary/support object');
  }
  if (/submersible/i.test(names) && !/\b(submersible|submarine)\b/i.test(caption)) {
    issues.push('unnamed submersible secondary present');
  }
  // Physical relations need their physical other side (surface above,
  // ground below, container around). Order/scale relations are stated
  // by the two objects themselves — no diagram mark is required.
  if (rel && (rel.kind === 'depth' || rel.kind === 'under')) {
    if (!/relation (waterline|surface field|ground surface|earth field)/i.test(names)) {
      issues.push(`relation "${rel.kind}" stated but no surface/ground staging`);
    }
  }
  if (rel && rel.kind === 'contains'
    && !/relation container|Caption secondary Box/i.test(names)) {
    issues.push('contains stated but no container drawn');
  }
  return { pass: issues.length === 0, issues };
}
