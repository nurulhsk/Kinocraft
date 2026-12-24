import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene } from '../types/studio';
import {
  applyCaptionTemplate,
  buildTimedCaptionWords,
  captionBalancedMaxWidthCh,
  captionAtSceneTime,
  captionChunkBounds,
  captionWordTimesForScene,
  CAPTION_TEMPLATES,
  computeCaptionFrameAtTime,
  createDefaultCaptionStyle,
  exportProjectSubtitles,
} from './captionEngine';

const MOCK_SCENES: Scene[] = [
  {
    id: 's1',
    title: 'Hook',
    duration: 4,
    backgroundType: 'solid',
    backgroundColor: '#12151C',
    transition: 'dissolve',
    caption: 'Turn weekly telemetry into 2x faster team decisions.',
    elements: [],
  },
  {
    id: 's2',
    title: 'CTA',
    duration: 3.5,
    backgroundType: 'solid',
    backgroundColor: '#19202D',
    transition: 'slide',
    caption: 'Start your free 14-day workspace today.',
    elements: [],
  },
];

test('CAPTION_TEMPLATES provides 10 distinct broadcast and viral creator caption templates', () => {
  assert.equal(CAPTION_TEMPLATES.length, 10);
  const ids = new Set(CAPTION_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, 10);
  assert.ok(ids.has('creator-pop'));
  assert.ok(ids.has('karaoke-pill'));
  assert.ok(ids.has('cinema-editorial'));
  assert.ok(ids.has('neon-glow'));
  assert.ok(ids.has('highlighter-tape'));

  const base = createDefaultCaptionStyle('karaoke-pill');
  const pop = applyCaptionTemplate(base, 'creator-pop');
  assert.equal(pop.templateId, 'creator-pop');
  assert.equal(pop.textCase, 'uppercase');
  assert.equal(pop.wordAnimation, 'pop-scale');
});

test('buildTimedCaptionWords produces monotonic word spans and detects keywords plus manual highlights', () => {
  const words = buildTimedCaptionWords(
    'Turn weekly telemetry into 2x faster team decisions.',
    4.0,
    { autoEmphasizeKeywords: true, manualHighlights: [1] }
  );

  assert.equal(words.length, 8);
  for (let i = 0; i < words.length; i++) {
    assert.ok(words[i].endSec > words[i].startSec, 'Each word must have positive duration');
    if (i > 0) {
      assert.ok(words[i].startSec >= words[i - 1].endSec - 0.002, 'Word timings must be monotonic');
    }
  }
  assert.ok(words[words.length - 1].endSec <= 4.0);
  assert.equal(words[1].isManuallyHighlighted, true);
  assert.equal(words[4].isKeyword, true, 'Numeric token 2x should auto-emphasize');
  assert.equal(words[5].isKeyword, true, 'Power word faster should auto-emphasize');
});

test('owner verdict: power word highlights only beside a figure, not in ordinary lines', () => {
  const keywordsOf = (caption: string) =>
    buildTimedCaptionWords(caption, 4.0)
      .filter((w) => w.isKeyword)
      .map((w) => w.rawText.replace(/[^a-zA-Z0-9]/g, ''));
  // Ordinary explainer/story lines: no random coloured word.
  assert.deepEqual(keywordsOf('The small fish live in the deep dark water.'), []);
  assert.deepEqual(keywordsOf('She set the trapped bird free at dawn.'), []);
  assert.deepEqual(keywordsOf('They save the seeds for the next season.'), []);
  assert.deepEqual(keywordsOf('Hours passed and nobody returned home.'), []);
  assert.deepEqual(keywordsOf('Growth came slowly to the dry fields.'), []);
  // A figure earns it, and the power word beside the figure is
  // part of the claim; distant power words stay plain.
  assert.deepEqual(keywordsOf('Turn weekly telemetry into 2x faster team decisions.'), ['2x', 'faster']);
  assert.deepEqual(keywordsOf('You save 40 percent every single month.'), ['save', '40']);
  assert.deepEqual(keywordsOf('Zero rain fell on the village that year.'), ['Zero']);
  // Her explicit star highlight is untouched.
  const starred = buildTimedCaptionWords('The *boat* crossed the river.', 4.0);
  assert.equal(starred[1].isKeyword, true);
  assert.equal(starred[1].isManuallyHighlighted, true);
});

