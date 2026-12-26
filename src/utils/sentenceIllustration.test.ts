import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sentenceIllustrationElements, sentenceIllustrationFamily,
} from './sentenceIllustration';
import { splitTranscriptIntoSceneUnits, ATTACHED_STUDIO_VOICEOVER } from './voiceoverEngine';
import {motionPose} from './motionComposer';
import {computeElementAnimationState} from './timeline';

test('transcript preserves source clauses and never cuts solely on punctuation', () => {
  const units = splitTranscriptIntoSceneUnits(ATTACHED_STUDIO_VOICEOVER.transcript);
  assert.deepEqual(units, [
    "There's a beautiful word that corporations have become particularly fond of.",
    'Clean.', 'Clean energy,', 'clean technology,', 'clean transportation,', 'a clean future.',
    'Put that word beside a product, paint the advertisement green, show a few mountains in the background, and suddenly an industrial corporation becomes a guardian of nature.',
    'But I have a question.', 'Clean where?',
  ]);
  assert.equal(units.join(' '), ATTACHED_STUDIO_VOICEOVER.transcript);
});

test('illustration family matches sentence meaning, not a single generic keyword', () => {
  const cases: [string, string][] = [
    ["There's a beautiful word that corporations have become particularly fond of.", 'word-corporate'],
    ['Clean.', 'clean-word'],
    ['Clean energy', 'clean-energy'],
    ['clean technology', 'clean-technology'],
    ['clean transportation', 'clean-transportation'],
    ['a clean future.', 'clean-future'],
    ['Put that word beside a product', 'product-word'],
    ['paint the advertisement green', 'advertisement-green'],
    ['show a few mountains in the background', 'mountains'],
    ['and suddenly an industrial corporation', 'industrial'],
    ['a guardian of nature.', 'guardian-nature'],
    ['But I have a question.', 'question'],
    ['Clean where?', 'clean-where'],
  ];
  for (const [caption, family] of cases) {
    assert.equal(sentenceIllustrationFamily(caption), family, caption);
  }
  // Distinct illustration per segment of the story.
  assert.equal(new Set(cases.map(([, f]) => f)).size, cases.length);
});

