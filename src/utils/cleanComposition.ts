import { D, L, type Composition, type Layer } from './sentenceDraw';
import type { VectorPath } from './vectorForge';
import { HEROES, matchGeneral } from './sentenceGeneral';

/**
 * Rich layered composition (owner verdicts 2026-12-23, three rounds):
 *
 * 1. A single centred icon fails the muted test: the sentence is a
 *    PROPOSITION (Everest still UNDER water, Titanic AT 3,800 m, maps
 *    of Mars BETTER THAN our ocean), and stripping the scene to one
 *    hero deletes the second object and the relation itself.
 * 2. Flat single-shape objects read as child hand-drawing: heroes need
 *    professional density — layered gradient shading, detail contours,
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
const NOISE = /composed setting (landmark|opening|disc)|abstract|generic shape|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|column silhouette|neon window|leaf drift|ambient|foreground (branch|twig|leaf)|window (frame|sill)|doorway|reveal curtain|milky way|landmark rock|caustic|bubble column|speck|sparkle|grain|marine snow|bubble|particle|frost|plankton|starfield|shimmer|bunting|road dash|produce heap|awning stripe|floor lamp|picture (sun|hill)|cushion|rug|plant pot|side table|book on table|seabed rock|coral silhouette|vent glow|passing asteroid|dry grass|desert rock|cave drip|snow speck|glow speck|inquiry dot|reveal ray|metaphor ring|glow halo|pressure ring|warning pulse|conclusion (sun|step|light)|ground shadow|tabletop|over-shoulder/i;
const KEEP_SMALL = /eye|porthole|window$|lure|beak|knob/i;

function cleanPaths(paths: VectorPath[]): VectorPath[] {
  return paths.filter(p => {
    if (NOISE.test(p.name)) return false;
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
  const ranked = paths.map((p, i) => ({ i, a: pathArea(p) }))
    .sort((a, b) => b.a - a.a).slice(0, cap).map(r => r.i).sort((a, b) => a - b);
  return ranked.map(i => paths[i]);
}

/** Value separation: hero fills too close to the background are pushed
 *  away in value (hue preserved) so silhouette never blends in. */
