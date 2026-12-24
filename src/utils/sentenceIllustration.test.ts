import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sentenceIllustrationElements, sentenceIllustrationFamily,
} from './sentenceIllustration';
import { splitTranscriptIntoSceneUnits, ATTACHED_STUDIO_VOICEOVER } from './voiceoverEngine';

test('transcript splits sentence-by-sentence with list and transformation sub-scenes', () => {
  const units = splitTranscriptIntoSceneUnits(ATTACHED_STUDIO_VOICEOVER.transcript);
  assert.deepEqual(units, [
    "There's a beautiful word that corporations have become particularly fond of.",
    'Clean.',
    'Clean energy',
    'clean technology',
    'clean transportation',
    'a clean future.',
    'Put that word beside a product',
    'paint the advertisement green',
    'show a few mountains in the background',
    'and suddenly an industrial corporation',
    'a guardian of nature.',
    'But I have a question.',
    'Clean where?',
  ]);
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
    for (const el of elements.filter((e) => e.type === 'image')) {
      assert.equal(el.fullBleed, true, `${aspect} ${el.label}`);
      assert.deepEqual([el.x, el.y, el.width, el.height], [0, 0, 100, 100]);
      assert.ok(el.vectorGraphic && el.vectorGraphic.paths.length >= 3);
      assert.ok(el.imageUrl?.startsWith('data:image/svg+xml'));
    }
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
          assert.deepEqual([el.x, el.y, el.width, el.height], [0, 0, 100, 100]);
          if (i === 0) {
            // Background plane: separate and still, no travel/zoom.
            assert.equal(el.motionTracks?.x, undefined, `${line} background x`);
            assert.equal(el.motionTracks?.y, undefined, `${line} background y`);
            assert.equal(el.motionTracks?.scale, undefined, `${line} background scale`);
          } else {
            assert.ok(el.motionTracks, 'proper animation tracks');
          }
          assert.ok(el.vectorGraphic && el.vectorGraphic.paths.length >= 3);
        });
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
