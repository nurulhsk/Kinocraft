import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CAPTION_BAND, DEFAULT_SUBJECT_CENTRE, MAX_PARTS, MAX_PER_KIND, MIN_PARTS,
  inferArc, inferTone, matchConcepts, partBounds, planAccentBeats, planComposition,
  scoreParts, scoreTemplates, selectSceneTemplate, selectTemplateSequence,
} from './templateSelection';
import type { NarrationCue, PlannedPart } from './templateSelection';

const cue = (text: string, extra: Partial<NarrationCue> = {}): NarrationCue => ({ text, ...extra });

test('scoring picks the subject template in English, Bengali, and Hindi', () => {
  assert.equal(selectSceneTemplate(cue('The factory smoke rises over the industrial town')).templateId, 'sb-industry');
  assert.equal(selectSceneTemplate(cue('গ্রামের বাড়ির পাশে নদীতে নৌকা ভাসে')).templateId, 'sb-village');
  assert.equal(selectSceneTemplate(cue('गाँव के घर के पास नदी में नाव है')).templateId, 'sb-village');
  assert.equal(selectSceneTemplate(cue('সৌর প্যানেল আর বায়ু টারবাইন থেকে নবায়নযোগ্য বিদ্যুৎ')).templateId, 'sb-energy');
  assert.equal(selectSceneTemplate(cue('सौर पैनल और पवन टर्बाइन से नवीकरणीय बिजली')).templateId, 'sb-energy');
  assert.equal(selectSceneTemplate(cue('Blood carries oxygen from the heart through the body')).templateId, 'vm-blood-circulation');
  assert.equal(selectSceneTemplate(cue('রক্ত হৃদয় থেকে অক্সিজেন বহন করে')).templateId, 'vm-blood-circulation');
  assert.equal(selectSceneTemplate(cue('बंदरगाह पर कंटेनर जहाज से क्रेन द्वारा उतारे गए')).templateId, 'vm-container-port');
  assert.equal(selectSceneTemplate(cue('বৃষ্টিতে মাটি ক্ষয় হয়ে পলি নদীতে যায়')).templateId, 'vm-soil-erosion');
  assert.equal(selectSceneTemplate(cue('The robot arm moves along the assembly conveyor')).templateId, 'vm-assembly-robot');
  assert.equal(selectSceneTemplate(cue('Clean drinking water after the treatment plant purifies it')).templateId, 'vm-water-treatment');
});

test('explicit subjects outweigh text mentions and keyword stuffing is capped', () => {
  const explicit = selectSceneTemplate(cue('A quiet morning scene', { subjects: ['solar energy', 'wind turbine'] }));
  assert.equal(explicit.templateId, 'sb-energy');
  const stuffed = scoreTemplates(cue('factory factory factory factory factory'));
  const once = scoreTemplates(cue('factory'));
  const subjectOf = (r: typeof stuffed) => r.find((s) => s.templateId === 'sb-industry')!.breakdown.subject;
  assert.ok(subjectOf(stuffed) <= subjectOf(once) * 2, 'repetition is capped at two hits');
  // Word boundaries: "port" inside "important" is not a harbour.
  assert.ok(!matchConcepts(cue('This is an important report')).some((m) => m.concept === 'port'));
});

test('tone and arc inference, including bn/hi tone words and story position', () => {
  assert.equal(inferTone(cue('There is hope for the future')), 'hopeful');
  assert.equal(inferTone(cue('ভবিষ্যতের জন্য আশা আছে')), 'hopeful');
  assert.equal(inferTone(cue('संकट और खतरा बढ़ रहा है')), 'alarming');
  assert.equal(inferTone(cue('anything', { tone: 'calm' })), 'calm');
  assert.equal(inferArc(cue('x', { index: 0, total: 10 })), 'opening');
  assert.equal(inferArc(cue('x', { index: 6, total: 10 })), 'climax');
  assert.equal(inferArc(cue('x', { index: 9, total: 10 })), 'resolution');
  assert.equal(inferArc(cue('x', { arc: 'transition', index: 0, total: 10 })), 'transition');
});

test('variety: never the same template twice in a row, penalty decays with distance', () => {
  const line = cue('The factory smoke rises over the industrial town');
  const repeated = selectSceneTemplate({ ...line, recentTemplateIds: ['sb-industry'] });
  assert.notEqual(repeated.templateId, 'sb-industry');
  const allowed = selectSceneTemplate(
    { ...line, recentTemplateIds: ['sb-industry'] }, { allowConsecutiveRepeat: true });
  assert.equal(allowed.ranked.find((s) => s.templateId === 'sb-industry')!.repeatsPrevious, true);

  const ranked = scoreTemplates({ ...line, recentTemplateIds: ['sb-village', 'sb-energy', 'sb-industry'] });
  const varietyOf = (id: string) => ranked.find((s) => s.templateId === id)!.breakdown.variety;
  assert.ok(varietyOf('sb-village') < varietyOf('sb-energy'));
  assert.ok(varietyOf('sb-energy') < varietyOf('sb-industry'));
  assert.ok(varietyOf('sb-industry') < 0);

  const sequence = selectTemplateSequence([
    cue('The village house by the river'), cue('The village house by the river'),
    cue('The village house by the river'), cue('Solar panels and wind turbines'),
    cue('Solar panels and wind turbines'),
  ]);
  for (let i = 1; i < sequence.length; i++) {
    assert.notEqual(sequence[i].templateId, sequence[i - 1].templateId, `scene ${i} repeats`);
  }
});

