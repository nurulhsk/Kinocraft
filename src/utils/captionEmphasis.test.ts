import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateKaraokeTimings,
  contrastRatio,
  decideCaptionContrast,
  decideCaptionStyle,
  decideSpeakerChange,
  detectCaptionEmphasis,
  detectCaptionLanguage,
  estimateSyllables,
  MAX_EMPHASIZED_SCALE,
  MAX_HOLD_SCALE,
  MAX_QUIET_SCALE,
  parseSpeakerLabel,
  planCaptionEmphasis,
  relativeLuminance,
  speakerColorIndex,
} from './captionEmphasis';

const reasonsOf = (text: string, core: string) =>
  detectCaptionEmphasis(text).tokens.find((t) => t.core === core)?.reasons ?? [];

/* ---------------- emphasis detection ---------------- */

test('numbers are emphasized in ASCII, Bengali and Devanagari digits', () => {
  assert.ok(reasonsOf('He paid 500 taka', '500').includes('number'));
  assert.ok(reasonsOf('সে ৫০০ টাকা দিল', '৫০০').includes('number'));
  assert.ok(reasonsOf('उसने ५०० रुपये दिए', '५००').includes('number'));
  assert.ok(reasonsOf('দাম ৫০% বেড়েছে', '৫০%').includes('number'));
  assert.ok(reasonsOf('মাত্র পাঁচ টাকা', 'পাঁচ').includes('number'));
  assert.ok(reasonsOf('सिर्फ़ पाँच रुपये', 'पाँच').includes('number'));
  assert.ok(reasonsOf('only five rupees', 'five').includes('number'));
});

test('capitalised named entities mid-sentence, not sentence starters', () => {
  const d = detectCaptionEmphasis('Rahim went to Dhaka with NASA staff');
  const byCore = new Map(d.tokens.map((t) => [t.core, t]));
  assert.equal(byCore.get('Rahim')?.emphasized, false); // sentence-initial
  assert.ok(byCore.get('Dhaka')?.reasons.includes('named-entity'));
  assert.ok(byCore.get('NASA')?.reasons.includes('named-entity')); // acronym anywhere
  assert.equal(byCore.get('went')?.emphasized, false);
  // A capital after a full stop is a new sentence, not an entity.
  assert.equal(
    detectCaptionEmphasis('It rained. Morning came').tokens[2].emphasized,
    false,
  );
});

test('negation detected in English, Bengali and Hindi', () => {
  assert.ok(reasonsOf("He never said don't", 'never').includes('negation'));
  assert.ok(reasonsOf("He never said don't", "don't").includes('negation'));
  assert.ok(reasonsOf('সে কখনো যাবে না', 'না').includes('negation'));
  assert.ok(reasonsOf('টাকা নেই এখন', 'নেই').includes('negation'));
  // Bengali verb negation suffix, but not pronouns like তিনি.
  assert.ok(reasonsOf('আমি যাইনি সেখানে', 'যাইনি').includes('negation'));
  assert.equal(reasonsOf('তিনি গেলেন সেখানে', 'তিনি').includes('negation'), false);
  assert.ok(reasonsOf('वह कभी नहीं जाएगा', 'नहीं').includes('negation'));
  assert.ok(reasonsOf('उधर मत जाओ', 'मत').includes('negation'));
});

test('quoted speech is emphasized; contractions do not open quotes', () => {
  const d = detectCaptionEmphasis('She said “come here now” softly');
  const quoted = d.tokens.filter((t) => t.reasons.includes('quoted-speech'));
  assert.deepEqual(quoted.map((t) => t.core), ['come', 'here', 'now']);
  const bn = detectCaptionEmphasis('সে বলল “এখানে এসো” আস্তে');
  assert.equal(bn.tokens.filter((t) => t.reasons.includes('quoted-speech')).length, 2);
  const contraction = detectCaptionEmphasis("I don't know the way home");
  assert.equal(
    contraction.tokens.some((t) => t.reasons.includes('quoted-speech')),
    false,
  );
});