test('16:9 and vertical illustrations are full-bleed edge-to-edge layers', () => {
  for (const aspect of ['16:9', '9:16'] as const) {
    const { elements, background } = sentenceIllustrationElements(
      'show a few mountains in the background', 8, 'scene-9', 1, aspect,
    );
    assert.ok(elements.length >= 3);
    assert.match(background, /^#[0-9a-f]{6}$/i);
    const imgs = elements.filter((e) => e.type === 'image');
    imgs.forEach((el, i) => {
      assert.equal(el.fullBleed, true, `${aspect} ${el.label}`);
      if (i === 0) {
        // Background plane: full-frame, separate, still.
        assert.deepEqual([el.x, el.y, el.width, el.height], [0, 0, 100, 100]);
      } else {
        // Object plane: own box inside the frame, never larger.
        assert.ok(el.x >= -1 && el.y >= -1 && el.width <= 100 && el.height <= 100,
          `${aspect} ${el.label} box ${el.x},${el.y} ${el.width}x${el.height}`);
      }
      // Separate-object architecture: sky/cloud/field are
      // legitimate one-path layers after grouped planes split.
      assert.ok(el.vectorGraphic && el.vectorGraphic.paths.length >= 1);
      assert.ok(el.imageUrl?.startsWith('data:image/svg+xml'));
    });
  }
});

import { matchGeneral, planGeneral, qcConsecutiveStructure } from './sentenceGeneral';

const TOPIC_SCRIPTS: Record<string, string[]> = {
  money: [
    'The price of rice rose again this year.',
    'Families borrowed money from the bank to survive.',
    'Then the market crashed and jobs disappeared.',
    'A small business signed a deal with a bigger partner.',
    'Workers built a new bridge across the river.',
    'In the end, savings protected the village.',
  ],
  science: [
    'Scientists launched a rocket toward the moon.',
    'A satellite now watches the planet from orbit.',
    'In the laboratory, a microscope revealed tiny bacteria.',
    'Robots and artificial intelligence changed the factory.',
    'Children at school read books about distant stars.',
    'A new vaccine reached the hospital in time.',
  ],
  history: [
    'Centuries ago, a king ruled a vast empire.',
    'Soldiers marched to the border before the battle.',
    'The people voted for a new government.',
    'A judge in court defended their rights.',
    'Old monuments still tell the story of that past.',
    'Freedom came after a long struggle.',
  ],
  village: [
    'The farmer planted rice in the wet field.',
    'Rain flooded the village road near the river.',
    'Goats and cows grazed beside the small home.',
    'Mother cooked food while children played outside.',
    'A boat carried fish across the wide sea.',
    'Birds flew over the mountains at sunrise.',
  ],
};

test('generality: other-topic sentences match meaning, not one fallback', () => {
  for (const [topic, lines] of Object.entries(TOPIC_SCRIPTS)) {
    const families = lines.map((l) => planGeneral(l, 0).family);
    const matched = lines.filter((l) => matchGeneral(l).score > 0).length;
    assert.ok(matched >= lines.length - 1, `${topic}: only ${matched}/${lines.length} matched: ${families}`);
    assert.ok(new Set(families).size >= lines.length - 1, `${topic}: families repeat: ${families}`);
    assert.ok(!families.some((f) => f === 'editorial' || f === 'landscape'), `${topic}: ${families}`);
  }
});

test('QC: consecutive scenes differ in structure, not only palette', () => {
  for (const lines of Object.values(TOPIC_SCRIPTS)) {
    assert.deepEqual(qcConsecutiveStructure(lines), []);
  }
  // Even unmatched sentences rotate motif/layout structurally.
  const unmatched = [
    'It was a strange and quiet feeling.',
    'Something had changed between them.',
    'Nobody spoke for a long while.',
    'The moment stayed with her.',
    'And then, slowly, it passed.',
    'What remained was only a memory of it.',
  ];
  assert.deepEqual(qcConsecutiveStructure(unmatched), []);
  const sigs = unmatched.map((l, i) => planGeneral(l, i).signature);
  assert.equal(new Set(sigs).size, sigs.length, sigs.join(' '));
  // Same family repeated consecutively still changes layout/variant.
  const repeated = ['The market rose.', 'The market rose again.', 'The market kept rising.'];
  assert.deepEqual(qcConsecutiveStructure(repeated), []);
});

test('generality: full-frame animated layers in 16:9 and vertical for other topics', () => {
  for (const lines of Object.values(TOPIC_SCRIPTS)) {
    lines.forEach((line, i) => {
      for (const aspect of ['16:9', '9:16'] as const) {
        const { elements, signature } = sentenceIllustrationElements(line, i, `s${i}`, 1, aspect);
        assert.ok(signature.length > 3);
        const imgs = elements.filter((e) => e.type === 'image');
        assert.ok(imgs.length >= 3, `${line} ${aspect}`);
        imgs.forEach((el, i) => {
          assert.equal(el.fullBleed, true);
          if (i === 0) assert.deepEqual([el.x, el.y, el.width, el.height], [0, 0, 100, 100]);
          else assert.ok(el.width <= 100 && el.height <= 100, `${el.label} own box`);
          if (i === 0) {
            // Background plane: separate and still, no travel/zoom.
            assert.equal(el.motionTracks?.x, undefined, `${line} background x`);
            assert.equal(el.motionTracks?.y, undefined, `${line} background y`);
            assert.equal(el.motionTracks?.scale, undefined, `${line} background scale`);
          } else {
            assert.ok(el.motionTracks, 'proper animation tracks');
          }
          // Separate-object architecture: a cloud/field/sky is a
          // legitimate one-path layer now that grouped planes
          // split into named objects; richness is measured over
          // the whole scene below, not per grouped plane.
          assert.ok(el.vectorGraphic && el.vectorGraphic.paths.length >= 1);
        });
        const totalPaths = imgs.reduce((n, el) => n + (el.vectorGraphic?.paths.length ?? 0), 0);
        assert.ok(totalPaths >= 9, `${line} ${aspect} scene paths ${totalPaths}`);
      }
    });
  }
});

test('owner verdict: background plane never moves, object planes drift without zoom', () => {
  const lines = [
    "There's a beautiful word that corporations have.",
    'Clean energy can power the whole village.',
    'The boat crossed the river toward the lighthouse.',
    'Mount Everest would sink beneath the sea.',
  ];
  lines.forEach((line, i) => {
    for (const aspect of ['16:9', '9:16'] as const) {
      const { elements } = sentenceIllustrationElements(line, i, `a${i}`, 0, aspect, { captions: lines, index: i });
      const imgs = elements.filter((e) => e.type === 'image');
      assert.ok(imgs.length >= 3, `${line} ${aspect}`);
      const [background, ...objects] = imgs;
      // Background is its own layer and stays exactly still: no
      // parallax travel, no zoom scale, no travelling loop.
      assert.equal(background.motionTracks?.x, undefined, `${line} ${aspect} bg x`);
      assert.equal(background.motionTracks?.y, undefined, `${line} ${aspect} bg y`);
      assert.equal(background.motionTracks?.scale, undefined, `${line} ${aspect} bg scale`);
      assert.ok(!background.loopAnimation || background.loopAnimation === 'none',
        `${line} ${aspect} bg loop ${background.loopAnimation}`);
      // Object planes above it still live: drift tracks present, but
      // no zoom-shrink scale track on any of them.
      assert.ok(objects.some((el) => el.motionTracks?.x || el.motionTracks?.y),
        `${line} ${aspect} object drift`);
      for (const el of objects) {
        // A constant edge-safe scale may remain, and a subject may
        // carry a whisper of meaning scale (sink 1 -> 0.995), but no
        // plane zooms: scale range stays within 0.012, never the old
        // 0.03-0.08 parallax zoom.
        const scale = el.motionTracks?.scale;
        if (scale) {
          const values = scale.map((k) => k.value);
          assert.ok(Math.max(...values) - Math.min(...values) <= 0.012,
            `${line} ${aspect} ${el.label} zoom ${JSON.stringify(scale)}`);
        }
      }
    }
  });
});

test('owner verdict: object planes own their box, background full-frame still', () => {
  // Architecture: background and object are different things. An
  // object plane baked into a 100x100 full-frame box can only move
  // the whole frame; re-boxed, it is selectable/draggable/movable
  // on its own while the background plane stays full-frame still.
  const lines = [
    "There's a beautiful word that corporations have become particularly fond of.",
    'Clean energy', 'clean technology', 'clean transportation',
    'Put that word beside a product',
    'Scientists launched a rocket toward the moon.',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    let reboxed = 0;
    lines.forEach((line, i) => {
      const { elements } = sentenceIllustrationElements(
        line, i, `b${i}`, 0, aspect, { captions: lines, index: i });
      const imgs = elements.filter((e) => e.type === 'image');
      const [background, ...objects] = imgs;
      assert.deepEqual(
        [background.x, background.y, background.width, background.height],
        [0, 0, 100, 100], `${aspect} ${line} background full-frame`);
      assert.equal(background.motionTracks?.x, undefined);
      for (const el of objects) {
        const own = el.width < 99 || el.height < 99;
        if (own) reboxed += 1;
        // Drift tracks are absolute stage %: they must ride on the
        // plane's own box, never teleport it to the frame corner.
        for (const k of el.motionTracks?.x ?? []) {
          assert.ok(Math.abs(k.value - el.x) <= 1,
            `${aspect} ${el.label} x track ${k.value} vs box x ${el.x}`);
        }
        for (const k of el.motionTracks?.y ?? []) {
          assert.ok(Math.abs(k.value - el.y) <= 1,
            `${aspect} ${el.label} y track ${k.value} vs box y ${el.y}`);
        }
        // Remapped nodes stay inside the square canvas.
        for (const p of el.vectorGraphic?.paths ?? []) {
          for (const n of p.nodes) {
            assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000,
              `${aspect} ${el.label} node ${n.x},${n.y}`);
          }
        }
      }
    });
    assert.ok(reboxed >= 3, `${aspect}: object planes re-boxed (${reboxed})`);
  }
});

