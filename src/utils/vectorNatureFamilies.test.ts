import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateVectorGraphic, type VectorPath } from './vectorForge';
import { flattenNodes } from './vectorIllustratorControls';
import {
  HOUSE_PROPORTIONS, MOUNTAIN_RIDGE, RIVER_STATIONS, SUN_RAY_RHYTHM,
  TREE_CANOPY_LOBES, defaultNaturePalettes, designedHouse, designedMoon,
  designedMountain, designedRiver, designedSun, designedTree, natureFamilies,
  type NatureBox, type NatureFamilyName,
} from './vectorNatureFamilies';

const BOX: NatureBox = { x: 100, y: 80, w: 600, h: 640 };
const NAMES = Object.keys(natureFamilies) as NatureFamilyName[];

const byName = (paths: VectorPath[], fragment: string): VectorPath => {
  const found = paths.find(p => p.name.includes(fragment));
  assert.ok(found, `expected a path matching "${fragment}"`);
  return found;
};
const bounds = (p: VectorPath) => ({
  minX: Math.min(...p.nodes.map(n => n.x)), maxX: Math.max(...p.nodes.map(n => n.x)),
  minY: Math.min(...p.nodes.map(n => n.y)), maxY: Math.max(...p.nodes.map(n => n.y)),
});
const allBounds = (paths: VectorPath[]) => ({
  minX: Math.min(...paths.map(p => bounds(p).minX)),
  maxX: Math.max(...paths.map(p => bounds(p).maxX)),
  minY: Math.min(...paths.map(p => bounds(p).minY)),
  maxY: Math.max(...paths.map(p => bounds(p).maxY)),
});

describe('every nature family', () => {
  it('stays inside its box, inside the node budget, and validates', () => {
    for (const name of NAMES) {
      for (const box of [BOX, { x: 0, y: 0, w: 1000, h: 1000 },
        { x: 40, y: 300, w: 920, h: 380 }, { x: 300, y: 40, w: 380, h: 920 }]) {
        const paths = natureFamilies[name](box);
        assert.ok(paths.length >= 5, `${name} should be a designed family, not one blob`);
        const bb = allBounds(paths);
        const eps = 2;
        assert.ok(bb.minX >= box.x - eps && bb.maxX <= box.x + box.w + eps,
          `${name} x-bounds ${bb.minX}..${bb.maxX} escape box ${box.x}..${box.x + box.w}`);
        assert.ok(bb.minY >= box.y - eps && bb.maxY <= box.y + box.h + eps,
          `${name} y-bounds ${bb.minY}..${bb.maxY} escape box ${box.y}..${box.y + box.h}`);
        for (const p of paths) {
          assert.ok(p.nodes.length <= 48, `${name}/${p.name} has ${p.nodes.length} nodes`);
          assert.ok(p.nodes.length >= (p.closed ? 3 : 2), `${name}/${p.name} too few nodes`);
          assert.match(p.closed ? p.fill : p.stroke, /^#[0-9a-f]{6}$/i,
            `${name}/${p.name} must be flat solid colour`);
          assert.equal(p.gradient, undefined, `${name}/${p.name} must not use gradients`);
        }
        // The whole family is a valid Vector Forge drawing on its own.
        validateVectorGraphic({ title: name, paths });
      }
    }
  });

  it('uses the given palette and mirrors under flip', () => {
    const palette = { main: '#112233', shade: '#223344', light: '#ddeeff', accent: '#ff5500', detail: '#445566' };
    for (const name of NAMES) {
      const paths = natureFamilies[name](BOX, palette);
      const used = new Set(paths.flatMap(p => [p.fill, p.stroke]));
      assert.ok(used.has(palette.main), `${name} should paint with palette.main`);
      assert.ok([...used].every(c => c === 'none' || Object.values(palette).includes(c)),
        `${name} leaked a colour outside the given palette`);
    }
    for (const name of ['tree', 'mountain', 'moon', 'river', 'house'] as const) {
      const plain = allBounds(natureFamilies[name](BOX));
      const flipped = allBounds(natureFamilies[name](BOX, undefined, { flip: true }));
      assert.ok(Math.abs(flipped.minX - (2 * BOX.x + BOX.w - plain.maxX)) < 0.01, `${name} flip minX`);
      assert.ok(Math.abs(flipped.maxX - (2 * BOX.x + BOX.w - plain.minX)) < 0.01, `${name} flip maxX`);
      assert.ok(Math.abs(flipped.minY - plain.minY) < 0.01, `${name} flip keeps y`);
    }
  });

  it('scales with the box instead of using fixed coordinates', () => {
    const small = allBounds(designedTree({ x: 0, y: 0, w: 200, h: 200 }));
    const large = allBounds(designedTree({ x: 0, y: 0, w: 800, h: 800 }));
    assert.ok(Math.abs(large.maxX / small.maxX - 4) < 0.05);
    assert.ok(Math.abs(large.maxY / small.maxY - 4) < 0.05);
  });
});