test('owner verdict: spelled figure highlights like a digit, idiom one does not', () => {
  const keywordsOf = (caption: string) =>
    buildTimedCaptionWords(caption, 4.0)
      .filter((w) => w.isKeyword)
      .map((w) => w.rawText.replace(/[^a-zA-Z0-9-]/g, ''));
  // Narration speaks its figures; they colour like digits do.
  assert.deepEqual(keywordsOf('The boat carried forty taka worth of rice.'), ['forty']);
  assert.deepEqual(keywordsOf('Five hundred families lost their homes.'), ['Five', 'hundred']);
  assert.deepEqual(keywordsOf('Prices rose forty-five percent in one winter.'), ['forty-five']);
  assert.deepEqual(keywordsOf('She saved five lakh rupees for the school.'), ['five', 'lakh']);
  assert.deepEqual(keywordsOf('Two boats crossed the river at dawn.'), ['Two']);
  assert.deepEqual(keywordsOf('A thousand trees were planted along the road.'), ['thousand']);
  assert.deepEqual(keywordsOf('One in five children had no school.'), ['One', 'five']);
  assert.deepEqual(
    keywordsOf('Between forty and fifty percent of the crop was lost.'),
    ['forty', 'fifty'],
  );
  // The power word beside a spelled figure is part of the claim.
  assert.deepEqual(keywordsOf('You save forty percent every month.'), ['save', 'forty']);
  // Article-like / idiomatic "one", ordinals and clock time stay plain.
  assert.deepEqual(keywordsOf('One day the boat returned to the village.'), []);
  assert.deepEqual(keywordsOf('One of the children opened the gate.'), []);
  assert.deepEqual(keywordsOf('First the rain came, then the river rose.'), []);
  assert.deepEqual(keywordsOf('The train left at half past five.'), []);
  assert.deepEqual(keywordsOf('Two of them stayed behind.'), []);
});

test('computeCaptionFrameAtTime chunks words accurately and advances activeWordIndex over time', () => {
  const style = createDefaultCaptionStyle('creator-pop'); // wordsPerChunk: 4
  const early = computeCaptionFrameAtTime(
    'Turn weekly telemetry into 2x faster team decisions.',
    4.0,
    0.2,
    style
  );
  const late = computeCaptionFrameAtTime(
    'Turn weekly telemetry into 2x faster team decisions.',
    4.0,
    3.2,
    style
  );

  assert.equal(early.totalChunks, 2);
  assert.equal(early.chunkIndex, 0);
  assert.equal(early.visibleWords.length, 4);
  assert.equal(early.visibleWords[0].displayText, 'TURN');

  assert.equal(late.chunkIndex, 1);
  assert.ok(late.activeWordIndex > early.activeWordIndex);
  assert.equal(late.visibleWords[0].displayText, '2X');
});

test('exportProjectSubtitles generates valid SRT and WebVTT files across multi-scene timelines', () => {
  const srt = exportProjectSubtitles(MOCK_SCENES, 'srt', 12);
  assert.ok(srt.includes('1\n00:00:00,'));
  assert.ok(srt.includes('-->'));
  assert.ok(srt.includes('Turn weekly telemetry into 2x faster team decisions.'));
  assert.ok(srt.includes('2\n00:00:04,'));
  assert.ok(srt.includes('Start your free 14-day workspace today.'));

  const vtt = exportProjectSubtitles(MOCK_SCENES, 'vtt', 4);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.ok(vtt.includes('00:00:00.'));
  assert.ok(vtt.includes('00:00:04.'));
});

