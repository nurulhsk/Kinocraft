import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeEditorial,
  auditHeadlineNeutrality,
  checkBalance,
  decideCorrectionProminence,
  decideEditorialFrame,
  detectEditorialLanguage,
  perspectivesFromNarration,
  planEditorialCardPacing,
  planEditorialSequence,
} from './editorialFraming';

/* Framing decision — cue detection across en/bn/hi */

test('comparison frame from English cues maps to ds-comparison', () => {
  const d = decideEditorialFrame('Compared with last year, prices are higher than before.');
  assert.equal(d.frame, 'comparison');
  assert.equal(d.layoutKind, 'ds-comparison');
  assert.equal(d.language, 'en');
  assert.ok(d.confidence > 0.5);
  assert.equal(d.isFallback, false);
});

test('verification, correction, limitations and factcheck frames (en)', () => {
  assert.equal(decideEditorialFrame('We verified the figure; records show the same total.').frame, 'verification');
  assert.equal(decideEditorialFrame('Correction: earlier we reported a wrong total, which was incorrect.').frame, 'correction');
  assert.equal(decideEditorialFrame('The study has limitations and the sample size means we cannot conclude yet.').frame, 'limitations');
  assert.equal(decideEditorialFrame('In this fact check, the viral claim is false.').frame, 'factcheck');
});

test('stakeholders frame needs attributed-group cues', () => {
  const d = decideEditorialFrame('Residents say the road is unsafe, while officials say repairs are planned.');
  assert.equal(d.frame, 'stakeholders');
  assert.equal(d.requiresAttribution, true);
});

test('process needs a sequence, not one marker word', () => {
  assert.equal(decideEditorialFrame('First, the gate opens.').frame, 'brief');
  const d = decideEditorialFrame('First the water is collected, then it is filtered, and finally it is stored.');
  assert.equal(d.frame, 'process');
  assert.equal(d.requiresAttribution, false);
  assert.equal(decideEditorialFrame('We explain it step by step.').frame, 'process');
});

test('Bengali cues decide frames and language', () => {
  assert.equal(detectEditorialLanguage('আগের বছরের তুলনায় দাম বেড়েছে'), 'bn');
  assert.equal(decideEditorialFrame('আগের বছরের তুলনায় দাম বেড়েছে, পার্থক্য স্পষ্ট।').frame, 'comparison');
  assert.equal(decideEditorialFrame('সংশোধন: আগে আমরা বলেছিলাম ভুল ছিল।').frame, 'correction');
  assert.equal(decideEditorialFrame('প্রথমে পানি সংগ্রহ, তারপর ছাঁকা, শেষে সংরক্ষণ।').frame, 'process');
  assert.equal(decideEditorialFrame('বাসিন্দারা বলছেন রাস্তা অনিরাপদ, কর্মকর্তারা বলছেন মেরামত হবে।').frame, 'stakeholders');
  assert.equal(decideEditorialFrame('এই ফ্যাক্ট চেক-এ ভাইরাল দাবি যাচাই করা হয়েছে, দাবিটি ভুল।').frame, 'factcheck');
  assert.equal(decideEditorialFrame('গবেষণার সীমাবদ্ধতা আছে, নিশ্চিতভাবে বলা যায় না।').frame, 'limitations');
});

test('Hindi cues decide frames and language', () => {
  assert.equal(detectEditorialLanguage('पिछले साल की तुलना में दाम बढ़े'), 'hi');
  assert.equal(decideEditorialFrame('पिछले साल की तुलना में दाम बढ़े, अंतर स्पष्ट है।').frame, 'comparison');
  assert.equal(decideEditorialFrame('सुधार: पहले हमने कहा था, वह गलत था।').frame, 'correction');
  assert.equal(decideEditorialFrame('पहले पानी इकट्ठा, फिर छाना, अंत में रखा गया।').frame, 'process');
  assert.equal(decideEditorialFrame('निवासी कहते हैं सड़क असुरक्षित है, अधिकारी कहते हैं मरम्मत होगी।').frame, 'stakeholders');
  assert.equal(decideEditorialFrame('इस फैक्ट चेक में वायरल दावा गलत है।').frame, 'factcheck');
  assert.equal(decideEditorialFrame('अध्ययन की सीमा है, निश्चित रूप से नहीं कहा जा सकता।').frame, 'limitations');
  assert.equal(decideEditorialFrame('रिकॉर्ड के अनुसार आंकड़ा सत्यापित है।').frame, 'verification');
});

test('no cue falls back to brief with zero confidence; ties are deterministic', () => {
  const d = decideEditorialFrame('The village wakes before dawn.');
  assert.equal(d.frame, 'brief');
  assert.equal(d.isFallback, true);
  assert.equal(d.confidence, 0);
  // Correction outranks an equal-weight verification cue, every time.
  const tied = 'Correction: the verified total changed.';
  assert.equal(decideEditorialFrame(tied).frame, decideEditorialFrame(tied).frame);
  assert.equal(decideEditorialFrame(tied).frame, 'correction');
  assert.equal(decideEditorialFrame('').frame, 'brief');
});

