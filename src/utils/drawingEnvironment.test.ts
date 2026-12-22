import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import { SETTING_PALETTE_PRESETS, type SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';
import {
  BUILDING_KINDS, CLOUD_KINDS, ENVIRONMENT_KINDS, GROUND_KINDS, PARALLAX_BY_DEPTH,
  STREET_PROP_KINDS, TREE_SPECIES, WATER_KINDS,
  cloudBank, composeEnvironment, composeLayers, depthPalette, designedBuilding,
  designedCloud, designedTree, envLayer, environmentKindForSentence,
  environmentPlan, flattenEnvironment, groundTexture, mountainRange,
  parallaxOffset, settingCoherenceViolations, streetProp,
  treeSpeciesForEnvironment, waterWaves,
} from './drawingEnvironment';

const PAL: SettingPalette = { ...SETTING_PALETTE_PRESETS.freshDaylight };
const sig = (paths: VectorPath[]) => JSON.stringify(paths.map((p) => [
  p.fill, p.stroke, p.closed, p.nodes.map((n) => [Math.round(n.x), Math.round(n.y)]),
]));

function assertFlatValid(paths: VectorPath[], label: string) {
  assert.ok(paths.length > 0, `${label} non-empty`);
  for (const p of paths) {
    assert.ok(p.nodes.length >= 2, `${label}: ${p.name} has nodes`);
    assert.match(p.fill, /^(#[0-9a-f]{6}|none)$/i, `${label}: ${p.name} flat fill`);
    assert.match(p.stroke, /^(#[0-9a-f]{6}|none)$/i, `${label}: ${p.name} flat stroke`);
    assert.equal(p.gradient, undefined, `${label}: ${p.name} no gradient`);
    assert.equal(p.shadow, undefined, `${label}: ${p.name} no shadow effect`);
    assert.equal(p.glow, undefined, `${label}: ${p.name} no glow effect`);
    assert.doesNotMatch(p.name, /text|label|caption/i, `${label}: ${p.name} no text`);
    for (const n of p.nodes) {
      assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000,
        `${label}: ${p.name} node in frame (${n.x},${n.y})`);
    }
  }
}

test('every tree species is designed, distinct and flat in both orientations', () => {
  for (const landscape of [true, false]) {
    const sigs = new Set<string>();
    for (const species of TREE_SPECIES) {
      const paths = designedTree(new D(landscape), species, PAL,
        { cx: 0.5, baseY: 0.9, height: 0.55, seed: 7 });
      assert.ok(paths.length >= 6, `${species} rich (${paths.length})`);
      assert.ok(paths.some((p) => /trunk/.test(p.name)), `${species} has trunk`);
      assert.ok(paths.some((p) => /shadow/.test(p.name)), `${species} ground shadow`);
      assertFlatValid(paths, species);
      sigs.add(sig(paths));
    }
    assert.equal(sigs.size, TREE_SPECIES.length, 'species silhouettes distinct');
  }
  // Species signatures: the details that make each one recognisable.
  const d = new D(true);
  const names = (s: typeof TREE_SPECIES[number]) =>
    designedTree(d, s, PAL, { cx: 0.5, baseY: 0.9, height: 0.5, seed: 2 }).map((p) => p.name).join('|');
  assert.match(names('pine'), /tier low.*tier top/);
  assert.match(names('palm'), /frond 6.*coconut/);
  assert.match(names('willow'), /hanging strand 9/);
  assert.match(names('banyan'), /aerial root 4/);
  assert.match(names('acacia'), /umbrella canopy/);
  assert.match(names('birch'), /pale trunk.*bark dash/);
  assert.match(names('blossom'), /blossom canopy.*falling petal/);
  assert.match(names('round'), /canopy light.*fruit/);
});

test('every building kind has roof, window grid, door and detail', () => {
  for (const landscape of [true, false]) {
    const sigs = new Set<string>();
    for (const kind of BUILDING_KINDS) {
      const paths = designedBuilding(new D(landscape), kind, PAL,
        { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4 });
      assert.ok(paths.length >= 16, `${kind} rich (${paths.length})`);
      const joined = paths.map((p) => p.name).join('|');
      assert.match(joined, /wall/, `${kind} wall`);
      assert.match(joined, /window 1/, `${kind} windows`);
      assert.match(joined, /window mullion/, `${kind} mullions`);
      assert.match(joined, /door knob/, `${kind} door knob`);
      assert.match(joined, /door step/, `${kind} door step`);
      assert.match(joined, /plinth/, `${kind} plinth`);
      assertFlatValid(paths, kind);
      sigs.add(sig(paths));
    }
    assert.equal(sigs.size, BUILDING_KINDS.length, 'building kinds distinct');
  }
  const d = new D(true);
  const names = (k: typeof BUILDING_KINDS[number]) =>
    designedBuilding(d, k, PAL, { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4 })
      .map((p) => p.name).join('|');
  assert.match(names('house'), /chimney.*gable roof.*roof tile/);
  assert.match(names('hut'), /thatch layer 3/);
  assert.match(names('apartment'), /parapet.*balcony/);
  assert.match(names('tower'), /antenna mast.*beacon/);
  assert.match(names('shop'), /blank fascia.*awning stripe 4/);
  // More floors → more windows; lit ratio is honoured deterministically.
  const winCount = (floors: number) => designedBuilding(d, 'apartment', PAL,
    { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4, floors })
    .filter((p) => / window \d+$/.test(p.name)).length;
  assert.equal(winCount(2), 6);
  assert.equal(winCount(4), 12);
  const allLit = designedBuilding(d, 'tower', PAL,
    { x: 0.3, baseY: 0.9, width: 0.3, height: 0.6, seed: 4, litRatio: 1 });
  const noneLit = designedBuilding(d, 'tower', PAL,
    { x: 0.3, baseY: 0.9, width: 0.3, height: 0.6, seed: 4, litRatio: 0 });
  assert.notEqual(sig(allLit), sig(noneLit), 'lit ratio changes windows');
});

test('mountains: ridge, facets, snow caps; snow can be turned off', () => {
  for (const landscape of [true, false]) {
    const paths = mountainRange(new D(landscape), PAL, { baseY: 0.6, height: 0.42, seed: 3, peaks: 5 });
    const joined = paths.map((p) => p.name).join('|');
    assert.match(joined, /ridge silhouette/);
    assert.match(joined, /facet shade 5/);
    assert.match(joined, /snow cap/);
    assert.match(joined, /foothill band/);
    assertFlatValid(paths, 'mountains');
    // Ridge spans the full frame width.
    const xs = paths[0].nodes.map((n) => n.x);
    const dd = new D(landscape);
    assert.ok(Math.max(...xs) - Math.min(...xs) > dd.W * 0.95, 'ridge spans frame');
  }
  const noSnow = mountainRange(new D(true), PAL, { baseY: 0.6, height: 0.3, seed: 3, snow: false });
  assert.ok(!noSnow.some((p) => /snow/.test(p.name)), 'snow off');
  const a = mountainRange(new D(true), PAL, { baseY: 0.6, height: 0.4, seed: 1 });
  const b = mountainRange(new D(true), PAL, { baseY: 0.6, height: 0.4, seed: 9 });
  assert.notEqual(sig(a), sig(b), 'seed varies ridge');
});

test('cloud family: five distinct kinds plus a bank row', () => {
  const sigs = new Set<string>();
  for (const kind of CLOUD_KINDS) {
    const paths = designedCloud(new D(true), kind, PAL, { cx: 0.5, cy: 0.2, scale: 0.1, seed: 2 });
    assert.ok(paths.length >= 3, `${kind} cloud rich`);
    assertFlatValid(paths, `${kind} cloud`);
    sigs.add(sig(paths));
  }
  assert.equal(sigs.size, CLOUD_KINDS.length, 'cloud kinds distinct');
  const bank = cloudBank(new D(true), PAL, { seed: 5, count: 4 });
  assert.ok(bank.length >= 12, 'cloud bank rich');
  assertFlatValid(bank, 'cloud bank');
  assert.notEqual(sig(cloudBank(new D(true), PAL, { seed: 1 })),
    sig(cloudBank(new D(true), PAL, { seed: 8 })), 'bank varies by seed');
});

test('ground textures: flat pattern per kind, distinct, density scales', () => {
  const sigs = new Set<string>();
  for (const kind of GROUND_KINDS) {
    const paths = groundTexture(new D(true), kind, PAL, { y: 0.72, seed: 6 });
    assert.ok(paths.length >= 10, `${kind} pattern rich (${paths.length})`);
    assert.match(paths[0].name, /band/, `${kind} ground band first`);
    assertFlatValid(paths, `${kind} ground`);
    sigs.add(sig(paths));
  }
  assert.equal(sigs.size, GROUND_KINDS.length, 'ground kinds distinct');
  const d = new D(true);
  const names = (k: typeof GROUND_KINDS[number]) =>
    groundTexture(d, k, PAL, { y: 0.72, seed: 6 }).map((p) => p.name).join('|');
  assert.match(names('grass'), /tuft/);
  assert.match(names('dirt'), /speck.*crack/);
  assert.match(names('paved'), /slab seam/);
  assert.match(names('sand'), /ripple/);
  assert.match(names('snow'), /drift.*sparkle/);
  assert.match(names('field-rows'), /crop row 7.*crop dot/);
  const sparse = groundTexture(d, 'grass', PAL, { y: 0.72, seed: 6, density: 0.5 });
  const dense = groundTexture(d, 'grass', PAL, { y: 0.72, seed: 6, density: 2 });
  assert.ok(dense.length > sparse.length, 'density scales pattern');
  // Portrait stays valid too.
  assertFlatValid(groundTexture(new D(false), 'grass', PAL, { y: 0.72, seed: 6 }), 'portrait grass');
});

test('water waves: crests, foam, reflections; pond rings and lilies', () => {
  const sigs = new Set<string>();
  for (const kind of WATER_KINDS) {
    const paths = waterWaves(new D(true), kind, PAL, { y: 0.55, seed: 4 });
    assert.ok(paths.length >= 12, `${kind} water rich (${paths.length})`);
    // Foam belongs to a shore: river/pond banks foam, open sea/lake
    // running to the frame bottom must NOT foam on the horizon.
    if (kind === 'river' || kind === 'pond') {
      assert.match(paths.map((p) => p.name).join('|'), /foam scallop/, `${kind} shore foam`);
    } else {
      assert.doesNotMatch(paths.map((p) => p.name).join('|'), /foam/, `${kind} no horizon foam`);
      assert.match(paths.map((p) => p.name).join('|'), /horizon line/, `${kind} horizon`);
    }
    assertFlatValid(paths, `${kind} water`);
    sigs.add(sig(paths));
  }
  assert.equal(sigs.size, WATER_KINDS.length, 'water kinds distinct');
  const d = new D(true);
  assert.match(waterWaves(d, 'sea', PAL, { y: 0.5, seed: 4 }).map((p) => p.name).join('|'),
    /wave crest 4-/);
  assert.match(waterWaves(d, 'lake', PAL, { y: 0.5, seed: 4 }).map((p) => p.name).join('|'),
    /reflection dash/);
  assert.match(waterWaves(d, 'pond', PAL, { y: 0.5, seed: 4 }).map((p) => p.name).join('|'),
    /ripple ring 3.*lily pad.*lily flower/);
});

test('street props: eight distinct designed props', () => {
  const sigs = new Set<string>();
  for (const kind of STREET_PROP_KINDS) {
    const paths = streetProp(new D(true), kind, PAL, { cx: 0.5, baseY: 0.95, height: 0.3, seed: 3 });
    assert.ok(paths.length >= 5, `${kind} prop rich (${paths.length})`);
    assertFlatValid(paths, `${kind} prop`);
    sigs.add(sig(paths));
  }
  assert.equal(sigs.size, STREET_PROP_KINDS.length, 'props distinct');
  const d = new D(true);
  const names = (k: typeof STREET_PROP_KINDS[number]) =>
    streetProp(d, k, PAL, { cx: 0.5, baseY: 0.95, height: 0.3, seed: 3 }).map((p) => p.name).join('|');
  assert.match(names('lamp'), /glow disc.*bulb/);
  assert.match(names('bench'), /back slat.*seat slat/);
  assert.match(names('hydrant'), /dome cap.*side cap/);
  assert.match(names('signpost'), /blank board right.*blank board left/);
  assert.match(names('bus-stop'), /roof.*back panel.*bench slat/);
  assert.match(names('fence'), /picket 6/);
  const unlit = streetProp(d, 'lamp', PAL, { cx: 0.5, baseY: 0.95, height: 0.3, lit: false });
  assert.ok(!unlit.some((p) => /glow/.test(p.name)), 'lamp can be unlit');
});

test('depth palette gives aerial perspective; parallax factors ordered', () => {
  assert.ok(PARALLAX_BY_DEPTH.background < PARALLAX_BY_DEPTH.midground);
  assert.ok(PARALLAX_BY_DEPTH.midground < PARALLAX_BY_DEPTH.foreground);
  assert.equal(parallaxOffset('foreground', 0.2), -0.2);
  assert.ok(Math.abs(parallaxOffset('background', 0.2)) < 0.05);
  const back = depthPalette(PAL, 'background');
  assert.notEqual(back.mid, PAL.mid, 'background tinted toward sky');
  assert.equal(depthPalette(PAL, 'midground'), PAL, 'midground untouched');
  assert.notEqual(depthPalette(PAL, 'foreground').mid, PAL.mid, 'foreground deepened');
  // Same tree on different planes renders in different flat colours.
  const d = new D(true);
  const at = (depth: 'background' | 'foreground') =>
    designedTree(d, 'round', PAL, { cx: 0.5, baseY: 0.9, height: 0.5, seed: 2, depth });
  assert.notEqual(sig(at('background')), sig(at('foreground')), 'depth changes colour');
});

test('composeLayers sorts back-to-front and merges same-depth planes', () => {
  const d = new D(true);
  const front = envLayer('props', 'foreground',
    streetProp(d, 'bench', PAL, { cx: 0.5, baseY: 0.95, height: 0.2 }));
  const back = envLayer('sky', 'background', cloudBank(d, PAL, { seed: 2 }));
  const mid = envLayer('trees', 'midground',
    designedTree(d, 'pine', PAL, { cx: 0.5, baseY: 0.9, height: 0.5 }));
  const env = composeLayers(PAL.sky, [front, back, mid]);
  assert.deepEqual(env.layers.map((l) => l.depth), ['background', 'midground', 'foreground']);
  assert.deepEqual(env.layers.map((l) => l.parallax),
    [PARALLAX_BY_DEPTH.background, PARALLAX_BY_DEPTH.midground, PARALLAX_BY_DEPTH.foreground]);
  assert.equal(env.background.paths.length, back.paths.length);
  assert.equal(flattenEnvironment(env).length,
    back.paths.length + mid.paths.length + front.paths.length);
  assert.equal(env.bg, PAL.sky);
});

test('every environment preset is a rich layered scene, distinct and deterministic', () => {
  for (const landscape of [true, false]) {
    const sigs = new Set<string>();
    for (const kind of ENVIRONMENT_KINDS) {
      const env = composeEnvironment(new D(landscape), kind, PAL, 7);
      assert.deepEqual(env.layers.map((l) => l.depth),
        ['background', 'midground', 'foreground'], `${kind} layer order`);
      assert.ok(env.background.paths.length >= 8, `${kind} background rich`);
      assert.ok(env.midground.paths.length >= 10, `${kind} midground rich`);
      assert.ok(env.foreground.paths.length >= 10, `${kind} foreground rich`);
      const all = flattenEnvironment(env);
      assert.ok(all.length >= 40, `${kind} total paths (${all.length})`);
      assert.equal(env.bg, environmentPlan(kind).sky ? PAL.sky : PAL.wall,
        `${kind} bg: sky outdoors, wall indoors`);
      assertFlatValid(all, `${kind} preset`);
      sigs.add(sig(all));
    }
    assert.equal(sigs.size, ENVIRONMENT_KINDS.length, 'presets distinct');
  }
  // Deterministic per seed, varied across seeds.
  const a = composeEnvironment(new D(true), 'village', PAL, 11);
  const b = composeEnvironment(new D(true), 'village', PAL, 11);
  const c = composeEnvironment(new D(true), 'village', PAL, 23);
  assert.equal(sig(flattenEnvironment(a)), sig(flattenEnvironment(b)), 'same seed same scene');
  assert.notEqual(sig(flattenEnvironment(a)), sig(flattenEnvironment(c)), 'seed varies scene');
});

test('palette drives mood: same preset, different preset palettes, different fills', () => {
  const day = composeEnvironment(new D(true), 'village',
    { ...SETTING_PALETTE_PRESETS.freshDaylight }, 5);
  const dusk = composeEnvironment(new D(true), 'village',
    { ...SETTING_PALETTE_PRESETS.duskViolet }, 5);
  assert.notEqual(sig(flattenEnvironment(day)), sig(flattenEnvironment(dusk)));
  assert.equal(day.bg, SETTING_PALETTE_PRESETS.freshDaylight.sky);
  assert.equal(dusk.bg, SETTING_PALETTE_PRESETS.duskViolet.sky);
  // Geometry identical, only colour follows the palette.
  const geom = (env: ReturnType<typeof composeEnvironment>) => JSON.stringify(
    flattenEnvironment(env).map((p) => p.nodes.map((n) => [Math.round(n.x), Math.round(n.y)])));
  assert.equal(geom(day), geom(dusk), 'palette changes colour, not drawing');
});

/* ---------------- round 2: setting coherence ---------------- */

const bbox = (paths: VectorPath[], rx: RegExp) => {
  const nodes = paths.filter((p) => rx.test(p.name)).flatMap((p) => p.nodes);
  return {
    x0: Math.min(...nodes.map((n) => n.x)), x1: Math.max(...nodes.map((n) => n.x)),
    y0: Math.min(...nodes.map((n) => n.y)), y1: Math.max(...nodes.map((n) => n.y)),
  };
};
/** Landscape frame fractions from node coords (D(true): 1000x562 at y+219). */
const yFrac = (y: number) => (y - 219) / 562;

test('coherence: every preset obeys its plan, both orientations', () => {
  for (const landscape of [true, false]) {
    for (const kind of ENVIRONMENT_KINDS) {
      const env = composeEnvironment(new D(landscape), kind, PAL, 7);
      assert.deepEqual(settingCoherenceViolations(kind, flattenEnvironment(env)), [],
        `${kind} has no forbidden elements`);
      const plan = environmentPlan(kind);
      assert.ok(plan.horizonY > 0.3 && plan.horizonY < 0.85, `${kind} horizon placed`);
      assert.equal(plan.sky, plan.cloudKind !== null, `${kind} clouds only under sky`);
      if (!plan.sky) assert.deepEqual(plan.treeSpecies, [], `${kind} no indoor trees`);
    }
  }
  assert.deepEqual(treeSpeciesForEnvironment('sea'), []);
  assert.deepEqual(treeSpeciesForEnvironment('coast'), ['palm']);
  // Plan copies are safe to mutate.
  const plan = environmentPlan('village');
  plan.forbidden.length = 0;
  assert.ok(environmentPlan('village').forbidden.length > 0);
});

test('coherence: sea is water to a straight horizon — no land/fence/tent/tree', () => {
  const env = composeEnvironment(new D(true), 'sea', PAL, 3);
  const all = flattenEnvironment(env);
  const names = all.map((p) => p.name).join('|');
  assert.match(names, /Open sea horizon line/);
  assert.match(names, /Open sea wave crest 4-/);
  assert.doesNotMatch(names, /fence|tent|hut|tree|building|grass|land|road|planter|bush/i);
  // Horizon line is dead straight at the plan horizon.
  const horizon = all.find((p) => p.name === 'Open sea horizon line')!;
  for (const n of horizon.nodes) assert.ok(Math.abs(yFrac(n.y) - 0.44) < 0.01, 'straight horizon');
  // Water band spans horizon to frame bottom.
  const band = bbox(all, /^Open sea band$/);
  assert.ok(Math.abs(yFrac(band.y0) - 0.44) < 0.01 && yFrac(band.y1) > 0.98, 'water plane');
  assert.equal(environmentPlan('sea').groundPlane, 'water');
});

test('coherence: interior and bank are wall + floor — no road/sky/cloud/tree', () => {
  for (const kind of ['interior', 'bank-interior'] as const) {
    const env = composeEnvironment(new D(true), kind, PAL, 3);
    const all = flattenEnvironment(env);
    const names = all.map((p) => p.name).join('|');
    assert.match(names, /wall plane/);
    assert.match(names, /floor plane/);
    assert.match(names, /skirting line/);
    assert.match(names, /floorboard seam/);
    assert.doesNotMatch(names, /road|cloud|tree|sky|street|wave|fence|grass|asphalt/i);
    assert.equal(env.bg, PAL.wall, `${kind} bg is wall, not sky`);
    assert.equal(environmentPlan(kind).groundPlane, 'floor');
    // Skirting sits exactly on the wall/floor join (the plan horizon).
    const skirt = all.find((p) => /skirting line$/.test(p.name))!;
    for (const n of skirt.nodes) {
      assert.ok(Math.abs(yFrac(n.y) - environmentPlan(kind).horizonY) < 0.01, 'floor line');
    }
  }
  const bank = flattenEnvironment(composeEnvironment(new D(true), 'bank-interior', PAL, 3));
  assert.match(bank.map((p) => p.name).join('|'), /counter body.*queue rope/s);
  const home = flattenEnvironment(composeEnvironment(new D(true), 'interior', PAL, 3));
  assert.match(home.map((p) => p.name).join('|'), /sofa back.*rug/s);
});

test('coherence: village earth path, city road plane, objects stand on their plane', () => {
  const village = flattenEnvironment(composeEnvironment(new D(true), 'village', PAL, 5));
  const vNames = village.map((p) => p.name).join('|');
  assert.match(vNames, /Earth path/);
  assert.match(vNames, /stepping stone/);
  assert.doesNotMatch(vNames, /asphalt|road dash|tower|shop/i);
  // Earth path narrows toward the horizon (perspective plane logic).
  const path = village.find((p) => p.name === 'Earth path')!;
  const topW = Math.abs(path.nodes[1].x - path.nodes[0].x);
  const botW = Math.abs(path.nodes[2].x - path.nodes[3].x);
  assert.ok(botW > topW * 3, 'path widens toward viewer');
  assert.ok(Math.abs(yFrac(path.nodes[0].y) - 0.62) < 0.01, 'path starts at horizon');

  const city = flattenEnvironment(composeEnvironment(new D(true), 'city-street', PAL, 5));
  const cNames = city.map((p) => p.name).join('|');
  assert.match(cNames, /sidewalk plane.*asphalt road plane.*curb line.*road dash/s);
  assert.doesNotMatch(cNames, /grass tuft|hut|thatch|earth path/i);
  // Apartment wall bottom = curb line: building stands on the sidewalk.
  const wall = bbox(city, /^City apartment left wall$/);
  assert.ok(Math.abs(yFrac(wall.y1) - 0.8) < 0.02, 'building base on sidewalk');

  // Coast: palms/hut stand on dry sand below the shoreline, not in sea.
  const coast = flattenEnvironment(composeEnvironment(new D(true), 'coast', PAL, 5));
  assert.doesNotMatch(coast.map((p) => p.name).join('|'), /fence|planter|bush|signpost|tent/i);
  const palm = bbox(coast, /^Coast palm left curved trunk$/);
  assert.ok(yFrac(palm.y1) > 0.9, 'palm planted in sand');
  // Mountain lake: hut/pines on the near shore, below the water band.
  const lake = flattenEnvironment(composeEnvironment(new D(true), 'mountain-lake', PAL, 5));
  assert.doesNotMatch(lake.map((p) => p.name).join('|'), /fence|planter|road/i);
  const hut = bbox(lake, /^Lake shore hut wall$/);
  assert.ok(yFrac(hut.y1) > 0.9, 'hut on shore, not in lake');
});

test('coherence: quiet backgrounds — one cloud family, at most two clouds', () => {
  for (const kind of ENVIRONMENT_KINDS) {
    const all = flattenEnvironment(composeEnvironment(new D(true), kind, PAL, 9));
    const cloudNames = all.map((p) => p.name).filter((n) => n.includes('cloud bank'));
    const families = new Set(cloudNames.map((n) => n.split(' ')[2]));
    const clouds = new Set(cloudNames.map((n) => n.split(' ').slice(2, 4).join(' ')));
    assert.ok(families.size <= 1, `${kind} one cloud family (${[...families]})`);
    assert.ok(clouds.size <= 2, `${kind} quiet sky (${clouds.size} clouds)`);
  }
  // A bank is one family even when the caller asks for huge scale:
  // scale and height are clamped so clouds cannot fill the sky.
  const bank = cloudBank(new D(true), PAL, { seed: 2, count: 4, scale: 0.42, cy: 0.5 });
  const kinds = new Set(bank.map((p) => p.name.split(' ')[2]));
  assert.equal(kinds.size, 1, 'bank single family');
  const bb = bbox(bank, /cloud bank/);
  assert.ok(yFrac(bb.y1) < 0.42, `clouds stay in upper sky (${yFrac(bb.y1)})`);
  assert.ok(cloudBank(new D(true), PAL, { count: 99 }).length
    <= cloudBank(new D(true), PAL, { count: 4 }).length, 'count clamped');
});

test('matched parts: building windows never overlap the door; thatch widens down', () => {
  const d = new D(true);
  for (const kind of BUILDING_KINDS) {
    const paths = designedBuilding(d, kind, PAL,
      { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4 });
    const win = bbox(paths, / window \d+$/);
    const door = bbox(paths, / door$/);
    const overlap = win.x0 < door.x1 && door.x0 < win.x1 && win.y0 < door.y1 && door.y0 < win.y1;
    assert.equal(overlap, false, `${kind} windows clear of door`);
  }
  const hut = designedBuilding(d, 'hut', PAL,
    { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4 });
  const widths = [1, 2, 3].map((i) => {
    const b = bbox(hut, new RegExp(`thatch layer ${i}$`));
    return b.x1 - b.x0;
  });
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2], 'thatch layers widen downward');
  const house = designedBuilding(d, 'house', PAL,
    { x: 0.3, baseY: 0.9, width: 0.34, height: 0.55, seed: 4 });
  assert.match(house.map((p) => p.name).join('|'), /chimney cap.*roof eave line/s);
});

test('matched parts: trees planted with root flare, fruit inside canopy', () => {
  const d = new D(true);
  for (const species of TREE_SPECIES) {
    const paths = designedTree(d, species, PAL, { cx: 0.5, baseY: 0.9, height: 0.55, seed: 7 });
    assert.match(paths.map((p) => p.name).join('|'), /root flare 1.*root flare 2/s, species);
  }
  const round = designedTree(d, 'round', PAL, { cx: 0.5, baseY: 0.9, height: 0.55, seed: 7 });
  const canopy = bbox(round, /canopy( shade| light| right)?$/);
  const fruit = bbox(round, /fruit \d+$/);
  assert.ok(fruit.x0 >= canopy.x0 && fruit.x1 <= canopy.x1
    && fruit.y0 >= canopy.y0 && fruit.y1 <= canopy.y1, 'fruit inside canopy');
});

test('ground plane logic: straight horizon, centre kept clear, band optional', () => {
  const d = new D(true);
  const paved = groundTexture(d, 'paved', PAL, { y: 0.72, seed: 6 });
  const band = paved.find((p) => /band$/.test(p.name))!;
  assert.ok(Math.abs(yFrac(Math.min(...band.nodes.map((n) => n.y))) - 0.72) < 0.01,
    'paved plane meets horizon exactly');
  assert.match(paved.map((p) => p.name).join('|'), /horizon line/);
  const cleared = groundTexture(d, 'grass', PAL,
    { y: 0.8, seed: 6, density: 2, clearCentre: 0.2, band: false });
  assert.ok(!cleared.some((p) => /band$/.test(p.name)), 'band:false adds marks only');
  for (const tuft of cleared.filter((p) => /tuft/.test(p.name))) {
    const cx = tuft.nodes.reduce((a, n) => a + n.x, 0) / tuft.nodes.length / 1000;
    assert.ok(Math.abs(cx - 0.5) > 0.06, `centre clear of tufts (${cx})`);
  }
  // Water reflection dashes share one column under the sun.
  const sea = waterWaves(d, 'sea', PAL, { y: 0.44, seed: 4, sunX: 0.78 });
  for (const dash of sea.filter((p) => /reflection dash/.test(p.name))) {
    const cx = dash.nodes.reduce((a, n) => a + n.x, 0) / dash.nodes.length / 1000;
    assert.ok(Math.abs(cx - 0.78) < 0.03, `reflection column aligned (${cx})`);
  }
  // Foam appears where the sea band ends at a shoreline.
  const shore = waterWaves(d, 'sea', PAL, { y: 0.42, bottomY: 0.76, seed: 4 });
  const foam = bbox(shore, /foam scallop/);
  assert.ok(yFrac(foam.y0) > 0.7, 'foam at shoreline, not horizon');
});

test('sentence → coherent setting: sea beats village, bank beats road', () => {
  assert.equal(environmentKindForSentence('The boat crossed the sea at dawn'), 'sea');
  assert.equal(environmentKindForSentence('In the village by the sea, she waited'), 'sea');
  assert.equal(environmentKindForSentence('He deposited money in the bank'), 'bank-interior');
  assert.equal(environmentKindForSentence('The road to the bank was long'), 'bank-interior');
  assert.equal(environmentKindForSentence('They sat on the riverbank'), 'riverbank');
  assert.equal(environmentKindForSentence('She cooked in the kitchen'), 'interior');
  assert.equal(environmentKindForSentence('A quiet village morning'), 'village');
  assert.equal(environmentKindForSentence('Traffic filled the city street'), 'city-street');
  assert.equal(environmentKindForSentence('Waves washed the beach'), 'coast');
  assert.equal(environmentKindForSentence('সমুদ্রের ঢেউ উঠল'), 'sea');
  assert.equal(environmentKindForSentence('ग्राम में सुबह हुई'), null); // ग्राम not in word list
  assert.equal(environmentKindForSentence('गाँव में सुबह हुई'), 'village');
  assert.equal(environmentKindForSentence('ব্যাংকে টাকা রাখল'), 'bank-interior');
  assert.equal(environmentKindForSentence('No sea could stop him, the village slept'), 'village');
  assert.equal(environmentKindForSentence('Time changes everything'), null);
  assert.equal(environmentKindForSentence(''), null);
});
