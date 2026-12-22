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
