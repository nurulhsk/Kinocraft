import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KINETIC_CAPS, segmentGraphemes, detectKineticScript, planKineticReveal,
  toReducedMotionPlan, kineticPoseAt, planLineReveal, planEmphasis,
  findKineticNumbers, planCounter, counterTextAt, counterValueAt,
  planKineticExit, kineticExitPoseAt,
} from './typeKinetic';

const animated = (p: ReturnType<typeof planKineticReveal>) => p.units.filter(u => u.animated);
const byOrder = (p: ReturnType<typeof planKineticReveal>) =>
  [...animated(p)].sort((a, b) => a.order - b.order);
const monotonic = (xs: number[]) => xs.every((x, i) => i === 0 || x >= xs[i - 1]);

test('grapheme segmentation never splits Bengali/Hindi conjuncts or matras', () => {
  // ক্ষ = ক+্+ষ, স্ত্রী, क्ष = क+्+ष, हिन्दी = हि न्दी clusters.
  assert.deepEqual(segmentGraphemes('ক্ষ'), ['ক্ষ']);
  assert.deepEqual(segmentGraphemes('স্ত্রী'), ['স্ত্রী']);
  assert.deepEqual(segmentGraphemes('क्षत्रिय'), ['क्ष', 'त्रि', 'य']);
  assert.deepEqual(segmentGraphemes('हिन्दी'), ['हि', 'न्दी']);
  assert.deepEqual(segmentGraphemes('বাংলা'), ['বাং', 'লা']);
  assert.deepEqual(segmentGraphemes('e\u0301x'), ['e\u0301', 'x']);
  assert.equal(segmentGraphemes('পরিবার 👨‍👩‍👧!').join(''), 'পরিবার 👨‍👩‍👧!');
  assert.ok(segmentGraphemes('👨‍👩‍👧').length === 1);
});

test('script detection across EN/Bengali/Hindi/mixed', () => {
  assert.equal(detectKineticScript('Hello world'), 'latin');
  assert.equal(detectKineticScript('বাংলা কথা'), 'bengali');
  assert.equal(detectKineticScript('हिन्दी भाषा'), 'devanagari');
  assert.equal(detectKineticScript('ঢাকা Dhaka'), 'mixed');
  assert.equal(detectKineticScript('123 !'), 'other');
});

test('word and grapheme plans round-trip text and schedule monotonically', () => {
  for (const [text, split] of [
    ['the quick brown fox', 'word'],
    ['আমার সোনার বাংলা', 'word'],
    ['मेरा भारत महान', 'grapheme'],
    ['ক্ষমা করো বন্ধু', 'grapheme'],
    ['one\ntwo three', 'word'],
  ] as const) {
    const plan = planKineticReveal(text, { split, startTime: 0.5, stagger: 0.1, duration: 0.4 });
    assert.equal(plan.units.map(u => u.text).join(''), text, text);
    assert.ok(monotonic(byOrder(plan).map(u => u.start)), text);
    assert.ok(animated(plan).every(u => u.end > u.start && u.start >= 0.5));
    assert.equal(plan.endTime, Math.max(...animated(plan).map(u => u.end)));
    // Offsets point back into the source.
    for (const u of plan.units) assert.equal(text.slice(u.startOffset, u.endOffset), u.text);
  }
  const g = planKineticReveal('क्षत्रिय', { split: 'grapheme' });
  assert.deepEqual(animated(g).map(u => u.text), ['क्ष', 'त्रि', 'य']);
});

test('beat snapping pulls starts onto beats, stays monotonic, pops capped', () => {
  const beats = [{ time: 0, strength: 1 }, { time: 0.5, strength: 0.8 }, { time: 1, strength: 0.4 }];
  const plan = planKineticReveal('one two three four five six', {
    stagger: 0.22, duration: 0.3, beats, beatSnapWindow: 0.15,
  });
  assert.ok(monotonic(byOrder(plan).map(u => u.start)));
  assert.ok(animated(plan).some(u => u.beatTime !== null));
  for (const u of animated(plan)) {
    if (u.beatTime !== null) assert.equal(u.start, u.beatTime);
    assert.ok(u.peakScale <= KINETIC_CAPS.maxPeakScale);
  }
  // A beat far outside the window changes nothing.
  const far = planKineticReveal('one two', { stagger: 0.1, beats: [{ time: 9 }], beatSnapWindow: 0.1 });
  assert.ok(animated(far).every(u => u.beatTime === null));
  // Deterministic: identical inputs, identical plan.
  assert.deepEqual(planKineticReveal('one two three', { beats }), planKineticReveal('one two three', { beats }));
});

