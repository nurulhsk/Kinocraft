import test from 'node:test';
import assert from 'node:assert/strict';
import { whisperLanguageName, whisperRunOptions, cleanWhisperText, cleanWhisperCues } from './whisperLanguage';

test('bn/hi codes become full Whisper language names, never forced English', () => {
  assert.equal(whisperLanguageName('bn'), 'bengali');
  assert.equal(whisperLanguageName('hi'), 'hindi');
  assert.equal(whisperLanguageName('en'), 'english');
  assert.equal(whisperLanguageName('auto'), undefined);
  assert.deepEqual(whisperRunOptions('bn'), {
    chunk_length_s: 30, stride_length_s: 5, return_timestamps: true,
    task: 'transcribe', language: 'bengali',
  });
  assert.equal(whisperRunOptions('hi').language, 'hindi');
  assert.equal('language' in whisperRunOptions('auto'), false);
  assert.equal(whisperRunOptions('auto').task, 'transcribe');
});
test('post-processing preserves script, removes loops/dupes only', () => {
  assert.equal(cleanWhisperText('বাংলা  কথা ।', 'bn'), 'বাংলা কথা।');
  assert.equal(cleanWhisperText('हिंदी वाक्य ।', 'hi'), 'हिंदी वाक्य।');
  assert.equal(cleanWhisperText('Okay, গ্রামে বৃষ্টি', 'bn'), 'গ্রামে বৃষ্টি');
  const cues = cleanWhisperCues(
    [{ text: 'গ্রামে বৃষ্টি।' }, { text: 'গ্রামে বৃষ্টি।' }, { text: 'নদী বাড়ছে।' }], 'bn');
  assert.deepEqual(cues.map(c => c.text), ['গ্রামে বৃষ্টি।', 'নদী বাড়ছে।']);
  // English unchanged in substance
  assert.equal(cleanWhisperText('The farmer returned .', 'en'), 'The farmer returned.');
});
import { splitWhisperCuesForSrt } from './whisperLanguage';
test('Hindi first, then Bengali/Arabic: SRT splitting keeps sync + sentences', () => {
  // Hindi proven first (owner order), same route then bn/ar together.
  const hi = splitWhisperCuesForSrt([{ startSec: 0, endSec: 6, text: 'किसान ने फसल बोई। नदी का पानी बढ़ गया। गाँव के लोग सुरक्षित हैं।' }], 30);
  assert.equal(hi.length, 3);
  assert.equal(hi[0].startSec, 0); assert.equal(hi[2].endSec, 6);
  assert.ok(hi.every((c, i) => i === 0 || c.startSec >= hi[i - 1].endSec - 0.001));
  const bn = splitWhisperCuesForSrt([{ startSec: 0, endSec: 4, text: 'গ্রামে বৃষ্টি হলো। নদী বাড়ছে।' }], 20);
  assert.equal(bn.length, 2); assert.equal(bn[1].endSec, 4);
  const ar = splitWhisperCuesForSrt([{ startSec: 0, endSec: 4, text: 'ذهب الفلاح إلى الحقل؟ عاد إلى البيت.' }], 30);
  assert.equal(ar.length, 2);
  assert.equal(splitWhisperCuesForSrt([{ startSec: 0, endSec: 2, text: 'Short English line.' }]).length, 1);
  assert.equal(whisperLanguageName('ar'), 'arabic');
});