function assertCompositionSafe(parts: PlannedPart[], band = DEFAULT_CAPTION_BAND, subject = DEFAULT_SUBJECT_CENTRE) {
  assert.ok(parts.length >= MIN_PARTS && parts.length <= MAX_PARTS, `count ${parts.length}`);
  const counts = new Map<string, number>();
  for (const p of parts) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  for (const [kind, n] of counts) {
    assert.ok(n <= MAX_PER_KIND[kind as keyof typeof MAX_PER_KIND], `${kind} x${n} over cap`);
  }
  const layerRank = { background: 0, midground: 1, foreground: 2 } as const;
  for (let i = 1; i < parts.length; i++) {
    assert.ok(layerRank[parts[i].layer] >= layerRank[parts[i - 1].layer], 'layer order bg->mid->fg');
    assert.equal(parts[i].zIndex, i);
  }
  for (const p of parts) {
    const b = partBounds(p);
    assert.ok(b.left >= 1 && b.right <= 99 && b.top >= 1, `${p.kind} inside frame`);
    assert.ok(b.bottom <= band.top - 0.5, `${p.kind} bottom ${b.bottom} clears caption band top ${band.top}`);
    const nearX = Math.min(Math.max(subject.x, b.left), b.right);
    const nearY = Math.min(Math.max(subject.y, b.top), b.bottom);
    assert.ok(Math.hypot(subject.x - nearX, subject.y - nearY) >= subject.radius,
      `${p.kind} clears subject centre`);
    assert.ok(p.size >= 10 && p.size <= 84 && p.opacity > 0 && p.opacity <= 1);
    assert.ok(p.speed >= 0.4 && p.speed <= 1.6 && p.visible);
  }
}

test('composition bounds, layer order, caption-band and subject-centre avoidance', () => {
  const cues = [
    cue('The factory smoke and truck on the road'),
    cue('গ্রামের বাড়ি, গাছ আর নদীর নৌকা'),
    cue('Solar panels, wind turbines and trees in hopeful sunlight'),
    cue('Rain and flood over the soil and river'),
    cue('An unmatched line about nothing in particular'),
  ];
  for (const c of cues) assertCompositionSafe(selectSceneTemplate(c).composition);

  // A taller caption band and an off-centre subject are honoured too.
  const band = { top: 70, bottom: 100 };
  const subject = { x: 34, y: 40, radius: 15 };
  const parts = planComposition('sb-industry', cues[0], { captionBand: band, subjectCentre: subject });
  assertCompositionSafe(parts, band, subject);

  // maxParts is clamped to the documented bounds.
  assert.ok(planComposition('sb-village', cues[1], { maxParts: 99 }).length <= MAX_PARTS);
  assert.ok(planComposition('sb-village', cues[1], { maxParts: 1 }).length >= MIN_PARTS);
  assert.equal(planComposition('sb-village', cues[1], { maxParts: 4 }).length, 4);
});

test('part scoring follows subjects and tone', () => {
  const parts = scoreParts(cue('Trucks on the highway road in urgent traffic'));
  assert.equal(parts[0].kind, 'truck');
  assert.ok(parts.find((p) => p.kind === 'road')!.score > 0);
  const hopeful = scoreParts(cue('Hope for the future of the village'));
  assert.ok(hopeful.find((p) => p.kind === 'sun')!.score > 0);
});

test('accent beats are ordered, bounded, and aimed at planned parts', () => {
  const selection = selectSceneTemplate(
    cue('Solar turbines turn in a hopeful future', { durationSec: 8, arc: 'climax' }));
  assert.equal(selection.beats.length, 4);
  const ids = new Set(selection.composition.map((p) => p.id));
  let lastStart = -1;
  for (const beat of selection.beats) {
    assert.ok(ids.has(beat.partId));
    assert.ok(beat.startSec > lastStart && beat.startSec + beat.durationSec <= 8);
    assert.ok(beat.intensity > 0 && beat.intensity <= 1);
    lastStart = beat.startSec;
  }
  assert.equal(selection.beats[3].kind, 'settle');
  // Climax/alarming beats hit harder than calm resolution beats.
  const calm = selectSceneTemplate(cue('A quiet calm village', { tone: 'calm', arc: 'resolution' }));
  assert.ok(selection.beats[2].intensity > calm.beats[2].intensity);
  assert.deepEqual(planAccentBeats([], cue('x')), []);
});

test('deterministic: identical cue yields an identical selection', () => {
  const c = cue('বৃষ্টির পরে গ্রামের নদীতে নৌকা, আশা ফিরে আসে', { index: 3, total: 9, durationSec: 7 });
  assert.deepEqual(selectSceneTemplate(c), selectSceneTemplate({ ...c }));
  assert.deepEqual(scoreTemplates(c), scoreTemplates(c));
});