test('owner verdict: frame-spanning plane is environment, never travels', () => {
  // Live 9638a16: one object repeating, no motion, faded random
  // background. Architecture half: object planes authored wider
  // than the crop (turbines, solar field, foreground bands) were
  // rejected by re-boxing and stayed 100x100 full-frame, so they
  // were neither separate objects nor safely movable. Now they
  // clip to the window and own their visible box; a plane that
  // still spans the frame on an axis gets no travel on that
  // axis, and the background plane never moves at all.
  const lines = [
    'Clean energy powers the village',
    'The boat sank beside the lighthouse',
    'Rain fell over the dry fields',
    'Children carried water from the well',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    lines.forEach((line, i) => {
      const { elements } = sentenceIllustrationElements(
        line, i, `s${i}`, 0, aspect, { captions: lines, index: i });
      const imgs = elements.filter((e) => e.type === 'image');
      assert.ok(imgs.length >= 2, `${aspect} ${line}: separate planes`);
      const [background, ...objects] = imgs;
      assert.deepEqual(
        [background.x, background.y, background.width, background.height],
        [0, 0, 100, 100], `${aspect} ${line} background full-frame`);
      assert.equal(background.motionTracks?.x, undefined);
      assert.equal(background.motionTracks?.y, undefined);
      for (const el of objects) {
        assert.ok(el.width <= 100 && el.height <= 100,
          `${aspect} ${el.label} box inside frame`);
        if (el.width >= 99) assert.equal(el.motionTracks?.x, undefined,
          `${aspect} ${el.label} spans width, no x travel`);
        if (el.height >= 99) assert.equal(el.motionTracks?.y, undefined,
          `${aspect} ${el.label} spans height, no y travel`);
      }
    });
  }
});

test('owner verdict: hero plane drift is visible, not a 2px freeze', () => {
  // Live 9638a16: "no animation at all, no motion at all."
  // The drift amplitude formula crossed zero at depth 0.5,
  // where hero planes sit: boat hero travelled 0.16% (~2px)
  // over the whole scene. Every non-spanning object plane
  // must now travel a visible distance on at least one axis,
  // while the background plane stays exactly still.
  const lines = [
    'The boat crossed the river at dawn.',
    'The train pulled into the station.',
    "There's a beautiful word that corporations have.",
  ];
  lines.forEach((line, i) => {
    const { elements } = sentenceIllustrationElements(line, i, `v${i}`, 0, '16:9', { captions: lines, index: i });
    const imgs = elements.filter((e) => e.type === 'image');
    const [background, ...objects] = imgs;
    assert.equal(background.motionTracks?.x, undefined, `${line} bg x`);
    assert.equal(background.motionTracks?.y, undefined, `${line} bg y`);
    const range = (keys?: { value: number }[]) => keys && keys.length
      ? Math.max(...keys.map((k) => k.value)) - Math.min(...keys.map((k) => k.value)) : 0;
    const hero = objects.find((el) => /hero|plaque/i.test(el.label)) ?? objects[0];
    assert.ok(hero, `${line} hero plane`);
    const travel = Math.max(range(hero.motionTracks?.x), range(hero.motionTracks?.y));
    assert.ok(travel >= 0.8, `${line} ${hero.label} travel ${travel.toFixed(2)}%`);
  });
});

test('owner verdict: background holds no baked objects, grouped objects own layers', () => {
  // Architecture: background and object are different things.
  // The background plane arrived with setting objects baked in
  // (sky + three towers + sun in one 72-path layer) and object
  // planes grouped street + three executives, hill + three
  // turbines — none of them selectable/movable/deletable alone.
  // Now the background keeps only sky/backdrop, each named
  // object owns a layer and box, and the hero stays whole.
  const lines = [
    "There's a beautiful word that corporations have invented for this",
    'Clean energy powers the village',
    'The boat crossed the river past the lighthouse',
    'Clean transportation moves the city',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const corporate = sentenceIllustrationElements(lines[0], 0, 'g0', 0, aspect, { captions: lines, index: 0 });
    const imgs = corporate.elements.filter((e) => e.type === 'image');
    const [background, ...objects] = imgs;
    assert.deepEqual([background.x, background.y, background.width, background.height], [0, 0, 100, 100]);
    assert.equal(background.motionTracks?.x, undefined, `${aspect} background still`);
    for (const p of background.vectorGraphic?.paths ?? []) {
      assert.ok(!/tower|sun|cloud/i.test(p.name),
        `${aspect} background baked object: ${p.name}`);
    }
    const labels = objects.map((e) => e.label);
    for (const want of ['Left tower', 'Right tower', 'Executive one', 'Executive two', 'Executive three']) {
      const el = objects.find((e) => e.label.endsWith(`/ ${want}`));
      assert.ok(el, `${aspect} separate layer: ${want} in ${labels.join(' | ')}`);
      assert.ok(el.width < 99 && el.height < 99, `${aspect} ${want} own box ${el.width}x${el.height}`);
    }
    // Paint order preserved: zIndex strictly increases.
    const zs = imgs.map((e) => e.zIndex);
    assert.deepEqual(zs, [...zs].sort((a, b) => a - b), `${aspect} paint order`);
    assert.equal(new Set(zs).size, zs.length, `${aspect} unique zIndex`);

    const energy = sentenceIllustrationElements(lines[1], 1, 'g1', 0, aspect, { captions: lines, index: 1 });
    const turbines = energy.elements.filter((e) => /\/ Turbine (left|right|mid)$/.test(e.label));
    assert.equal(turbines.length, 3, `${aspect} three separate turbines`);
    for (const t of turbines) assert.ok(t.width < 99, `${aspect} ${t.label} own box`);

    // Hero integrity: the boat is ONE object, not hull/sail/mast.
    const boat = sentenceIllustrationElements(lines[2], 2, 'g2', 0, aspect, { captions: lines, index: 2 });
    const heroes = boat.elements.filter((e) => /\/ Hero /.test(e.label));
    assert.equal(heroes.length, 1, `${aspect} hero stays whole`);
    assert.ok((heroes[0].vectorGraphic?.paths.length ?? 0) >= 10, `${aspect} hero paths together`);

    // One authored object stays one layer: the bus is not
    // body/window/wheel pieces.
    const transit = sentenceIllustrationElements(lines[3], 3, 'g3', 0, aspect, { captions: lines, index: 3 });
    const bus = transit.elements.filter((e) => /Electric bus/.test(e.label));
    assert.equal(bus.length, 1, `${aspect} bus one layer: ${bus.map((e) => e.label).join(' | ')}`);
  }
});

