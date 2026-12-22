import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditCaptionReadability,
  breakCaptionLines,
  captionGraphemeCount,
  captionGraphemes,
  chunkCaptionInWindow,
  decideCaptionFontSize,
  decideCaptionPlacement,
  detectCaptionScript,
  planCaptionReadability,
} from './captionReadability';

const EPS = 1e-9;

test('grapheme counting never splits Indic conjuncts or vowel signs', () => {
  assert.deepEqual(captionGraphemes('কি'), ['কি']);
  assert.deepEqual(captionGraphemes('ক্ষত্রিয়'), ['ক্ষ', 'ত্রি', 'য়']);
  assert.deepEqual(captionGraphemes('कि'), ['कि']);
  assert.deepEqual(captionGraphemes('क्षत्रिय'), ['क्ष', 'त्रि', 'य']);
  // Code-unit length would overcount; grapheme count is the reading unit.
  assert.ok(captionGraphemeCount('ক্ষত্রিয়') < 'ক্ষত্রিয়'.length);
});

test('script detection: bengali, devanagari, latin, mixed uses strictest limits', () => {
  assert.equal(detectCaptionScript('আমি বাংলায় গান গাই').script, 'bengali');
  assert.equal(detectCaptionScript('लोग क्या कहेंगे').script, 'devanagari');
  assert.equal(detectCaptionScript('Turn weekly telemetry into decisions').script, 'latin');
  const mixed = detectCaptionScript('আমি আজ school যাবো এবং book পড়বো');
  assert.equal(mixed.script, 'mixed');
  assert.equal(mixed.limits.maxCharsPerLine, 36); // Bengali budget wins
  assert.equal(detectCaptionScript('123 ...').script, 'unknown');
});

test('CPS/WPM audit: exact rates and rating bands', () => {
  // 34 graphemes incl. spaces over 2s = 17 CPS, 6 words = 180 WPM.
  const audit = auditCaptionReadability({ text: 'Turn weekly data into decisions', durationSec: 2 });
  assert.equal(audit.graphemeCount, captionGraphemeCount('Turn weekly data into decisions'));
  assert.ok(Math.abs(audit.charsPerSecond - audit.graphemeCount / 2) < EPS);
  assert.equal(audit.wordCount, 5);
  assert.ok(Math.abs(audit.wordsPerMinute - 150) < EPS);
  assert.equal(audit.rating, 'comfortable');

  const fast = auditCaptionReadability({
    text: 'This caption is far too dense to read in the time it is shown on screen',
    durationSec: 1.5,
  });
  assert.equal(fast.rating, 'too-fast');
  assert.ok(fast.issues.includes('cps-above-max'));
  assert.ok(fast.recommendedMinDurationSec > fast.absoluteMinDurationSec);
  assert.ok(fast.absoluteMinDurationSec > 1.5);
});

test('CPS audit applies lower Indic limits', () => {
  const bn = auditCaptionReadability({ text: 'আমি বাংলায় গান গাই প্রতিদিন সকালে', durationSec: 2 });
  assert.equal(bn.script, 'bengali');
  assert.equal(bn.limits.maxCps, 16);
  assert.equal(bn.maxCharsPerLine, 36);
  const hi = auditCaptionReadability({ text: 'लोग क्या कहेंगे यह सोचकर रुक जाते हैं', durationSec: 2 });
  assert.equal(hi.script, 'devanagari');
  assert.equal(hi.maxCharsPerLine, 38);
});

test('audit bounds: empty text and invalid window are flagged, not crashed', () => {
  const empty = auditCaptionReadability({ text: '   ', durationSec: 3 });
  assert.equal(empty.rating, 'empty');
  assert.equal(empty.charsPerSecond, 0);
  const invalid = auditCaptionReadability({ text: 'Hello world', startSec: 5, endSec: 5 });
  assert.ok(invalid.issues.includes('invalid-window'));
  assert.equal(invalid.charsPerSecond, Number.POSITIVE_INFINITY);
  const nan = auditCaptionReadability({ text: 'Hello world', durationSec: Number.NaN });
  assert.ok(nan.issues.includes('invalid-window'));
});