test('real SRT/Whisper word onsets drive caption word sync; stale onsets are rejected', () => {
  const wordTimes = [
    { text: 'hello', startSec: 0.2, endSec: 0.8 },
    { text: 'brave', startSec: 1.4, endSec: 1.9 },
    { text: 'world', startSec: 2.6, endSec: 3.1 },
  ];
  const words = buildTimedCaptionWords('hello brave world', 3.5, { wordTimes });
  assert.deepEqual(words.map(w => [w.startSec, w.endSec]), [[0.2, 0.8], [1.4, 1.9], [2.6, 3.1]]);
  const style = createDefaultCaptionStyle();
  // At 1.0s the estimated timing would already highlight 'brave';
  // real onsets keep 'hello' active until 1.4s.
  assert.equal(computeCaptionFrameAtTime('hello brave world', 3.5, 1.0, style, undefined, wordTimes).activeWordIndex, 0);
  assert.equal(computeCaptionFrameAtTime('hello brave world', 3.5, 1.5, style, undefined, wordTimes).activeWordIndex, 1);
  // Edited transcript: onsets no longer align, estimated timing returns.
  const edited = buildTimedCaptionWords('hello new world', 3.5, { wordTimes });
  assert.notEqual(edited[1].startSec, 1.4);
});

test('caption chunk never cuts a noun phrase in half (reads as truncation)', () => {
  const style = { ...createDefaultCaptionStyle('karaoke-pill'), wordsPerChunk: 7 };
  const frame = computeCaptionFrameAtTime(
    'Every frame lands exactly on the sixty frame grid today.',
    4.0, 0.2, style,
  );
  const shown = frame.visibleWords.map(w => w.rawText).join(' ');
  assert.ok(!/on the sixty$/.test(shown), `chunk must not end mid-phrase: "${shown}"`);
  // Balanced chunks keep the phrase whole in whichever chunk
  // holds it ("Every frame lands exactly" | "on the sixty frame
  // grid today."), instead of greedy pulling it into chunk one.
  const words = 'Every frame lands exactly on the sixty frame grid today.'.split(' ');
  const bounds = captionChunkBounds(words, 7);
  const chunks = bounds.slice(0, -1).map((s, i) => words.slice(s, bounds[i + 1]).join(' '));
  assert.ok(chunks.some(c => c.includes('sixty frame')), `phrase whole: ${chunks.join(' | ')}`);
  assert.ok(chunks.every(c => !/on the sixty$/.test(c)), chunks.join(' | '));
});

test('long caption wraps balanced, pill hugs two even lines', () => {
  // Short captions keep the template width (pill already hugs).
  assert.equal(captionBalancedMaxWidthCh('Hello brave world'), null);
  assert.equal(captionBalancedMaxWidthCh(''), null);
  // 63 chars: greedy at 90% frame width is one long line + orphan;
  // balanced target is ~32 chars/line, so the ch cap must land
  // well under the full caption length.
  const ch = captionBalancedMaxWidthCh('On a rocky shore, one lighthouse still guides boats through the dark.');
  assert.ok(ch !== null && ch >= 28 && ch <= 38, `balanced ch cap, got ${ch}`);
  // Very long caption still narrows below its full length.
  const long = captionBalancedMaxWidthCh('Every evening the keeper climbs the narrow winding stairs and lights the great lamp above the harbour water.');
  assert.ok(long !== null && long < 60, `long caption narrows, got ${long}`);
});

