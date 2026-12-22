import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import {
  drawPerson, drawPersonGroup, personHero, personFromText,
  personEmotionFromText, personPoseFromText, shadeColor,
  PERSON_POSES, PERSON_EMOTIONS, PERSON_OUTFITS, PERSON_HAIRS, PERSON_GENDERS, SKIN_TONES,
  type PersonOptions,
} from './drawingPeople';
import type { VectorPath } from './vectorForge';

const HEX = /^#[0-9a-f]{6}$/i;
const names = (paths: VectorPath[]) => paths.map((p) => p.name);
const bbox = (paths: VectorPath[]) => {
  const xs = paths.flatMap((p) => p.nodes.map((n) => n.x));
  const ys = paths.flatMap((p) => p.nodes.map((n) => n.y));
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
function assertWellFormed(paths: VectorPath[], label: string) {
  assert.ok(paths.length >= 25, `${label}: rich detail, got ${paths.length} paths`);
  assert.equal(new Set(names(paths)).size, paths.length, `${label}: unique path names`);
  for (const p of paths) {
    assert.ok(p.nodes.length >= 2, `${label}: ${p.name} has nodes`);
    assert.ok(p.fill === 'none' || HEX.test(p.fill), `${label}: ${p.name} flat fill ${p.fill}`);
    assert.ok(p.stroke === 'none' || HEX.test(p.stroke), `${label}: ${p.name} flat stroke ${p.stroke}`);
    assert.equal(p.gradient, undefined, `${label}: ${p.name} must not use a gradient (flat only)`);
    for (const n of p.nodes) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${label}: ${p.name} finite nodes`);
      assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000, `${label}: ${p.name} in frame`);
    }
  }
}

test('every pose x emotion x outfit is well-formed flat vector art in both aspects', () => {
  for (const landscape of [true, false]) {
    const d = new D(landscape);
    for (const pose of PERSON_POSES) {
      for (const emotion of PERSON_EMOTIONS) {
        for (const outfit of PERSON_OUTFITS) {
          const paths = drawPerson(d, 0.5, 0.92, 0.55, { pose, emotion, outfit });
          assertWellFormed(paths, `${landscape ? '16:9' : '9:16'} ${pose}/${emotion}/${outfit}`);
        }
      }
    }
  }
});

test('figure fills its hero slot: feet at baseline, head near the top, sane width', () => {
  const d = new D(true); // 1000x562 frame inside the 1000 canvas, OY=219
  const paths = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'standing' });
  const b = bbox(paths);
  const basePx = 219 + 0.92 * 562;
  const topPx = 219 + (0.92 - 0.55) * 562;
  assert.ok(Math.abs(b.y1 - basePx) < 14, `feet on baseline: ${b.y1} vs ${basePx}`);
  assert.ok(b.y0 > topPx - 22 && b.y0 < topPx + 30, `head near top: ${b.y0} vs ${topPx}`);
  assert.ok(b.x1 - b.x0 < 0.95 * 0.55 * 562, 'width within hero slot');
  assert.ok(b.x0 > 0 && b.x1 < 1000);
});

test('poses are structurally different skeletons, not recolours', () => {
  const d = new D(true);
  const seen = new Set<string>();
  for (const pose of PERSON_POSES) {
    const paths = drawPerson(d, 0.5, 0.92, 0.55, { pose, emotion: 'neutral' });
    const key = JSON.stringify(paths.map((p) => p.nodes.map((n) => [Math.round(n.x), Math.round(n.y)])));
    assert.ok(!seen.has(key), `${pose} geometry differs`);
    seen.add(key);
  }
  const sitting = bbox(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'sitting' }));
  const standing = bbox(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'standing' }));
  assert.ok(sitting.y0 > standing.y0 + 8, 'sitting figure is shorter than standing');
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'sitting' })).some((n) => n.includes('seat')));
  assert.ok(!names(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'sitting', seat: false })).some((n) => n.includes('seat')));
});

test('emotions change face and carriage: sad slumps, afraid braces, happy opens', () => {
  const d = new D(true);
  const mouthOf = (emotion: PersonOptions['emotion']) =>
    drawPerson(d, 0.5, 0.92, 0.55, { emotion }).find((p) => p.name === 'Person mouth');
  const mouths = PERSON_EMOTIONS.map((e) => JSON.stringify(mouthOf(e)?.nodes));
  assert.equal(new Set(mouths).size, PERSON_EMOTIONS.length, 'each emotion has its own mouth');
  for (const emotion of PERSON_EMOTIONS) {
    const ns = names(drawPerson(d, 0.5, 0.92, 0.55, { emotion }));
    for (const part of ['brow left', 'brow right', 'eye left', 'eye right', 'nose', 'mouth']) {
      assert.ok(ns.some((n) => n.endsWith(part)), `${emotion} has ${part}`);
    }
  }
  const headTop = (emotion: PersonOptions['emotion']) =>
    bbox(drawPerson(d, 0.5, 0.92, 0.55, { emotion, hair: 'bald' })).y0;
  assert.ok(headTop('sad') > headTop('neutral') + 3, 'sad head drops');
  assert.ok(headTop('hopeful') < headTop('neutral'), 'hopeful head lifts');
  const handSpread = (emotion: PersonOptions['emotion']) => {
    const paths = drawPerson(d, 0.5, 0.92, 0.55, { emotion });
    const hands = paths.filter((p) => /hand (left|right)$/.test(p.name));
    const xs = hands.flatMap((p) => p.nodes.map((n) => n.x));
    return Math.max(...xs) - Math.min(...xs);
  };
  assert.ok(handSpread('happy') > handSpread('sad') + 20, 'happy arms open, sad hands clasp low');
});

test('outfits carry their clothing detail: collar/buttons, skirt/sash, sari drape/pleats, kurta hem', () => {
  const d = new D(true);
  const has = (outfit: PersonOptions['outfit'], parts: string[]) => {
    const ns = names(drawPerson(d, 0.5, 0.92, 0.55, { outfit }));
    for (const part of parts) assert.ok(ns.some((n) => n.includes(part)), `${outfit} has ${part}`);
  };
  has('shirt-pants', ['shirt collar', 'shirt button 1', 'shirt pocket', 'belt buckle', 'trouser crease', 'trouser cuff', 'sleeve cuff']);
  has('dress', ['dress bodice', 'dress skirt', 'dress sash', 'dress fold 1', 'dress hem border']);
  has('sari', ['sari blouse', 'sari drape', 'sari drape border', 'sari pleat 1', 'sari hem border', 'sari skirt']);
  has('kurta', ['kurta collar', 'kurta button 1', 'kurta hem border', 'kurta side slit']);
  // Shade step + highlight + folds are present in every outfit.
  for (const outfit of PERSON_OUTFITS) {
    const ns = names(drawPerson(d, 0.5, 0.92, 0.55, { outfit }));
    assert.ok(ns.some((n) => n.includes('shade')), `${outfit} has a shade step`);
    assert.ok(ns.some((n) => n.includes('fold') || n.includes('pleat')), `${outfit} has folds`);
  }
});

test('footwear variants: shoes with soles/laces, sandals with straps, bare feet', () => {
  const d = new D(true);
  const shoe = names(drawPerson(d, 0.5, 0.92, 0.55, { footwear: 'shoes' }));
  assert.ok(shoe.some((n) => n.includes('foot left sole')) && shoe.some((n) => n.includes('lace')));
  const sandal = names(drawPerson(d, 0.5, 0.92, 0.55, { footwear: 'sandals' }));
  assert.ok(sandal.some((n) => n.includes('strap')));
  const bare = drawPerson(d, 0.5, 0.92, 0.55, { footwear: 'barefoot', skinTone: 4 });
  const footPath = bare.find((p) => p.name === 'Person foot left');
  assert.equal(footPath?.fill, SKIN_TONES[4].base, 'bare foot is skin coloured');
});

test('hair variants are structurally distinct; braid is segmented, bun sits on top', () => {
  const d = new D(true);
  const seen = new Set<string>();
  for (const hair of PERSON_HAIRS) {
    const paths = drawPerson(d, 0.5, 0.92, 0.55, { hair });
    assertWellFormed(paths, `hair ${hair}`);
    const hairPaths = paths.filter((p) => p.name.includes('hair') || p.name.includes('braid') || p.name.includes('shine'));
    assert.ok(hairPaths.length >= 1, `${hair} draws hair`);
    const key = JSON.stringify(hairPaths.map((p) => [p.name, p.nodes.map((n) => [Math.round(n.x), Math.round(n.y)])]));
    assert.ok(!seen.has(key), `${hair} differs from other hair`);
    seen.add(key);
  }
  const braid = names(drawPerson(d, 0.5, 0.92, 0.55, { hair: 'braid' }));
  assert.ok(braid.filter((n) => n.includes('braid segment')).length >= 5);
  assert.ok(braid.some((n) => n.includes('braid tie')));
  const long = bbox(drawPerson(d, 0.5, 0.92, 0.55, { hair: 'long' }).filter((p) => p.name.includes('hair back')));
  const short = bbox(drawPerson(d, 0.5, 0.92, 0.55, { hair: 'short' }).filter((p) => p.name === 'Person hair'));
  assert.ok(long.y1 > short.y1 + 40, 'long hair falls well below the chin');
});

test('skin tone range: six distinct tones, index clamping, custom hex derives shade', () => {
  const d = new D(true);
  assert.equal(SKIN_TONES.length, 6);
  assert.equal(new Set(SKIN_TONES.map((t) => t.base)).size, 6);
  SKIN_TONES.forEach((tone, i) => {
    const head = drawPerson(d, 0.5, 0.92, 0.55, { skinTone: i }).find((p) => p.name === 'Person head');
    assert.equal(head?.fill, tone.base);
  });
  const clamped = drawPerson(d, 0.5, 0.92, 0.55, { skinTone: 99 }).find((p) => p.name === 'Person head');
  assert.equal(clamped?.fill, SKIN_TONES[5].base);
  const custom = drawPerson(d, 0.5, 0.92, 0.55, { skinTone: '#b57a52' });
  assert.equal(custom.find((p) => p.name === 'Person head')?.fill, '#b57a52');
  assert.notEqual(custom.find((p) => p.name === 'Person head shade')?.fill, '#b57a52');
  assert.equal(shadeColor('#808080', -0.5), '#404040');
  assert.ok(parseInt(shadeColor('#808080', 0.5).slice(1), 16) > 0x808080);
});

test('proportions: child head is relatively larger, elder stoops with grey hair', () => {
  const d = new D(true);
  const headRatio = (age: PersonOptions['age']) => {
    const paths = drawPerson(d, 0.5, 0.92, 0.55, { age, hair: 'bald' });
    const head = bbox(paths.filter((p) => p.name === 'Person head'));
    const all = bbox(paths);
    return (head.y1 - head.y0) / (all.y1 - all.y0);
  };
  assert.ok(headRatio('adult') > 0.11 && headRatio('adult') < 0.18, `adult head ~1/7: ${headRatio('adult')}`);
  assert.ok(headRatio('child') > headRatio('adult') + 0.03, 'child head relatively larger');
  const elder = drawPerson(d, 0.5, 0.92, 0.55, { age: 'elder' });
  assert.equal(elder.find((p) => p.name === 'Person hair')?.fill, '#c9c9c9');
  assert.ok(names(elder).some((n) => n.includes('forehead line')));
  const broad = bbox(drawPerson(d, 0.5, 0.92, 0.55, { build: 'broad', shadow: false }));
  const slim = bbox(drawPerson(d, 0.5, 0.92, 0.55, { build: 'slim', shadow: false }));
  assert.ok(broad.x1 - broad.x0 > slim.x1 - slim.x0, 'broad build is wider than slim');
});

test('facing mirrors the figure; holding draws the prop between the hands', () => {
  const d = new D(true);
  const right = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'walking', facing: 1 });
  const left = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'walking', facing: -1 });
  const cxOf = (paths: VectorPath[], part: string) => {
    const p = paths.find((q) => q.name.includes(part));
    assert.ok(p, part);
    return p.nodes.reduce((a, n) => a + n.x, 0) / p.nodes.length;
  };
  assert.ok(cxOf(right, 'hand right') > 500 && cxOf(left, 'hand right') < 500, 'mirror flips stride');
  for (const prop of ['book', 'basket', 'bundle'] as const) {
    const paths = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'holding', prop });
    assertWellFormed(paths, `holding ${prop}`);
    assert.ok(names(paths).some((n) => n.includes(prop)), `${prop} drawn`);
    assert.ok(names(paths).some((n) => n.includes('fingers')), 'fingers over prop');
  }
  const noProp = names(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'holding', prop: 'none' }));
  assert.ok(!noProp.some((n) => n.includes('basket')));
});

test('deterministic, name prefix honoured, hero adapter cycles poses by variant', () => {
  const d = new D(false);
  const a = drawPerson(d, 0.5, 0.9, 0.6, { pose: 'reaching', emotion: 'hopeful', outfit: 'sari', name: 'Asha' });
  const b = drawPerson(d, 0.5, 0.9, 0.6, { pose: 'reaching', emotion: 'hopeful', outfit: 'sari', name: 'Asha' });
  assert.deepEqual(a, b);
  assert.ok(a.every((p) => p.name.startsWith('Asha')));
  const hero = personHero({ emotion: 'happy', outfit: 'dress' });
  const variants = [0, 1, 2].map((v) => JSON.stringify(hero(d, 0.5, 0.9, 0.6, v).map((p) => p.nodes)));
  assert.equal(new Set(variants).size, 3, 'variant changes pose structure');
  const fixed = personHero({ pose: 'sitting' });
  assert.deepEqual(fixed(d, 0.5, 0.9, 0.6, 0), fixed(d, 0.5, 0.9, 0.6, 2));
});

test('group: varied figures side by side, unique names, child shorter', () => {
  const d = new D(true);
  const paths = drawPersonGroup(d, 0.5, 0.92, 0.5, 4, { emotion: 'happy' });
  assertWellFormed(paths, 'group of 4');
  const heads = paths.filter((p) => /Person \d+ head$/.test(p.name));
  assert.equal(heads.length, 4);
  assert.ok(new Set(heads.map((p) => p.fill)).size >= 3, 'varied skin tones');
  const heights = [1, 2, 3, 4].map((i) => {
    const mine = paths.filter((p) => p.name.startsWith(`Person ${i} `));
    const bb = bbox(mine);
    return bb.y1 - bb.y0;
  });
  assert.ok(heights[3] < heights[0] * 0.85, 'last figure is a child');
  assert.equal(drawPersonGroup(d, 0.5, 0.92, 0.5, 1).filter((p) => p.name.endsWith(' head')).length, 1);
});

test('script following: pose, emotion, outfit and age read from the sentence', () => {
  assert.equal(personEmotionFromText('She was afraid of the dark road.'), 'afraid');
  assert.equal(personEmotionFromText('The poor mother cried with tears.'), 'sad');
  assert.equal(personEmotionFromText('He hoped for a better tomorrow.'), 'hopeful');
  assert.equal(personEmotionFromText('They laughed at the festival.'), 'happy');
  assert.equal(personEmotionFromText('The farmer stood in the field.'), 'neutral');
  assert.equal(personPoseFromText('She walked along the river path.'), 'walking');
  assert.equal(personPoseFromText('The old man sat and waited.'), 'sitting');
  assert.equal(personPoseFromText('The girl reached for the mango.'), 'reaching');
  assert.equal(personPoseFromText('She carried a basket from the market.'), 'holding');

  const woman = personFromText('The village woman carried a basket through the rice field, afraid of the rain.');
  assert.equal(woman.outfit, 'sari');
  assert.equal(woman.pose, 'holding');
  assert.equal(woman.emotion, 'afraid');
  assert.equal(woman.prop, 'basket');
  assert.equal(woman.footwear, 'sandals');

  const elder = personFromText('The old grandmother sat by the door and smiled.');
  assert.equal(elder.age, 'elder');
  assert.equal(elder.hair, 'bun');
  assert.equal(elder.pose, 'sitting');

  const boy = personFromText('The boy read his book at school, happy and free.');
  assert.equal(boy.age, 'child');
  assert.equal(boy.prop, 'book');

  // Deterministic and drawable end to end; overrides win.
  const sentence = 'A young girl walked home at dawn, full of hope.';
  assert.deepEqual(personFromText(sentence), personFromText(sentence));
  const d = new D(true);
  assertWellFormed(drawPerson(d, 0.5, 0.92, 0.55, personFromText(sentence)), 'from text');
  assert.equal(personFromText(sentence, { emotion: 'sad' }).emotion, 'sad');
});

test('action poses: waiting shades eyes, casting-net throws a mesh, saving drops a coin in a jar', () => {
  const d = new D(true);
  const waiting = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'waiting', outfit: 'dress', gender: 'female', hair: 'long' });
  assertWellFormed(waiting, 'waiting');
  const handR = waiting.find((p) => p.name === 'Person hand right');
  const head = waiting.find((p) => p.name === 'Person head');
  assert.ok(handR && head);
  const cy = (p: VectorPath) => p.nodes.reduce((a, n) => a + n.y, 0) / p.nodes.length;
  assert.ok(cy(handR) < cy(head), 'waiting hand is up at the brow, shading the eyes');

  const casting = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'casting-net', outfit: 'kurta', gender: 'male', footwear: 'barefoot' });
  assertWellFormed(casting, 'casting-net');
  const cn = names(casting);
  assert.ok(cn.filter((n) => n.includes('casting net radial')).length >= 8, 'net has radial mesh');
  assert.ok(cn.filter((n) => n.includes('casting net ring')).length >= 3, 'net has ring mesh');
  assert.ok(cn.some((n) => n.includes('casting net rim')) && cn.some((n) => n.includes('casting net weight')), 'weighted rim');
  const castBox = bbox(casting);
  const standBox = bbox(drawPerson(d, 0.5, 0.92, 0.55, { pose: 'standing' }));
  assert.ok(castBox.x1 - castBox.x0 > (standBox.x1 - standBox.x0) * 1.5, 'cast spreads far wider than standing');

  const saving = drawPerson(d, 0.5, 0.92, 0.55, { pose: 'saving', outfit: 'sari', gender: 'female', hair: 'bun' });
  assertWellFormed(saving, 'saving');
  const sn = names(saving);
  for (const part of ['savings jar', 'savings jar lid', 'savings jar slot', 'savings coin falling', 'savings box']) {
    assert.ok(sn.some((n) => n.includes(part)), `saving has ${part}`);
  }
  // New poses also hold up in portrait and mirrored.
  for (const pose of ['waiting', 'casting-net', 'saving'] as const) {
    assertWellFormed(drawPerson(new D(false), 0.5, 0.92, 0.55, { pose, facing: -1 }), `portrait mirrored ${pose}`);
  }
});

test('hands are readable: oriented palm, finger separations and thumb on both hands', () => {
  const d = new D(true);
  for (const pose of PERSON_POSES) {
    const ns = names(drawPerson(d, 0.5, 0.92, 0.55, { pose }));
    for (const side of ['left', 'right']) {
      assert.ok(ns.includes(`Person hand ${side}`), `${pose} hand ${side}`);
      assert.ok(ns.filter((n) => n.startsWith(`Person hand fingers ${side}`)).length >= 3, `${pose} fingers ${side}`);
      assert.ok(ns.includes(`Person hand thumb ${side}`), `${pose} thumb ${side}`);
    }
  }
});

test('gender and age variety: shoulder/hip widths, jaw, lashes, beard', () => {
  const d = new D(true);
  assert.deepEqual(PERSON_GENDERS, ['female', 'male', 'neutral']);
  const widthOf = (gender: PersonOptions['gender'], part: string) => {
    const p = drawPerson(d, 0.5, 0.92, 0.55, { gender, outfit: 'shirt-pants', shadow: false })
      .find((q) => q.name === part);
    assert.ok(p, part);
    const bb = bbox([p]);
    return bb.x1 - bb.x0;
  };
  assert.ok(widthOf('male', 'Person shirt') > widthOf('female', 'Person shirt'), 'male shoulders broader');
  const female = names(drawPerson(d, 0.5, 0.92, 0.55, { gender: 'female', outfit: 'dress' }));
  assert.ok(female.some((n) => n.includes('lash')), 'female lashes');
  const bearded = names(drawPerson(d, 0.5, 0.92, 0.55, { gender: 'male', beard: true, age: 'elder' }));
  assert.ok(bearded.includes('Person beard'), 'elder beard drawn');
  const childBeard = names(drawPerson(d, 0.5, 0.92, 0.55, { beard: true, age: 'child' }));
  assert.ok(!childBeard.includes('Person beard'), 'no beard on a child');
  for (const gender of PERSON_GENDERS) {
    for (const age of ['adult', 'child', 'elder'] as const) {
      assertWellFormed(drawPerson(d, 0.5, 0.92, 0.55, { gender, age, pose: 'waiting' }), `${gender}/${age}`);
    }
  }
});

test('variant de-duplicates figures: stance and palette change deterministically', () => {
  const d = new D(true);
  const figures = [0, 1, 2].map((variant) =>
    JSON.stringify(drawPerson(d, 0.5, 0.92, 0.55, { variant }).map((p) => [p.name, p.fill, p.nodes])));
  assert.equal(new Set(figures).size, 3, 'variants 0/1/2 are three different figures');
  assert.deepEqual(
    drawPerson(d, 0.5, 0.92, 0.55, { variant: 5 }),
    drawPerson(d, 0.5, 0.92, 0.55, { variant: 5 }),
    'same variant, same figure',
  );
  // Explicit colours still win over the variant palette.
  const fixed = drawPerson(d, 0.5, 0.92, 0.55, { variant: 3, topColor: '#123456' });
  assert.equal(fixed.find((p) => p.name === 'Person shirt')?.fill, '#123456');
});

test('hair is strands, not a slab; emotion extras read at small scale', () => {
  const d = new D(true);
  for (const hair of ['short', 'long', 'wavy', 'braid', 'bun'] as const) {
    const ns = names(drawPerson(d, 0.5, 0.92, 0.55, { hair }));
    assert.ok(ns.filter((n) => n.includes('strand')).length >= 3, `${hair} has strand lines`);
  }
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { hair: 'short' })).some((n) => n.includes('sideburn')));
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { hair: 'braid' })).filter((n) => n.includes('braid cross')).length >= 5);
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { emotion: 'sad' })).includes('Person tear'));
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { emotion: 'happy' })).some((n) => n.includes('cheek raise')));
  assert.ok(names(drawPerson(d, 0.5, 0.92, 0.55, { emotion: 'afraid' })).some((n) => n.includes('forehead crease')));
});

test('script following: waiting, casting-net and saving read from the sentence', () => {
  assert.equal(personPoseFromText('She waited by the road, watching for the bus.'), 'waiting');
  assert.equal(personPoseFromText('The fisherman cast his net into the river.'), 'casting-net');
  assert.equal(personPoseFromText('He saved a coin in the jar every week.'), 'saving');
  assert.equal(personPoseFromText('The old man sat and waited.'), 'sitting', 'seated waiting stays sitting');

  const fisher = personFromText('The fisherman cast his net at dawn, full of hope.');
  assert.equal(fisher.pose, 'casting-net');
  assert.equal(fisher.gender, 'male');
  assert.equal(fisher.footwear, 'barefoot');
  const saver = personFromText('The mother was saving coins in a jar for her daughter.');
  assert.equal(saver.pose, 'saving');
  assert.equal(saver.gender, 'female');
  assert.equal(saver.outfit, 'sari');
  const d = new D(true);
  assertWellFormed(drawPerson(d, 0.5, 0.92, 0.55, fisher), 'fisherman from text');
  assertWellFormed(drawPerson(d, 0.5, 0.92, 0.55, saver), 'saver from text');
});
