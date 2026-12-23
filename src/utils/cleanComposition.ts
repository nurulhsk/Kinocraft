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
      return Math.abs(luminance(c) - bgL) < 0.16 ? mix(c, toward, 0.16) : c;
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
  // Clamp to the editable canvas: grounded/bleeding heroes merge with
  // the frame edge instead of producing out-of-canvas nodes.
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
  visualType?: 'poster-landscape' | 'editorial-spot' | 'papercut' | 'diagram' | 'typographic';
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
  const gradAmt = flat ? 0.08 : luminous ? 0.26 : 0.16;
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
      const shade = mix(p.fill, ink, gradAmt * 0.2 * level);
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
        stroke: mix(p.fill, ink, flat ? 0.14 : 0.16),
        width: Math.min(Math.max(p.width, (a > 6000 ? 2.0 : 1.4) * lineScale), 2.4 * lineScale),
      };
    } else if (p.closed && parse(p.fill) && a > 240) {
      q = { ...q, stroke: mix(p.fill, ink, 0.14), width: Math.min(Math.max(p.width, 1.4 * lineScale), 2 * lineScale) };
    }
    if (i === shadowIdx && level >= 1) {
      q = {
        ...q,
        shadow: {
          color: mix(bg, '#000000', 0.4), offsetX: 8, offsetY: 12,
          blur: 16, opacity: 0.16,
        },
      };
    }
    out.push(q);
    // Professional facet density for ANY object (owner reference bar
    // 2026-12-23, not copied): large forms get an inner light facet
    // and a lower shade facet, like a human illustrator modelling
    // volume — flat styles get a whisper, luminous styles more.
    if (level >= 1 && !/sky|background|poster|cloud|sun/i.test(p.name) && ranked.slice(0, 3).some(r => r.i === i)) {
      const b = bboxOf([p]);
      if (b) {
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        const facet = (scale: number, dy: number, fill: string, opacity: number, name: string): VectorPath => ({
          ...p, name: `${p.name} ${name}`, fill, gradient: undefined,
          stroke: 'none', width: 0, shadow: undefined, appearance: { ...p.appearance, opacity },
          nodes: p.nodes.map(n => ({
            ...n,
            x: cx + (n.x - cx) * scale,
            y: cy + (n.y - cy) * scale + dy,
            ...(n.in ? { in: [cx + (n.in[0] - cx) * scale, cy + (n.in[1] - cy) * scale + dy] as [number, number] } : {}),
            ...(n.out ? { out: [cx + (n.out[0] - cx) * scale, cy + (n.out[1] - cy) * scale + dy] as [number, number] } : {}),
          })),
          contours: undefined,
        });
        out.push(facet(0.8, -((b.y1 - b.y0) * 0.05), mix(p.fill, '#ffffff', flat ? 0.18 : 0.34),
          flat ? 0.28 : 0.4, 'facet light'));
        out.push(facet(0.68, (b.y1 - b.y0) * 0.1, mix(p.fill, ink, 0.07),
          flat ? 0.05 : 0.08, 'facet shade'));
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
  | 'desert' | 'city' | 'interior' | 'generic'
  // Subject places (owner verdict 2026-12-23: same background still,
  // very normal — change direction): science, tech and each village
  // subject get their own geometry and palette family, never one
  // hills-and-trees template recoloured.
  | 'tech' | 'science' | 'village-pond' | 'paddy' | 'courtyard'
  | 'dryland' | 'canal';

export function inferPlaceKind(text: string, bg: string): PlaceKind {
  const t = text.toLowerCase();
  // Subject identity first: these must never fall through to the
  // generic land/interior templates.
  if (/\b(editor|rendering|render|timeline|software|app|application|computer|smartphone|phone|screen|interface|digital|video editing|frames per second|fps|upload|download|internet|robot|ai\b|algorithm|data|chart|graph|percent|efficiency|product model|upgrade|creator)/.test(t)
    && !/\b(village|pond|paddy|farmer|canal|well|hut|courtyard)\b/.test(t)) return 'tech';
  if (/\b(laboratory|lab|experiment|scientist|science|molecule|atom|microscope|chemistry|chemical|physics|biology|dna|cell|cells|beaker|flask|research|discovery|vaccine|bacteria|virus)\b/.test(t)) return 'science';
  if (/paddy|rice field|wet field/.test(t)) return 'paddy';
  if (/paper boats?|village-pond|\bpond\b/.test(t)) return 'village-pond';
  if (/mother-cooking|\b(cook|cooks|cooking|cooked|kitchen|courtyard|grandmother tells)\b/.test(t)
    && /\b(mother|grandmother|courtyard|village|rice|hut)\b/.test(t)) return 'courtyard';
  if (/village-well|\bwell\b[^.?!]*\b(dry|empty|water)\b|\bdry\b[^.?!]*\bwell\b/.test(t)) return 'dryland';
  if (/canal-field|\bcanals?\b/.test(t)) return 'canal';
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
      { offset: 1, color: mix(bg, '#5a6b52', botAmt) },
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
    ? mix(bg, '#d9a05b', 0.5)
    : mix(mix(bg, palFar, 0.55), dark ? '#000000' : '#5a6b7a', dark ? 0.22 : 0.18);
  const farLight = mix(bg, '#ffffff', dark ? 0.14 : 0.22);
  const mid = kind === 'desert'
    ? mix(bg, '#b57a3d', 0.52)
    : mix(mix(bg, palMid, 0.5), dark ? '#000000' : '#42586b', dark ? 0.3 : 0.24);
  const fore = mix(mix(bg, palGround, 0.45), '#000000', dark ? 0.3 : 0.14);
  const tex = mix(bg, dark ? '#ffffff' : '#000000', 0.28);
  const shift = (seed % 5) * 0.02;
  const landKind = ['field','forest','generic','mountain'].includes(kind);
  // Each subject place owns its sky: monsoon grey-blue pond, peach
  // paddy dawn, cream courtyard, pale ochre dryland, fresh canal
  // morning, indigo tech studio, aqua science lab.
  const subjectSky: Partial<Record<PlaceKind, string>> = {
    'village-pond': '#b9cdd6', paddy: '#f7ddae', courtyard: '#f3e2c2',
    dryland: '#f2dfae', canal: '#c4e4dc', tech: '#dfe9f2', science: '#d9efe9',
  };
  const skyTints=['#9fd3e8','#ffe3b3','#cdeac0','#d7e3f8','#bfe6dd'];
  const skyBg = subjectSky[kind]
    ? mix(bg, subjectSky[kind]!, 0.72)
    : landKind && !dark ? mix(bg, skyTints[Math.abs(seed)%skyTints.length], 0.74)
    : kind === 'water' && !dark ? mix(bg, '#a8d8ea', 0.5) : bg;
  const back: VectorPath[] = [gradField(d, skyBg, dark ? 0.2 : 0.34, dark ? 0.42 : 0.12)];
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

  if (kind === 'deepwater' || kind === 'water') {
    const deep = kind === 'deepwater'
      && (depthMetres === null || depthMetres >= 200);
    // Light falls from above and dies with depth: broad soft shafts
    // only in the lit zone, never in the abyss.
    if (!deep || (depthMetres !== null && depthMetres < 600)) {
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
    back.push(...fade([d.rect('Place window light', 0.7, 0.08, 0.22, 0.42, 0.012,
      mix(bg, '#bfe0f2', 0.65))], 0.8));
    back.push(...fade([d.rect('Place window light frame', 0.7, 0.08, 0.22, 0.42, 0.012,
      'none', mix(bg, '#000000', 0.35), 0.006)], 0.6));
    back.push(...fade([d.line('Place window light mullion', [[0.81, 0.08], [0.81, 0.5]],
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
    front.push(d.poly('Place foreground kerb',
      [[-0.05, 0.95], [1.05, 0.92], [1.05, 1.05], [-0.05, 1.05]], fore));
  } else if (kind === 'tech') {
    // Tech studio: indigo field, floating interface panels, a timeline
    // floor with tracks and playhead — no hills, no trees, no sky.
    const panel = mix(skyBg, '#ffffff', 0.14), panelEdge = mix(skyBg, '#8ea2ff', 0.55);
    const accent = style?.palette.accent ?? '#f2a541';
    const flip = Math.abs(seed) % 2 === 0 ? 1 : -1;
    const px = flip > 0 ? 0.06 : 0.72;
    back.push(...fade([d.rect('Place interface panel far', px, 0.1, 0.22, 0.34, 0.025, panel)], 0.85));
    back.push(d.rect('Place interface panel far edge', px, 0.1, 0.22, 0.34, 0.025, 'none', panelEdge, 0.005));
    [0.17, 0.25, 0.33].forEach((y, i) => back.push(...fade([d.rect(`Place interface row ${i + 1}`,
      px + 0.03, y, 0.16 - i * 0.035, 0.028, 0.014, mix(panel, '#ffffff', 0.35))], 0.8)));
    back.push(...fade([d.ellipse('Place interface disc', flip > 0 ? 0.86 : 0.14, 0.2, 0.075, 0.075,
      mix(skyBg, '#5ec8b4', 0.55))], 0.5));
    back.push(d.ellipse('Place interface ring', flip > 0 ? 0.86 : 0.14, 0.2, 0.11, 0.11, 'none', panelEdge, 0.005));
    for (let i = 0; i < 5; i++) {
      const x = 0.1 + i * 0.2;
      back.push(...fade([d.line(`Place studio grid upright ${i + 1}`,
        [[x, 0.62], [x - 0.06 + i * 0.03, 1.02]], panelEdge, 0.004)], 0.35));
    }
    midP.push(d.poly('Place studio floor', [[-0.05, 0.62], [1.05, 0.62], [1.05, 1.05], [-0.05, 1.05]],
      mix(skyBg, '#000000', 0.18)));
    [0.7, 0.79, 0.88].forEach((y, i) => {
      midP.push(d.rect(`Place timeline track ${i + 1}`, 0.05, y, 0.9, 0.045, 0.02, mix(skyBg, '#ffffff', 0.1)));
      midP.push(d.rect(`Place timeline clip ${i + 1}`, 0.08 + i * 0.17, y + 0.008, 0.3 - i * 0.05, 0.03, 0.014,
        [accent, '#5ec8b4', '#8ea2ff'][i]));
    });
    const headX = 0.3 + rnd(seed, 3) * 0.4;
    front.push(d.line('Place timeline playhead', [[headX, 0.66], [headX, 0.96]], '#ffffff', 0.006));
    front.push(d.poly('Place timeline playhead tip',
      [[headX - 0.018, 0.64], [headX + 0.018, 0.64], [headX, 0.685]], '#ffffff'));
    for (let i = 0; i < 6; i++) {
      front.push(...fade([d.ellipse(`Place studio node ${i + 1}`,
        0.08 + rnd(seed + 2, i * 2) * 0.84, 0.08 + rnd(seed + 2, i * 2 + 1) * 0.42,
        0.008, 0.008, mix(skyBg, '#ffffff', 0.75))], 0.7));
    }
  } else if (kind === 'science') {
    // Science lab: aqua field, molecule orbits, bench and glassware
    // silhouettes at the edges — bright, clean, unmistakably a lab.
    const teal = '#2e7d74', glass = mix(skyBg, '#ffffff', 0.55);
    const flip = Math.abs(seed) % 2 === 0 ? 1 : -1;
    const mx = flip > 0 ? 0.16 : 0.84;
    back.push(d.ellipse('Place molecule orbit wide', mx, 0.24, 0.17, 0.07, 'none', mix(skyBg, teal, 0.55), 0.006));
    back.push(d.ellipse('Place molecule orbit tall', mx, 0.24, 0.07, 0.16, 'none', mix(skyBg, teal, 0.45), 0.006));
    back.push(d.ellipse('Place molecule nucleus', mx, 0.24, 0.035, 0.035, teal));
    [[-0.16, 0], [0.16, 0.01], [0, -0.15], [0.02, 0.15]].forEach(([dx, dy], i) =>
      back.push(d.ellipse(`Place molecule electron ${i + 1}`, mx + dx, 0.24 + dy, 0.018, 0.018,
        i % 2 ? '#f2a541' : '#5ec8b4')));
    back.push(...fade([d.rect('Place lab shelf', flip > 0 ? 0.68 : 0.06, 0.34, 0.26, 0.02, 0.008,
      mix(skyBg, teal, 0.4))], 0.9));
    [0, 1, 2].forEach(i => {
      const x = (flip > 0 ? 0.71 : 0.09) + i * 0.085;
      back.push(d.poly(`Place shelf flask ${i + 1}`,
        [[x, 0.34], [x + 0.012, 0.27], [x + 0.02, 0.24], [x + 0.04, 0.24], [x + 0.048, 0.27], [x + 0.06, 0.34]],
        i === 1 ? mix(skyBg, '#f2a541', 0.55) : glass));
    });
    midP.push(d.poly('Place lab bench top', [[-0.05, 0.78], [1.05, 0.78], [1.05, 0.83], [-0.05, 0.83]],
      mix(skyBg, teal, 0.35)));
    midP.push(d.poly('Place lab bench front', [[-0.05, 0.83], [1.05, 0.83], [1.05, 1.05], [-0.05, 1.05]],
      mix(skyBg, teal, 0.18)));
    [0.18, 0.5, 0.82].forEach((x, i) => midP.push(...fade([d.line(`Place bench seam ${i + 1}`,
      [[x, 0.85], [x, 1.02]], mix(skyBg, teal, 0.45), 0.005)], 0.6)));
    front.push(d.poly('Place bench beaker',
      [[0.05, 0.78], [0.07, 0.64], [0.13, 0.64], [0.15, 0.78]], glass));
    front.push(d.poly('Place bench beaker liquid',
      [[0.062, 0.78], [0.075, 0.7], [0.125, 0.7], [0.138, 0.78]], mix(skyBg, '#5ec8b4', 0.7)));
    front.push(d.ellipse('Place bench flask round', 0.92, 0.72, 0.045, 0.055, glass));
    front.push(d.rect('Place bench flask neck', 0.905, 0.6, 0.03, 0.09, 0.008, glass));
    groundTexture(0.86, 5, 'Place bench');
  } else if (kind === 'village-pond') {
    // Monsoon pond: grey-blue sky, scalloped far treeline, wide water
    // sheen and reed corners. No sun disc, no round-tree row, no hills.
    const treeLine: [number, number][] = [[-0.05, 0.52]];
    for (let i = 0; i <= 10; i++) treeLine.push([-0.05 + i * 0.11, 0.4 + (i % 2) * 0.045 + rnd(seed, i) * 0.02]);
    treeLine.push([1.05, 0.52]);
    back.push(d.poly('Place pond far treeline', treeLine, mix(skyBg, '#4e7a5a', 0.55)));
    back.push(...fade([d.ellipse('Place pond mist', 0.3 + shift, 0.34, 0.3, 0.05,
      mix(skyBg, '#ffffff', 0.6))], 0.5));
    back.push(...fade([d.ellipse('Place pond mist two', 0.74 - shift, 0.42, 0.24, 0.04,
      mix(skyBg, '#ffffff', 0.55))], 0.45));
    midP.push(d.poly('Place pond water field',
      [[-0.05, 0.52], [1.05, 0.52], [1.05, 1.05], [-0.05, 1.05]], mix(skyBg, '#5e97a8', 0.55)));
    midP.push(d.ellipse('Place pond water light', 0.42, 0.72, 0.42, 0.16, mix(skyBg, '#a8cdd4', 0.6)));
    for (let i = 0; i < 5; i++) {
      midP.push(d.ellipse(`Place pond ripple ${i + 1}`,
        0.14 + rnd(seed + 5, i * 2) * 0.72, 0.6 + rnd(seed + 5, i * 2 + 1) * 0.32,
        0.07 + rnd(seed, i) * 0.06, 0.018, 'none', mix(skyBg, '#ffffff', 0.7), 0.005));
    }
    for (const cx of [0.04, 0.96]) {
      for (let i = 0; i < 4; i++) {
        const x = cx + (cx < 0.5 ? 1 : -1) * i * 0.022;
        front.push(d.line(`Place pond reed ${cx < 0.5 ? 'left' : 'right'} ${i + 1}`,
          [[x, 1.02], [x + (i - 1.5) * 0.012, 0.78 - i * 0.03]], mix(skyBg, '#4e7a4a', 0.7), 0.008));
      }
      front.push(d.ellipse(`Place pond reed head ${cx < 0.5 ? 'left' : 'right'}`,
        cx + (cx < 0.5 ? 0.03 : -0.03), 0.74, 0.012, 0.03, mix(skyBg, '#8a6a42', 0.7)));
    }
  } else if (kind === 'paddy') {
    // Paddy dawn: peach sky, low sun, stepped terrace bands with water
    // sheen strips filling the lower frame. No generic hills/trees.
    const sunX = 0.2 + rnd(seed, 77) * 0.6;
    back.push(...fade([d.ellipse('Place paddy sun glow', sunX, 0.2, 0.13, 0.13,
      mix(skyBg, '#ffd98a', 0.6))], 0.55));
    back.push(d.ellipse('Place paddy sun disc', sunX, 0.2, 0.06, 0.06, '#f2b84b'));
    back.push(...fade([d.cloud('Place paddy dawn cloud', 1 - sunX, 0.12, 0.8,
      mix(skyBg, '#ffffff', 0.55))], 0.7));
    // One continuous field; converging bund lines give perspective.
    // Horizontal terrace bands + sheen panels read as stacked trays.
    midP.push(d.poly('Place paddy field', [[-0.05,0.46],[1.05,0.46],[1.05,1.05],[-0.05,1.05]], '#8fba66'));
    midP.push(d.poly('Place paddy field light', [[-0.05,0.46],[0.55,0.46],[0.2,1.05],[-0.05,1.05]], '#a9c47e'));
    for (let i=0;i<5;i++){ const x=0.08+i*0.21;
      midP.push(d.line(`Place paddy bund line ${i+1}`, [[x,0.47],[x+(x-0.5)*0.55,1.04]], '#cbb086', 0.012)); }
    [0.58,0.74,0.92].forEach((y,i)=>midP.push(d.line(`Place paddy cross bund ${i+1}`, [[-0.05,y],[1.05,y-0.02]], '#b7a06e', 0.008)));
    groundTexture(0.8, 7, 'Place paddy');
    front.push(ridge('Place paddy near bund', 0.97, 0.012, '#5d8f43', seed + 8));
  } else if (kind === 'courtyard') {
    // Village courtyard: cream wall, one large arched opening, thatch
    // eave scallop, hanging lamp, swept earth floor. Warm and enclosed,
    // nothing like the outdoor field template.
    const wall = mix(skyBg, '#e8cf9f', 0.65);
    back.push(d.poly('Place courtyard wall', [[-0.05, -0.05], [1.05, -0.05], [1.05, 0.74], [-0.05, 0.74]], wall));
    const archX = Math.abs(seed) % 2 === 0 ? 0.5 : 0.38;
    back.push(d.blob('Place courtyard opening',
      [[archX - 0.24, 0.74], [archX - 0.24, 0.34], [archX - 0.12, 0.16], [archX + 0.12, 0.16],
       [archX + 0.24, 0.34], [archX + 0.24, 0.74]], mix(wall, '#b98d5e', 0.45)));
    back.push(d.blob('Place courtyard opening inner',
      [[archX - 0.19, 0.74], [archX - 0.19, 0.36], [archX - 0.09, 0.21], [archX + 0.09, 0.21],
       [archX + 0.19, 0.36], [archX + 0.19, 0.74]], mix(wall, '#8a6238', 0.4)));
    const eave: [number, number][] = [[-0.05, 0.1]];
    for (let i = 0; i <= 8; i++) eave.push([-0.05 + i * 0.1375, 0.1 + (i % 2) * 0.035]);
    eave.push([1.05, -0.05], [-0.05, -0.05]);
    back.push(d.poly('Place courtyard thatch eave', eave, mix(wall, '#b8934f', 0.7)));
    back.push(d.line('Place courtyard lamp cord', [[0.84, 0.08], [0.84, 0.24]], mix(wall, '#6e5136', 0.7), 0.006));
    back.push(d.poly('Place courtyard hanging lamp',
      [[0.8, 0.24], [0.88, 0.24], [0.865, 0.33], [0.815, 0.33]], '#d98a4a'));
    back.push(...fade([d.ellipse('Place courtyard lamp glow', 0.84, 0.3, 0.055, 0.055,
      mix(wall, '#ffd98a', 0.7))], 0.45));
    midP.push(d.poly('Place courtyard earth floor',
      [[-0.05, 0.74], [1.05, 0.74], [1.05, 1.05], [-0.05, 1.05]], mix(wall, '#c9ae7e', 0.7)));
    for (let i = 0; i < 5; i++) {
      const x = 0.1 + i * 0.2;
      midP.push(...fade([d.line(`Place courtyard swept line ${i + 1}`,
        [[x, 0.76], [x - 0.05 + i * 0.025, 1.02]], mix(wall, '#a98a5f', 0.6), 0.005)], 0.55));
    }
    front.push(d.poly('Place courtyard clay pot left',
      [[0.03, 0.86], [0.1, 0.86], [0.115, 0.97], [0.02, 0.97]], '#b06a45'));
    front.push(d.poly('Place courtyard clay pot right',
      [[0.9, 0.88], [0.96, 0.88], [0.97, 0.98], [0.89, 0.98]], '#a85f4a'));
  } else if (kind === 'dryland') {
    // Dry well country: pale ochre sky, hard sun, low dry ridge and
    // cracked earth. No green hills, no leafy trees.
    back.push(...fade([d.ellipse('Place dryland sun glow', 0.78, 0.16, 0.12, 0.12,
      mix(skyBg, '#ffd98a', 0.65))], 0.6));
    back.push(d.ellipse('Place dryland sun disc', 0.78, 0.16, 0.055, 0.055, '#eaa93d'));
    back.push(ridge('Place dryland far ridge', 0.52, 0.025, mix(skyBg, '#cbb28a', 0.7), seed));
    midP.push(d.poly('Place dryland cracked earth',
      [[-0.05, 0.56], [1.05, 0.56], [1.05, 1.05], [-0.05, 1.05]], mix(skyBg, '#dec39a', 0.75)));
    midP.push(d.poly('Place dryland earth shade band',
      [[-0.05, 0.8], [0.4, 0.76], [1.05, 0.82], [1.05, 1.05], [-0.05, 1.05]],
      mix(skyBg, '#c9ae7e', 0.7)));
    for (let i = 0; i < 6; i++) {
      const x = 0.06 + rnd(seed + 7, i * 2) * 0.8, y = 0.64 + rnd(seed + 7, i * 2 + 1) * 0.3;
      midP.push(d.line(`Place dryland crack ${i + 1}`,
        [[x, y], [x + 0.07, y + 0.015], [x + 0.11, y - 0.01], [x + 0.17, y + 0.02]],
        mix(skyBg, '#a98a5f', 0.75), 0.005));
    }
    for (let i = 0; i < 5; i++) {
      const x = 0.08 + i * 0.21 + rnd(seed, i) * 0.05;
      front.push(d.line(`Place dryland dry tuft ${i + 1}`,
        [[x, 0.99], [x - 0.02, 0.92], [x, 0.99], [x + 0.005, 0.9], [x + 0.01, 0.99], [x + 0.03, 0.93]],
        mix(skyBg, '#b89a5e', 0.8), 0.006));
    }
    front.push(...rockCluster(0.05, 1.03, 0.9, mix(skyBg, '#b89a72', 0.7), 'Place dryland left'));
    front.push(...rockCluster(0.96, 1.04, 1.0, mix(skyBg, '#b89a72', 0.7), 'Place dryland right'));
  } else if (kind === 'canal') {
    // Canal morning: fresh sky, field rows converging to an offset
    // vanishing point, water channel entering from one lower corner.
    const vx = Math.abs(seed) % 2 === 0 ? 0.62 : 0.38;
    back.push(d.ellipse('Place canal morning sun', 1 - vx, 0.16, 0.05, 0.05, '#f2b84b'));
    back.push(...fade([d.cloud('Place canal cloud', vx, 0.11, 0.85,
      mix(skyBg, '#ffffff', 0.6))], 0.7));
    back.push(ridge('Place canal far bank line', 0.44, 0.02, mix(skyBg, '#7cab57', 0.6), seed));
    midP.push(d.poly('Place canal field ground',
      [[-0.05, 0.46], [1.05, 0.46], [1.05, 1.05], [-0.05, 1.05]], mix(skyBg, '#84b45e', 0.65)));
    for (let i = 0; i < 6; i++) {
      const x = -0.1 + i * 0.24;
      midP.push(...fade([d.line(`Place canal field row ${i + 1}`,
        [[vx + (x - vx) * 0.18, 0.47], [x, 1.04]], mix(skyBg, '#4e7a3a', 0.65), 0.007)], 0.55));
    }
    const chanX = vx < 0.5 ? 0.78 : 0.22;
    midP.push(d.poly('Place canal side channel',
      [[vx, 0.47], [vx + 0.05, 0.47], [chanX + 0.13, 1.05], [chanX - 0.13, 1.05]],
      mix(skyBg, '#7fb5b8', 0.7)));
    midP.push(d.poly('Place canal side channel light',
      [[vx + 0.015, 0.47], [vx + 0.035, 0.47], [chanX + 0.045, 1.05], [chanX - 0.045, 1.05]],
      mix(skyBg, '#cfe8e2', 0.7)));
    groundTexture(0.78, 6, 'Place canal');
    front.push(ridge('Place canal near bank', 0.97, 0.014, mix(skyBg, '#679c49', 0.7), seed + 8));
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
      for (let i = 0; i < 5; i++) {
        const tx = 0.06 + i * 0.22 + rnd(seed, i) * 0.04;
        back.push(...d.pine(`Place far pine ${i}`, tx, 0.72, 0.2 + rnd(seed, i + 9) * 0.1, far, farLight));
      }
    } else if (kind === 'desert') {
      back.push(ridge('Place far dune ridge', 0.58, 0.05, far, seed));
      back.push(ridge('Place far dune ridge two', 0.7, 0.04, mix(far, mid, 0.5), seed + 5));
    } else if (kind === 'generic') {
      // A real place, varied by seed: rolling meadow, a path entering
      // from one lower corner, distant hedge line. No abstract disc,
      // ring or diagonal shape (owner: meaningless shapes are bad).
      const horizon = 0.44 + rnd(seed, 31) * 0.14;
      back.push(ridge('Place meadow far hedge', horizon, 0.03, mix(far, '#6d9a52', 0.5), seed));
      back.push(ridge('Place meadow near rise', horizon + 0.16, 0.028, mix(far, '#7cab57', 0.55), seed + 2));
      const pathX = Math.abs(seed) % 2 === 0 ? 0.24 : 0.76;
      midP.push(d.poly('Place meadow path',
        [[0.5, horizon + 0.14], [0.54, horizon + 0.14], [pathX + 0.1, 1.05], [pathX - 0.1, 1.05]],
        mix(skyBg, '#d9c49a', 0.7)));
    } else {
      back.push(ridge('Place far hills', 0.46+rnd(seed,31)*0.14, 0.045, mix(far,'#4d8a5f',0.45), seed));
      back.push(ridge('Place far hills near', 0.62, 0.035, mix(far,'#3d7d4d',0.55), seed+2));
      if (kind === 'field') {
        // Fewer, simpler trees (owner: complicated trees are bad):
        // at most two, pushed to the edges so the subject owns centre.
        for (let i = 0; i < 2; i++) {
          const tx = (i === 0 ? 0.07 : 0.93) + rnd(seed, i) * 0.03;
          back.push(...d.roundTree(`Place far tree ${i}`, tx, 0.72,
            0.24 + rnd(seed, i + 7) * 0.09, mix(far, '#2f6b3d', 0.65), mix(far, '#5da86d', 0.65)));
        }
      }
    }
    midP.push(ridge('Place midground ground', kind==='field'||kind==='forest' ? 0.68 : 0.82, 0.028, kind==='field'||kind==='forest' ? mix(mid,'#5d9a4d',0.55) : mid, seed + 3));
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
    if (kind === 'forest' || kind === 'field' || kind === 'generic') {
      front.push(...d.grass('Place foreground grass', 1.02, fore, seed + 4));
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


/** Style treatment (owner 2026-12-23: every illustration becomes same).
 * Same drawing, different rendering per script style: folk=flat+thick ink,
 * editorial=thin muted, archival=sepia wash, cosmic/urban=glow on dark,
 * minimal=sparse pale, clinical/warm=soft. */
function styleTreatment(paths: VectorPath[], style?: SceneStyle): VectorPath[] {
  if (!style) return paths;
  const id = style.id;
  // Visual TYPE, learned from reference screenshots + vector explainers
  // (examples only): type changes composition/rendering, not just colour.
  if (style.visualType === 'editorial-spot') {
    // Duotone editorial spot on cream: 2 inks + paper, thick ink line,
    // no gradients/facets — object reads as a designed spot illustration.
    const ink = style.detail.ink, acc = style.detail.accent;
    return paths.filter(p => !/facet (light|shade)$/.test(p.name)).map(p => {
      if (!parse(p.fill)) return { ...p, gradient: undefined, stroke: ink, width: Math.max(p.width, 3) };
      const l = luminance(p.fill);
      const fill = l < 0.08 ? ink : l > 0.62 ? '#f6efe0' : mix(acc, '#f6efe0', Math.max(0, (l - 0.25)) * 0.9);
      return { ...p, fill, gradient: undefined, shadow: undefined, stroke: ink, width: Math.max(p.width, 3.2) };
    });
  }
  if (style.visualType === 'poster-landscape') {
    // Poster landscape: flat faceted value planes, depth by value,
    // no outline/gradient stamp (reference mountain/lake posters).
    return paths.filter(p => !/facet (light|shade)$/.test(p.name)).map(p => ({ ...p, gradient: undefined, shadow: undefined,
      stroke: p.closed ? 'none' : p.stroke, width: p.closed ? 0 : p.width }));
  }
  if (style.visualType === 'papercut') {
    // Papercut: silhouette value steps from the script palette only.
    const steps = [style.palette.ground, style.palette.mid, style.palette.far, style.palette.sky];
    return paths.filter(p => !/facet (light|shade)$/.test(p.name)).map(p => {
      if (!parse(p.fill)) return { ...p, gradient: undefined, stroke: 'none', width: 0 };
      const l = luminance(p.fill);
      const fill = /^(background sky|sky|place light field|composed setting disc)$/i.test(p.name) ? style.palette.sky
        : /accent|sun|moon|window|flame|glow/i.test(p.name) ? style.palette.accent
        : steps[l < 0.06 ? 0 : l < 0.22 ? 1 : l < 0.5 ? 2 : 3];
      return { ...p, fill, gradient: undefined, shadow: undefined, stroke: 'none', width: 0 };
    });
  }
  return paths.map(p => {
    let q = { ...p };
    if (id === 'folk-earthy' || id === 'warm-home') {
      q = { ...q, gradient: undefined, width: p.width ? Math.min(p.width, 2.2) : p.width,
        stroke: p.stroke !== 'none' && parse(p.stroke) ? mix(p.stroke, style.detail.ink, 0.4) : p.stroke };
    } else if (id === 'editorial-modern' || id === 'minimal-question' || id === 'clinical-soft') {
      q = { ...q, width: p.width ? Math.min(p.width, 1.6) : p.width,
        fill: parse(p.fill) ? mix(p.fill, '#8a94a6', id==='minimal-question'?0.35:0.18) : p.fill };
    } else if (id === 'archival-sepia') {
      q = { ...q, gradient: undefined,
        fill: parse(p.fill) ? mix(p.fill, '#b08a4f', 0.42) : p.fill,
        stroke: p.stroke !== 'none' ? '#4a3418' : p.stroke };
    } else if (id === 'cosmic-dark' || id === 'urban-neon' || id === 'ocean-deep') {
      q = { ...q, fill: parse(p.fill) ? mix(p.fill, style.palette.accent, 0.12) : p.fill };
    } else if (id === 'natural-green') {
      q = { ...q, fill: parse(p.fill) ? mix(p.fill, '#4d9161', 0.14) : p.fill };
    } else if (id === 'stark-warning') {
      q = { ...q, gradient: undefined, fill: parse(p.fill) ? mix(p.fill, '#7a6a52', 0.3) : p.fill,
        width: p.width ? Math.min(p.width, 2.2) : p.width };
    }
    return q;
  });
}
/** Simpler stylized human (owner 2026-12-23: trying real human is the
 * problem, not wanted): drop facial/micro detail, keep silhouette,
 * clothing colour blocks and limb shapes that animate. */
const HUMAN_MICRO = /\b(eye|eyebrow|brow|nose|mouth|lip|ear|finger|hand|toe|nostril|cheek|chin|jaw|necklace|earring|bangle|hair strand|hair detail|facial|beard detail|wrinkle|knuckle|nail|facet|crease|fold|pleat|drape|sleeve|hem|button|cuff|collar|highlight|shine)\b/i;
const HUMAN_NAME = /farmer|mother|father|woman|man|elder|child|grandmother|digger|witness|person|girl|boy|teacher|worker|vendor|carrier|villager|student|king|queen/i;
function simplifyHuman(paths: VectorPath[]): VectorPath[] {
  // Only human parts simplify; an object's facet/eye detail stays.
  return paths.filter(p => !(HUMAN_NAME.test(p.name) && HUMAN_MICRO.test(p.name)));
}


/**
 * Objects come/go layer by layer (owner 2026-12-23): the hero's
 * objects are separate editable layers — ground, structure, props,
 * people — entering in that order with staggered delays, instead of
 * one flattened scene layer. A person's parts never split across
 * layers (unified body); small heroes stay a single layer.
 */
function heroObjectLayers(heroLayer: Layer, heroPaths: VectorPath[], caption: string, split = false): Layer[] {
  const capped = capPaths(heroPaths, /riverside-village/i.test(heroLayer.name) ? 460 : 100);
  const living = /\b(person|people|man|woman|girl|boy|child|farmer|worker|diver|character|carrier|vendor|teacher|mother|father|fish|whale|shark|dolphin|bird|goat|cow|horse|dog|cat|butterfly|jellyfish|snailfish|boat|ship|submersible|submarine|tree|plant)\b/i
    .test(`${heroLayer.name} ${caption}`);
  const baseDelay = Math.min(Math.max(heroLayer.delay, 0.16), 0.3);
  const single: Layer = {
    name: heroLayer.name, paths: capped,
    animation: heroLayer.animation === 'bounce-in' ? 'zoom-in' : heroLayer.animation,
    delay: baseDelay,
    ...(heroLayer.loop === 'heartbeat' ? { loop: heroLayer.loop }
      : living ? { loop: 'float' as const } : {}),
  };
  if (!split || capped.length < 18) return [single];
  const groupOf = (name: string): number =>
    HUMAN_NAME.test(name) ? 2
    : /ground|bank|field|plot|bund|water|pond|canal|earth|floor|path|terrace|rice|tuft|grass|ripple|lotus/i.test(name) ? 0
    : 1;
  const groups: VectorPath[][] = [[], [], []];
  capped.forEach(pth => groups[groupOf(pth.name)].push(pth));
  const present = groups.map((g, i) => ({ g, i })).filter(r => r.g.length > 0);
  if (present.length < 2) return [single];
  const labels = ['ground', 'objects', 'people'];
  return present.map(({ g, i }, order) => ({
    name: `${heroLayer.name} ${labels[i]}`,
    paths: g,
    animation: (i === 0 ? 'fade' : 'slide-up') as Layer['animation'],
    delay: Math.round((baseDelay + order * 0.09) * 100) / 100,
    ...(i === 2 && living ? { loop: 'float' as const } : {}),
  }));
}

export function cleanComposition(
  comp: Composition, caption: string, landscape: boolean, sceneIndex = 0,
  backgroundMode?: 'clean' | 'place', directionText = '',
  proposition?: Proposition, style?: SceneStyle,
): Composition {
  const d = new D(landscape);
  const bg = comp.background;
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
  if (/riverside-village/i.test(heroLayer.name)) secondaryPaths = null;
  // Support likewise: in a relational scene only caption-named support
  // stays; a caption-object scene needs no extra object at all.
  // Support only when caption/direction names it (audit 2026-12-23:
  // unnamed support layers put a city skyline behind a piggy bank).
  const supportKept = captionHeroKey ? []
    : support.filter(s => s === relationOther
        || objectNamed(s.name, caption, directionText)).slice(0, 1);
  const supportPaths: VectorPath[] = supportKept
    .flatMap(s => capPaths(enrich(separate(capPaths(s.paths, 26), bg), bg, 0.5, style), 32));
  const supportFinal = /riverside-village/i.test(heroLayer.name) ? [] : rel ? fade(supportPaths, 0.75) : supportPaths;
  const placeText = `${caption} ${directionText} ${heroLayer.name} `
    + `${captionHeroKey ?? ''} ${captionSecondaryKey ?? ''}`;
  let placeKind = inferPlaceKind(placeText, bg);
  if (captionHeroKey && captionSecondaryKey) {
    const keys = [captionHeroKey, captionSecondaryKey];
    placeKind = keys.some(k => ['smartphone', 'computer', 'box', 'money-coins'].includes(k))
      ? 'interior'
      : keys.some(k => ['satellite', 'earth', 'mars'].includes(k)) ? 'space'
      : keys.includes('ocean-floor') ? 'deepwater'
      : keys.some(k => ['storm-rain', 'river-flood', 'village-home'].includes(k)) ? 'field'
      : 'field';
  }
  // A person walking BESIDE water is on a bank, not underwater.
  // Restrict this to an explicit dry-land action and adjacency.
  const riverbank = /^(Hero person|Hero literal-person)$/i.test(heroLayer.name)
    && /\b(?:walks?|walking|stands?|standing|sits?|sitting|carries|carry|carried|carrying|holds?|holding)\b/i.test(caption)
    && /\b(?:beside|along|by|near) (?:the |a )?(?:river|lake|pond)\b/i.test(caption);
  if(riverbank)placeKind='field';
  const art = rel ? relationArt(d, rel, bg, accent, {
    medium: placeKind === 'deepwater' || placeKind === 'water',
    surface: /\b(surface|waterline|dropped|falls? into|splash|above the water|into the (ocean|sea|water))\b/i.test(`${caption} ${directionText}`),
    containerObject: captionSecondaryKey === 'box',
    earthBelow: captionSecondaryKey === 'earth',
    hasSecondary: Boolean(secondaryPaths),
  }) : { back: [], front: [] };

  if (rel) {
    const boxes = {
      depth: { hero: { x0: 0.14, y0: 0.3, x1: 0.78, y1: 0.88 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
      under: { hero: { x0: 0.14, y0: 0.3, x1: 0.78, y1: 0.88 }, sec: { x0: 0.6, y0: 0.04, x1: 0.88, y1: 0.28 } },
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
    heroPaths = /riverside-village/i.test(heroLayer.name) ? heroPaths : placeInBox(heroPaths, frame, boxes.hero,
      rel.kind === 'depth' || rel.kind === 'under' ? 0.96 : 1.0);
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
    // Hero dominance without detaching it from its place: grow a too-
    // small hero about its base centre; never shrink the scene to it.
    const hb = bboxOf(heroPaths);
    const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
    if (hb && (hb.y1 - frame.y0) / fh < 0.76
      && !/space|deepwater|water/.test(placeKind)) {
      // A hero floating in the sky (mountain triangles over the
      // place range) is grounded onto the place ground.
      const dy = (0.9 - (hb.y1 - frame.y0) / fh) * fh;
      heroPaths = transform(heroPaths, 1, 0, dy, (hb.x0 + hb.x1) / 2, hb.y1);
    }
    if (hb && (hb.x1 - hb.x0) < fw * 0.34 && (hb.y1 - hb.y0) < fh * 0.42) {
      const s = Math.min(1.45, Math.max(fw * 0.36 / Math.max(1, hb.x1 - hb.x0),
        fh * 0.44 / Math.max(1, hb.y1 - hb.y0)));
      heroPaths = transform(heroPaths, s, 0, 0, (hb.x0 + hb.x1) / 2, hb.y1);
    }
  }

  // Keep the complete depicted bird within the visible portrait crop.
  // A grounded walker belongs on the lower bank, not in a floating
  // motion-relation target box. Move paths together; preserve anatomy.
  if(!landscape&&/^Hero bird$/i.test(heroLayer.name)&&!captionHeroKey){
    const bb=bboxOf(heroPaths);
    const fW=frame.x1-frame.x0,fH=frame.y1-frame.y0;
    if(bb&&(bb.x0<frame.x0+fW*.06||bb.x1>frame.x1-fW*.06||
      bb.y0<frame.y0+fH*.12||bb.y1>frame.y1-fH*.12))
      heroPaths=placeInBox(heroPaths,frame,{x0:.08,y0:.18,x1:.92,y1:.83});
  }
  if(riverbank){
    heroPaths=placeInBox(heroPaths,frame,landscape?{x0:.32,y0:.18,x1:.78,y1:.89}:{x0:.31,y0:.38,x1:.84,y1:.89});
    const bb=bboxOf(heroPaths);
    if(bb)heroPaths=transform(heroPaths,1,0,frame.y0+(frame.y1-frame.y0)*.89-bb.y1,(bb.x0+bb.x1)/2,bb.y1);
  }

  // Correctly sized object with breathing room (owner verdict
  // 2026-12-23: object too big, whole screen; then: floating
  // rectangular platforms, cooking/well/canal in boxes). Ordinary
  // heroes cap at ~62% width with place visible around them — full
  // frame is NOT mandatory. Village environment scenes are the
  // opposite case: their own ground must merge with the frame's
  // ground, so they bleed to the side/bottom edges and never sit
  // as a floating platform over a second, different ground.
  const villageEnv = /paddy-field|paper-boats|mother-cooking|village-well|canal-field|village-pond|riverside-village/i
    .test(heroLayer.name);
  {
    const hb0 = bboxOf(heroPaths);
    const fw0 = frame.x1 - frame.x0, fh0 = frame.y1 - frame.y0;
    if (hb0 && /riverside-village/i.test(heroLayer.name)) {
      heroPaths = heroPaths; // authored full-frame poster: no fit-shrink
    } else if (hb0 && villageEnv) {
      const sc = Math.min(fw0 * 1.04 / Math.max(1, hb0.x1 - hb0.x0),
        fh0 * 0.96 / Math.max(1, hb0.y1 - hb0.y0));
      heroPaths = transform(heroPaths, sc, 0, 0, (hb0.x0 + hb0.x1) / 2, hb0.y1);
      const hb1 = bboxOf(heroPaths);
      if (hb1) {
        heroPaths = transform(heroPaths, 1,
          (frame.x0 + frame.x1) / 2 - (hb1.x0 + hb1.x1) / 2,
          frame.y1 - hb1.y1, (hb1.x0 + hb1.x1) / 2, hb1.y1);
      }
    } else if (hb0 && ((hb0.x1 - hb0.x0) > fw0 * 0.62 || (hb0.y1 - hb0.y0) > fh0 * 0.68)) {
      const sc = Math.min(fw0 * 0.62 / Math.max(1, hb0.x1 - hb0.x0),
        fh0 * 0.68 / Math.max(1, hb0.y1 - hb0.y0));
      heroPaths = transform(heroPaths, sc, 0, 0, (hb0.x0 + hb0.x1) / 2, (hb0.y0 + hb0.y1) / 2);
    }
  }
  // Ground ordinary heroes on the place ground (never floating in a
  // relation box), and vary composition scene to scene: hero sits
  // left / centre / right by scene index instead of always centred.
  // Flying/underwater/above subjects keep their physical staging.
  if (!villageEnv && !captionHeroKey
    && !['space', 'deepwater', 'water'].includes(placeKind)
    && !(rel && ['depth', 'under', 'above', 'contains'].includes(rel.kind))
    && !/bird|butterfly|airplane|rocket|satellite|planet|moon|sun|cloud|fish|whale/i.test(heroLayer.name)) {
    const hb = bboxOf(heroPaths);
    const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
    if (hb) {
      const groundY = frame.y0 + fh * (placeKind === 'tech' || placeKind === 'science' ? 0.82 : 0.96);
      const shiftX = ((sceneIndex % 3) - 1) * fw * 0.07;
      const dx = Math.max(frame.x0 + fw * 0.04 - hb.x0,
        Math.min(frame.x1 - fw * 0.04 - hb.x1, shiftX));
      const dy = hb.y1 < groundY - fh * 0.04 ? groundY - hb.y1 : 0;
      if (dx || dy) heroPaths = transform(heroPaths, 1, dx, dy, (hb.x0 + hb.x1) / 2, hb.y1);
    }
  }
  heroPaths = styleTreatment(simplifyHuman(enrich(heroPaths, bg, 1, style)), style);
  if (secondaryPaths) secondaryPaths = styleTreatment(simplifyHuman(enrich(secondaryPaths, bg, 0.65, style)), style);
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
  const objectOnly = !rel && caption.trim().split(/\s+/).length <= 6
    && !/\b(village|field|pond|river|forest|city|street|home|kitchen|market|school|ocean|sea|mountain|garden|hut|canal|well)\b/i.test(caption)
    && sceneIndex % 3 === 2;
  if (objectOnly) {
    return { background: bg, texts: comp.texts, layers: [{
      name: heroLayer.name, paths: capPaths(heroPaths, 100),
      animation: 'zoom-in' as const, delay: 0.16,
    }] };
  }
  // Script decides the form (owner 2026-12-23): illustration is not
  // mandatory. When the director/script chooses a clean background,
  // no place illustration is forced behind the objects — one clean
  // field, objects arriving layer by layer on transparency.
  if (backgroundMode === 'clean') {
    return { background: bg, texts: comp.texts, layers: [
      L('Clean background', [gradField(d, bg, 0.18, 0.06)], 'fade', 0),
      ...(secondaryPaths
        ? [{ name: 'Secondary object', paths: capPaths(secondaryPaths, 80),
             animation: 'slide-up' as const, delay: 0.2, loop: 'float' as const }] : []),
      ...heroObjectLayers(heroLayer, heroPaths, caption, true),
    ] };
  }
  const spot = style?.visualType === 'editorial-spot';
  const poster = style?.visualType === 'poster-landscape';
  const spotPlace: VectorPath[] = spot && style ? [
    d.sky('#f3ecdd'),
    d.ellipse('Spot accent disc', 0.72, 0.3, 0.17, 0.17, mix(style.detail.accent, '#f3ecdd', 0.62)),
    d.blob('Spot arch', [[0.08,1.02],[0.08,0.42],[0.2,0.24],[0.38,0.18],[0.52,0.3],[0.54,1.02]], mix(style.detail.accent, '#f3ecdd', 0.82)),
    d.line('Spot ground line', [[0.04,0.88],[0.96,0.88]], style.detail.ink, 0.004),
  ] : [];
  const out: Layer[] = [
    L('Place background', /riverside-village/i.test(heroLayer.name) ? [] : spot ? spotPlace : capPaths(styleTreatment([
      ...place.back,
      ...art.back,
    ], style), 130), 'fade', 0),
    L('Midground context', spot || /riverside-village/i.test(heroLayer.name) ? [] : capPaths(styleTreatment([
      ...place.mid,
      // Few backgrounds (owner 2026-12-23): foreground framing folds
      // into this one midground instead of a third background layer.
      ...place.front,
      ...(riverbank?[d.blob('Place river beside bank',[[0,.77],[.21,.76],[.35,.79],[.23,.87],[.08,.98],[-.04,1.04]],mix(bg,'#3b8395',.65))]:[]),
      ...(heroBox && placeKind !== 'deepwater' && placeKind !== 'space' ? groundShadow(d, frame, heroBox, bg) : []),
    ], style), 120), 'slide-up', 0.1),
    // Secondary and support are their OWN layers (owner verdict
    // 2026-12-23: one layer per scene, no layer animation) so each
    // enters, drifts and lives independently of place and hero.
    ...(secondaryPaths && !(riverbank&&!/\b(?:crop|wheat|rice|harvest|sunflowers?)\b/i.test(caption))
      ? [{ name: `Secondary ${secondary?.name.replace(/^(Hero|Subject|World focus|Sentence details|Relation)\s+/i,'') ?? 'object'}`,
           paths: capPaths(secondaryPaths, 80), animation: 'slide-up' as const, delay: 0.2,
           loop: 'float' as const }] : []),
    ...(supportFinal.length && !(riverbank&&!/\b(?:crop|wheat|rice|harvest|sunflowers?)\b/i.test(caption))
      ? [{ name: 'Support context', paths: capPaths(supportFinal, 60),
           animation: 'fade' as const, delay: 0.24, loop: 'sway' as const }] : []),
    ...heroObjectLayers(heroLayer, heroPaths, caption,
      (villageEnv && !/riverside-village/i.test(heroLayer.name)) || placeKind === 'tech' || placeKind === 'science'),
  ];
  void frontPaths;
  if (poster && style && !/riverside-village/i.test(heroLayer.name) && !/deepwater|space|science|tech/.test(placeKind)) {
    out.push(L('Foreground frame', [
      ...d.pine('Poster foreground pine left', 0.03, 1.04, 0.52, style.palette.ground, style.palette.mid),
      ...d.pine('Poster foreground pine right', 0.98, 1.04, 0.44, style.palette.ground, style.palette.mid),
      ...d.leaf('Poster foreground leaf', 0.1, 0.97, 0.09, style.palette.mid, 1),
      ...d.leaf('Poster foreground leaf right', 0.9, 0.98, 0.08, style.palette.mid, -1),
    ], 'slide-up', 0.3));
  }
  const relationPaths = [...art.front];
  if (intention) {
    relationPaths.push(...intention.paths.filter(p => /slash/i.test(p.name)));
  }
  if (relationPaths.length) {
    out.push(L(relationLayer?.name
      ?? `Relation ${rel?.kind ?? intention?.name.replace(/^Intention\s+/i, '') ?? 'visual'}`,
      relationPaths, 'pop', 0.34));
  }
  return { background: spot ? '#f3ecdd' : style?.visualType === 'papercut' ? style.palette.sky : bg, texts: comp.texts, layers: out.filter(l => l.paths.length > 0) };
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