test('keywords: built-in lexicon plus caller keywords, strength capped at 1', () => {
  assert.ok(reasonsOf('সাবধান সামনে বিপদ', 'সাবধান').includes('keyword'));
  assert.ok(reasonsOf('सावधान आगे खतरा है', 'सावधान').includes('keyword'));
  const d = detectCaptionEmphasis('the monsoon arrived', { keywords: ['Monsoon'] });
  assert.ok(d.tokens[1].reasons.includes('keyword'));
  for (const t of detectCaptionEmphasis('Never pay ৫০০ to Rahim “now”').tokens) {
    assert.ok(t.strength >= 0 && t.strength <= 1);
    assert.equal(t.emphasized, t.reasons.length > 0);
  }
});

test('language detection and optional emphasis cap keeps strongest first', () => {
  assert.equal(detectCaptionLanguage('hello world'), 'en');
  assert.equal(detectCaptionLanguage('আমি যাই'), 'bn');
  assert.equal(detectCaptionLanguage('मैं जाता हूँ'), 'hi');
  assert.equal(detectCaptionLanguage('আমি Dhaka যাই'), 'mixed');
  assert.equal(detectCaptionLanguage('৫০০'), 'bn');
  const capped = detectCaptionEmphasis('never give 500 taka to Rahim today', {
    maxEmphasizedRatio: 0.3,
  });
  // 7 tokens, cap = 2: number (1.0) and negation (0.9) survive.
  assert.equal(capped.emphasizedIndices.length, 2);
  assert.ok(capped.tokens[2].emphasized);
  assert.ok(capped.tokens[0].emphasized);
  // Default: no cap — a line of numbers keeps them all.
  assert.equal(detectCaptionEmphasis('1 2 3 ৪ ৫').emphasizedIndices.length, 5);
});

/* ---------------- karaoke timing ---------------- */

test('karaoke spans are contiguous, monotonic and sum to the fixed window', () => {
  for (const [text, start, end] of [
    ['the quick brown fox jumps over', 2.5, 5.0],
    ['আমি আজ বাজারে যাবো, তারপর বাড়ি ফিরবো।', 0, 4.2],
    ['मैं आज बाज़ार जाऊँगा, फिर घर लौटूँगा।', 10, 13.7],
    ['one', 3, 3.4],
  ] as const) {
    const timings = allocateKaraokeTimings(text.split(' '), { startSec: start, endSec: end });
    assert.equal(timings[0].startSec, start);
    assert.equal(timings[timings.length - 1].endSec, end);
    let sum = 0;
    timings.forEach((t, i) => {
      sum += t.durationSec;
      assert.ok(t.endSec > t.startSec, 'positive span');
      if (i > 0) assert.equal(t.startSec, timings[i - 1].endSec, 'contiguous');
      assert.ok(t.pauseAfterSec >= 0 && t.pauseAfterSec < t.durationSec);
    });
    assert.ok(Math.abs(sum - (end - start)) < 1e-9, `sum ${sum} vs window ${end - start}`);
  }
});

test('longer words and punctuation pauses earn more time', () => {
  const [short, long] = allocateKaraokeTimings(['a', 'extraordinary'], {
    startSec: 0,
    endSec: 2,
  });
  assert.ok(long.durationSec > short.durationSec * 2);
  const [plain, paused] = allocateKaraokeTimings(['word', 'word,'], {
    startSec: 0,
    endSec: 2,
  });
  assert.ok(paused.durationSec > plain.durationSec);
  assert.ok(paused.pauseAfterSec > 0);
  assert.equal(plain.pauseAfterSec, 0);
  const [bnShort, bnLong] = allocateKaraokeTimings(['সে', 'বিশ্ববিদ্যালয়ে'], {
    startSec: 0,
    endSec: 2,
  });
  assert.ok(bnLong.durationSec > bnShort.durationSec);
});

