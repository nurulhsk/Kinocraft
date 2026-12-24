import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene } from '../types/studio';
import {
  applyCaptionTemplate,
  buildTimedCaptionWords,
  captionBalancedMaxWidthCh,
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
  assert.ok(shown.includes('sixty frame'), `phrase completed: "${shown}"`);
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