/* Headline neutrality */

test('loaded verbs/intensifiers get a fact-preserving neutral rewrite', () => {
  const a = auditHeadlineNeutrality('Minister slams shocking 12% rise');
  assert.equal(a.verdict, 'review');
  assert.deepEqual(a.findings.map((f) => f.term.toLowerCase()), ['slams', 'shocking']);
  assert.equal(a.suggestedRewrite, 'Minister criticizes 12% rise');
  assert.equal(a.preservesNumbers, true);
  assert.equal(a.rewritePattern, null);
});

test('pejorative labels block automatic rewrite and demand attribution pattern', () => {
  const a = auditHeadlineNeutrality('Corrupt regime admits failure');
  assert.equal(a.verdict, 'loaded');
  assert.equal(a.suggestedRewrite, null);
  assert.match(a.rewritePattern ?? '', /attributed/);
  assert.ok(a.findings.some((f) => f.term.toLowerCase() === 'corrupt' && f.neutralReplacement === null));
  assert.ok(a.neutralityScore < 70);
});

test('quoted loaded words are reported but not scored or rewritten', () => {
  const a = auditHeadlineNeutrality('“Shocking,” says resident about the delay');
  assert.equal(a.findings.length, 1);
  assert.equal(a.findings[0].inQuote, true);
  assert.equal(a.verdict, 'neutral');
  assert.equal(a.neutralityScore, 100);
  assert.equal(a.suggestedRewrite, '“Shocking,” says resident about the delay');
});

test('neutral headline passes; absolutes are flagged; bn/hi loaded words found', () => {
  assert.equal(auditHeadlineNeutrality('Council publishes 2026 budget figures').verdict, 'neutral');
  const abs = auditHeadlineNeutrality('Everyone always loses');
  assert.equal(abs.findings.filter((f) => f.category === 'absolute').length, 2);
  assert.equal(abs.suggestedRewrite, null);
  const bn = auditHeadlineNeutrality('মন্ত্রী চাঞ্চল্যকর ঘোষণা দিলেন');
  assert.equal(bn.language, 'bn');
  assert.equal(bn.suggestedRewrite, 'মন্ত্রী ঘোষণা দিলেন');
  const hi = auditHeadlineNeutrality('मंत्री ने सनसनीखेज घोषणा की');
  assert.equal(hi.language, 'hi');
  assert.equal(hi.suggestedRewrite, 'मंत्री ने घोषणा की');
  const bnUnsafe = auditHeadlineNeutrality('দুর্নীতিবাজ কর্মকর্তা');
  assert.equal(bnUnsafe.suggestedRewrite, null);
});

/* Balance */

test('both attributed sides present is balanced; one side is one-sided', () => {
  const both = checkBalance({
    perspectives: [
      { label: 'Supporters', stance: 'support', attributed: true, text: 'Supporters welcome the plan.' },
      { label: 'Critics', stance: 'oppose', attributed: true, text: 'Critics question the cost.' },
    ],
  });
  assert.equal(both.verdict, 'balanced');
  assert.deepEqual(both.missingSides, []);
  assert.ok(both.balanceScore >= 80);

  const one = checkBalance({
    perspectives: [{ label: 'Supporters', stance: 'support', attributed: true }],
  });
  assert.equal(one.verdict, 'one-sided');
  assert.deepEqual(one.missingSides, ['oppose']);
  assert.deepEqual(one.recommendations, ['add-attributed-oppose-view']);
});

test('unattributed views do not count as a side; non-contested single side is ok', () => {
  const un = checkBalance({
    perspectives: [
      { label: 'Supporters', stance: 'support', attributed: true },
      { label: 'Some say', stance: 'oppose', attributed: false },
    ],
  });
  assert.equal(un.verdict, 'one-sided');
  assert.equal(un.unattributedCount, 1);
  assert.ok(un.recommendations.includes('attribute-or-remove-unattributed-views'));

  assert.equal(checkBalance({ perspectives: [] }).verdict, 'no-perspectives');
  assert.equal(
    checkBalance({ perspectives: [{ label: 'X', stance: 'oppose', attributed: false }] }).verdict,
    'unattributed',
  );
  const calm = checkBalance({
    contested: false,
    perspectives: [{ label: 'Officials', stance: 'official', attributed: true }],
  });
  assert.equal(calm.verdict, 'balanced');
  assert.deepEqual(calm.missingSides, []);
});

test('balance can be read from narration cues in en/bn/hi without inventing a side', () => {
  assert.deepEqual(
    perspectivesFromNarration('Supporters say yes; critics argue no.').map((p) => p.stance),
    ['support', 'oppose'],
  );
  assert.equal(checkBalance({ narration: 'সমর্থকরা বলছেন হ্যাঁ, সমালোচকরা বলছেন না।' }).verdict, 'balanced');
  assert.equal(checkBalance({ narration: 'समर्थक कहते हैं हाँ।' }).verdict, 'one-sided');
  assert.equal(checkBalance({ narration: 'The river is wide.' }).verdict, 'no-perspectives');
});