test('owner verdict: a person is one object layer, thin objects own their box', () => {
  // Architecture: many objects in many layers — but one person
  // is ONE object. The witness figure arrived split into ~18
  // body-part layers (leg/trouser/foot/hair/arm/eye/brow/nose/
  // mouth), each drifting in alternating directions so the
  // figure tore apart, tiny parts left as 100x100 full-frame
  // click-blocking layers, 37 elements in one scene. A thin
  // object (workshop vice handle, under 1% tall) was likewise
  // rejected into a full-frame box. Now the person is one
  // layer with its own box, distinct named objects (workshop
  // bench/lamp, executives, turbines) stay separate, and the
  // thin object owns a small box.
  const lines = [
    "There's a beautiful word that corporations have invented for this",
    'A worker repairs a machine in the workshop.',
    'Clean energy powers the village',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const scene = sentenceIllustrationElements(lines[1], 1, 'w1', 0, aspect, { captions: lines, index: 1 });
    const imgs = scene.elements.filter((e) => e.type === 'image');
    const witness = imgs.filter((e) => /\/ Witness( two)?$/.test(e.label));
    assert.ok(witness.length >= 1, `${aspect} witness layer: ${imgs.map((e) => e.label).join(' | ')}`);
    for (const w of witness) {
      assert.ok((w.vectorGraphic?.paths.length ?? 0) >= 40,
        `${aspect} ${w.label} whole figure, paths ${w.vectorGraphic?.paths.length}`);
      assert.ok(w.width < 99 && w.height < 99, `${aspect} ${w.label} own box ${w.width}x${w.height}`);
    }
    // No body-part layers remain.
    const parts = imgs.filter((e) => /\/ Witness (leg|trouser|foot|hair|arm|eye|brow|nose|mouth)$/.test(e.label));
    assert.equal(parts.length, 0, `${aspect} no torn part layers`);
    // Thin object owns its box, not the frame.
    const vice = imgs.find((e) => /Workshop vice$/.test(e.label));
    assert.ok(vice, `${aspect} vice layer`);
    assert.ok(vice.width < 99 && vice.height < 20,
      `${aspect} vice own thin box ${vice.width}x${vice.height}`);
    // Distinct named objects were not merged into the person
    // or each other.
    for (const want of ['Workshop bench', 'Workshop lamp', 'Workshop toolbox']) {
      assert.ok(imgs.some((e) => e.label.endsWith(`/ ${want}`)),
        `${aspect} separate object: ${want}`);
    }
    assert.ok(imgs.length <= 24, `${aspect} element count sane: ${imgs.length}`);
    // Background still full-frame and still.
    assert.deepEqual([imgs[0].x, imgs[0].y, imgs[0].width, imgs[0].height], [0, 0, 100, 100]);
    assert.equal(imgs[0].motionTracks?.x, undefined);
  }
});

test('semantic person planes remain whole after legacy path-budget chunking', () => {
  for (const aspect of ['16:9', '9:16'] as const) {
    const singular = sentenceIllustrationElements('A worker repairs a machine in the workshop.', 1, 'one', 0, aspect);
    assert.equal(singular.elements.filter(e => /\/ Witness( two)?$/.test(e.label)).length, 1);
    const plural = sentenceIllustrationElements('They repair machines in the workshop.', 1, 'group', 0, aspect);
    const figures = plural.elements.filter(e => /\/ Witness( two)?$/.test(e.label));
    assert.equal(figures.length, 2);
    for (const figure of figures) {
      const names = figure.vectorGraphic?.paths.map(p => p.name) ?? [];
      assert.ok(names.some(n => /head$/.test(n)) && names.some(n => /foot left$/.test(n)) && names.some(n => /arm right$/.test(n)), figure.label);
      assert.ok(figure.width < 99 && figure.height < 99);
    }
  }
});

