import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import { HEROES_A } from './sentenceHeroesA';
import { HEROES_B } from './sentenceHeroesB';
import { HEROES_C } from './sentenceHeroesC';
import {
  enrichHero, heroDetailPaths, resolveHeroDetailFamily,
  HERO_DETAIL_FAMILIES, type HeroDetailShape,
} from './drawingHeroDetail';

const ALL = [...Object.keys(HEROES_A), ...Object.keys(HEROES_B), ...Object.keys(HEROES_C)];
const PALETTE = {
  sky: '#eef1f6', far: '#b9c4d6', mid: '#5b6b82',
  ground: '#2e3a4a', accent: '#e8a13a', wall: '#f7f8fa',
};
const HEX = /^#[0-9a-f]{6}$/i;

function coords(s: HeroDetailShape): [number, number][] {
  switch (s.kind) {
    case 'ellipse': return [[s.u - s.ru, s.v - s.rv], [s.u + s.ru, s.v + s.rv]];
    case 'rect': return [[s.u, s.v - s.h], [s.u + s.w, s.v]];
    case 'sparkle': return [[s.u - s.r, s.v - s.r], [s.u + s.r, s.v + s.r]];
    default: return s.points;
  }
}

test('every hero family in sets A/B/C has a curated detail recipe', () => {
  assert.equal(ALL.length, 54);
  assert.deepEqual([...HERO_DETAIL_FAMILIES].sort(), [...ALL].sort());
});

test('standard density raises detail without clutter, for every family and variant', () => {
  for (const family of ALL) {
    for (const variant of [0, 1, 2]) {
      const shapes = enrichHero(family, PALETTE, { variant });
      assert.ok(shapes.length >= 6 && shapes.length <= 22,
        `${family} v${variant}: ${shapes.length} shapes`);
      const light = enrichHero(family, PALETTE, { variant, density: 'light' });
      const rich = enrichHero(family, PALETTE, { variant, density: 'rich' });
      assert.ok(light.length >= 3, `${family} v${variant}: light core ${light.length}`);
      assert.ok(light.length <= shapes.length && shapes.length <= rich.length,
        `${family} v${variant}: density ordering`);
      assert.ok(rich.length <= 30, `${family} v${variant}: rich ${rich.length}`);
      // Names unique within a family so layers stay addressable.
      assert.equal(new Set(shapes.map((s) => s.name)).size, shapes.length,
        `${family} v${variant}: duplicate shape names`);
      // At least one matched overlay and (almost always) a prop/texture.
      assert.ok(shapes.some((s) => s.tier === 1), `${family}: no tier-1 overlay`);
    }
  }
});

test('shapes stay inside the hero box and are flat, label-free planes', () => {
  for (const family of ALL) {
    for (const variant of [0, 1, 2]) {
      for (const s of enrichHero(family, PALETTE, { variant, density: 'rich' })) {
        assert.ok(['ellipse', 'rect', 'poly', 'blob', 'line', 'sparkle'].includes(s.kind),
          `${family}: unexpected kind ${s.kind} (no text shapes allowed)`);
        for (const [u, v] of coords(s)) {
          assert.ok(u >= -1.08 && u <= 1.08, `${family} ${s.name}: u=${u}`);
          assert.ok(v >= -0.03 && v <= 1.14, `${family} ${s.name}: v=${v}`);
        }
        if (s.kind === 'line') {
          assert.match(s.stroke, HEX, `${family} ${s.name} stroke`);
          assert.ok(s.width > 0 && s.width <= 0.06, `${family} ${s.name} width`);
          assert.ok(s.points.length >= 2);
        } else {
          assert.ok(s.fill === 'none' || HEX.test(s.fill), `${family} ${s.name} fill ${s.fill}`);
        }
        if (s.kind === 'ellipse' && s.stroke) assert.match(s.stroke, HEX);
        // No gradient / 3D fields may sneak into a descriptor.
        assert.ok(!('gradient' in s) && !('shadow' in s) && !('text' in s));
      }
    }
  }
});

test('aliases resolve, unknown families return no invented clutter', () => {
  assert.equal(resolveHeroDetailFamily('house'), 'village-home');
  assert.equal(resolveHeroDetailFamily('phone'), 'smartphone');
  assert.equal(resolveHeroDetailFamily('chart-growth'), 'chart-growth');
  assert.equal(resolveHeroDetailFamily('no-such-hero'), null);
  assert.deepEqual(enrichHero('house', PALETTE), enrichHero('village-home', PALETTE));
  assert.deepEqual(enrichHero('phone', PALETTE), enrichHero('smartphone', PALETTE));
  assert.deepEqual(enrichHero('abstract-arch-sun', PALETTE), []);
  assert.deepEqual(enrichHero('', PALETTE), []);
});

test('palette tints detail; invalid colours fall back instead of leaking', () => {
  const warm = enrichHero('crowd', { ...PALETTE, accent: '#ff0000' });
  assert.ok(warm.some((s) => s.kind !== 'line' && s.fill === '#ff0000'),
    'accent should reach the banner prop');
  const broken = enrichHero('crowd', { accent: 'red;evil', ink: 'url(x)' });
  for (const s of broken) {
    const paint = s.kind === 'line' ? s.stroke : s.fill;
    assert.ok(paint === 'none' || HEX.test(paint), `bad paint ${paint}`);
  }
  // Palette object is not mutated.
  const pal = { ...PALETTE };
  enrichHero('bank', pal);
  assert.deepEqual(pal, PALETTE);
  // Deterministic.
  assert.deepEqual(enrichHero('rocket', PALETTE), enrichHero('rocket', PALETTE));
});