test('syllable estimate handles Latin, Bengali, Hindi and digits', () => {
  assert.equal(estimateSyllables('cat'), 1);
  assert.ok(estimateSyllables('extraordinary') >= 4);
  assert.ok(estimateSyllables('বিশ্ববিদ্যালয়') > estimateSyllables('সে'));
  assert.ok(estimateSyllables('विश्वविद्यालय') > estimateSyllables('वह'));
  assert.equal(estimateSyllables('৫০০'), 3);
});

test('karaoke rejects an invalid window and accepts empty input', () => {
  assert.throws(() => allocateKaraokeTimings(['a'], { startSec: 2, endSec: 2 }), RangeError);
  assert.throws(() => allocateKaraokeTimings(['a'], { startSec: 3, endSec: 1 }), RangeError);
  assert.throws(
    () => allocateKaraokeTimings(['a'], { startSec: Number.NaN, endSec: 1 }),
    RangeError,
  );
  assert.deepEqual(allocateKaraokeTimings([], { startSec: 0, endSec: 1 }), []);
});

/* ---------------- contrast ---------------- */

test('WCAG luminance and contrast ratio anchors', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.ok(Math.abs(relativeLuminance('#ffffff') - 1) < 1e-9);
  assert.ok(Math.abs(contrastRatio('#000', '#fff') - 21) < 1e-9);
  assert.equal(contrastRatio('#808080', '#808080'), 1);
  // Symmetric, and #767676 on white is the classic ~4.54 AA boundary grey.
  assert.equal(contrastRatio('#123456', '#fedcba'), contrastRatio('#fedcba', '#123456'));
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.02);
});

test('contrast decision: passing pair needs little outline, failing pair is repaired', () => {
  const good = decideCaptionContrast({ textColor: '#ffffff', backgroundColor: '#000000' });
  assert.equal(good.passes, true);
  assert.equal(good.grade, 'AAA');
  assert.equal(good.needsRepair, false);
  assert.equal(good.outlineStrength, 0);
  assert.equal(good.repairedTextColor, '#ffffff');

  const bad = decideCaptionContrast({ textColor: '#777777', backgroundColor: '#888888' });
  assert.equal(bad.passes, false);
  assert.equal(bad.grade, 'fail');
  assert.equal(bad.needsRepair, true);
  assert.ok(bad.outlineStrength > 0.8);
  assert.ok(bad.outlineWidthEm <= 0.08);
  assert.ok(bad.shadowStrength > 0 && bad.shadowStrength <= 1);
  assert.equal(bad.repairedPasses, true);
  assert.ok(bad.repairedRatio >= 4.5);
  // Repair blends toward black here (white on #888 only reaches ~3.5).
  assert.ok(relativeLuminance(bad.repairedTextColor) < relativeLuminance('#777777'));

  const onLight = decideCaptionContrast({ textColor: '#aaaaaa', backgroundColor: '#ffffff' });
  assert.equal(onLight.backgroundIsLight, true);
  assert.equal(onLight.repairedPasses, true);
  assert.ok(relativeLuminance(onLight.repairedTextColor) < relativeLuminance('#aaaaaa'));
});

/* ---------------- style decision + caps ---------------- */