test('owner verdict: thick-stroke small object owns its box, only background is full-frame', () => {
  // Architecture: a small object with a thick stroke (tree
  // branch, deer antler, magnifier handle, office clock hands)
  // remapped past the vector width cap (80) inside its tight
  // box, so the re-box was rejected and the object stayed a
  // 100x100 full-frame layer — click-blocking everywhere, its
  // entrance zoom/slide moving the whole frame plane, no own
  // motion. The box now expands symmetrically until the
  // remapped stroke fits, geometry exact, so the background
  // is the ONLY full-frame layer in the scene.
  const lines = [
    "There's a beautiful word that corporations have become particularly fond of.",
    'Clean.', 'Clean energy', 'clean technology', 'clean transportation',
    'a clean future.', 'Put that word beside a product',
    'paint the advertisement green', 'show a few mountains in the background',
    'and suddenly an industrial corporation', 'a guardian of nature.',
    'But I have a question.', 'Clean where?',
    'Children carried baskets through the market to the school garden.',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    lines.forEach((line, i) => {
      const scene = sentenceIllustrationElements(line, i, `t${i}`, 0, aspect, { captions: lines, index: i });
      const imgs = scene.elements.filter((e) => e.type === 'image');
      const full = imgs.filter((e) => e.width >= 99 && e.height >= 99);
      assert.equal(full.length, 1,
        `${aspect} scene ${i} only background full-frame: ${full.map((e) => e.label).join(' | ')}`);
      assert.equal(full[0], imgs[0], `${aspect} scene ${i} full-frame layer is the background`);
      for (const e of imgs) {
        for (const p of e.vectorGraphic?.paths ?? []) {
          assert.ok((p.width ?? 0) <= 80, `${aspect} scene ${i} ${e.label} stroke ${p.width} within cap`);
        }
      }
    });
    // The named thick-stroke objects own a box and drift.
    const guardian = sentenceIllustrationElements(lines[10], 10, 'tg', 0, aspect, { captions: lines, index: 10 });
    for (const want of ['Branch left', 'Branch right', 'Deer antler']) {
      const el = guardian.elements.find((e) => e.label.endsWith(`/ ${want}`));
      assert.ok(el, `${aspect} ${want} layer`);
      assert.ok(el.width < 99 && el.height < 99, `${aspect} ${want} own box ${el.width}x${el.height}`);
      assert.ok(el.motionTracks?.x || el.motionTracks?.y, `${aspect} ${want} living drift`);
    }
    const where = sentenceIllustrationElements(lines[12], 12, 'tw', 0, aspect, { captions: lines, index: 12 });
    const magnifier = where.elements.find((e) => e.label.endsWith('/ Magnifier'));
    assert.ok(magnifier && magnifier.width < 99 && magnifier.height < 99,
      `${aspect} magnifier own box ${magnifier?.width}x${magnifier?.height}`);
  }
});

test('owner verdict: every layer owns a distinct label identity', () => {
  // Architecture: many objects in many layers, each separately
  // selectable/editable in the Layers panel. The product-word
  // scene carries two designed words — the big "CLEAN" and
  // the bottle's own "clean" — and both arrived labelled
  // "... / word": two identical panel rows, and a hand
  // edit/delete could not say which word it meant. The first
  // layer keeps its exact label (manual-edit matching is
  // exact-label first); only the duplicate gains its own
  // identity, named by its text.
  const lines = [
    "There's a beautiful word that corporations have become particularly fond of.",
    'Clean.', 'Clean energy', 'clean technology', 'clean transportation',
    'a clean future.', 'Put that word beside a product',
    'paint the advertisement green', 'show a few mountains in the background',
    'and suddenly an industrial corporation', 'a guardian of nature.',
    'But I have a question.', 'Clean where?',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    lines.forEach((line, i) => {
      const scene = sentenceIllustrationElements(line, i, `u${i}`, 0, aspect, { captions: lines, index: i });
      const labels = scene.elements.map((e) => e.label);
      assert.equal(new Set(labels).size, labels.length,
        `${aspect} scene ${i} distinct labels: ${labels.join(' | ')}`);
      const ids = scene.elements.map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, `${aspect} scene ${i} distinct ids`);
    });
    const product = sentenceIllustrationElements(lines[6], 6, 'up', 0, aspect, { captions: lines, index: 6 });
    const words = product.elements.filter((e) => e.type === 'heading');
    assert.equal(words.length, 2, `${aspect} two designed words`);
    // First word keeps the exact historical label; the
    // bottle's word is identified by its own text.
    assert.equal(words[0].label, 'Sentence illustration / product-word / word');
    assert.equal(words[0].text, 'CLEAN');
    assert.equal(words[1].label, 'Sentence illustration / product-word / word "clean"');
    assert.equal(words[1].text, 'clean');
    // Both stay separate typography layers with their own box.
    for (const w of words) {
      assert.ok(w.width < 99 && w.height < 99, `${aspect} ${w.label} own box`);
    }
    assert.notDeepEqual(
      [words[0].x, words[0].y], [words[1].x, words[1].y],
      `${aspect} words sit in different places`);
  }
});