describe('tree family', () => {
  it('canopy keeps the cloud scallop rhythm 0.78 : 1 : 0.62', () => {
    const [main, left, right] = TREE_CANOPY_LOBES;
    assert.ok(Math.abs(left!.rx / main!.rx - 0.78) < 0.01);
    assert.ok(Math.abs(right!.rx / main!.rx - 0.62) < 0.01);
    assert.equal(main!.rhythm, 1);
  });

  it('trunk tapers, branches reach into the canopy, fruit clusters in threes', () => {
    const paths = designedTree(BOX);
    const trunk = bounds(byName(paths, 'trunk'));
    const canopy = bounds(byName(paths, 'Tree / canopy'));
    // Canopy is the widest mass and sits above the trunk foot.
    assert.ok(canopy.maxX - canopy.minX > (trunk.maxX - trunk.minX) * 4);
    assert.ok(canopy.minY < BOX.y + BOX.h * 0.1);
    assert.ok(trunk.maxY > BOX.y + BOX.h * 0.9);
    for (const branch of ['branch left', 'branch right', 'branch crown']) {
      const bb = bounds(byName(paths, branch));
      assert.ok(bb.minY < canopy.maxY && bb.maxY > canopy.minY,
        `${branch} must reach into the canopy it feeds`);
    }
    const fruit = paths.filter(p => p.name.includes('fruit cluster'));
    assert.equal(fruit.length, 9);
    assert.equal(new Set(fruit.map(p => p.name.match(/cluster \d+/)![0])).size, 3);
    // Every fruit sits inside the canopy bounds.
    for (const f of fruit) {
      const bb = bounds(f);
      assert.ok(bb.minX >= canopy.minX && bb.maxX <= canopy.maxX);
      assert.ok(bb.minY >= canopy.minY && bb.maxY <= canopy.maxY);
    }
    assert.equal(designedTree(BOX, undefined, { fruit: false })
      .filter(p => p.name.includes('fruit')).length, 0);
  });
});

describe('mountain family', () => {
  it('ridge is designed: off-centre peak, notch, secondary shoulder', () => {
    const peak = MOUNTAIN_RIDGE.reduce((a, c) => (c[1] < a[1] ? c : a));
    assert.ok(peak[0] > 0.4 && peak[0] < 0.5, 'peak sits off-centre, not a symmetric triangle');
    // A notch dips between the left shoulder and the peak.
    assert.ok(MOUNTAIN_RIDGE[2]![1] > MOUNTAIN_RIDGE[1]![1]);
    // Secondary shoulder on the right slope.
    assert.ok(MOUNTAIN_RIDGE[5]![1] < MOUNTAIN_RIDGE[4]![1]);
  });

  it('snow cap follows the ridge and the facet splits at the peak', () => {
    const paths = designedMountain(BOX);
    const ridge = bounds(byName(paths, 'main ridge'));
    const cap = byName(paths, 'snow cap');
    const capBb = bounds(cap);
    // Cap apex IS the ridge peak; cap hem sits in the upper third.
    assert.ok(Math.abs(capBb.minY - ridge.minY) < 0.01);
    assert.ok(capBb.maxY < BOX.y + BOX.h * 0.45);
    assert.ok(capBb.maxX - capBb.minX < (ridge.maxX - ridge.minX) * 0.35);
    const facet = bounds(byName(paths, 'shade facet'));
    assert.ok(Math.abs(facet.minY - ridge.minY) < 0.01, 'facet spine starts at the peak');
    assert.ok(facet.minX > BOX.x + BOX.w * 0.4, 'facet is the right face only');
    assert.equal(designedMountain(BOX, undefined, { snow: false })
      .filter(p => p.name.includes('snow')).length, 0);
  });
});

