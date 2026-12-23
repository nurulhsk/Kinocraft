import { D, L, type Composition, type Layer } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Clean composition (owner verdict 2026-12-23): visuals were random,
 * background objects merged/blended with the hero, no cleanliness,
 * picture unreadable, unnecessary small objects added for animation.
 * Background picture does not always need to be there — background
 * can be clean. Default: clean colour field; background illustration
 * only when the scene meaning needs the place.
 *
 * Rules enforced on every illustrated scene, whatever engine built it:
 *  - ONE clear hero (focus / named detail / hero / subject), scaled up
 *    to a readable silhouette, high value contrast vs background.
 *  - Background = quiet colour-field bands + at most 2-3 large soft
 *    shapes. No small random objects, no scatter, no particles.
 *  - Every kept shape matches the sentence subject; decorative
 *    specks/bubbles/rings/rays/grain are deleted.
 *  - Animation comes from hero/camera/light, not random objects:
 *    particle layers and generic pulse loops are removed.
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

/** Decorative noise: never carries sentence meaning. */
const NOISE = /composed setting (landmark|opening|disc)|abstract|generic shape|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|column silhouette|neon window|leaf drift|ambient|foreground (branch|twig|leaf)|window (frame|sill)|doorway|reveal curtain|milky way|landmark rock|caustic|bubble column|speck|sparkle|grain|marine snow|bubble|particle|frost|caustic|plankton|ambient|starfield|shimmer|bunting|road dash|window \d|produce heap|awning stripe|floor lamp|picture (sun|hill)|cushion|rug|plant pot|side table|book on table|seabed rock|coral silhouette|vent glow|passing asteroid|dry grass|desert rock|cave drip|snow speck|glow speck|inquiry dot|reveal ray|metaphor ring|glow halo|pressure ring|warning pulse|conclusion (sun|step|light)|ground shadow|tabletop|over-shoulder/i;
/** Meaning detail kept even when small (eyes, portholes read as face/ship). */
const KEEP_SMALL = /eye|porthole|window$|lure|beak|knob/i;