test('line breaking balances lines and respects the per-line budget', () => {
  const result = breakCaptionLines('Turn weekly telemetry into faster team decisions today');
  assert.equal(result.lines.length, 2);
  assert.ok(result.lineGraphemeCounts.every((n) => n <= 42));
  assert.ok(result.balanceRatio < 1.6, `balance ${result.balanceRatio}`);
  assert.equal(result.lines.join(' '), 'Turn weekly telemetry into faster team decisions today');
});

test('line breaking prefers phrase boundaries', () => {
  const result = breakCaptionLines('আমি আজ মাঠে যাবো, কিন্তু বৃষ্টি হলে বাড়িতে থাকবো', {
    maxCharsPerLine: 24,
  });
  assert.ok(result.lines.length >= 2);
  // Break lands after the comma or before কিন্তু, not mid-phrase.
  assert.ok(
    result.lines[0].endsWith(',') || result.lines[1].startsWith('কিন্তু'),
    result.lines.join(' | '),
  );
  assert.ok(result.lineGraphemeCounts.every((n) => n <= 24));
});

test('line breaking never splits a word or grapheme, even on overflow', () => {
  const longWord = 'ক্ষত্রিয়ক্ষত্রিয়ক্ষত্রিয়ক্ষত্রিয়ক্ষত্রিয়';
  const result = breakCaptionLines(`${longWord} ঠিক আছে`, { maxCharsPerLine: 12 });
  assert.ok(result.lines.includes(longWord));
  assert.equal(result.overflow, true);
  for (const line of result.lines) {
    assert.equal(captionGraphemes(line).join(''), line);
  }
});

test('chunking preserves the narration window exactly and sums to it', () => {
  const plan = chunkCaptionInWindow(
    'আমি বাংলায় গান গাই। প্রতিদিন সকালে মাঠে যাই, আর পাখির ডাক শুনি। তারপর বাড়ি ফিরে আসি।',
    12.5,
    20.5,
  );
  assert.ok(plan.chunks.length >= 2);
  assert.equal(plan.chunks[0].startSec, 12.5);
  assert.equal(plan.chunks[plan.chunks.length - 1].endSec, 20.5);
  const sum = plan.chunks.reduce((a, c) => a + c.durationSec, 0);
  assert.ok(Math.abs(sum - 8) < 1e-9, `sum ${sum}`);
  for (let i = 1; i < plan.chunks.length; i++) {
    assert.equal(plan.chunks[i].startSec, plan.chunks[i - 1].endSec);
  }
  // No word lost, added or split.
  assert.equal(
    plan.chunks.map((c) => c.text).join(' '),
    'আমি বাংলায় গান গাই। প্রতিদিন সকালে মাঠে যাই, আর পাখির ডাক শুনি। তারপর বাড়ি ফিরে আসি।',
  );
});

test('chunk durations honour min/max and allocate proportionally to reading weight', () => {
  const plan = chunkCaptionInWindow(
    'Short one. This is a considerably longer caption chunk with many more words to read through carefully. Mid length here now.',
    0,
    9,
    { minChunkDurationSec: 1.2, maxChunkDurationSec: 4 },
  );
  assert.equal(plan.durationBoundsRelaxed, false);
  for (const chunk of plan.chunks) {
    assert.ok(chunk.durationSec >= 1.2 - 1e-6, `${chunk.durationSec}`);
    assert.ok(chunk.durationSec <= 4 + 1e-6, `${chunk.durationSec}`);
    assert.ok(chunk.graphemeCount <= plan.maxCharsPerChunk);
    assert.ok(chunk.lines.length <= 2);
  }
  const byWeight = [...plan.chunks].sort((a, b) => a.readingWeight - b.readingWeight);
  assert.ok(byWeight[byWeight.length - 1].durationSec >= byWeight[0].durationSec);
});