test('reverse order, endBy compression, caps and invalid input stay bounded', () => {
  const rev = planKineticReveal('a b c d', { reverse: true, stagger: 0.1 });
  assert.ok(monotonic(byOrder(rev).map(u => u.start)));
  assert.ok(animated(rev)[0].start > animated(rev)[3].start);

  const squeezed = planKineticReveal('one two three four five six seven eight', {
    stagger: 0.5, duration: 1, endBy: 1.2, beats: [{ time: 1.1 }],
  });
  assert.ok(squeezed.endTime <= 1.2 + 1e-9, String(squeezed.endTime));
  assert.ok(monotonic(byOrder(squeezed).map(u => u.start)));

  const huge = planKineticReveal(Array.from({ length: 400 }, (_, i) => `w${i}`).join(' '), {});
  assert.equal(huge.capped, true);
  assert.equal(huge.animatedCount, KINETIC_CAPS.maxUnits);
  assert.equal(huge.units.map(u => u.text).join(''), huge.text); // nothing dropped

  const junk = planKineticReveal('a b', { duration: NaN, stagger: Infinity, distance: 9999, startTime: -5 });
  assert.ok(animated(junk).every(u => u.duration <= KINETIC_CAPS.maxUnitDuration
    && u.fromTranslateY <= KINETIC_CAPS.maxTranslatePx && u.start >= 0));
  assert.equal(planKineticReveal('', {}).animatedCount, 0);
});

test('reduced motion removes transform, stagger and beat sync', () => {
  const plan = planKineticReveal('আমার সোনার বাংলা আমি', {
    reducedMotion: true, beats: [{ time: 0.2 }], duration: 1, stagger: 0.3,
  });
  assert.ok(animated(plan).every(u => u.start === plan.startTime
    && u.duration <= KINETIC_CAPS.reducedMotionDuration
    && u.fromScale === 1 && u.peakScale === 1 && u.fromTranslateY === 0 && u.beatTime === null));
  const converted = toReducedMotionPlan(planKineticReveal('one two three', { stagger: 0.2 }));
  assert.equal(converted.reducedMotion, true);
  assert.ok(animated(converted).every(u => u.start === converted.startTime && u.fromTranslateY === 0));
  assert.equal(converted.units.map(u => u.text).join(''), 'one two three');
});

test('pose sampling clamps opacity/scale and settles exactly', () => {
  const plan = planKineticReveal('hello world', { duration: 0.5, stagger: 0.2, beats: [{ time: 0, strength: 1 }] });
  const [first] = animated(plan);
  assert.equal(kineticPoseAt(first, -1).visible, false);
  for (let t = 0; t <= 1; t += 0.05) {
    const pose = kineticPoseAt(first, t, 'easeOutBack');
    assert.ok(pose.opacity >= 0 && pose.opacity <= 1);
    assert.ok(pose.scale <= KINETIC_CAPS.maxPeakScale, String(pose.scale));
  }
  const settled = kineticPoseAt(first, 10);
  assert.deepEqual([settled.opacity, settled.scale, settled.translateY], [1, 1, 0]);
});

test('line-by-line reveal keeps reading order and monotonic line starts', () => {
  const plan = planLineReveal('প্রথম লাইন\nsecond line here\nतीसरी पंक्ति', { lineStagger: 0.4, wordStagger: 0.05 });
  assert.deepEqual(plan.lines.map(l => l.readingOrder), [0, 1, 2]);
  assert.ok(monotonic(plan.lines.map(l => l.start)));
  assert.deepEqual(plan.lines.map(l => l.wordCount), [2, 3, 2]);
  assert.ok(plan.lines.every(l => l.graphemeCount > 0));
  // Words never start before their own line.
  for (const u of plan.units.filter(u => u.animated)) assert.ok(u.start >= plan.lines[u.lineIndex].start);
  assert.equal(plan.endTime, Math.max(...plan.lines.map(l => l.end)));
  const reduced = planLineReveal('a b\nc d', { reducedMotion: true });
  assert.ok(reduced.lines.every(l => l.start === reduced.startTime));
});