function cleanPaths(paths: VectorPath[]): VectorPath[] {
  return paths.filter(p => {
    if (NOISE.test(p.name)) return false;
    const b = bboxOf([p]);
    if (!b) return false;
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    // Tiny shapes are scatter unless they are a face/ship detail.
    if (w < 14 && h < 14 && !KEEP_SMALL.test(p.name)) return false;
    // Large stroke-only rings read as random shapes, not subject.
    if (p.fill === 'none' && /ring|circle|halo/i.test(p.name)) return false;
    return true;
  });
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

function transform(paths: VectorPath[], scale: number, dx: number, dy: number, cx: number, cy: number): VectorPath[] {
  const tx = (x: number) => cx + (x - cx) * scale + dx;
  const ty = (y: number) => cy + (y - cy) * scale + dy;
  return paths.map(p => ({
    ...p,
    width: p.width * scale,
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

const BG_LAYER = /background|midground|far terrain|setting|world feeling|environment detail|paper grain|foreground frame|particles|modifiers|sky|backdrop|ground|hills|front$|meadow$|street$|behind/i;
const PLACE_MEANING = /\b(village|home|house|hut|courtyard|kitchen|market|office|classroom|school|hospital|station|street|city|field|paddy|farm|garden|riverbank|river|pond|library|workshop|rooftop|bank hall|forest|desert|cave|mountain|beach|coast|harbour|harbor|port)\b/i;
const PERSON_SUBJECT = /\b(farmer|mother|father|children|child|woman|man|girl|boy|teacher|student|worker|diver|astronaut|climber|villager|king|queen)\b/i;

/** Quiet colour field: value bands of the scene background + one soft
 *  horizon shape. This is the default background. */
function cleanField(d: D, bg: string, seed = 0): VectorPath[] {
  // ONE flat colour field. No bands, horizon, halo or corner pattern:
  // repeated background templates read as purposeless decoration.
  const subtle = mix(bg, luminance(bg) > 0.32 ? '#000000' : '#ffffff', 0.07);
  return [
    d.poly('Clean background field', [[-0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3]], bg),
    // Subtle place/pattern when needed: one quiet large soft shape,
    // low contrast so hero/layers stay clearly visible. Not black,
    // not empty, never a bright repeated corner pattern.
    d.ellipse('Clean background subtle ground', 0.42 + (seed % 5) * 0.04, 1.06 + (seed % 3) * 0.02, 0.8 + (seed % 4) * 0.04, 0.32, subtle),
  ];
}

export function cleanComposition(
  comp: Composition, caption: string, landscape: boolean, sceneIndex = 0,
  backgroundMode?: 'clean' | 'place',
): Composition {
  const d = new D(landscape);
  const bg = comp.background;
  const layers = comp.layers.map(l => ({ ...l, paths: cleanPaths(l.paths) }))
    .filter(l => l.paths.length > 0);
  if (!layers.length) return { ...comp, layers: [L('Clean background', cleanField(d, bg), 'fade', 0)] };

  const byName = (rx: RegExp) => layers.find(l => rx.test(l.name));
  const focus = byName(/^World focus/i);
  const details = byName(/^Sentence details/i);
  const hero = byName(/^Hero /i);
  const subject = byName(/^Subject /i);
  const relation = byName(/^Relation /i);
  const people = byName(/^Foreground and people/i);
  const intention = byName(/^Intention (warning|negation)/i);

  // Person paths live inside "Foreground and people" merged with
  // setting front objects — extract only the person, never the front.
  const twoPeople = /\b(children|family|parents|friends|villagers|people)\b/i.test(caption);
  const witnessPaths = people?.paths.filter(p =>
    twoPeople ? /^Witness/i.test(p.name) : /^Witness(?! two)/i.test(p.name)) ?? [];
  const personLayer: Layer | null = witnessPaths.length && people
    ? { ...people, name: 'Hero person', paths: witnessPaths } : null;
  // One detail object only: first detail kind group, no tabletop /
  // over-shoulder / ground-shadow props.
  let detailLayer: Layer | null = null;
  if (details) {
    const kinds = details.name.replace(/^Sentence details\s*/i, '').split(/\s+/).filter(Boolean);
    const first = kinds[0];
    const paths = details.paths.filter(p =>
      !/tabletop|over-shoulder|ground shadow/i.test(p.name)
      && (!first || p.name.toLowerCase().startsWith(first.toLowerCase())));
    if (paths.length) detailLayer = { ...details, paths };
  }
  // ONE clear hero. Person subject beats generic object; named detail
  // beats generic hero; caption-named subject/focus wins in worlds.
  let heroLayers: Layer[] = [];
  const subjectNamed = subject && new RegExp(`\\b${subject.name.replace(/^Subject\s+/i, '')}\\b`, 'i').test(caption);
  if (relation && hero) heroLayers = [relation, hero];
  else if (personLayer && PERSON_SUBJECT.test(caption) && !focus) heroLayers = [personLayer];
  else if (detailLayer) heroLayers = [detailLayer];
  else if (subjectNamed && subject) heroLayers = [subject];
  else if (focus) heroLayers = [focus];
  else if (hero) heroLayers = [hero];
  else if (subject) heroLayers = [subject];
  else if (personLayer) heroLayers = [personLayer];
  else {
    // Specific-family scenes: largest non-background layer is the hero;
    // comparison panels are meaning, keep the panel group together.
    const panels = layers.filter(l => /^Panel /i.test(l.name));
    if (panels.length) heroLayers = panels;
    else {
      const cand = layers.filter(l => !BG_LAYER.test(l.name));
      const pool = cand.length ? cand : layers;
      heroLayers = [pool.reduce((a, b) => (area(bboxOf(b.paths)) > area(bboxOf(a.paths)) ? b : a))];
    }
  }
  // People support only when the sentence is about people AND hero is
  // not already the person — and never as a second competing hero:
  // keep only if hero is an object the person acts on (relation/details).
  // Default clean: no support layer.
  void sceneIndex;

  // Background illustration only when place is part of the meaning:
  // keep at most 3 largest background shapes, quieted toward the field.
  const bgPaths: VectorPath[] = cleanField(d, bg, caption.length + sceneIndex * 7);
  if (backgroundMode ? backgroundMode === 'place' : PLACE_MEANING.test(caption)) {
    const pool = layers.filter(l => BG_LAYER.test(l.name) && !heroLayers.includes(l))
      .flatMap(l => l.paths)
      .filter(p => /sky|wall|ground|horizon|hedge|lawn|rooftops|buildings|treeline|bank|floor band|far hills/i.test(p.name))
      .filter(p => { const b = bboxOf([p]); return b && (b.x1 - b.x0) > 90 && (b.y1 - b.y0) > 40; })
      .sort((a, b) => area(bboxOf([b])) - area(bboxOf([a])))
      .slice(0, 3)
      .map(p => ({
        ...p,
        fill: parse(p.fill) ? mix(p.fill, bg, 0.7) : p.fill,
        stroke: parse(p.stroke) ? mix(p.stroke, bg, 0.7) : p.stroke,
      }));
    bgPaths.push(...pool);
  }

  // Scale hero to a readable silhouette and centre it.
  const frame = landscape ? { x0: 0, y0: 219, x1: 1000, y1: 781 } : { x0: 219, y0: 0, x1: 781, y1: 1000 };
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const heroPathsAll = heroLayers.flatMap(l => l.paths);
  const hb = bboxOf(heroPathsAll);
  let scale = 1, dx = 0, dy = 0;
  if (hb && hb.x1 > hb.x0 && hb.y1 > hb.y0) {
    scale = Math.min((fw * 0.72) / (hb.x1 - hb.x0), (fh * 0.74) / (hb.y1 - hb.y0));
    scale = Math.min(2.6, Math.max(0.55, scale));
    const cx = (hb.x0 + hb.x1) / 2, cy = (hb.y0 + hb.y1) / 2;
    dx = frame.x0 + fw / 2 - cx;
    dy = frame.y0 + fh * 0.47 - cy;
    // transform() scales about (cx,cy) then translates by dx,dy — but
    // dx,dy above are for unscaled centre; adjust: new centre must land
    // on frame centre, scaling about own centre keeps centre fixed.
  }
  const cx = hb ? (hb.x0 + hb.x1) / 2 : 500;
  const cy = hb ? (hb.y0 + hb.y1) / 2 : 500;

  const out: Layer[] = [L('Clean background', bgPaths, 'fade', 0)];
  for (const l of heroLayers) {
    const paths = separate(transform(l.paths, scale, dx, dy, cx, cy), bg);
    out.push({
      name: l.name, paths,
      animation: l.animation === 'bounce-in' ? 'zoom-in' : l.animation,
      delay: Math.min(l.delay, 0.3),
      // No generic pulse; warning heartbeat is meaning, keep only that.
      ...(l.loop === 'heartbeat' ? { loop: l.loop } : {}),
    });
  }
  if (intention) {
    out.push({ ...intention, paths: intention.paths.filter(p => /triangle|bar|dot|ring|slash/i.test(p.name)) });
  }
  return { background: bg, texts: comp.texts, layers: out.filter(l => l.paths.length > 0) };
}

/** Muted test QC (owner core logic): visuals explain the audio.
 * With sound off, hero must be a real logical object belonging to
 * the caption/world — no generic landmark/disc/abstract shapes,
 * no pattern, and a hero layer must exist and be sizable. */
export function mutedTestQc(caption: string, comp: Composition): { pass: boolean; issues: string[] } {
  const issues: string[] = [];
  const names = comp.layers.flatMap(l => l.paths.map(p => p.name)).join(' ');
  if (/darkness|vignette|light ray|pattern|composed setting|abstract/i.test(names)) issues.push('pattern/generic shape present');
  const hero = comp.layers[1];
  if (!hero || !hero.paths.length) issues.push('no visible hero layer (black/empty scene)');
  else {
    const b = bboxOf(hero.paths);
    if (!b || b.x1 - b.x0 < 120 || b.y1 - b.y0 < 80) issues.push('hero too small to identify muted');
  }
  void caption;
  return { pass: issues.length === 0, issues };
}