test('chunking bounds: tiny window relaxes min duration but keeps window; empty text yields none', () => {
  const squeezed = chunkCaptionInWindow(
    'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen',
    3,
    4,
    { maxCharsPerChunk: 24, minChunkDurationSec: 1, maxChunkDurationSec: 4 },
  );
  assert.ok(squeezed.chunks.length > 1);
  assert.equal(squeezed.durationBoundsRelaxed, true);
  assert.ok(Math.abs(squeezed.chunks.reduce((a, c) => a + c.durationSec, 0) - 1) < 1e-9);
  assert.equal(squeezed.chunks[0].startSec, 3);
  assert.equal(squeezed.chunks[squeezed.chunks.length - 1].endSec, 4);

  assert.deepEqual(chunkCaptionInWindow('   ', 0, 5).chunks, []);
  assert.deepEqual(chunkCaptionInWindow('Hello world', 5, 5).chunks, []);
  // A single unbreakable word in a long window: one chunk, window intact.
  const single = chunkCaptionInWindow('ক্ষত্রিয়', 0, 10, { maxChunkDurationSec: 4 });
  assert.equal(single.chunks.length, 1);
  assert.equal(single.chunks[0].durationSec, 10);
  assert.equal(single.chunks[0].aboveMaxDuration, true);
});

test('placement: portrait clears platform UI, occupied bottom moves to top', () => {
  const landscape = decideCaptionPlacement({ aspectRatio: 16 / 9 });
  assert.equal(landscape.anchor, 'bottom-center');
  assert.equal(landscape.verticalOffsetPct, 88);
  assert.ok(landscape.maxWidthPct >= 88);

  const portrait = decideCaptionPlacement({ aspectRatio: 9 / 16 });
  assert.equal(portrait.orientation, 'portrait');
  assert.ok(portrait.verticalOffsetPct <= 76);
  assert.ok(portrait.safeArea.rightPct >= 16);
  assert.ok(portrait.maxWidthPct < landscape.maxWidthPct);
  assert.ok(portrait.horizontalOffsetPct < 0);

  const blocked = decideCaptionPlacement({ aspectRatio: 16 / 9, occupiedZones: ['lower-third'] });
  assert.equal(blocked.anchor, 'top-center');
  assert.ok(blocked.verticalOffsetPct < 20);
});

test('font size shrinks for long lines, respects bounds, Indic line height is taller', () => {
  const short = decideCaptionFontSize({ lines: ['আমি গান গাই'], frameWidthPx: 1920, frameHeightPx: 1080 });
  const long = decideCaptionFontSize({
    lines: ['আমি বাংলায় গান গাই প্রতিদিন সকালে মাঠে গিয়ে পাখির ডাক শুনি আর'],
    frameWidthPx: 1920,
    frameHeightPx: 1080,
  });
  assert.ok(long.fontSizePx < short.fontSizePx);
  assert.ok(long.scale < 1);
  assert.ok(short.lineHeightRatio > 1.3);

  const tiny = decideCaptionFontSize({ longestLineGraphemes: 200, frameHeightPx: 240, aspectRatio: 16 / 9 });
  assert.ok(tiny.fontSizePx >= 14);
  assert.equal(tiny.clampedToMin, true);
  const huge = decideCaptionFontSize({ longestLineGraphemes: 4, frameHeightPx: 4320, aspectRatio: 16 / 9 });
  assert.ok(huge.fontSizePx <= 72);
  assert.equal(huge.clampedToMax, true);

  const portrait = decideCaptionFontSize({ lines: ['Hello world'], aspectRatio: 9 / 16 });
  const landscape = decideCaptionFontSize({ lines: ['Hello world'], aspectRatio: 16 / 9 });
  assert.ok(portrait.fontSizePx > 0 && landscape.fontSizePx > 0);
});

test('combined plan is deterministic and window-exact', () => {
  const input = {
    text: 'लोग क्या कहेंगे, यह सोचकर हम रुक जाते हैं। लेकिन शुरुआत करना ही सबसे ज़रूरी है।',
    windowStartSec: 2,
    windowEndSec: 10,
    aspectRatio: 9 / 16,
  };
  const a = planCaptionReadability(input);
  const b = planCaptionReadability(input);
  assert.deepEqual(a, b);
  assert.equal(a.audit.script, 'devanagari');
  assert.equal(a.chunkPlan.chunks[0].startSec, 2);
  assert.equal(a.chunkPlan.chunks[a.chunkPlan.chunks.length - 1].endSec, 10);
  assert.equal(a.chunkFontSizes.length, a.chunkPlan.chunks.length);
  assert.equal(a.placement.orientation, 'portrait');
});