test('emphasis scale/weight/count are capped, keywords and scripts work', () => {
  const plan = planEmphasis('the river remembers every village name', {
    keywords: ['river', 'village'], strengths: { 1: 5, 4: 0.5 }, maxScale: 3,
  });
  assert.deepEqual(plan.emphasizedIndices, [1, 4]);
  assert.ok(plan.words.every(w => w.scale <= KINETIC_CAPS.maxEmphasisScale && w.weight <= 900));
  assert.equal(plan.words[1].scale, KINETIC_CAPS.maxEmphasisScale); // strength+scale clamped
  assert.equal(plan.reserveScale, plan.words[1].scale);
  assert.equal(plan.words[0].scale, 1);

  // Count cap: 5 requested of 10 words -> floor(40%) = 4 kept, strongest first.
  const many = planEmphasis('a b c d e f g h i j', {
    indices: [0, 1, 2, 3, 4], strengths: { 0: 0.1, 1: 0.9, 2: 0.8, 3: 0.7, 4: 0.6 },
  });
  assert.equal(many.emphasizedIndices.length, 4);
  assert.deepEqual(many.droppedIndices, [0]);
  assert.equal(many.capped, true);

  const bn = planEmphasis('আমার সোনার বাংলা, আমি তোমায় ভালোবাসি', { keywords: ['বাংলা'] });
  assert.deepEqual(bn.emphasizedIndices, [2]); // trailing comma ignored
  const reduced = planEmphasis('big news today', { indices: [0], reducedMotion: true });
  assert.equal(reduced.words[0].scale, 1);
  assert.ok(reduced.words[0].weight > 400); // weight is not motion
});

test('counter endpoints and format: Latin grouping, decimals, suffix', () => {
  const plan = planCounter('Revenue 1,234,567.50 USD', { duration: 2 });
  assert.equal(plan.found, true);
  assert.equal(counterTextAt(plan, 0), 'Revenue 0,000,000.00 USD');
  assert.equal(counterTextAt(plan, 2), 'Revenue 1,234,567.50 USD'); // verbatim
  assert.equal(counterTextAt(plan, 99), 'Revenue 1,234,567.50 USD');
  assert.equal(counterValueAt(plan, 0), 0);
  assert.equal(counterValueAt(plan, 2), 1234567.5);
  const mid = counterTextAt(plan, 1);
  assert.match(mid, /^Revenue [\d,]+\.\d{2} USD$/);
  // Monotonic values, never overshooting the target.
  let prev = -Infinity;
  for (let t = 0; t <= 2; t += 0.1) {
    const v = counterValueAt(plan, t);
    assert.ok(v >= prev && v <= plan.toValue);
    prev = v;
  }
  assert.equal(counterTextAt(planCounter('42.5%'), 0), '0.0%');
  assert.equal(counterTextAt(planCounter('007 agents'), 0), '000 agents'); // zero width kept
  assert.equal(counterTextAt(planCounter('no numbers here'), 1), 'no numbers here');
  assert.equal(planCounter('no numbers').found, false);
});

test('counter preserves Bengali and Hindi digits with Indian grouping', () => {
  const bn = planCounter('মোট ১,০০,০০০ টাকা', { duration: 1 });
  assert.equal(bn.number?.digitScript, 'bengali');
  assert.equal(bn.number?.grouping, 'indian');
  assert.equal(bn.toValue, 100000);
  assert.equal(counterTextAt(bn, 0), 'মোট ০,০০,০০০ টাকা');
  assert.equal(counterTextAt(bn, 1), 'মোট ১,০০,০০০ টাকা');
  assert.match(counterTextAt(bn, 0.5), /^মোট [০-৯,]+ টাকা$/); // no Latin digits leak

  const hi = planCounter('कुल १२,३४,५६७ लोग', { duration: 1 });
  assert.equal(hi.number?.digitScript, 'devanagari');
  assert.equal(hi.toValue, 1234567);
  assert.equal(counterTextAt(hi, 1), 'कुल १२,३४,५६७ लोग');
  assert.match(counterTextAt(hi, 0.5), /^कुल [०-९,]+ लोग$/);

  const bnDecimal = planCounter('হার ৯৮.৬%', { duration: 1 });
  assert.equal(counterTextAt(bnDecimal, 0), 'হার ০.০%');
  assert.equal(counterTextAt(bnDecimal, 1), 'হার ৯৮.৬%');
});

