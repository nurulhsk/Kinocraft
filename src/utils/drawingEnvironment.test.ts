import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import { SETTING_PALETTE_PRESETS, type SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';
import {
  BUILDING_KINDS, CLOUD_KINDS, ENVIRONMENT_KINDS, GROUND_KINDS, PARALLAX_BY_DEPTH,
  STREET_PROP_KINDS, TREE_SPECIES, WATER_KINDS,
  cloudBank, composeEnvironment, composeLayers, depthPalette, designedBuilding,
  designedCloud, designedTree, envLayer, flattenEnvironment, groundTexture,
  mountainRange, parallaxOffset, streetProp, waterWaves,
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
    assert.match(paths.map((p) => p.name).join('|'), /foam scallop/, `${kind} foam`);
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
      assert.equal(env.bg, PAL.sky, `${kind} bg from palette`);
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