test('style mode follows tone/energy and emphasized scale is always capped', () => {
  assert.equal(decideCaptionStyle({ tone: 'excited' }).mode, 'pop');
  assert.equal(decideCaptionStyle({ tone: 'neutral' }).mode, 'hold');
  assert.equal(decideCaptionStyle({ tone: 'whisper' }).mode, 'quiet');
  assert.equal(decideCaptionStyle({ tone: 'calm', energy: 0.95 }).mode, 'pop'); // energy wins

  for (const energy of [0, 0.15, 0.3, 0.5, 0.7, 0.9, 1, 5, -2]) {
    const s = decideCaptionStyle({ energy, emphasizedStrength: 1 });
    assert.ok(s.emphasizedScale <= MAX_EMPHASIZED_SCALE, `energy ${energy}`);
    assert.ok(s.emphasizedScale >= 1);
    if (s.mode === 'quiet') assert.ok(s.emphasizedScale <= MAX_QUIET_SCALE);
    if (s.mode === 'hold') assert.ok(s.emphasizedScale <= MAX_HOLD_SCALE);
  }
  const loud = decideCaptionStyle({ energy: 1, emphasizedStrength: 1 });
  assert.equal(loud.emphasizedScale, MAX_EMPHASIZED_SCALE);
  const soft = decideCaptionStyle({ energy: 0.1, emphasizedStrength: 0.5 });
  assert.ok(soft.emphasizedScale < loud.emphasizedScale);
  // Uppercase only for urgent Latin pop, never Bengali/Hindi.
  assert.equal(decideCaptionStyle({ tone: 'urgent', language: 'en' }).uppercaseEmphasis, true);
  assert.equal(decideCaptionStyle({ tone: 'urgent', language: 'bn' }).uppercaseEmphasis, false);
  assert.equal(decideCaptionStyle({ tone: 'sad' }).uppercaseEmphasis, false);
});

/* ---------------- speaker change ---------------- */

test('speaker change indication from ids and from labels in text', () => {
  const same = decideSpeakerChange({ previousSpeakerId: 'rahim', currentSpeakerId: 'rahim' });
  assert.deepEqual(
    [same.changed, same.indicator, same.prefix, same.showLabel],
    [false, 'none', '', false],
  );
  const changed = decideSpeakerChange({ previousSpeakerId: 'rahim', currentSpeakerId: 'mina' });
  assert.equal(changed.changed, true);
  assert.equal(changed.indicator, 'label+dash');
  assert.equal(changed.prefix, '- ');
  assert.equal(changed.label, 'mina');

  const fromText = decideSpeakerChange({
    previousText: 'Rahim: আমি যাবো',
    currentText: 'Mina: আমিও যাবো',
  });
  assert.equal(fromText.changed, true);
  assert.equal(fromText.label, 'Mina');
  assert.equal(parseSpeakerLabel('কোনো লেবেল নেই এখানে'), null);
  assert.equal(
    decideSpeakerChange({ previousText: 'hello there', currentText: 'general kenobi' }).changed,
    false,
  );
  // Stable colour slot per speaker.
  assert.equal(speakerColorIndex('rahim'), speakerColorIndex('rahim'));
  assert.ok(speakerColorIndex('rahim', 4) < 4);
});

/* ---------------- combined plan ---------------- */

test('planCaptionEmphasis ties tokens, timings, contrast, style, speaker together', () => {
  const plan = planCaptionEmphasis({
    text: 'সে কখনো ৫০০ টাকা দেবে না',
    window: { startSec: 4, endSec: 6.5 },
    textColor: '#888888',
    backgroundColor: '#999999',
    tone: 'urgent',
    previousSpeakerId: 'narrator',
    currentSpeakerId: 'rahim',
  });
  assert.equal(plan.language, 'bn');
  assert.equal(plan.timings.length, plan.tokens.length);
  assert.equal(plan.timings[0].startSec, 4);
  assert.equal(plan.timings[plan.timings.length - 1].endSec, 6.5);
  assert.ok(plan.emphasizedIndices.includes(2)); // ৫০০
  assert.equal(plan.contrast.needsRepair, true);
  assert.equal(plan.contrast.repairedPasses, true);
  assert.equal(plan.style.mode, 'pop');
  assert.ok(plan.style.emphasizedScale <= MAX_EMPHASIZED_SCALE);
  assert.equal(plan.speaker.changed, true);
  // Deterministic: identical input, identical plan.
  assert.deepEqual(
    plan,
    planCaptionEmphasis({
      text: 'সে কখনো ৫০০ টাকা দেবে না',
      window: { startSec: 4, endSec: 6.5 },
      textColor: '#888888',
      backgroundColor: '#999999',
      tone: 'urgent',
      previousSpeakerId: 'narrator',
      currentSpeakerId: 'rahim',
    }),
  );
});