test('counter occurrence, sign handling, easing and reduced motion', () => {
  const range = planCounter('2020 to 2025', { occurrence: 1, fromValue: 2020, duration: 1 });
  assert.equal(counterTextAt(range, 0), '2020 to 2020');
  assert.equal(counterTextAt(range, 1), '2020 to 2025');
  assert.deepEqual(findKineticNumbers('2020-2025').map(n => n.value), [2020, 2025]);
  assert.equal(findKineticNumbers('temp -5 degrees')[0].value, -5);
  assert.equal(counterTextAt(planCounter('temp -5 degrees', { duration: 1 }), 1), 'temp -5 degrees');

  const back = planCounter('100', { duration: 1, easing: 'easeOutBack' });
  for (let t = 0; t <= 1; t += 0.05) assert.ok(counterValueAt(back, t) <= 100);
  assert.equal(counterTextAt(back, 1), '100');

  const reduced = planCounter('মোট ৫০০ টাকা', { reducedMotion: true, startTime: 0.3 });
  assert.equal(counterTextAt(reduced, 0.3), 'মোট ৫০০ টাকা'); // final at once, no counting
  assert.equal(reduced.duration, 0);
});

test('exit choreography orders, waits for reveal, and reduces cleanly', () => {
  const reveal = planKineticReveal('one two three four five', { stagger: 0.1, duration: 0.4 });
  for (const order of ['forward', 'reverse', 'center-out', 'edges-in'] as const) {
    const exit = planKineticExit(reveal, { order, stagger: 0.05, duration: 0.3 });
    const byRank = [...exit.units].sort((a, b) => a.rank - b.rank);
    assert.ok(monotonic(byRank.map(u => u.exitStart)), order);
    assert.ok(exit.startTime >= reveal.endTime, order); // never overlaps reveal
    assert.equal(exit.endTime, Math.max(...exit.units.map(u => u.exitEnd)));
  }
  const centre = planKineticExit(reveal, { order: 'center-out' });
  assert.equal(centre.units.find(u => u.rank === 0)?.text, 'three');
  const early = planKineticExit(reveal, { exitStart: 0, allowOverlap: true });
  assert.equal(early.startTime, 0);

  const reduced = planKineticExit(reveal, { reducedMotion: true, stagger: 0.2, duration: 1 });
  assert.ok(reduced.units.every(u => u.exitStart === reduced.startTime
    && u.duration <= KINETIC_CAPS.reducedMotionDuration
    && u.toScale === 1 && u.toTranslateY === 0 && u.toOpacity === 0));
  const [unit] = reduced.units;
  assert.equal(kineticExitPoseAt(unit, reduced.startTime - 1).opacity, 1);
  assert.equal(kineticExitPoseAt(unit, reduced.endTime + 1).visible, false);
});

test('kinetic easings depart/settle family: bounded peak velocity, exact endpoints', async () => {
  const { kineticEasing } = await import('./typeKinetic');
  for (const name of ['easeOutCubic', 'easeInOutCubic'] as const) {
    assert.equal(kineticEasing(name, 0), 0);
    assert.equal(kineticEasing(name, 1), 1);
    let peak = 0, prev = 0;
    for (let i = 1; i <= 60; i++) { const v = kineticEasing(name, i / 60); peak = Math.max(peak, (v - prev) * 60); prev = v; }
    assert.ok(peak < 1.7, `${name} peak velocity ${peak}`);
  }
  assert.ok(kineticEasing('easeOutCubic', 0.25) < 0.45); // cubic was 0.58
  // Departure: sine-out put 5.81% of travel in the first 60fps
  // frame of a default 0.45s unit; depart quintic ~2.67%.
  assert.ok(kineticEasing('easeOutCubic', 1 / 27) < 0.035,
    `first frame ${kineticEasing('easeOutCubic', 1 / 27)}`);
  assert.ok(Math.abs(kineticEasing('easeOutCubic', 0.5) - 0.7) < 0.01);
  assert.ok(Math.abs(kineticEasing('easeInOutCubic', 0.5) - 0.5) < 1e-9);
});