test('owner verdict: surface-mounted object is one layer, not baked into the wall', () => {
  // Architecture: background and object are different things.
  // A surface word in a path name ("Classroom wall clock",
  // "Office wall clock", "Home floor lamp", "Workshop floor
  // cable") was read as "this is background", so the clock and
  // chart faces were baked into the still background plane
  // while their hands/marks drifted as separate layers — one
  // object torn in two. The lamp was labelled "Home floor"
  // and workshop cable + sawdust were grouped as one
  // "Workshop floor" layer. The surface is background only
  // when the surface itself is named ("wall behind board",
  // "window wall", "floor band"); an object noun after it is
  // the object, joining its own parts in one layer.
  const science = [
    'Scientists launched a rocket toward the moon.',
    'A satellite now watches the planet from orbit.',
    'In the laboratory, a microscope revealed tiny bacteria.',
    'Robots and artificial intelligence changed the factory.',
    'Children at school read books about distant stars.',
    'A new vaccine reached the hospital in time.',
  ];
  const mixed = [
    'But the river did not return that year.',
    'Warning: the dam could break at any moment.',
    'Suddenly, the hidden door opened in the wall.',
    'The city grew, while the forest shrank.',
    'Because the rain failed, the crops died.',
    'What if the sea rose over the village?',
    'In the end, the small boat reached home.',
    'Never trust a promise painted green.',
    'The microscope revealed tiny bacteria in the water.',
    'A strange light appeared over the dark field.',
    'She cooked rice in the kitchen while rain fell outside.',
    'The doctor checked the patient in the hospital room.',
    'Workers repaired machines in the workshop all day.',
    'Books filled the library shelves from floor to ceiling.',
    'The train waited at the station under the canopy.',
    'Money changed hands inside the bank hall.',
    'A lamp glowed beside the bed in the small home.',
    'Vegetables covered the market stalls in the morning.',
    'The garden hedge hid the house from the road.',
    'Stars appeared over the rooftops at night.',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const classroom = sentenceIllustrationElements(
      science[2], 2, 'c2', 0, aspect, { captions: science, index: 2 });
    const imgs = classroom.elements.filter((e) => e.type === 'image');
    const bgNames = (imgs[0].vectorGraphic?.paths ?? []).map((p) => p.name);
    // True surfaces stay in the still background.
    assert.ok(bgNames.includes('Classroom wall behind board'), `${aspect} wall in background`);
    assert.ok(bgNames.includes('Classroom floor band'), `${aspect} floor in background`);
    // No object face baked into the background.
    assert.ok(!bgNames.some((n) => /clock|chart/.test(n)),
      `${aspect} no clock/chart baked in background: ${bgNames.join(' | ')}`);
    const clock = imgs.find((e) => e.label.endsWith('/ Classroom clock'));
    assert.ok(clock, `${aspect} classroom clock layer`);
    assert.deepEqual(
      (clock.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Classroom wall clock', 'Classroom clock hands'],
      `${aspect} clock face and hands one object`);
    assert.ok(clock.width < 99 && clock.height < 99, `${aspect} clock own box`);
    const chart = imgs.find((e) => e.label.endsWith('/ Classroom chart'));
    assert.ok(chart, `${aspect} classroom chart layer`);
    assert.deepEqual(
      (chart.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Classroom wall chart', 'Classroom chart globe mark'],
      `${aspect} chart and its mark one object`);

    const office = sentenceIllustrationElements(
      'In the office, the window wall and wall clock are visible.', 5, 'o5', 0, aspect);
    const oImgs = office.elements.filter((e) => e.type === 'image');
    const oBg = (oImgs[0].vectorGraphic?.paths ?? []).map((p) => p.name);
    assert.ok(oBg.includes('Office wall with window band'), `${aspect} window wall stays background`);
    assert.ok(!oBg.some((n) => /clock/.test(n)), `${aspect} office clock not baked`);
    const oClock = oImgs.find((e) => e.label.endsWith('/ Office clock'));
    assert.deepEqual(
      (oClock?.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Office wall clock', 'Office clock hands'],
      `${aspect} office clock face and hands one object`);

    // The lamp is the lamp, not the floor; cable and sawdust
    // are two objects, not one floor layer.
    const home = sentenceIllustrationElements(
      mixed[16], 16, 'h16', 0, aspect);
    const lamp = home.elements.find((e) => e.label.endsWith('/ Home lamp'));
    assert.ok(lamp, `${aspect} home lamp layer`);
    assert.deepEqual(
      (lamp.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Home floor lamp stem', 'Home floor lamp shade'],
      `${aspect} lamp stem and shade one object`);
    assert.ok(!home.elements.some((e) => e.label.endsWith('/ Home floor')),
      `${aspect} no layer mislabelled as the floor`);

    const workshop = sentenceIllustrationElements(
      mixed[12], 12, 'w12', 0, aspect, { captions: mixed, index: 12 });
    for (const want of ['Workshop cable', 'Workshop sawdust']) {
      const el = workshop.elements.find((e) => e.label.endsWith(`/ ${want}`));
      assert.ok(el, `${aspect} separate object: ${want}`);
      assert.equal(el.vectorGraphic?.paths.length, 1, `${aspect} ${want} alone in its layer`);
    }
    assert.ok(!workshop.elements.some((e) => e.label.endsWith('/ Workshop floor')),
      `${aspect} cable and sawdust not grouped as the floor`);
  }
});

test('owner verdict: intention and relation overlays split into separate object layers', () => {
  // Architecture: many objects in many layers, background and
  // object are different things. Kept whole, "Intention reveal"
  // was a second 100x100 full-frame layer over the hero (rays +
  // both curtains baked together, click-blocking everywhere),
  // "Intention warning" bound the warning sign to the
  // frame-wide danger bar, and "Relation cause/contrast" bound
  // the other side's whole hero to the arrow/divider/badge —
  // none of them selectable, movable, deletable or given
  // motion alone. Now each named thing owns its layer and box,
  // parts of one sign/arrow/other-side stay together, the
  // background is the only full-frame layer, and the split
  // device drifts in one direction so badge stays on divider
  // and arrow stays attached to the other side.
  const lines = [
    'Warning: the dam could break at any moment.',
    'Suddenly, the hidden door opened in the wall.',
    'The city grew, while the forest shrank.',
    'Because the rain failed, the crops died.',
    'What if the sea rose over the village?',
    'In the end, the small boat reached home.',
    'Never trust a promise painted green.',
    'The microscope revealed tiny bacteria in the water.',
    'Time is a river that carries every boat away.',
    'But the boat did not sink; it rose with the tide.',
    'The old bridge stood, but the new road changed everything.',
    'That is why they left the village.',
  ];
  const travel = (keys?: { value: number }[]) => keys && keys.length >= 2
    ? keys[keys.length - 1].value - keys[0].value : 0;
  for (const aspect of ['16:9', '9:16'] as const) {
    lines.forEach((line, i) => {
      const scene = sentenceIllustrationElements(line, i, `o${i}`, 0, aspect, { captions: lines, index: i });
      const imgs = scene.elements.filter((e) => e.type === 'image');
      const full = imgs.filter((e) => e.width >= 99 && e.height >= 99);
      assert.equal(full.length, 1,
        `${aspect} scene ${i} only background full-frame: ${full.map((e) => e.label).join(' | ')}`);
      assert.equal(full[0], imgs[0], `${aspect} scene ${i} full-frame layer is the background`);
      assert.equal(imgs[0].motionTracks?.x, undefined, `${aspect} scene ${i} background still`);
    });

    // Reveal: rays and each curtain separate, none full-frame.
    const reveal = sentenceIllustrationElements(lines[7], 7, 'or', 0, aspect, { captions: lines, index: 7 });
    const rays = reveal.elements.find((e) => e.label.endsWith('/ Intention reveal / Reveal rays'));
    const curtainL = reveal.elements.find((e) => e.label.endsWith('/ Intention reveal / Reveal curtain left'));
    const curtainR = reveal.elements.find((e) => e.label.endsWith('/ Intention reveal / Reveal curtain right'));
    assert.ok(rays && curtainL && curtainR, `${aspect} reveal split into rays + curtains`);
    assert.equal(rays.vectorGraphic?.paths.length, 8, `${aspect} rays together`);
    for (const el of [rays, curtainL, curtainR]) {
      assert.ok(el.width < 99 || el.height < 99, `${aspect} ${el.label} not full-frame`);
    }
    assert.ok(curtainL.width < 20 && curtainR.width < 20, `${aspect} curtains own narrow boxes`);
    assert.ok(Math.abs(travel(rays.motionTracks?.x) - travel(curtainL.motionTracks?.x)) < 0.01,
      `${aspect} reveal device drifts together, curtains keep framing rays`);

    // Warning: sign (triangle+bar+dot) separate from danger frame.
    const warning = sentenceIllustrationElements(lines[0], 0, 'ow', 0, aspect, { captions: lines, index: 0 });
    const sign = warning.elements.find((e) => e.label.endsWith('/ Intention warning / Warning sign'));
    const danger = warning.elements.find((e) => e.label.endsWith('/ Intention warning / Danger frame'));
    assert.ok(sign && danger, `${aspect} warning sign and danger frame separate`);
    assert.deepEqual((sign.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Warning triangle', 'Warning bar', 'Warning dot'], `${aspect} sign parts together`);
    assert.ok(sign.width < 99 && sign.height < 99, `${aspect} sign own box`);
    assert.equal(danger.motionTracks?.x, undefined, `${aspect} frame-spanning danger bar no x travel`);

    // Relation cause: other side whole, arrow its own layer.
    const cause = sentenceIllustrationElements(lines[3], 3, 'oc', 0, aspect, { captions: lines, index: 3 });
    const other = cause.elements.find((e) => e.label.endsWith('/ Relation cause / Other side'));
    const arrow = cause.elements.find((e) => e.label.endsWith('/ Relation cause / Cause arrow'));
    assert.ok(other && arrow, `${aspect} relation other side and arrow separate`);
    assert.ok((other.vectorGraphic?.paths.length ?? 0) >= 10, `${aspect} other side stays whole`);
    assert.deepEqual((arrow.vectorGraphic?.paths ?? []).map((p) => p.name),
      ['Cause arrow shaft', 'Cause arrow head'], `${aspect} arrow parts together`);
    assert.ok(Math.abs(travel(other.motionTracks?.x) - travel(arrow.motionTracks?.x)) < 0.01,
      `${aspect} arrow stays attached to the other side while drifting`);

    // Relation contrast: divider and badge separate, badge
    // stays on the divider.
    const contrast = sentenceIllustrationElements(lines[10], 10, 'ok', 0, aspect, { captions: lines, index: 10 });
    const divider = contrast.elements.find((e) => e.label.endsWith('/ Relation contrast / Contrast divider'));
    const badge = contrast.elements.find((e) => e.label.endsWith('/ Relation contrast / Contrast badge'));
    assert.ok(divider && badge, `${aspect} contrast divider and badge separate`);
    assert.ok(divider.width < 5, `${aspect} divider own thin box`);
    assert.ok(Math.abs(travel(divider.motionTracks?.x) - travel(badge.motionTracks?.x)) < 0.01,
      `${aspect} badge stays on divider while drifting`);

    // Thin overlays merged into the foreground plane by the
    // composer keep their effect identity: negation ring and
    // slash are ONE badge layer (generic grouping split them
    // into opposite-drifting layers), conclusion sun and step
    // stay two separate things.
    // An abstract warning/negation without a literal drawable target must
    // not invent a stand-alone negation icon. The device-split checks above
    // still exercise actual rendered relation overlays.
    const negation = sentenceIllustrationElements(lines[6], 6, 'on', 0, aspect, { captions: lines, index: 6 });
    assert.ok(!negation.elements.some(e => e.label.endsWith('/ Negation badge')));
    const conclusion = sentenceIllustrationElements(lines[5], 5, 'oe', 0, aspect, { captions: lines, index: 5 });
    for (const want of ['Conclusion sun', 'Conclusion step']) {
      const el = conclusion.elements.find((e) => e.label.endsWith(`/ ${want}`));
      assert.ok(el, `${aspect} separate object: ${want}`);
      assert.equal(el.vectorGraphic?.paths.length, 1, `${aspect} ${want} alone in its layer`);
    }
  }
});

test('owner verdict: frame-spanning setting band never moves, hero and effect still live', () => {
  // The river/lawn/road/ground band is setting, not an object: it
  // used to slide/pop in with the plane entrance and drift on the
  // axis it does not span, so the ground itself moved all scene.
  // Background/setting never moves; the hero subject and effect
  // overlays keep their motion.
  const lines = [
    'The boat crossed the river before sunrise and reached the village market.',
    'Forty families shared one tube well beside the rice field.',
    'Clean energy reached the village through a small solar panel.',
    'The lighthouse guided the fishing boat through the storm to the shore.',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    let bands = 0;
    let heroMoves = 0;
    lines.forEach((line, i) => {
      const { elements } = sentenceIllustrationElements(line, i, `eb${i}`, 0, aspect, { captions: lines, index: i });
      for (const el of elements) {
        const spanning = el.width >= 99 || el.height >= 99;
        const hero = /(^|\/ )Hero\b/.test(el.label);
        const effect = /\b(Intention|Relation|Paper grain|Foreground frame)\b/.test(el.label);
        if (spanning && !hero && !effect && el.type === 'image') {
          bands += 1;
          assert.equal(el.animation, 'fade', `${aspect} setting band fades still: ${el.label}`);
          assert.equal(el.motionTracks?.x, undefined, `${aspect} setting band no x travel: ${el.label}`);
          assert.equal(el.motionTracks?.y, undefined, `${aspect} setting band no y travel: ${el.label}`);
          assert.equal(el.motionTracks?.scale, undefined, `${aspect} setting band no zoom: ${el.label}`);
          assert.ok(!el.loopAnimation || el.loopAnimation === 'none',
            `${aspect} setting band no loop: ${el.label}`);
        }
        if (hero && (el.motionTracks?.x || el.motionTracks?.y)) heroMoves += 1;
      }
    });
    assert.ok(bands >= 4, `${aspect} probe really carried setting bands (${bands})`);
    assert.ok(heroMoves >= 1, `${aspect} hero subject still moves (${heroMoves})`);
  }
});

test('owner verdict: split setting subparts stay still, atmosphere and midground life still move', () => {
  // The background plane splits into named pieces (library
  // shelf, bank columns, market bunting) and the midground
  // into fixtures (counter, bench, cabinet). Each piece used
  // to drift on its own sign, so the room tore itself apart —
  // background motion in pieces, which the owner forbids.
  // Setting pieces fade in still; sun/cloud/birds atmosphere,
  // midground people/vehicles/water and the hero keep living.
  const lines = [
    'The library opened its doors to every child in the village.',
    'Prices rose forty percent while wages fell.',
    'The train sped through the tunnel under the mountain.',
    'The boat crossed the river past the lighthouse toward the village market at dawn.',
    'Clean energy means solar panels and wind turbines for every village.',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    let stillSetting = 0;
    let livingSetting = 0;
    let heroMoves = 0;
    lines.forEach((line, i) => {
      const { elements } = sentenceIllustrationElements(line, i, `ss${i}`, 0, aspect, { captions: lines, index: i });
      for (const el of elements) {
        const part = el.label.split('/').pop()?.trim() ?? '';
        const settingPiece = /\/ Setting (background|midground) \//.test(el.label);
        const living = /\b(sun|cloud|birds|teller|pupil|teacher|train|ripple|clothes)\b/i.test(part);
        const travel = el.motionTracks?.x || el.motionTracks?.y
          || el.motionTracks?.scale || el.motionTracks?.rotation;
        if (settingPiece && !living) {
          stillSetting += 1;
          assert.equal(el.animation, 'fade', `${aspect} setting piece fades still: ${el.label}`);
          assert.equal(travel, undefined, `${aspect} setting piece no travel: ${el.label}`);
          assert.ok(!el.loopAnimation || el.loopAnimation === 'none',
            `${aspect} setting piece no loop: ${el.label}`);
        }
        if (settingPiece && living && travel) livingSetting += 1;
        if (/(^|\/ )Hero\b/.test(el.label) && travel) heroMoves += 1;
        // Near-frame-spanning foreground ground band is ground.
        if (/\/ Foreground and people \//.test(el.label) && el.width >= 85
          && /\b(foreground|reed|fence)\b/i.test(part)) {
          assert.equal(el.animation, 'fade', `${aspect} ground band fades still: ${el.label}`);
          assert.equal(travel, undefined, `${aspect} ground band no travel: ${el.label}`);
        }
      }
    });
    assert.ok(stillSetting >= 10, `${aspect} probe really carried setting pieces (${stillSetting})`);
    assert.ok(livingSetting >= 1, `${aspect} atmosphere/midground life still moves (${livingSetting})`);
    assert.ok(heroMoves >= 1, `${aspect} hero subject still moves (${heroMoves})`);
  }
});


test('portrait cropped scene heroes stay on their constrained axis at every 60fps frame while free axis moves',()=>{
 const lines=['Clean energy powers the village','The boat sank beside the lighthouse','Rain fell over the dry fields','Children carried water from the well'];
 for(const i of [1,2]){
  const r=sentenceIllustrationElements(lines[i],i,'scene'+i,0,'9:16',{captions:lines,index:i});
  const hero=r.elements.find(e=>e.width>=99&&/Hero/.test(e.label));
  assert.ok(hero,lines[i]);const positions:number[]=[];
  for(let f=0;f<=360;f++){
   const t=f/60,p=motionPose(hero,t,6),a=computeElementAnimationState({...hero,opacity:p.opacity},t,6);
   assert.equal(p.x,hero.x);assert.equal(a.translateX,0);assert.equal(p.rotation,hero.rotation??0);assert.equal(a.rotationDelta,0);
   assert.equal(p.scale,1);assert.equal(a.scale,1);
   assert.ok(p.y>=-1e-6&&p.y+hero.height<=100+1e-6);
   positions.push(p.y);
  }
  assert.ok(Math.max(...positions)-Math.min(...positions)>.2,'free vertical movement must remain visible');
 }
});

test('literal indoor and outdoor settings outrank random hero-compatible settings',async()=>{
 const {planGeneral,literalGeneralSetting}=await import('./sentenceGeneral');
 const cases=[
  ['The worker repaired the machine in the workshop.','workshop','Workshop'],
  ['An office wall clock hangs on the window wall.','office','Office'],
  ['The doctor checked the patient in the hospital room.','hospital-room','Hospital'],
  ['The lamp glowed beside the bed in the small home.','home-interior','Home'],
  ['She cooked rice in the kitchen.','kitchen','Kitchen'],
 ] as const;
 for(const [caption,setting,prefix] of cases){
  assert.equal(literalGeneralSetting(caption),setting);
  for(const aspect of ['16:9','9:16'] as const){
   for(let i=0;i<4;i++)assert.equal(planGeneral(caption,i).setting,setting,caption);
   const r=sentenceIllustrationElements(caption,0,'literal-setting',0,aspect);
   assert.ok(r.elements.some(e=>e.vectorGraphic?.paths.some(p=>p.name.startsWith(prefix))),caption+' '+aspect);
  }
 }
 assert.equal(literalGeneralSetting('Bank interest rates increased.'),undefined);
 assert.equal(literalGeneralSetting('The office and the workshop are discussed.'),undefined);
 assert.equal(literalGeneralSetting('She went from the office to the workshop.'),undefined);
});
