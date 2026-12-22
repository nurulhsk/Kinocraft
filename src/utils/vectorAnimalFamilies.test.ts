import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMAL_FAMILY_BUILDERS, ANIMAL_FAMILY_PALETTES, ANIMAL_FAMILY_PROPORTIONS,
  buildAnimalFamily, buildBird, buildButterfly, buildDeer, buildFish,
  type AnimalBox, type AnimalFamilyKind,
} from './vectorAnimalFamilies';
import { boundsOf } from './vectorIllustratorControls';
import { validateVectorGraphic, type VectorPath } from './vectorForge';

const BOX: AnimalBox = { x: 100, y: 80, w: 640, h: 520 };
const KINDS = Object.keys(ANIMAL_FAMILY_BUILDERS) as AnimalFamilyKind[];
const byName = (paths: VectorPath[], name: string): VectorPath => {
  const found = paths.find(p => p.name === name);
  assert.ok(found, `missing path ${name}`);
  return found;
};
const spanX = (p: VectorPath) => { const b = boundsOf(p.nodes); return b.maxX - b.minX; };
const spanY = (p: VectorPath) => { const b = boundsOf(p.nodes); return b.maxY - b.minY; };

describe('designed animal families', () => {
  it('every family is a complete named part set within bounds and node budget', () => {
    const expected: Record<AnimalFamilyKind, number> = { bird: 23, fish: 21, deer: 30, butterfly: 29 };
    for (const kind of KINDS) {
      const paths = buildAnimalFamily(kind, BOX);
      assert.equal(paths.length, expected[kind], `${kind} part count`);
      assert.equal(new Set(paths.map(p => p.name)).size, paths.length, `${kind} unique names`);
      for (const p of paths) {
        assert.ok(p.nodes.length >= 2 && p.nodes.length <= 48, `${p.name} node budget`);
        assert.ok(!p.gradient, `${p.name} flat solid colour only`);
        for (const n of p.nodes) {
          assert.ok(n.x >= BOX.x && n.x <= BOX.x + BOX.w, `${p.name} anchor x in box`);
          assert.ok(n.y >= BOX.y && n.y <= BOX.y + BOX.h, `${p.name} anchor y in box`);
        }
        if (p.closed) assert.match(p.fill, /^#[\da-f]{6}$/i, `${p.name} fill`);
        else assert.match(p.stroke, /^#[\da-f]{6}$/i, `${p.name} stroke`);
      }
      // Valid as a standalone Vector Forge graphic on the 1000x1000 canvas.
      assert.doesNotThrow(() => validateVectorGraphic({ title: kind, paths }));
    }
  });

  it('builders are deterministic, scale with the box, and honour a custom palette', () => {
    assert.deepEqual(buildBird(BOX), buildBird(BOX));
    const small = boundsOf(byName(buildDeer({ x: 0, y: 0, w: 320, h: 260 }), 'Deer / body').nodes);
    const large = boundsOf(byName(buildDeer(BOX), 'Deer / body').nodes);
    assert.ok(Math.abs((large.maxX - large.minX) / (small.maxX - small.minX) - 2) < 0.02);
    const custom = buildFish(BOX, { body: '#123456' });
    assert.equal(byName(custom, 'Fish / body').fill, '#123456');
    assert.equal(byName(custom, 'Fish / tail').fill, ANIMAL_FAMILY_PALETTES.fish.shade);
    assert.throws(() => buildBird({ x: 0, y: 0, w: 0, h: 100 }));
    assert.throws(() => buildBird(BOX, { body: 'red' }));
  });

  it('bird: head/body/beak proportions and wing as a body echo', () => {
    const paths = buildBird(BOX);
    const head = byName(paths, 'Bird / head'), body = byName(paths, 'Bird / body');
    const wing = byName(paths, 'Bird / wing'), beak = byName(paths, 'Bird / upper beak');
    assert.ok(Math.abs(spanX(head) / BOX.w - ANIMAL_FAMILY_PROPORTIONS.bird.headDiameter) < 0.02);
    assert.ok(spanX(head) < spanX(body), 'head smaller than body mass');
    // Wing is the body outline at the documented echo scale.
    assert.ok(Math.abs(spanX(wing) / spanX(body) - ANIMAL_FAMILY_PROPORTIONS.bird.wingEchoScale) < 0.02);
    assert.ok(Math.abs(spanY(wing) / spanY(body) - ANIMAL_FAMILY_PROPORTIONS.bird.wingEchoScale) < 0.02);
    assert.ok(boundsOf(beak.nodes).maxX > boundsOf(head.nodes).maxX, 'beak reaches past head');
    assert.equal(paths.filter(p => p.name.includes('tail feather')).length, 3);
    assert.equal(paths.filter(p => p.name.includes('wing feather arc')).length, 3);
    // Feet land near the box baseline.
    assert.ok(boundsOf(byName(paths, 'Bird / near toe 2').nodes).maxY > BOX.y + BOX.h * 0.93);
  });

  it('fish: almond body, forked tail, matched fins and scale arcs', () => {
    const paths = buildFish(BOX);
    const body = byName(paths, 'Fish / body'), tail = byName(paths, 'Fish / tail');
    assert.ok(Math.abs(spanX(body) / BOX.w - ANIMAL_FAMILY_PROPORTIONS.fish.bodyLength) < 0.03);
    assert.ok(boundsOf(tail.nodes).maxX < boundsOf(body.nodes).minX + BOX.w * 0.08, 'tail grows from peduncle');
    assert.ok(spanY(tail) > spanY(body) * 0.8, 'tail fan nearly as deep as body');
    const belly = byName(paths, 'Fish / belly');
    assert.ok(Math.abs(spanX(belly) / spanX(body) - ANIMAL_FAMILY_PROPORTIONS.fish.bellyEchoScale) < 0.02);
    assert.equal(paths.filter(p => p.name.includes('scale arc')).length, 6);
    assert.equal(paths.filter(p => p.name.includes('tail ray')).length, 3);
    const eye = boundsOf(byName(paths, 'Fish / eye').nodes);
    assert.ok(eye.minX > BOX.x + BOX.w * 0.72, 'eye in head region');
    assert.ok(boundsOf(byName(paths, 'Fish / dorsal fin').nodes).minY < boundsOf(body.nodes).minY);
  });

  it('deer: legs on one baseline, neck/head/antler construction', () => {
    const paths = buildDeer(BOX);
    const body = byName(paths, 'Deer / body'), head = byName(paths, 'Deer / head');
    assert.ok(Math.abs(spanX(body) / BOX.w - ANIMAL_FAMILY_PROPORTIONS.deer.bodyLength) < 0.03);
    const hooves = paths.filter(p => p.name.includes('hoof'));
    assert.equal(hooves.length, 4);
    const baselines = hooves.map(p => boundsOf(p.nodes).maxY);
    assert.ok(Math.max(...baselines) - Math.min(...baselines) < 1, 'hooves share one baseline');
    assert.ok(Math.min(...baselines) > BOX.y + BOX.h * 0.94);
    const antlerTop = Math.min(...paths.filter(p => p.name.includes('antler'))
      .map(p => boundsOf(p.nodes).minY));
    assert.ok(antlerTop < boundsOf(head.nodes).minY - BOX.h * 0.08, 'antlers rise above poll');
    assert.equal(paths.filter(p => p.name.includes('antler')).length, 5);
    const neck = boundsOf(byName(paths, 'Deer / neck').nodes);
    assert.ok(neck.maxX > boundsOf(body.nodes).maxX - BOX.w * 0.05, 'neck grows from shoulder');
    assert.ok(neck.minY < boundsOf(body.nodes).minY, 'neck rises above back');
    const ear = byName(paths, 'Deer / ear'), inner = byName(paths, 'Deer / inner ear');
    assert.ok(Math.abs(spanX(inner) / spanX(ear) - 0.6) < 0.03, 'inner ear echoes ear');
    assert.equal(paths.filter(p => p.name.includes('flank spot')).length, 5);
  });

  it('butterfly: exact mirror symmetry about the body axis', () => {
    const paths = buildButterfly(BOX);
    const cx = BOX.x + BOX.w / 2;
    const pairs: [string, string][] = [
      ['Butterfly / left upper wing', 'Butterfly / right upper wing'],
      ['Butterfly / left lower wing', 'Butterfly / right lower wing'],
      ['Butterfly / left upper wing field', 'Butterfly / right upper wing field'],
      ['Butterfly / left lower wing field', 'Butterfly / right lower wing field'],
      ['Butterfly / left upper vein', 'Butterfly / right upper vein'],
      ['Butterfly / left upper spot 1', 'Butterfly / right upper spot 1'],
      ['Butterfly / left antenna', 'Butterfly / right antenna'],
      ['Butterfly / left antenna tip', 'Butterfly / right antenna tip'],
    ];
    for (const [leftName, rightName] of pairs) {
      const left = byName(paths, leftName), right = byName(paths, rightName);
      assert.equal(left.nodes.length, right.nodes.length, `${leftName} node count`);
      assert.equal(left.fill, right.fill);
      left.nodes.forEach((n, i) => {
        assert.ok(Math.abs(n.x - (2 * cx - right.nodes[i].x)) < 0.02, `${leftName} mirror x`);
        assert.ok(Math.abs(n.y - right.nodes[i].y) < 0.02, `${leftName} mirror y`);
      });
    }
    // Whole animal is centred on the axis; body sits on it.
    const all = paths.flatMap(p => p.nodes);
    const midX = (Math.min(...all.map(n => n.x)) + Math.max(...all.map(n => n.x))) / 2;
    assert.ok(Math.abs(midX - cx) < BOX.w * 0.02);
    const bodyB = boundsOf(byName(paths, 'Butterfly / body').nodes);
    assert.ok(Math.abs((bodyB.minX + bodyB.maxX) / 2 - cx) < 1);
    // Pattern field is the wing inset at the documented echo scale.
    const wing = byName(paths, 'Butterfly / right upper wing');
    const field = byName(paths, 'Butterfly / right upper wing field');
    assert.ok(Math.abs(spanX(field) / spanX(wing)
      - ANIMAL_FAMILY_PROPORTIONS.butterfly.upperEchoScale) < 0.02);
    assert.ok(spanX(wing) > spanX(byName(paths, 'Butterfly / right lower wing')),
      'upper wing broader than lower');
  });
});