test('kinetic easeOutBack is a spring from rest — no first-frame teleport', async () => {
  const { kineticEasing } = await import('./typeKinetic');
  // Stock easeOutBack (c=1.2) started at 4.2x mean velocity: 14.8% of
  // travel in the first 60fps frame of a default 0.45s unit, 74.7% by
  // the first quarter; clamped pose/counter progress hit 1 at ~45% of
  // the unit and froze. Spring keeps the ~5% overshoot character.
  assert.equal(kineticEasing('easeOutBack', 0), 0);
  assert.equal(kineticEasing('easeOutBack', 1), 1);
  assert.ok(kineticEasing('easeOutBack', 1 / 27) < 0.03,
    `first frame ${kineticEasing('easeOutBack', 1 / 27)}`); // stock: 0.148
  assert.ok(kineticEasing('easeOutBack', 0.25) < 0.6,
    `first quarter ${kineticEasing('easeOutBack', 0.25)}`); // stock: 0.747
  let peak = 0, prev = 0, max = 0;
  for (let i = 1; i <= 600; i++) {
    const v = kineticEasing('easeOutBack', i / 600);
    peak = Math.max(peak, Math.abs(v - prev) * 600);
    max = Math.max(max, v);
    prev = v;
  }
  assert.ok(peak < 3.2, `peak velocity ${peak}`); // stock: 4.2 at t=0
  assert.ok(max > 1.04 && max < 1.08, `overshoot ${max}`); // stock: ~1.053
  // Clamped progress reaches the target later than the stock curve's
  // ~45% crossing: a counter on this easing is still counting at 48%
  // and lands exactly at the end.
  const counter = planCounter('100', { duration: 1, easing: 'easeOutBack' });
  assert.ok(counterValueAt(counter, 0.48) < 100, String(counterValueAt(counter, 0.48)));
  assert.equal(counterValueAt(counter, 1), 100);
  // Wiring: pose opacity/translate on easeOutBack rise from rest too.
  const plan = planKineticReveal('hello world', { duration: 0.45, stagger: 0.2 });
  const [first] = animated(plan);
  const firstFrame = kineticPoseAt(first, first.start + 1 / 60, 'easeOutBack');
  assert.ok(firstFrame.opacity < 0.03, `first-frame opacity ${firstFrame.opacity}`);
  assert.ok(Math.abs(firstFrame.translateY - first.fromTranslateY) < first.fromTranslateY * 0.03);
});

test('kinetic scale rises to peak then settles — no snap at raw=1', async () => {
  const { kineticSettleScale } = await import('./typeKinetic');
  // Strong-beat unit: from 0.92, peak 1.06, settle 1. Old curve held ~1.06
  // until the frame raw hit 1, then teleported to 1.00 (6% shrink).
  assert.equal(kineticSettleScale(0.92, 1, 1.06, 0), 0.92);
  assert.ok(Math.abs(kineticSettleScale(0.92, 1, 1.06, 0.65) - 1.06) < 1e-9);
  assert.equal(kineticSettleScale(0.92, 1, 1.06, 1), 1);
  // Mid-settle is halfway between peak and final size.
  assert.ok(Math.abs(kineticSettleScale(0.92, 1, 1.06, 0.825) - 1.03) < 1e-9);
  // Never above the capped peak; reduced-motion unit stays exactly 1.
  for (let i = 0; i <= 200; i++) {
    assert.ok(kineticSettleScale(0.92, 1, 1.08, i / 200) <= KINETIC_CAPS.maxPeakScale + 1e-9);
    assert.equal(kineticSettleScale(1, 1, 1, i / 200), 1);
  }
  // 60fps sampling of a default 0.45s unit: largest frame step is a small
  // fraction of the old 0.06 settle snap, including across raw=1.
  const plan = planKineticReveal('hello world', { duration: 0.45, stagger: 0.2, beats: [{ time: 0, strength: 1 }] });
  const [first] = animated(plan);
  assert.ok(first.peakScale > 1.03, String(first.peakScale));
  let prev = kineticPoseAt(first, first.start).scale;
  let maxStep = 0;
  for (let t = first.start + 1 / 60; t <= first.end + 2 / 60; t += 1 / 60) {
    const s = kineticPoseAt(first, t).scale;
    maxStep = Math.max(maxStep, Math.abs(s - prev));
    prev = s;
  }
  assert.ok(maxStep < 0.02, `max 60fps scale step ${maxStep}`);
  assert.equal(kineticPoseAt(first, first.end).scale, 1);
});
