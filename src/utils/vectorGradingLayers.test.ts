import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateOfflineVectorFromPrompt, planVectorBackground, vectorLayerCount } from './vectorPromptPlanner';
import { compileVectorForgeDirection } from './vectorDirectedDrawing';
import { validateVectorGraphic, vectorSvg, MAX_VECTOR_PATHS } from './vectorForge';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';

/** Phase 9 owner correction: flat 2D vector illustration, not 3D. Solid
 * flat fills, at most one flat shade tone per shape, no glossy highlight
 * washes, no multi-stop gradient volume modelling, no rim light, no soft
 * drop shadows. Animatable layer count is kept through detail/part layers
 * and named groups, not volumetric grading. */
test('families are flat with detail/part layers and named groups', () => {
  for (const subject of ['camera', 'rocket', 'house', 'tree', 'key', 'trophy']) {
    const graphic = generateOfflineVectorFromPrompt('a polished detailed ' + subject).graphic;
    assert.ok(graphic.paths.length >= 20, subject + ' paths ' + graphic.paths.length);
    assert.ok(vectorLayerCount(graphic) >= graphic.paths.length * 1.3,
      subject + ' layers ' + vectorLayerCount(graphic));
    assert.ok((graphic.groups?.length ?? 0) >= 2, subject + ' groups');
    // Flat: no gradient volume modelling anywhere in the artwork.
    for (const path of graphic.paths) {
      assert.ok(!path.gradient, subject + ' gradient on ' + path.name);
      assert.ok(!(path.paintStack ?? []).some(layer => layer.kind === 'gradient' || layer.kind === 'pattern'),
        subject + ' gradient/pattern paint on ' + path.name);
      assert.ok(!path.shadow && !path.glow && !path.innerShadow,
        subject + ' soft shadow/glow effect on ' + path.name);
    }
    assert.ok(vectorSvg(graphic).includes('<path'));
  }
});

test('path budget is 960 (detailed illustration) and pre-existing 40-path drawings stay valid', () => {
  assert.equal(MAX_VECTOR_PATHS, 960);
  const base = generateOfflineVectorFromPrompt('a camera').graphic;
  const forty = { ...base, paths: base.paths.slice(0, 40), groups: undefined };
  assert.equal(validateVectorGraphic(forty).paths.length, 40);
  const overBudget = {
    title: 'crowded',
    paths: Array.from({ length: MAX_VECTOR_PATHS + 1 }, (_, i) => ({
      name: 'p' + i, closed: true,
      nodes: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 60 }],
      fill: '#4379c8', stroke: 'none', width: 0,
    })),
  };
  assert.equal(validateVectorGraphic({...overBudget,paths:overBudget.paths.slice(0,MAX_VECTOR_PATHS)}).paths.length,MAX_VECTOR_PATHS);
  assert.throws(() => validateVectorGraphic(overBudget));
});

test('backgrounds carry depth layers and no grade wash for every kind', () => {
  for (const kind of ['sky', 'sea', 'city', 'field', 'night', 'space'] as const) {
    const graphic = compileVectorForgeDirection(planVectorBackground(kind, 'sunset')).graphic;
    assert.ok(graphic.paths.some(p => p.name.startsWith('Background depth')), kind + ' depth');
    assert.ok(!graphic.paths.some(p => p.name.startsWith('Background grade')), kind + ' no grade wash');
    assert.ok(vectorLayerCount(graphic) > graphic.paths.length, kind + ' flat detail layers');
  }
});

test('scene elements are background plus subjects, no grade overlay element', () => {
  const scene = directPulseVectorScene({ caption: 'A house and two trees at sunset', durationSec: 6 });
  assert.ok(scene);
  const elements = pulseVectorSceneElements(scene, { x: 5, y: 8, width: 90, height: 84 }, 'p4', 1);
  assert.ok(!elements.some(e => e.label === 'Vector Forge / Scene grade'));
  assert.ok(elements.length >= scene.subjects.length + 1);
  assert.ok(elements.every(e => e.vectorGraphic && e.imageUrl));
});
