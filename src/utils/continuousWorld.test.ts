import assert from 'node:assert/strict';
import test from 'node:test';
import { isJourneyScript, journeyMeasures, typographicElements, typographicTemplateFor } from './typographicStyle';
import { VECTOR_FORGE_ENABLED } from './vectorForgeSwitch';

const SEA = [
  'If you dropped Mount Everest into the deepest ocean trench, its peak would still be 2 km underwater.',
  'At 30 meters, red light is already gone.',
  'At 1000 meters, sunlight is gone forever. Everything down here has to make its own light.',
  'At 3,800 meters, the Titanic is still resting in the dark.',
  'At 8,300 meters, the deepest fish ever filmed, a pale little snailfish, drifts past you.',
  'Almost 11,000 meters, the Challenger Deep.',
  'We have better maps of Mars than of the bottom of our own ocean.',
];

test('continuous world: journey script, intact numbers, gauge, darkening, VF off', () => {
  assert.equal(VECTOR_FORGE_ENABLED, false);
  assert.equal(isJourneyScript(SEA), true);
  assert.deepEqual(journeyMeasures(SEA).filter(m => m.unit === 'METERS').map(m => m.raw),
    ['30', '1000', '3,800', '8,300', '11,000']);
  // Thousand comma is not a list separator.
  assert.notEqual(typographicTemplateFor(SEA[3], 3, SEA), 'list-build');
  const scenes = SEA.map((caption, i) =>
    typographicElements(caption, i, `s${i}`, 0, '16:9', { captions: SEA, index: i, duration: 8 }));
  for (const [i, scene] of scenes.entries()) {
    assert.equal(scene.template, 'journey', `scene ${i + 1}`);
    const labels = scene.elements.map(e => e.label);
    assert.ok(labels.some(l => /depth gauge/.test(l)), `gauge scene ${i + 1}`);
    assert.ok(labels.some(l => /continuous world/.test(l)), `world scene ${i + 1}`);
    assert.ok(!labels.some(l => /list|Vector Forge/.test(l)), `no list/VF scene ${i + 1}`);
    const texts = scene.elements.map(e => e.text ?? '');
    assert.ok(!texts.includes('At 3') && !texts.includes('800 meters'), 'number not split');
  }
  const titanic = scenes[3].elements.map(e => e.text ?? '');
  assert.ok(titanic.includes('3,800'), 'intact 3,800 headline');
  // Background darkens monotonically with depth (scenes 2..6).
  const lum = (hex: string) => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0);
  const bgs = scenes.slice(1, 6).map(s => lum(s.background));
  for (let i = 1; i < bgs.length; i += 1) assert.ok(bgs[i] <= bgs[i - 1], `darkens ${bgs}`);
});