function separate(paths: VectorPath[], bg: string): VectorPath[] {
  const bgL = luminance(bg);
  const toward = bgL > 0.32 ? '#000000' : '#ffffff';
  return paths.map(p => {
    const fix = (c: string) => {
      if (!parse(c)) return c;
      return Math.abs(luminance(c) - bgL) < 0.3 ? mix(c, toward, 0.68) : c;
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

function transform(paths: VectorPath[], scale: number, dx: number, dy: number, cx: number, cy: number): VectorPath[] {
  const tx = (x: number) => Math.round((cx + (x - cx) * scale + dx) * 10) / 10;
  const ty = (y: number) => Math.round((cy + (y - cy) * scale + dy) * 10) / 10;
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
): VectorPath[] {
  const b = bboxOf(paths);
  if (!b || b.x1 <= b.x0 || b.y1 <= b.y0) return paths;
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const tw = (box.x1 - box.x0) * fw, th = (box.y1 - box.y0) * fh;
  const scale = Math.min(tw / (b.x1 - b.x0), th / (b.y1 - b.y0));
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const tx = frame.x0 + ((box.x0 + box.x1) / 2) * fw - cx;
  const ty = frame.y0 + ((box.y0 + box.y1) / 2) * fh - cy;
  return transform(paths, scale, tx, ty, cx, cy);
}

const fade = (paths: VectorPath[], opacity: number): VectorPath[] =>
  paths.map(p => ({ ...p, appearance: { ...p.appearance, opacity } }));

/**
 * Professional density for a logical object: layered gradient shading
 * (light -> base -> shade, same hue), a consistent darkened outline
 * line, inner detail contours on the large parts, and a soft cast
 * shadow on the largest part. Level 1 = hero, 0.6 = secondary/support.
 */
function enrich(paths: VectorPath[], bg: string, level = 1): VectorPath[] {
  const ranked = paths.map((p, i) => ({ i, a: pathArea(p) }))
    .filter(r => r.a > 6000 && paths[r.i].closed && parse(paths[r.i].fill))
    .sort((a, b) => b.a - a.a);
  const contourOf = new Map<number, number>(); // path index -> contour count
  // Flat bands (flood water, seabed) get no inner contour: it reads as
  // a pool rim / aquarium outline, not as detail.
  ranked.filter(r => !/water|seabed/i.test(paths[r.i].name))
    .slice(0, 7).forEach((r, k) => contourOf.set(r.i, k < 3 ? 2 : 1));
  const shadowIdx = ranked[0]?.i;
  const out: VectorPath[] = [];
  paths.forEach((p, i) => {
    const a = pathArea(p);
    let q = p;
    if (p.closed && parse(p.fill) && a > 900 && !/sky|background|field|plane/i.test(p.name)) {
      const light = mix(p.fill, '#ffffff', 0.3 * level);
      const shade = mix(p.fill, '#000000', 0.24 * level);
      q = {
        ...q,
        gradient: {
          kind: 'linear' as const, angle: 135,
          stops: [
            { offset: 0, color: light }, { offset: 0.55, color: p.fill },
            { offset: 1, color: shade },
          ],
        },
        stroke: mix(p.fill, '#10151d', 0.52),
        width: Math.max(p.width, a > 6000 ? 3.4 : 2.2),
      };
    } else if (p.closed && parse(p.fill) && a > 240) {
      q = { ...q, stroke: mix(p.fill, '#10151d', 0.45), width: Math.max(p.width, 1.8) };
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
    const contours = contourOf.get(i) ?? 0;
    const b = bboxOf([p]);
    if (contours && b) {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      for (let k = 0; k < contours; k++) {
        const s = k === 0 ? 0.84 : 0.66;
        const inner = transform([{ ...p, gradient: undefined, shadow: undefined }],
          s, -(b.x1 - b.x0) * 0.02, -(b.y1 - b.y0) * 0.02, cx, cy)[0];
        out.push({
          ...inner,
          name: `${p.name} detail contour ${k + 1}`,
          fill: 'none',
          stroke: mix(p.fill, luminance(p.fill) > 0.4 ? '#000000' : '#ffffff', 0.55),
          width: 2,
          appearance: { opacity: k === 0 ? 0.22 : 0.14 },
        });
      }
    }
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
  'farm-crop': /\b(farm\w*|crop|field|paddy|rice|harvest)\b/i,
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

/** Quiet place field + far/mid depth planes. The place illustration
 *  from the engine layers sits on this; it is never an empty flat
 *  single colour. */
function placeField(d: D, bg: string, seed = 0): VectorPath[] {
  const dark = luminance(bg) > 0.32;
  const far = mix(bg, dark ? '#000000' : '#ffffff', 0.1);
  const mid = mix(bg, dark ? '#000000' : '#ffffff', 0.18);
  const shift = (seed % 5) * 0.03;
  return [
    d.poly('Clean background field', [[-0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3]], bg),
    d.blob('Far depth plane', [
      [-0.05, 0.72 + shift], [0.18, 0.6 + shift], [0.42, 0.66], [0.66, 0.58 - shift],
      [0.88, 0.66], [1.05, 0.62], [1.05, 1.05], [-0.05, 1.05],
    ], far),
    d.blob('Midground ground plane', [
      [-0.05, 0.86], [0.25, 0.8 + shift], [0.55, 0.84], [0.82, 0.79], [1.05, 0.85],
      [1.05, 1.05], [-0.05, 1.05],
    ], mid),
  ];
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
    appearance: { opacity: 0.24 - i * 0.06 },
  }));
}

interface RelationArt { back: VectorPath[]; front: VectorPath[] }

/** The relation itself, drawn generally: waterline/ground line + depth
 *  gauge, split + scale bars, arrow path, container, motion path. */
/** Subtle depth gauge (owner 2026-12-23): a thin faded rail at the
 *  frame edge with short ticks and a small marker — it states the
 *  depth without dominating the hero. No line across the scene. */
function depthGauge(d: D, rel: Relation, bg: string, accent: string): VectorPath[] {
  const gx = 0.958, top = 0.16, height = 0.62;
  const rail = fade([d.rect('Relation depth gauge rail', gx - 0.004, top, 0.008, height, 0.004,
    mix(bg, '#ffffff', 0.3), accent, 0.002)], 0.55);
  const ticks: VectorPath[] = [];
  for (let i = 0; i <= 6; i++) {
    const ty = top + (i * height) / 6;
    ticks.push(d.line(`Relation depth gauge tick ${i}`,
      [[gx - 0.018, ty], [gx - 0.006, ty]], accent, 0.003));
  }
  const p = rel.depthMetres !== null
    ? Math.min(0.96, Math.max(0.06, Math.log10(rel.depthMetres + 1) / Math.log10(11000)))
    : 0.55;
  const my = top + p * height;
  const marker = d.poly('Relation depth gauge marker',
    [[gx - 0.032, my - 0.016], [gx - 0.008, my], [gx - 0.032, my + 0.016]], accent);
  return [...rail, ...fade(ticks, 0.5), ...fade([marker], 0.85)];
}

function relationArt(
  d: D, rel: Relation, bg: string, accent: string,
  opts: { containerObject?: boolean; earthBelow?: boolean; hasSecondary?: boolean } = {},
): RelationArt {
  const back: VectorPath[] = [];
  const front: VectorPath[] = [];
  const lineColor = accent;
  if (rel.kind === 'depth' || rel.kind === 'under') {
    const y = 0.3;
    back.push(d.poly('Relation surface field', [[-0.05, -0.05], [1.05, -0.05], [1.05, y], [-0.05, y]],
      mix(bg, '#ffffff', 0.16)));
    [0.1, 0.2, 0.32].forEach((amt, i) => {
      const y0 = y + i * 0.24;
      back.push(d.poly(`Relation depth field ${i + 1}`,
        [[-0.05, y0], [1.05, y0], [1.05, Math.min(1.05, y0 + 0.26)], [-0.05, Math.min(1.05, y0 + 0.26)]],
        mix(bg, '#000000', amt)));
    });
    const pts: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      pts.push([i / 24, y + (rel.medium ? Math.sin(i * 1.7) * 0.008 : 0)]);
    }
    front.push(d.line(rel.medium ? 'Relation waterline' : 'Relation ground line', pts, lineColor, 0.007));
    front.push(...depthGauge(d, rel, bg, accent));
  } else if (rel.kind === 'above') {
    if (!opts.earthBelow) {
      back.push(d.poly('Relation ground field', [[-0.05, 0.66], [1.05, 0.66], [1.05, 1.05], [-0.05, 1.05]],
        mix(bg, '#000000', 0.16)));
      front.push(d.line('Relation horizon line', [[0, 0.66], [1, 0.66]], lineColor, 0.006));
    } else {
      // Earth itself is the lower side; only a quiet horizon cue behind it.
      front.push(...fade([d.line('Relation horizon line', [[0.04, 0.68], [0.96, 0.68]], lineColor, 0.004)], 0.45));
    }
    front.push(...fade([
      d.line('Relation height line', [[0.93, 0.68], [0.93, 0.2]], accent, 0.0035),
      d.poly('Relation height arrow', [[0.915, 0.22], [0.93, 0.17], [0.945, 0.22]], accent),
    ], 0.6));
  } else if (rel.kind === 'scale' || rel.kind === 'compare') {
    front.push(...fade([d.rect('Relation split divider', 0.496, 0.1, 0.008, 0.76, 0.004,
      mix(bg, '#ffffff', 0.35))], 0.6));
    front.push(...fade([d.line('Relation common baseline', [[0.04, 0.9], [0.96, 0.9]], lineColor, 0.005)], 0.7));
    if (opts.hasSecondary !== false) {
      // Hero is the left side (caption order), secondary the right.
      const smallH = 0.2, bigH = 0.42;
      const heroH = rel.heroSmaller ? smallH : bigH;
      const secH = rel.heroSmaller ? bigH : smallH;
      front.push(...fade([
        d.rect('Relation scale bar hero', 0.045, 0.9 - heroH, 0.016, heroH, 0.006, accent),
        d.rect('Relation scale bar secondary', 0.94, 0.9 - secH, 0.016, secH, 0.006, accent),
      ], 0.55));
    }
  } else if (rel.kind === 'becomes' || rel.kind === 'causes') {
    if (opts.hasSecondary !== false) {
      const pts: [number, number][] = [[0.42, 0.52], [0.47, 0.47], [0.52, 0.47], [0.55, 0.5]];
      front.push(...fade([
        d.line(rel.kind === 'becomes' ? 'Relation becomes arrow' : 'Relation causes arrow',
          pts, accent, 0.009),
        d.poly('Relation arrow head', [[0.545, 0.45], [0.6, 0.5], [0.545, 0.55]], accent),
      ], 0.85));
    }
    front.push(...fade([d.line('Relation common baseline', [[0.04, 0.9], [0.96, 0.9]], lineColor, 0.004)], 0.6));
  } else if (rel.kind === 'contains') {
    if (!opts.containerObject) {
      // No real container object named: the outline is the container.
      back.push(d.rect('Relation container field', 0.17, 0.15, 0.66, 0.74, 0.04,
        mix(bg, '#ffffff', 0.12)));
      front.push(d.rect('Relation container outline', 0.17, 0.15, 0.66, 0.74, 0.04,
        'none', accent, 0.008));
      front.push(...fade([d.rect('Relation container rim', 0.14, 0.1, 0.72, 0.05, 0.025, accent)], 0.8));
    }
    // With a drawn box/crate the box itself is the container — an
    // outline over it (and over the background) is a duplicate.
  } else if (rel.kind === 'moves') {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push([0.2 + t * 0.52, 0.72 - t * 0.34 - Math.sin(t * Math.PI) * 0.08]);
    }
    front.push(...fade([{
      ...d.line('Relation motion path', pts, accent, 0.007),
      strokeStyle: { dash: [18, 12], cap: 'round' as const },
    }], 0.8));
    front.push(...fade([
      d.poly('Relation motion arrow head', [[0.705, 0.325], [0.76, 0.37], [0.69, 0.41]], accent),
      d.ellipse('Relation motion start marker', 0.2, 0.72, 0.016, 0.016, accent),
    ], 0.85));
    if (rel.depthMetres !== null && rel.depthMetres >= 100) {
      front.push(...depthGauge(d, rel, bg, accent));
    }
  }
  return { back, front };
}

export function cleanComposition(
  comp: Composition, caption: string, landscape: boolean, sceneIndex = 0,
  backgroundMode?: 'clean' | 'place', directionText = '',
  proposition?: Proposition,
): Composition {
  const d = new D(landscape);
  const bg = comp.background;
  const frame: BBox = landscape
    ? { x0: 0, y0: 219, x1: 1000, y1: 781 }
    : { x0: 219, y0: 0, x1: 781, y1: 1000 };
  const layers = comp.layers.map(l => ({ ...l, paths: cleanPaths(l.paths) }))
    .filter(l => l.paths.length > 0);
  if (!layers.length) {
    return { ...comp, layers: [L('Place background', placeField(d, bg), 'fade', 0)] };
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

  const accent = luminance(bg) > 0.32 ? '#176b6b' : '#e8a13a';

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
      !(/\bfish\b/i.test(p.name) && !/\b(fish|snailfish|whale|shark|dolphin)\b/i.test(text))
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
  const supportKept = captionHeroKey ? []
    : rel ? support.filter(s => s === relationOther
        || objectNamed(s.name, caption, directionText)).slice(0, 1)
      : support;
  const supportPaths: VectorPath[] = supportKept
    .flatMap(s => capPaths(enrich(separate(capPaths(s.paths, 26), bg), bg, 0.5), 32));
  const supportFinal = rel ? fade(supportPaths, 0.75) : supportPaths;
  const art = rel ? relationArt(d, rel, bg, accent, {
    containerObject: captionSecondaryKey === 'box',
    earthBelow: captionSecondaryKey === 'earth',
    hasSecondary: Boolean(secondaryPaths),
  }) : { back: [], front: [] };

  if (rel) {
    const boxes = {
      depth: { hero: { x0: 0.06, y0: 0.34, x1: 0.86, y1: 0.9 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
      under: { hero: { x0: 0.06, y0: 0.34, x1: 0.86, y1: 0.9 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
      above: { hero: { x0: 0.16, y0: 0.04, x1: 0.84, y1: 0.56 }, sec: { x0: 0.3, y0: 0.68, x1: 0.7, y1: 0.95 } },
      // Caption order left to right: subject/hero left, secondary right.
      scale: { hero: { x0: 0.1, y0: 0.16, x1: 0.46, y1: 0.88 }, sec: { x0: 0.54, y0: 0.16, x1: 0.9, y1: 0.88 } },
      compare: { hero: { x0: 0.08, y0: 0.14, x1: 0.46, y1: 0.88 }, sec: { x0: 0.54, y0: 0.14, x1: 0.92, y1: 0.88 } },
      becomes: { hero: { x0: 0.52, y0: 0.12, x1: 0.96, y1: 0.9 }, sec: { x0: 0.05, y0: 0.3, x1: 0.42, y1: 0.88 } },
      causes: { hero: { x0: 0.44, y0: 0.14, x1: 0.98, y1: 0.92 }, sec: { x0: 0.03, y0: 0.16, x1: 0.38, y1: 0.84 } },
      contains: { hero: { x0: 0.28, y0: 0.2, x1: 0.72, y1: 0.82 }, sec: { x0: 0.56, y0: 0.56, x1: 0.8, y1: 0.84 } },
      moves: { hero: { x0: 0.48, y0: 0.08, x1: 0.86, y1: 0.62 }, sec: { x0: 0.04, y0: 0.52, x1: 0.36, y1: 0.9 } },
    }[rel.kind];
    if (rel.kind === 'scale' || rel.kind === 'compare') {
      if (rel.heroSmaller) {
        boxes.hero = { x0: 0.16, y0: 0.52, x1: 0.4, y1: 0.88 };
        boxes.sec = { x0: 0.5, y0: 0.12, x1: 0.94, y1: 0.88 };
      } else if (rel.kind === 'compare') {
        boxes.sec = { x0: 0.56, y0: 0.3, x1: 0.9, y1: 0.88 };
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
        boxes.hero = { ...boxes.hero, x0: 0.08, x1: rel.kind === 'depth' || rel.kind === 'under' ? 0.88 : 0.92 };
      }
    }
    heroPaths = placeInBox(heroPaths, frame, boxes.hero);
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
    // Hero dominance without detaching it from its place: grow a too-
    // small hero about its base centre; never shrink the scene to it.
    const hb = bboxOf(heroPaths);
    const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
    if (hb && (hb.x1 - hb.x0) < fw * 0.34 && (hb.y1 - hb.y0) < fh * 0.42) {
      const s = Math.min(1.7, Math.max(fw * 0.42 / Math.max(1, hb.x1 - hb.x0),
        fh * 0.52 / Math.max(1, hb.y1 - hb.y0)));
      heroPaths = transform(heroPaths, s, 0, 0, (hb.x0 + hb.x1) / 2, hb.y1);
    }
  }

  heroPaths = enrich(heroPaths, bg, 1);
  if (secondaryPaths) secondaryPaths = enrich(secondaryPaths, bg, 0.65);
  const heroBox = bboxOf(heroPaths);

  const out: Layer[] = [
    L('Place background', capPaths([
      ...placeField(d, bg, caption.length + sceneIndex * 7),
      ...art.back,
      ...quiet(capPaths(backPaths, 26), bg, 0.52),
    ], 40), 'fade', 0),
    L('Midground context', capPaths([
      ...quiet(capPaths(midPaths, 14), bg, 0.5),
      ...(secondaryPaths ?? []),
      ...supportFinal,
      ...(heroBox ? groundShadow(d, frame, heroBox, bg) : []),
    ], 90), 'slide-up', 0.1),
    {
      name: heroLayer.name, paths: capPaths(heroPaths, 100),
      animation: heroLayer.animation === 'bounce-in' ? 'zoom-in' : heroLayer.animation,
      delay: Math.min(Math.max(heroLayer.delay, 0.16), 0.3),
      ...(heroLayer.loop === 'heartbeat' ? { loop: heroLayer.loop } : {}),
    },
  ];
  const fg = capPaths(quiet(frontPaths, bg, 0.24), 30);
  if (fg.length) out.push(L('Foreground depth', fg, 'slide-up', 0.26));
  const relationPaths = [...art.front];
  if (intention) {
    relationPaths.push(...intention.paths.filter(p => /triangle|bar|dot|ring|slash/i.test(p.name)));
  }
  if (relationPaths.length) {
    out.push(L(relationLayer?.name
      ?? `Relation ${rel?.kind ?? intention?.name.replace(/^Intention\s+/i, '') ?? 'visual'}`,
      relationPaths, 'pop', 0.34));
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
  if (rel) {
    if (!layerNames.some(n => /^relation/i.test(n))
      && !/Caption secondary Box/.test(names)) {
      issues.push(`relation "${rel.kind}" stated but no relation visual`);
    }
    if (!/relation (waterline|ground line|depth gauge|split|scale bar|becomes|causes|container|motion|horizon)/i.test(names)
      && !/Caption secondary Box/.test(names)) {
      issues.push(`relation "${rel.kind}" visual missing from paths`);
    }
  }
  return { pass: issues.length === 0, issues };
}
