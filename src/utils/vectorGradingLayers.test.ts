import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateOfflineVectorFromPrompt, planVectorBackground, vectorLayerCount } from './vectorPromptPlanner';
import { compileVectorForgeDirection } from './vectorDirectedDrawing';
import { validateVectorGraphic, vectorSvg, MAX_VECTOR_PATHS } from './vectorForge';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';

/** Phase 4: deep grading layers. Every family carries many named paths plus
 * per-path paint-stack grading (multi-stop base, form shade, rim light),
 * named layer groups, and scenes carry depth + grade overlay layers. */
test('families carry deep grading layers and named groups', () => {
  for (const subject of ['camera', 'rocket', 'house', 'tree', 'key', 'trophy']) {
    const graphic = generateOfflineVectorFromPrompt('a polished detailed ' + subject).graphic;
    assert.ok(graphic.paths.length >= 20, subject + ' paths ' + graphic.paths.length);
    assert.ok(vectorLayerCount(graphic) >= graphic.paths.length * 1.8,
      subject + ' layers ' + vectorLayerCount(graphic));
    assert.ok((graphic.groups?.length ?? 0) >= 2, subject + ' groups');
    const stacked = graphic.paths.filter(p => (p.paintStack?.length ?? 0) >= 3);
    assert.ok(stacked.length >= 8, subject + ' graded paths ' + stacked.length);
    // Grading gradients are multi-stop, not two-stop flat washes.
    const multiStop = graphic.paths.some(p => (p.paintStack ?? []).some(layer =>
      layer.kind === 'gradient' && 'stops' in layer.gradient && layer.gradient.stops.length >= 5));
    assert.ok(multiStop, subject + ' multi-stop grading');
    assert.ok(vectorSvg(graphic).includes('<path'));
  }
});

test('path budget is 80 and pre-existing 40-path drawings stay valid', () => {
  assert.equal(MAX_VECTOR_PATHS, 80);
  const base = generateOfflineVectorFromPrompt('a camera').graphic;
  const forty = { ...base, paths: base.paths.slice(0, 40), groups: undefined };
  assert.equal(validateVectorGraphic(forty).paths.length, 40);
  const eightyOne = {
    title: 'crowded',
    paths: Array.from({ length: 81 }, (_, i) => ({
      name: 'p' + i, closed: true,
      nodes: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 60 }],
      fill: '#4379c8', stroke: 'none', width: 0,
    })),
  };
  assert.throws(() => validateVectorGraphic(eightyOne), /80/);
});

test('backgrounds carry depth and grade layers for every kind', () => {
  for (const kind of ['sky', 'sea', 'city', 'field', 'night', 'space'] as const) {
    const graphic = compileVectorForgeDirection(planVectorBackground(kind, 'sunset')).graphic;
    assert.ok(graphic.paths.some(p => p.name.startsWith('Background depth')), kind + ' depth');
    assert.ok(graphic.paths.filter(p => p.name.startsWith('Background grade')).length >= 2, kind + ' grade');
    assert.ok(vectorLayerCount(graphic) > graphic.paths.length, kind + ' grading layers');
  }
});

test('scene grade overlay is its own top animatable element', () => {
  const scene = directPulseVectorScene({ caption: 'A house and two trees at sunset', durationSec: 6 });
  assert.ok(scene);
  const elements = pulseVectorSceneElements(scene, { x: 5, y: 8, width: 90, height: 84 }, 'p4', 1);
  const grade = elements.find(e => e.label === 'Vector Forge / Scene grade');
  assert.ok(grade, 'grade element exists');
  assert.equal(grade.zIndex, Math.max(...elements.map(e => e.zIndex)));
  assert.ok(grade.vectorGraphic!.paths.every(p => p.name.startsWith('Background grade')));
  // Grade is not duplicated inside the background elements.
  const bgPaths = elements.filter(e => e.id.startsWith('p4-bg'))
    .flatMap(e => e.vectorGraphic!.paths);
  assert.ok(!bgPaths.some(p => p.name.startsWith('Background grade')));
});
