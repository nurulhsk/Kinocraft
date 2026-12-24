import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decideAmbience,
  planAmbienceContinuity,
  planSfxCues,
  sfxBudget,
  decideTransitionSound,
  requestsSilence,
} from './audioAmbienceSync';

test('english keyword caption selects its bed under the voice', () => {
  const decision = decideAmbience({
    caption: 'Rain falls over the village all morning',
    durationSec: 8,
  });
  assert.equal(decision.bed, 'rain');
  assert.ok(decision.levelDb !== null && decision.levelDb <= -18 && decision.levelDb >= -38);
  assert.ok(decision.fadeInSec >= 0.4 && decision.fadeOutSec >= 0.4);
  assert.equal(decision.continuity, 'start');
});

test('bengali keyword caption selects its bed', () => {
  const rain = decideAmbience({ caption: 'বৃষ্টি পড়ছে গ্রামের মাঠে', durationSec: 8 });
  assert.equal(rain.bed, 'rain');
  const river = decideAmbience({ caption: 'নদীর পাড়ে নৌকা বাঁধা', durationSec: 8 });
  assert.equal(river.bed, 'river');
  const forest = decideAmbience({ caption: 'বনে পাখির ডাক শোনা যায়', durationSec: 8 });
  assert.equal(forest.bed, 'forest');
});

test('hindi keyword caption selects its bed', () => {
  const city = decideAmbience({ caption: 'शहर की सड़क पर traffic है', durationSec: 8 });
  assert.equal(city.bed, 'city');
  const night = decideAmbience({ caption: 'रात गहरी होती गई', durationSec: 8 });
  assert.equal(night.bed, 'night');
});

test('lookalike words do not trigger beds', () => {
  // "training" contains "rain"; জীবন (life) contains বন (forest).
  const decision = decideAmbience({
    caption: 'The training changed her জীবন completely',
    durationSec: 8,
  });
  assert.equal(decision.bed, 'none');
});

test('negated keywords do not summon a bed', () => {
  assert.equal(
    decideAmbience({ caption: 'No rain fell that year', durationSec: 8 }).bed,
    'none',
  );
  assert.equal(
    decideAmbience({ caption: 'আজ বৃষ্টি নেই', durationSec: 8 }).bed,
    'none',
  );
});

test('silence request means no bed in english, bengali and hindi', () => {
  for (const caption of [
    'A moment of silence for the fallen',
    'এবার নীরবতা পালন করা হোক',
    'एक पल का मौन रखा गया',
  ]) {
    const decision = decideAmbience({ caption, durationSec: 8 });
    assert.equal(decision.bed, 'none', caption);
    assert.equal(decision.levelDb, null, caption);
    assert.equal(decision.silenceRequested, true, caption);
    assert.equal(requestsSilence(caption), true, caption);
  }
});

test('descriptive quiet is not a silence request', () => {
  assert.equal(requestsSilence('A silent night over the fields'), false);
  assert.equal(requestsSilence('নীরব রাত নেমে এলো'), false);
  assert.equal(requestsSilence('Then the silence broke'), false);
});

test('same bed persists across segments without re-fading', () => {
  const plan = planAmbienceContinuity([
    { caption: 'Rain over the fields', durationSec: 6 },
    { caption: 'The rain keeps falling on the roof', durationSec: 6 },
    { caption: 'She watches from the doorway', durationSec: 6 },
  ]);
  assert.deepEqual(plan.map((d) => d.bed), ['rain', 'rain', 'rain']);
  assert.equal(plan[1].continuity, 'persist');
  assert.equal(plan[1].fadeInSec, 0);
  assert.equal(plan[1].crossfadeSec, 0);
  // Unmarked segment inherits the running bed instead of dropping dry.
  assert.equal(plan[2].continuity, 'persist');
  assert.equal(plan[2].fadeInSec, 0);
});

test('bed change crossfades and is never abrupt', () => {
  const plan = planAmbienceContinuity([
    { caption: 'Rain over the fields', durationSec: 6 },
    { caption: 'Morning in the busy city market', durationSec: 6 },
    { caption: 'A moment of silence', durationSec: 6 },
  ]);
  assert.equal(plan[1].bed, 'city');
  assert.equal(plan[1].continuity, 'crossfade');
  assert.ok(plan[1].crossfadeSec >= 0.4);
  assert.equal(plan[1].fadeInSec, plan[1].crossfadeSec);
  // Outgoing bed fades out over at least the crossfade.
  assert.ok(plan[0].fadeOutSec >= plan[1].crossfadeSec);
  // Into silence the bed eases out rather than hard-cutting.
  assert.equal(plan[2].bed, 'none');
  assert.equal(plan[2].continuity, 'fade-out');
  assert.ok(plan[2].fadeOutSec >= 0.4);
});