test('owner verdict: caption chunks balance, no orphan tail pill, phrase lands', () => {
  const chunksOf = (caption: string, max = 7) => {
    const words = caption.split(' ');
    const bounds = captionChunkBounds(words, max);
    return bounds.slice(0, -1).map((s, i) => words.slice(s, bounds[i + 1]).join(' '));
  };
  // Greedy 7+2 left a pill holding only "for this."; balanced 4+5.
  assert.deepEqual(
    chunksOf("There's a beautiful word that corporations have for this."),
    ["There's a beautiful word", 'that corporations have for this.'],
  );
  // Greedy ended "...rocks in the" then "dark." alone.
  const lighthouse = chunksOf('The lighthouse warned ships away from the rocks in the dark.');
  assert.ok(lighthouse.every(c => c.split(' ').length >= 3), lighthouse.join(' | '));
  assert.ok(!/ in the$/.test(lighthouse[0]), lighthouse.join(' | '));
  // Modifier stays with its noun; comparative phrase completes.
  assert.ok(chunksOf('Children carried water from the village well to their homes every morning.')[0].endsWith('village well'));
  assert.ok(chunksOf('Under the sea, a mountain taller than Everest would still not reach the surface.')[0].endsWith('than Everest'));
  assert.ok(chunksOf('The ferry crossed the river before the market opened for the day.')[0].endsWith('river'));
  // Small explicit chunk settings are never exceeded.
  assert.ok(chunksOf('Turn weekly telemetry into 2x faster team decisions today now', 4)
    .every(c => c.split(' ').length <= 4));
  // A 3-word template never strands a one-word pill either:
  // "There's | a beautiful word | ..." read as truncation.
  const three = chunksOf("There's a beautiful word that corporations have invented for this", 3);
  assert.ok(three.every(c => c.split(' ').length >= 2 && c.split(' ').length <= 3), three.join(' | '));
  // On-screen frame and exported cues share the same bounds.
  const style = createDefaultCaptionStyle();
  const frame = computeCaptionFrameAtTime(
    "There's a beautiful word that corporations have for this.", 4, 3.6, style);
  assert.equal(frame.visibleWords.map(w => w.rawText).join(' '), 'that corporations have for this.');
});

test('owner verdict: caption waits for the voice and leaves after it, figure stays with its unit', () => {
  const style = createDefaultCaptionStyle('karaoke-pill');
  // Real onsets: narration speaks 2.0-3.2s inside a 6s scene.
  // The pill must not read the line seconds before the voice
  // or linger seconds after it; a short lead/hold is fine.
  const wordTimes = [
    { text: 'The', startSec: 2.0, endSec: 2.2 },
    { text: 'boat', startSec: 2.2, endSec: 2.6 },
    { text: 'crossed', startSec: 2.6, endSec: 3.0 },
    { text: 'home', startSec: 3.0, endSec: 3.2 },
  ];
  const at = (t: number) =>
    computeCaptionFrameAtTime('The boat crossed home', 6, t, style, undefined, wordTimes);
  assert.deepEqual(at(0).visibleWords, []);
  assert.equal(at(0).activeWordIndex, -1);
  assert.deepEqual(at(1.5).visibleWords, []);
  assert.ok(at(1.9).visibleWords.length > 0, 'short lead-in still shows');
  assert.equal(at(1.9).activeWordIndex, -1, 'no word spoken yet in the lead');
  assert.equal(at(2.3).activeWordIndex, 1);
  assert.ok(at(3.8).visibleWords.length > 0, 'reading hold after last word');
  assert.deepEqual(at(5.9).visibleWords, []);
  assert.equal(at(5.9).activeWordIndex, -1);
  // Estimated timing fills the scene, so it never blinks at a cut.
  const estimated = (t: number) =>
    computeCaptionFrameAtTime('The boat crossed the wide river home', 4, t, style);
  assert.ok(estimated(0).visibleWords.length > 0);
  assert.ok(estimated(3.99).visibleWords.length > 0);
  // A figure is not split from what it counts across pills.
  const chunksOf = (caption: string, max = 4) => {
    const words = caption.split(' ');
    const bounds = captionChunkBounds(words, max);
    return bounds.slice(0, -1).map((s, i) => words.slice(s, bounds[i + 1]).join(' '));
  };
  const taka = chunksOf('The boat carried forty taka to the village market today');
  assert.ok(taka.some(c => c.includes('forty taka')), taka.join(' | '));
  const digit = chunksOf('She saved 40 taka every week for the school roof fund');
  assert.ok(digit.some(c => c.includes('40 taka')), digit.join(' | '));
});