describe('sun and moon families', () => {
  it('sun rays alternate long/short in the fixed rhythm around the disc', () => {
    const paths = designedSun(BOX);
    const rays = paths.filter(p => p.name.includes('ray'));
    assert.equal(rays.length, 12);
    const cx = BOX.x + BOX.w / 2, cy = BOX.y + BOX.h / 2;
    const tipRadius = (p: VectorPath) =>
      Math.max(...p.nodes.map(n => Math.hypot(n.x - cx, n.y - cy)));
    const longs = rays.filter(p => p.name.endsWith('long')).map(tipRadius);
    const shorts = rays.filter(p => p.name.endsWith('short')).map(tipRadius);
    assert.equal(longs.length, 6);
    assert.equal(shorts.length, 6);
    // All long rays one length, all short rays one length, ratio held
    // on the ray extension beyond the inner radius.
    assert.ok(Math.max(...longs) - Math.min(...longs) < 0.01);
    assert.ok(Math.max(...shorts) - Math.min(...shorts) < 0.01);
    const unit = Math.min(BOX.w, BOX.h);
    const bases = rays.map(p => Math.hypot((p.nodes[0]!.x+p.nodes[2]!.x)/2-cx,(p.nodes[0]!.y+p.nodes[2]!.y)/2-cy));
    const inner = bases[0]!;
    assert.ok(bases.every(b=>Math.abs(b-inner)<.01));
    assert.ok(inner > unit*.365, 'separate ray bases and disc');
    const ratio = (shorts[0]! - inner) / (longs[0]! - inner);
    assert.ok(Math.abs(ratio - SUN_RAY_RHYTHM.short) < 0.01);
    const disc = bounds(byName(paths, 'Sun / disc'));
    assert.ok(Math.abs((disc.maxX - disc.minX) - (disc.maxY - disc.minY)) < 0.01,
      'disc stays circular in a non-square box');
    assert.equal(designedSun(BOX, undefined, { rays: 8 })
      .filter(p => p.name.includes('ray')).length, 8);
  });

  it('moon is a true subtract crescent, narrower than its disc', () => {
    const paths = designedMoon(BOX);
    const crescent = bounds(byName(paths, 'crescent'));
    const unit = Math.min(BOX.w, BOX.h);
    // Full disc would be 0.8*unit wide; the subtracted crescent's
    // horns keep most of that span but its AREA is well under half
    // the disc — proof the subtract really cut, not a fat disc.
    assert.ok(crescent.maxX - crescent.minX < unit * 0.76);
    const pts = flattenNodes(byName(paths, 'crescent').nodes, true, 10);
    let twiceArea = 0;
    pts.forEach((pt, i) => {
      const q = pts[(i + 1) % pts.length]!;
      twiceArea += pt.x * q.y - q.x * pt.y;
    });
    const discArea = Math.PI * (unit * 0.4) ** 2;
    assert.ok(Math.abs(twiceArea / 2) < discArea * 0.55,
      `crescent area ${Math.abs(twiceArea / 2)} vs disc ${discArea}`);
    assert.ok(crescent.maxY - crescent.minY > unit * 0.74);
    assert.ok(byName(paths, 'crescent').nodes.length <= 36);
    const craters = paths.filter(p => p.name.includes('crater'));
    assert.equal(craters.length, 3);
    for (const c of craters) {
      const bb = bounds(c);
      assert.ok(bb.minX >= crescent.minX && bb.maxX <= crescent.maxX,
        'craters sit on the crescent limb');
    }
  });
});