test('dominant share reflects uneven airtime', () => {
  const skewed = checkBalance({
    perspectives: [
      { label: 'A', stance: 'support', attributed: true, text: 'x'.repeat(90) },
      { label: 'B', stance: 'oppose', attributed: true, text: 'y'.repeat(10) },
    ],
  });
  assert.equal(skewed.dominantShare, 0.9);
  assert.ok(skewed.recommendations.includes('rebalance-airtime-between-sides'));
});

/* Correction prominence */

test('correction prominence ladder', () => {
  assert.equal(
    decideCorrectionProminence({ severity: 'minor', originalProminence: 'body' }).prominence,
    'inline-note',
  );
  const material = decideCorrectionProminence({ severity: 'material', originalProminence: 'body', changesNumber: true });
  assert.equal(material.prominence, 'standalone-card');
  assert.equal(material.showOriginalAndCorrected, true);
  assert.equal(material.stateReason, true);
  // A headline error needs a headline-level correction even if "minor".
  assert.equal(
    decideCorrectionProminence({ severity: 'minor', originalProminence: 'headline' }).prominence,
    'headline-card',
  );
  // Central + not reaching the same audience escalates to the top rung.
  const top = decideCorrectionProminence({
    severity: 'central', originalProminence: 'lead', reachesSameAudience: false, changesConclusion: true,
  });
  assert.equal(top.prominence, 'lead-and-standalone');
  assert.ok(top.minHoldSec >= 6);
  assert.equal(top.layoutKind, 'ds-correction');
});

/* Reading-time pacing */

test('pacing scales with words, entries and figures; floor applies', () => {
  const short = planEditorialCardPacing({ headline: 'Budget published' });
  assert.equal(short.readingSec, 2.5);
  assert.equal(short.verdict, 'unbounded');

  const long = planEditorialCardPacing({
    headline: 'Council publishes the full annual budget with district figures',
    body: 'The document lists spending for roads water schools and clinics across every district this year',
    entries: ['Roads | 40 crore', 'Water | 25 crore', 'Schools | 30 crore'],
    availableSec: 4,
  });
  assert.ok(long.readingSec > 4);
  assert.equal(long.verdict, 'too-dense');
  assert.ok(long.suggestedCardCount >= 2);
  assert.ok(long.trimWords > 0);
  assert.equal(long.revealOffsetsSec.length, 4);
  assert.equal(long.revealOffsetsSec[0], 0);
  assert.ok(long.revealOffsetsSec.at(-1)! <= long.readingSec * 0.4 + 0.1);
});

test('pacing verdicts fit/tight and slower bn reading speed', () => {
  const headline = 'one two three four five six seven eight nine ten eleven twelve';
  const en = planEditorialCardPacing({ headline, language: 'en', availableSec: 30 });
  assert.equal(en.verdict, 'fits');
  assert.equal(en.trimWords, 0);
  const tight = planEditorialCardPacing({ headline, language: 'en', availableSec: en.readingSec });
  assert.equal(tight.verdict, 'tight');
  const bn = planEditorialCardPacing({ headline, language: 'bn', availableSec: 30 });
  assert.ok(bn.readingSec > en.readingSec);
});

test('sequence allocation never starves a card when it fits, flags when it cannot', () => {
  const cards = [{ headline: 'First card headline here' }, { headline: 'Second card with a somewhat longer headline to read' }];
  const fits = planEditorialSequence(cards, 30);
  assert.equal(fits.fits, true);
  assert.ok(fits.allocationsSec.every((s) => s >= 2.5));
  const over = planEditorialSequence(cards, 3);
  assert.equal(over.fits, false);
  assert.ok(over.neededSec > 3);
  assert.deepEqual(planEditorialSequence([], 10).allocationsSec, []);
});

/* Combined analysis */

test('analyzeEditorial composes framing, headline, balance, correction, pacing', () => {
  const a = analyzeEditorial({
    narration: 'Correction: earlier we reported the total; supporters say it is fine, critics argue it is not.',
    headline: 'Council corrects 12% figure',
    availableSec: 6,
  });
  assert.equal(a.framing.frame, 'correction');
  assert.equal(a.headline?.verdict, 'neutral');
  assert.equal(a.balance.verdict, 'balanced');
  assert.equal(a.correction?.prominence, 'standalone-card'); // material default for correction frame
  assert.ok(a.pacing.readingSec >= 2.5);

  const bare = analyzeEditorial({ narration: 'A quiet morning in the village.' });
  assert.equal(bare.headline, null);
  assert.equal(bare.correction, null);
  assert.equal(bare.framing.isFallback, true);
});
