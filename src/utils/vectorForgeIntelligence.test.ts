import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_VECTOR_PATHS } from './vectorLimits';
import {
  assessPaletteHarmony, assessVectorForgeScene, flattenVectorGraphic, isFlatVectorGraphic, planVectorForgeScene,
  repairSlotsForCaption, sceneSignature,
} from './vectorForgeIntelligence';
import { directPulseVectorScene } from './pulseVectorForgeProducer';
import { generateOfflineVectorFromPrompt } from './vectorPromptPlanner';

test('composition plan layers foreground/mid/background and budgets detail within shared editable limit', () => {
  const plan = planVectorForgeScene({
    caption: 'A farmer and a boat under rain clouds by the sea',
    subjects: [{ subject: 'farmer' }, { subject: 'boat' }, { subject: 'rain cloud' }],
    gradeLook: 'cinema', gradeArcPosition: 0.5, motifSubjects: ['farmer'],
  });
  assert.equal(plan.layers.find(l => l.subject === 'farmer')?.layer, 'foreground');
  assert.equal(plan.layers.find(l => l.subject === 'boat')?.layer, 'midground');
  assert.equal(plan.layers.find(l => l.subject === 'rain cloud')?.layer, 'background');
  assert.ok(plan.detailBudget.every(b => b.maxPaths <= MAX_VECTOR_PATHS && b.maxPaths >= 24));
  assert.ok(plan.detailBudget[0].maxPaths >= plan.detailBudget[2].maxPaths, 'hero richest');
  assert.match(plan.palette.gradeNote, /cinema/);
  assert.ok(plan.consistency.some(c => c.subject === 'farmer' && /motif/.test(c.hook)));
  assert.equal(plan.decline, undefined);
});

test('manual staging always wins; repeated subjects are reframed, never repeated', () => {
  const subjects = [{ subject: 'house' }, { subject: 'tree' }];
  const prev = sceneSignature(['house', 'tree'], 'balanced', 'day');
  const reframed = planVectorForgeScene({ caption: 'house and tree again', subjects, previousSignature: prev });
  assert.notEqual(reframed.staging, 'balanced');
  assert.equal(reframed.variety.repeatsPrevious, false);
  const manual = planVectorForgeScene({ caption: 'house and tree', subjects, staging: 'balanced', previousSignature: prev });
  assert.equal(manual.staging, 'balanced');
  assert.match(manual.stagingReason, /manual/);
});

test('ambiguous or subjectless briefs decline honestly instead of inventing', () => {
  assert.ok(planVectorForgeScene({ caption: 'something happens somehow', subjects: [] }).decline);
  assert.ok(planVectorForgeScene({ caption: 'whatever it is', subjects: [{ subject: 'house' }] }).decline);
});

test('palette harmony classifies analogous and complementary palettes', () => {
  assert.equal(assessPaletteHarmony(['#c84b54', '#da8946', '#d3a83c']).scheme, 'analogous');
  const comp = assessPaletteHarmony(['#c84b54', '#398f91']);
  assert.equal(comp.scheme, 'complementary');
  assert.ok(comp.score > 0.8);
});

test('caption repair lifts subjects out of the bottom band, preserving readability', () => {
  const { slots, repairs } = repairSlotsForCaption([{ x: 20, y: 34, width: 64, height: 64 }], 'bottom');
  assert.ok(slots[0].y + slots[0].height <= 82.01);
  assert.ok(slots[0].width >= 40, 'still readable');
  assert.ok(repairs.length === 1);
  assert.deepEqual(repairSlotsForCaption([{ x: 20, y: 34, width: 64, height: 64 }], 'none').repairs, []);
});