describe('river family', () => {
  it('band widens monotonically from horizon to foreground in one S', () => {
    for (let i = 1; i < RIVER_STATIONS.length; i++) {
      assert.ok(RIVER_STATIONS[i]!.halfW > RIVER_STATIONS[i - 1]!.halfW,
        'perspective widening must be monotonic');
      assert.ok(RIVER_STATIONS[i]!.cy > RIVER_STATIONS[i - 1]!.cy);
    }
    const swings = RIVER_STATIONS.map(s => s.cx);
    assert.ok(Math.max(...swings) - Math.min(...swings) > 0.08, 'centreline actually winds');
    const paths = designedRiver(BOX);
    const band = bounds(byName(paths, 'water band'));
    assert.ok(band.maxY - band.minY > BOX.h * 0.9, 'river runs the full box height');
    const ripples = paths.filter(p => p.name.includes('ripple'));
    assert.equal(ripples.length, 5);
    // Ripple span grows downstream with the local river width.
    const spans = ripples.map(p => bounds(p).maxX - bounds(p).minX);
    assert.ok(spans[4]! > spans[0]! * 2, 'foreground ripples are wider than horizon ripples');
    for (const ripple of ripples) {
      const bb = bounds(ripple);
      assert.ok(bb.minX >= band.minX && bb.maxX <= band.maxX, 'ripples stay in the water');
    }
  });
});

describe('house family', () => {
  it('keeps human proportions: overhang, tall door, square sill-aligned windows', () => {
    const H = HOUSE_PROPORTIONS;
    assert.ok(H.wall.x0 - H.roof.eaveX0 > 0.07, 'roof overhangs the wall');
    assert.ok(H.roof.eaveX1 - H.wall.x1 > 0.07);
    const doorRatio = (H.door.y1 - H.door.y0) / (H.door.x1 - H.door.x0);
    assert.ok(doorRatio > 1.8 && doorRatio < 2.1, `door ratio ${doorRatio} should read human`);
    assert.ok(H.door.y1 === H.wall.y1, 'door meets the wall foot');
    const paths = designedHouse(BOX);
    const left = bounds(byName(paths, 'window left glass'));
    const right = bounds(byName(paths, 'window right glass'));
    assert.ok(Math.abs((left.maxX - left.minX) - (left.maxY - left.minY)) < 1,
      'windows are square');
    assert.ok(Math.abs(left.minY - right.minY) < 0.01, 'windows share one sill line');
    assert.ok(Math.abs(left.maxY - right.maxY) < 0.01);
    const wall = bounds(byName(paths, 'House / wall'));
    const roof = bounds(byName(paths, 'House / roof'));
    assert.ok(roof.minX < wall.minX && roof.maxX > wall.maxX, 'roof overhangs in geometry too');
    assert.ok(roof.minY < wall.minY);
  });

  it('chimney breaks the roof slope and the path widens from the door', () => {
    const paths = designedHouse(BOX);
    const chimney = bounds(byName(paths, 'House / chimney'));
    const roof = bounds(byName(paths, 'House / roof'));
    assert.ok(chimney.minY < roof.minY + BOX.h * 0.1, 'chimney rises past the slope');
    assert.ok(chimney.maxY > roof.minY, 'chimney is seated into the roof');
    const pathBb = bounds(byName(paths, 'garden path'));
    const door = bounds(paths.find(p => p.name === 'House / door')!);
    assert.ok(pathBb.maxX - pathBb.minX > (door.maxX - door.minX) * 1.8,
      'path widens toward the foreground');
    assert.ok(pathBb.minY >= door.maxY - BOX.h * 0.02, 'path starts at the doorstep');
    // Bushes flank the path without blocking it.
    const bushL = bounds(byName(paths, 'bush left'));
    const bushR = bounds(byName(paths, 'bush right'));
    assert.ok(bushL.maxX < BOX.x + BOX.w * 0.45);
    assert.ok(bushR.minX > BOX.x + BOX.w * 0.55);
  });

  it('default palettes are flat hex for every family', () => {
    for (const name of NAMES) {
      for (const colour of Object.values(defaultNaturePalettes[name])) {
        assert.match(colour, /^#[0-9a-f]{6}$/i);
      }
    }
  });
});
