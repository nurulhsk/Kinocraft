import test from 'node:test';
import assert from 'node:assert/strict';
import {tinyAsrPackFor, tinyAsrWordsToCues, speechGapsWithoutWords, mergeRecoveredWords} from './tinyasrCues';
import {cleanCueText, cleanCues, splitCuesForSrt} from './captionCueText';
import {validateCues, parseSrt, serializeSrt} from './subtitles';

test('only en/bn/hi/ur have TinyASR packs; auto/other rejected', () => {
  assert.equal(tinyAsrPackFor('bn'), 'bn.tzf.gz');
  assert.equal(tinyAsrPackFor('hi'), 'hi-mr-ur.tzf.gz');
  assert.equal(tinyAsrPackFor('ur'), 'hi-mr-ur.tzf.gz');
  assert.equal(tinyAsrPackFor('en'), 'en-ru-uk.tzf.gz');
  assert.equal(tinyAsrPackFor('auto'), undefined);
  assert.equal(tinyAsrPackFor('es'), undefined);
});

test('cue times are exactly first/last word times (sync untouched)', () => {
  const cues = tinyAsrWordsToCues([
    {text: 'বাংলা', start: 0.12, end: 0.5},
    {text: 'কথা।', start: 0.52, end: 0.94},
    {text: 'हिंदी।', start: 2.0, end: 2.5},
  ], 4, 8);
  assert.deepEqual(cues.map(c => [c.startSec, c.endSec, c.text]),
    [[0.12, 0.94, 'বাংলা কথা।'], [2, 2.5, 'हिंदी।']]);
  assert.equal(cues[0].wordTimes?.[1].startSec, 0.52);
  assert.equal(validateCues(cues, 4), null);
  assert.equal(parseSrt(serializeSrt(cues))[0].endSec, 0.94);
});

test('join words get no space; gaps, count and duration clamp hold', () => {
  const cues = tinyAsrWordsToCues([
    {text: 'hello', start: 0, end: 0.4},
    {text: ',', start: 0.4, end: 0.45, join: true},
    {text: 'world', start: 0.5, end: 0.9},
    {text: 'late', start: 3, end: 9},
    {text: 'bad', start: NaN, end: 1},
  ], 4, 30);
  assert.equal(cues[0].text, 'hello, world');
  assert.equal(cues[1].endSec, 4);
  assert.equal(validateCues(cues, 4), null);
});

test('dropped speech segment is detected for re-run; silence is not', () => {
  const audio = new Float32Array(16000 * 20);
  // Speech energy 0-5s and 6-18s, silence 18-20s.
  for (let i = 0; i < 16000 * 18; i++) audio[i] = 0.2 * Math.sin(i / 10);
  const words = [{text: 'a', start: 0.1, end: 5}];
  const gaps = speechGapsWithoutWords(audio, words, 20);
  assert.equal(gaps.length, 1);
  assert.ok(gaps[0][0] >= 5 && gaps[0][0] <= 5.2, `gap start ${gaps[0][0]}`);
  assert.ok(gaps[0][1] >= 17.8 && gaps[0][1] <= 18.2, `gap end ${gaps[0][1]}`);
  // Fully covered speech -> no gaps.
  assert.deepEqual(speechGapsWithoutWords(audio, [{text: 'x', start: 0, end: 18}], 20), []);
});

test('recovered words merge in order without moving existing words', () => {
  const merged = mergeRecoveredWords(
    [{text: 'a', start: 0, end: 1}, {text: 'd', start: 10, end: 11}],
    [{text: 'b', start: 3, end: 4}, {text: 'dup', start: 0.5, end: 1.5}, {text: 'c', start: 5, end: 6}],
  );
  assert.deepEqual(merged.map(w => w.text), ['a', 'b', 'c', 'd']);
});

test('caption text cleaning/splitting unchanged: script kept, sync kept', () => {
  assert.equal(cleanCueText('বাংলা  কথা ।', 'bn'), 'বাংলা কথা।');
  assert.equal(cleanCueText('हिंदी वाक्य ।', 'hi'), 'हिंदी वाक्य।');
  assert.deepEqual(cleanCues([{text: 'নদী বাড়ছে।'}, {text: 'নদী বাড়ছে।'}], 'bn').length, 1);
  const hi = splitCuesForSrt([{startSec: 0, endSec: 6, text: 'किसान ने फसल बोई। नदी का पानी बढ़ गया।'}], 30);
  assert.equal(hi.length, 2);
  assert.equal(hi[0].startSec, 0);
  assert.equal(hi[1].endSec, 6);
});