test('owner verdict: real cue onsets reach the caption frame, edited caption keeps estimate', () => {
  const cues = [
    { text: 'The boat crossed home', startSec: 12.0, endSec: 13.2, wordTimes: [
      { text: 'The', startSec: 12.0, endSec: 12.2 },
      { text: 'boat', startSec: 12.2, endSec: 12.6 },
      { text: 'crossed', startSec: 12.6, endSec: 13.0 },
      { text: 'home', startSec: 13.0, endSec: 13.2 },
    ] },
    // Same line repeated later in the video: nearest cue wins.
    { text: 'The boat crossed home', startSec: 40.0, endSec: 41.2, wordTimes: [
      { text: 'The', startSec: 40.0, endSec: 40.2 },
      { text: 'boat', startSec: 40.2, endSec: 40.6 },
      { text: 'crossed', startSec: 40.6, endSec: 41.0 },
      { text: 'home', startSec: 41.0, endSec: 41.2 },
    ] },
  ];
  // Scene starts at 10s, caption window opens 2s into it.
  const shifted = captionWordTimesForScene(cues, 'The boat crossed home.', 10, 6, 2);
  assert.deepEqual(shifted?.map(w => [w.text, w.startSec, w.endSec]), [
    ['The', 0, 0.2],
    ['boat', 0.2, 0.6],
    ['crossed', 0.6, 1],
    ['home', 1, 1.2],
  ]);
  // Edited caption text: stale onsets are refused.
  assert.equal(captionWordTimesForScene(cues, 'The ferry crossed home', 10, 6, 2), undefined);
  // Cue outside the scene: refused.
  assert.equal(captionWordTimesForScene(cues, 'The boat crossed home', 20, 6, 0), undefined);
  assert.equal(captionWordTimesForScene(undefined, 'The boat crossed home', 10, 6, 2), undefined);
});

test('owner verdict: caption row karaoke follows its verified word onsets, not row estimate', () => {
  // Row speaks with a long pause: "Then heat" at once, the rest
  // seconds later. Estimated timing spread over the 6s row put
  // "heat" at 1.2s, so at 1.0s the highlight still sat on
  // "Then" while the voice was already silent after "heat".
  const scene = {
    caption: 'Then heat the water slowly',
    duration: 6,
    captionRows: [{
      text: 'Then heat the water slowly', startSec: 0, endSec: 6,
      wordTimes: [
        { text: 'Then', startSec: 0, endSec: 0.3 },
        { text: 'heat', startSec: 0.3, endSec: 0.6 },
        { text: 'the', startSec: 2.5, endSec: 2.8 },
        { text: 'water', startSec: 2.8, endSec: 3.4 },
        { text: 'slowly', startSec: 3.4, endSec: 4.0 },
      ],
    }],
  };
  const row = captionAtSceneTime(scene, 1.0);
  assert.equal(row?.startSec, 0);
  assert.deepEqual(row?.wordTimes?.map(w => [w.text, w.startSec]), [
    ['Then', 0], ['heat', 0.3], ['the', 2.5], ['water', 2.8], ['slowly', 3.4],
  ]);
  const style = createDefaultCaptionStyle('karaoke-pill');
  const frame = computeCaptionFrameAtTime(row!.text, row!.duration, row!.time, style, row!.highlights, row!.wordTimes);
  assert.equal(frame.activeWordIndex, 1, 'highlight on the last spoken word during the pause');
  // A row whose stored onsets no longer match its text (hand-
  // edited project) must not inherit them: estimate returns.
  const stale = captionAtSceneTime({
    ...scene,
    captionRows: [{ ...scene.captionRows[0], wordTimes: scene.captionRows[0].wordTimes.map(w => ({ ...w, text: 'x' })) }],
  }, 1.0);
  const staleFrame = computeCaptionFrameAtTime(stale!.text, stale!.duration, stale!.time, style, stale!.highlights, stale!.wordTimes);
  assert.equal(staleFrame.activeWordIndex, 0, 'mismatched onsets refused, estimated timing');
  // A later row shifts its onsets into row time.
  const twoRows = captionAtSceneTime({
    caption: 'First pour. Then heat.',
    duration: 10,
    captionRows: [
      { text: 'First pour.', startSec: 0, endSec: 4 },
      { text: 'Then heat.', startSec: 4, endSec: 10, wordTimes: [
        { text: 'Then', startSec: 4.5, endSec: 4.8 },
        { text: 'heat.', startSec: 4.8, endSec: 5.2 },
      ] },
    ],
  }, 5.0);
  assert.equal(twoRows?.startSec, 4);
  assert.deepEqual(twoRows?.wordTimes?.map(w => w.startSec), [0.5, 0.8]);
});