test('self-QC catches missing subject, forbidden text/bubble, budget and named-part colour', () => {
  const graphic = { title: 'x', paths: [
    { name: 'Speech bubble', nodes: [], closed: true, fill: '#c84b54', stroke: 'none', width: 1 },
    { name: 'Camera lens', nodes: [], closed: true, fill: '#353d4d', stroke: 'none', width: 1 },
  ] } as never;
  const qc = assessVectorForgeScene({
    expectedSubjects: ['camera', 'rocket'], producedSubjects: ['camera'],
    subjects: [{ subject: 'camera', graphic, slot: { x: 10, y: 20, width: 60, height: 60 } }],
    namedPartColors: { lens: '#c7a05b' }, captionSafeArea: 'none',
  });
  assert.equal(qc.ok, false);
  assert.ok(qc.issues.some(i => /missing/.test(i)));
  assert.ok(qc.issues.some(i => /forbidden/.test(i)));
  assert.ok(qc.issues.some(i => /named-part colour/.test(i)));
});

test('produced scene carries intelligence + QC; repeat scene reframes; caption opt-in repairs', () => {
  const first = directPulseVectorScene({ caption: 'A farmer beside a house and a tree in the village', durationSec: 6 });
  assert.ok(first);
  assert.ok(first.intelligence.layers.length >= 2);
  assert.ok(first.qc.maxGraphicPaths <= 128);
  assert.ok(!first.qc.issues.some(i => /forbidden|text element|missing/.test(i)), first.qc.issues.join('; '));
  const second = directPulseVectorScene({
    caption: 'A farmer beside a house and a tree in the village', durationSec: 6,
    staging: first.staging, previousSceneSignature: first.intelligence.variety.signature,
  });
  assert.ok(second);
  assert.notEqual(second.staging, first.staging, 'consecutive identical scenes must not repeat framing');
  const manual = directPulseVectorScene({
    caption: 'A farmer beside a house and a tree in the village', durationSec: 6,
    staging: first.staging, manualStaging: true,
    previousSceneSignature: first.intelligence.variety.signature,
  });
  assert.equal(manual?.staging, first.staging, 'manual staging wins');
  const captioned = directPulseVectorScene({
    caption: 'An elephant beside a house and a tree', durationSec: 6, captionSafeArea: 'bottom',
  });
  assert.ok(captioned);
  assert.ok(captioned.subjects.every(s => s.slot.y + s.slot.height <= 88), 'caption band mostly clear');
  assert.ok(captioned.qc.repairs.length >= 1);
});

test('union planner capabilities still work under the intelligence layer', () => {
  for (const prompt of [
    'a teal camera with gold lens',
    'a blue clock showing 3:30:15',
    'a teal camera with large lens next to a green plant with 9 leaves',
    'a teal camera with gold lens next to a red rocket with blue flame',
  ]) {
    const graphic = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(graphic.paths.length >= 10 && graphic.paths.length <= 128, prompt);
    const qc = assessVectorForgeScene({
      expectedSubjects: [], producedSubjects: [],
      subjects: [{ subject: 'graphic', graphic, slot: { x: 10, y: 10, width: 70, height: 70 } }],
      captionSafeArea: 'none',
    });
    assert.ok(!qc.issues.some(i => /forbidden|budget/.test(i)), prompt + ': ' + qc.issues.join('; '));
  }
});

test('flat 2D only: produced scenes carry no gradient/shadow/glow volumetric shading', () => {
  const scene = directPulseVectorScene({ caption: 'A farmer beside a house and a tree in the village', durationSec: 6 });
  assert.ok(scene);
  for (const g of [scene.background.production.graphic, ...scene.subjects.map(s => s.production.graphic)]) {
    assert.ok(isFlatVectorGraphic(g), 'scene graphic must be flat solid colour');
    assert.ok(g.paths.every(p => !/highlight|glint|shadow|glow/i.test(p.name)));
  }
  const shaded = generateOfflineVectorFromPrompt('a teal camera with gold lens').graphic;
  assert.ok(isFlatVectorGraphic(flattenVectorGraphic(shaded)));
});
