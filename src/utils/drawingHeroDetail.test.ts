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
  assert.deepEqual(ALL.filter(f => !HERO_DETAIL_FAMILIES.includes(f)), []);
  // Keep the legacy diver recipe for existing compositions; the current generic planner uses native ocean subjects.
  assert.deepEqual(HERO_DETAIL_FAMILIES.filter(f => !ALL.includes(f)), ['diver']);
  assert.ok(enrichHero('diver', PALETTE).length >= 6);
});

test('standard density raises detail without clutter, for every family and variant', () => {
  for (const family of ALL) {
    for (const variant of [0, 1, 2]) {
      const shapes = enrichHero(family, PALETTE, { variant });
      assert.ok(shapes.length >= 6 && shapes.length <= 16,
        `${family} v${variant}: ${shapes.length} shapes`);
      const light = enrichHero(family, PALETTE, { variant, density: 'light' });
      const rich = enrichHero(family, PALETTE, { variant, density: 'rich' });
      assert.ok(light.length >= 3, `${family} v${variant}: light core ${light.length}`);
      assert.ok(light.length <= shapes.length && shapes.length <= rich.length,
        `${family} v${variant}: density ordering`);
      assert.ok(rich.length <= 24, `${family} v${variant}: rich ${rich.length}`);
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
  const banner = warm.find((s) => s.name === 'Crowd banner prop');
  assert.ok(banner, 'banner prop present');
  if (banner && banner.kind !== 'line') {
    // Accent reaches the banner but quietened toward the far tone:
    // still red-dominant, never a full-strength rival to the hero.
    const n = parseInt(banner.fill.slice(1), 16);
    assert.ok(((n >> 16) & 255) > 200 && ((n >> 8) & 255) < 120,
      `banner fill ${banner.fill} should stay red-dominant`);
    assert.notEqual(banner.fill, '#ff0000');
  }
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

test('composition law: supporting objects capped, quiet, clustered whole', () => {
  const key = (s: HeroDetailShape) => s.cluster ?? s.name.replace(/ \d+$/, '');
  for (const family of ALL) {
    for (const variant of [0, 1, 2]) {
      const std = enrichHero(family, PALETTE, { variant });
      const rich = enrichHero(family, PALETTE, { variant, density: 'rich' });
      const light = enrichHero(family, PALETTE, { variant, density: 'light' });
      // At most a few supporting objects; the hero owns the frame.
      const propClusters = (a: HeroDetailShape[]) =>
        new Set(a.filter((x) => x.role === 'prop').map(key)).size;
      assert.ok(propClusters(std) <= 3, `${family} v${variant}: std prop clusters`);
      assert.ok(propClusters(rich) <= 4, `${family} v${variant}: rich prop clusters`);
      // Tier-1 matched detail is identical at every density: the
      // composition pass never moves, rescales or drops hero detail.
      const core = (a: HeroDetailShape[]) =>
        a.filter((x) => x.tier === 1).map((x) => JSON.stringify(x)).sort();
      assert.deepEqual(core(std), core(light), `${family} v${variant}: tier-1 drift`);
      assert.deepEqual(core(rich), core(light), `${family} v${variant}: tier-1 drift rich`);
      // Scale caps on every over-layer supporting cluster.
      const groups = new Map<string, HeroDetailShape[]>();
      for (const x of rich) groups.set(key(x), [...(groups.get(key(x)) ?? []), x]);
      for (const [name, members] of groups) {
        if (!members.some((x) => x.role === 'prop')) continue;
        if (members.every((x) => x.depth === 'under')) continue;
        const pts = members.flatMap(coords);
        const w = Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]));
        const h = Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1]));
        assert.ok(h <= 0.301, `${family} v${variant} ${name}: prop height ${h}`);
        if (h > 0.1) {
          assert.ok(w <= 0.581, `${family} v${variant} ${name}: prop width ${w}`);
          assert.ok(w * h <= 0.066, `${family} v${variant} ${name}: prop area ${w * h}`);
        }
      }
      for (const x of rich) {
        if (x.kind === 'sparkle') assert.ok(x.r <= 0.036, `${family}: sparkle rival`);
        if (x.kind === 'line' && x.role === 'prop') {
          assert.ok(x.width <= 0.034, `${family} ${x.name}: prop stroke rival`);
        }
      }
    }
  }
  // Clusters are kept whole or dropped whole: never half a lamp,
  // never three dentils of seven.
  const bankRich = enrichHero('bank', PALETTE, { density: 'rich' });
  assert.equal(bankRich.filter((x) => x.name.startsWith('Entablature dentil')).length, 5);
  for (const side of ['left', 'right']) {
    const lamp = bankRich.filter((x) => x.cluster === `Step lamp ${side}`);
    assert.equal(lamp.length, 3, `step lamp ${side} whole`);
  }
  // Paired props are asymmetric: one side clearly secondary.
  const lampH = (side: string) => {
    const pts = bankRich.filter((x) => x.cluster === `Step lamp ${side}`).flatMap(coords);
    return Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1]));
  };
  assert.ok(lampH('right') < lampH('left') * 0.85, 'lamp pair should be asymmetric');
  // The one deliberate supporting prop survives standard density.
  assert.ok(enrichHero('microscope', PALETTE).some((x) => x.name === 'Flask prop'));
});

test('anchor-quality curves: arcs and free curves are not joined sticks', () => {
  const seam = enrichHero('rocket', PALETTE).find((x) => x.name === 'Hull seam upper');
  assert.ok(seam && seam.kind === 'line' && seam.points.length >= 16,
    'arc seam should sample finely');
  const steam = enrichHero('food-plate', PALETTE).find((x) => x.name === 'Steam curl left');
  assert.ok(steam && steam.kind === 'line' && steam.points.length >= 9,
    'steam curl should be a sampled curve');
  if (steam?.kind === 'line') {
    // No sharp kink anywhere along the curl.
    for (let i = 1; i < steam.points.length - 1; i++) {
      const [a, b, c] = [steam.points[i - 1], steam.points[i], steam.points[i + 1]];
      const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1])
        / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      assert.ok(cos > 0.7, `steam kink at ${i}: cos=${cos}`);
    }
  }
  // Discrete rings stay discrete: five bolts, not a sampled arc of dots.
  assert.equal(enrichHero('tractor', PALETTE)
    .filter((x) => x.name.startsWith('Rear wheel bolt')).length, 5);
});