test('final bed fades out at the end of the sequence', () => {
  const plan = planAmbienceContinuity([
    { caption: 'Waves on the beach at dawn', durationSec: 6 },
  ]);
  assert.equal(plan[0].bed, 'ocean');
  assert.ok(plan[0].fadeOutSec >= 1.2);
});

test('bed level stays bounded however energetic the scene', () => {
  const decision = decideAmbience({
    caption: 'Rain and thunder over the river',
    durationSec: 6,
    tone: 'dramatic',
    arc: 'climax',
    energy: 1,
  });
  assert.ok(decision.levelDb !== null && decision.levelDb <= -18);
});

test('sfx budget grows with duration and energy', () => {
  assert.equal(sfxBudget(0.5, 1), 0);
  assert.ok(sfxBudget(12, 0.9) > sfxBudget(12, 0.1));
  assert.ok(sfxBudget(24, 0.5) > sfxBudget(6, 0.5));
  assert.ok(sfxBudget(120, 1) <= 8);
});

test('cues respect budget, min spacing and priority ordering', () => {
  const beats = Array.from({ length: 10 }, (_, i) => ({
    timeSec: 0.5 + i * 0.6,
    kind: 'reveal',
    // The last beat is the editorially important one.
    priority: i === 9 ? 10 : i / 10,
  }));
  const plan = planSfxCues({ durationSec: 12, energy: 0.5, beats });
  assert.equal(plan.budget, 3);
  assert.equal(plan.cues.length, 3);
  // Highest-priority beat wins a slot despite being last.
  assert.ok(plan.cues.some((cue) => Math.abs(cue.beatTimeSec - beats[9].timeSec) < 0.001));
  for (let i = 1; i < plan.cues.length; i++) {
    assert.ok(plan.cues[i].timeSec - plan.cues[i - 1].timeSec >= plan.minSpacingSec);
  }
  assert.ok(plan.dropped.some((d) => d.reason === 'budget' || d.reason === 'spacing'));
});

test('cue never lands on an emphasized narration keyword', () => {
  const plan = planSfxCues({
    durationSec: 10,
    energy: 0.5,
    beats: [{ timeSec: 4, kind: 'impact', intensity: 0.9 }],
    words: [
      { word: 'never', startSec: 4, endSec: 4.4, emphasized: true },
      { word: 'again', startSec: 4.5, endSec: 4.9 },
    ],
  });
  assert.equal(plan.cues.length, 1);
  const cue = plan.cues[0];
  assert.equal(cue.shiftedOffKeyword, true);
  // Shifted clear of the protected window around the word start.
  assert.ok(cue.timeSec > 4.35 || cue.timeSec < 3.95);
  assert.ok(Math.abs(cue.offsetSec) <= 0.75);
});

test('cue boxed in by keywords is dropped rather than masking', () => {
  const words = Array.from({ length: 9 }, (_, i) => ({
    word: `key${i}`,
    startSec: 3.2 + i * 0.2,
    emphasized: true,
  }));
  const plan = planSfxCues({
    durationSec: 10,
    beats: [{ timeSec: 4, kind: 'impact' }],
    words,
  });
  assert.equal(plan.cues.length, 0);
  assert.equal(plan.dropped[0].reason, 'keyword-mask');
});

test('silence request drops every cue', () => {
  for (const caption of ['A moment of silence', 'নীরবতা পালন', 'मौन धारण करो']) {
    const plan = planSfxCues({
      caption,
      durationSec: 10,
      energy: 1,
      beats: [{ timeSec: 2, kind: 'impact' }, { timeSec: 5, kind: 'reveal' }],
    });
    assert.equal(plan.cues.length, 0, caption);
    assert.equal(plan.budget, 0, caption);
    assert.ok(plan.dropped.every((d) => d.reason === 'silence'), caption);
  }
});

test('cue levels are bounded under the voice', () => {
  const plan = planSfxCues({
    durationSec: 20,
    energy: 1,
    beats: [
      { timeSec: 2, kind: 'impact', intensity: 1 },
      { timeSec: 6, kind: 'text', intensity: 0 },
    ],
  });
  for (const cue of plan.cues) {
    assert.ok(cue.levelDb <= -6 && cue.levelDb >= -24);
  }
});

test('transition whoosh pre-laps the cut on a topic shift', () => {
  const decision = decideTransitionSound({ topicShift: 0.8, arc: 'steady' });
  assert.equal(decision.kind, 'whoosh');
  assert.ok(decision.startOffsetSec < 0);
  // The sound straddles the cut rather than starting after it.
  assert.ok(decision.startOffsetSec + decision.durationSec > 0);
  assert.ok(decision.levelDb !== null && decision.levelDb <= -12 && decision.levelDb >= -22);
});

test('riser pre-laps and lands on the cut when the arc escalates', () => {
  const decision = decideTransitionSound({
    topicShift: 0.5,
    previousArc: 'rising',
    arc: 'climax',
  });
  assert.equal(decision.kind, 'riser');
  assert.ok(decision.startOffsetSec < 0);
  assert.equal(decision.peakOffsetSec, 0);
});

