import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene } from '../types/studio';
import {
  applyCaptionTemplate,
  buildTimedCaptionWords,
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
