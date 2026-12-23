import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRenderer, literalDataRows } from './rendererSelection';

test('renderer: model wins, rules strict, vector default', () => {
  const dir = { index: 0, meaning: 'm', emotion: 'wonder', intention: 'statement',
    subject: 'planet', action: 'orbits', secondary: 'its star', relation: 'around',
    setting: 'space', style: 'flat', camera: 'locked' as const,
    engines: { renderer: { kind: 'three3d' as const, reason: 'orbit depth' } } };
  assert.equal(chooseRenderer('A quiet village morning.', dir).kind, 'three3d');
  assert.equal(chooseRenderer('Revenue compared: alpha 40 percent, beta 64 percent.').kind, 'd3-data');
  assert.equal(chooseRenderer('The turtle drifted through blue water.').kind, 'vector');
  assert.equal(chooseRenderer('One figure 40 percent only.').kind, 'vector');
  assert.deepEqual(literalDataRows('alpha 40 percent, beta 64 percent').map(r => r.value), [40, 64]);
});