test('chapter boundary gets a stinger peaking on the cut', () => {
  const decision = decideTransitionSound({ chapterBoundary: true, arc: 'opening' });
  assert.equal(decision.kind, 'stinger');
  assert.ok(decision.startOffsetSec < 0);
  assert.equal(decision.peakOffsetSec, 0);
  assert.ok(decision.levelDb !== null && decision.levelDb >= -18 && decision.levelDb <= -8);
});

test('seamless continuation and silence get no transition sound', () => {
  assert.equal(
    decideTransitionSound({ topicShift: 0, arc: 'steady', previousArc: 'steady' }).kind,
    'none',
  );
  const silent = decideTransitionSound({
    chapterBoundary: true,
    caption: 'A moment of silence',
  });
  assert.equal(silent.kind, 'none');
  assert.equal(silent.levelDb, null);
});

test('decisions are deterministic', () => {
  const segments = [
    { caption: 'বৃষ্টি পড়ছে', durationSec: 6 },
    { caption: 'শহরের রাস্তায় ভিড়', durationSec: 6 },
  ];
  assert.deepEqual(planAmbienceContinuity(segments), planAmbienceContinuity(segments));
});

test('owner verdict: ended or not-yet ambience never sounds, running bed eases out', () => {
  const seq = (lines: string[]) =>
    planAmbienceContinuity(lines.map((caption) => ({ caption, durationSec: 4 })));
  // The line says the sound ended: the running bed must not persist.
  assert.deepEqual(
    seq(['Rain fell on the roof', 'Then the rain stopped and the sky cleared', 'She opened the door'])
      .map((d) => `${d.bed}/${d.continuity}`),
    ['rain/start', 'none/fade-out', 'none/silent'],
  );
  assert.equal(seq(['The river flowed past the village', 'The river dried up in the summer'])[1].bed, 'none');
  assert.equal(seq(['বৃষ্টি পড়ছে ছাদে', 'বৃষ্টি থেমে গেছে, আকাশ পরিষ্কার'])[1].bed, 'none');
  // Awaited / future / conditional weather is not sounding yet.
  assert.equal(decideAmbience({ caption: 'They waited for the rain to come', durationSec: 4 }).bed, 'none');
  assert.equal(decideAmbience({ caption: 'Tomorrow the rain will come, she promised', durationSec: 4 }).bed, 'none');
  assert.equal(decideAmbience({ caption: 'If the river rises, the village will flood', durationSec: 4 }).bed, 'none');
  assert.equal(decideAmbience({ caption: 'The rain never came to the dry fields', durationSec: 4 }).bed, 'none');
  // Controls: present weather still sounds, and an ended bed crossfades
  // to a present one instead of dropping to silence.
  assert.equal(decideAmbience({ caption: 'When the rain came, the children ran outside', durationSec: 4 }).bed, 'rain');
  assert.deepEqual(
    seq(['Rain fell on the roof', 'The rain stopped and the river rose past the village'])
      .map((d) => `${d.bed}/${d.continuity}`),
    ['rain/start', 'river/crossfade'],
  );
});

test('owner verdict: last mention wins — ended then returned ambience sounds again', () => {
  const seq = (lines: string[]) =>
    planAmbienceContinuity(lines.map((caption) => ({ caption, durationSec: 4 })));
  // Ended, then present again in the same line: the bed stays/returns.
  assert.deepEqual(
    seq(['Rain fell on the roof', 'The rain stopped, then rain fell again over the village'])
      .map((d) => `${d.bed}/${d.continuity}`),
    ['rain/start', 'rain/persist'],
  );
  assert.deepEqual(
    seq(['Rain fell on the roof', 'No rain that morning, but by evening the rain poured down'])
      .map((d) => `${d.bed}/${d.continuity}`),
    ['rain/start', 'rain/persist'],
  );
  assert.equal(decideAmbience({ caption: 'They waited for the rain, and at last the rain came', durationSec: 4 }).bed, 'rain');
  // A metaphor mention does not kill a literal one later in the line.
  assert.equal(
    decideAmbience({ caption: 'Waves of anger rose in the hall, then ocean waves hit the shore', durationSec: 4 }).bed,
    'ocean',
  );
  // Controls: present then ended eases out; metaphor/negation alone silent.
  assert.deepEqual(
    seq(['Rain fell on the roof', 'Rain fell all morning, then the rain stopped'])
      .map((d) => `${d.bed}/${d.continuity}`),
    ['rain/start', 'none/fade-out'],
  );
  assert.equal(decideAmbience({ caption: 'Waves of anger rose in the hall', durationSec: 4 }).bed, 'none');
  assert.equal(decideAmbience({ caption: 'No rain came to the dry fields', durationSec: 4 }).bed, 'none');
});