test('matched overlays sit on the parts the heroes draw', () => {
  // Rocket band rivets: band spans v 0.35..0.43 in variant 0.
  const rocket = enrichHero('rocket', PALETTE, { variant: 0 });
  const rivets = rocket.filter((s) => s.name.startsWith('Band rivet'));
  assert.equal(rivets.length, 5);
  for (const r of rivets) {
    assert.equal(r.kind, 'ellipse');
    if (r.kind === 'ellipse') assert.ok(Math.abs(r.v - 0.39) < 0.001 && Math.abs(r.u) <= 0.16);
  }
  // Variant 2 has portholes instead of one window.
  const rocket2 = enrichHero('rocket', PALETTE, { variant: 2 });
  assert.ok(rocket2.some((s) => s.name.startsWith('Porthole shine')));
  assert.ok(!rocket2.some((s) => s.name === 'Window reflection'));

  // Bank fluting x positions are the four column centres.
  const fluting = enrichHero('bank', PALETTE).filter((s) => s.name.startsWith('Column fluting'));
  assert.deepEqual(
    fluting.map((s) => (s.kind === 'line' ? s.points[0][0] : NaN)),
    [-0.34, -0.14, 0.14, 0.34]);

  // Phone reflection stays inside the screen rect (-0.225..0.225, 0.07..0.93);
  // the foldable variant gets hinge rivets instead.
  const phone = enrichHero('smartphone', PALETTE, { variant: 0 });
  const refl = phone.find((s) => s.name === 'Screen reflection');
  assert.ok(refl && refl.kind === 'poly');
  if (refl?.kind === 'poly') {
    for (const [u, v] of refl.points) {
      assert.ok(u >= -0.225 && u <= 0.225 && v >= 0.07 && v <= 0.93, `reflection ${u},${v}`);
    }
  }
  const fold = enrichHero('smartphone', PALETTE, { variant: 2 });
  assert.ok(fold.some((s) => s.name.startsWith('Hinge rivet')));
  assert.ok(!fold.some((s) => s.name === 'Screen reflection'));

  // Cow (v0) gets a bell overlay; goat (v1) gets beard/horn detail.
  assert.ok(enrichHero('cow-goat', PALETTE, { variant: 0 })
    .some((s) => s.name === 'Bell shine'));
  assert.ok(enrichHero('cow-goat', PALETTE, { variant: 1 })
    .some((s) => s.name === 'Beard stroke'));

  // Fish scale arcs in v0, puffer cheek in v2; microscope flask skipped in v2
  // (the hero already draws a petri dish there).
  assert.ok(enrichHero('fish', PALETTE, { variant: 0 })
    .some((s) => s.name.startsWith('Scale arc')));
  assert.ok(enrichHero('fish', PALETTE, { variant: 2 })
    .some((s) => s.name === 'Puffer cheek'));
  assert.ok(enrichHero('microscope', PALETTE, { variant: 0 })
    .some((s) => s.name === 'Flask prop'));
  assert.ok(!enrichHero('microscope', PALETTE, { variant: 2 })
    .some((s) => s.name === 'Flask prop'));
});

test('heroDetailPaths converts descriptors to flat VectorPaths in both frames', () => {
  for (const landscape of [true, false]) {
    const d = new D(landscape);
    for (const family of ['money-coins', 'bank', 'rocket', 'microscope',
      'cow-goat', 'fish', 'village-home', 'smartphone', 'chart-growth',
      'school', 'satellite', 'city-towers']) {
      const { under, over } = heroDetailPaths(d, 0.5, 0.9, 0.55, family, PALETTE);
      const descriptors = enrichHero(family, PALETTE);
      assert.equal(under.length + over.length, descriptors.length,
        `${family} landscape=${landscape}: path count`);
      for (const path of [...under, ...over]) {
        assert.ok(path.nodes.length >= 2, `${family} ${path.name} nodes`);
        for (const node of path.nodes) {
          assert.ok(node.x >= 0 && node.x <= 1000 && node.y >= 0 && node.y <= 1000,
            `${family} ${path.name} node ${node.x},${node.y}`);
        }
        assert.ok(path.fill === 'none' || HEX.test(path.fill), `${family} ${path.name} fill`);
        assert.ok(path.stroke === 'none' || HEX.test(path.stroke), `${family} ${path.name} stroke`);
        assert.ok(!path.gradient, `${family} ${path.name} must stay flat`);
      }
    }
  }
  // Under-layer shapes (rocket smoke/stars) split behind the hero.
  const d = new D(true);
  const rocket = heroDetailPaths(d, 0.5, 0.9, 0.55, 'rocket', PALETTE, { density: 'rich' });
  assert.ok(rocket.under.some((p) => p.name.startsWith('Smoke puff')));
  assert.ok(rocket.over.some((p) => p.name.startsWith('Band rivet')));
  // Unknown family converts to nothing.
  assert.deepEqual(heroDetailPaths(d, 0.5, 0.9, 0.55, 'nope', PALETTE),
    { under: [], over: [] });
});
