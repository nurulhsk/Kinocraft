import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRenderer, literalDataRows } from './rendererSelection';

test('renderer: model wins, equal engines, nothing default', () => {
  const dir = { index: 0, meaning: 'm', emotion: 'wonder', intention: 'statement',
    subject: 'planet', action: 'orbits', secondary: 'its star', relation: 'around',
    setting: 'space', style: 'flat', camera: 'locked' as const,
    engines: { renderer: { kind: 'three3d' as const, reason: 'orbit depth' } } };
  assert.equal(chooseRenderer('A quiet village morning.', dir).kind, 'three3d');
  assert.equal(chooseRenderer('Revenue compared: alpha 40 percent, beta 64 percent.').kind, 'd3-data');
  assert.equal(chooseRenderer('The turtle drifted through blue water.').kind, 'vector');
  assert.equal(chooseRenderer('One figure 40 percent only.').kind, 'typographic'); // lone figure = headline, not default illustration
  assert.deepEqual(literalDataRows('alpha 40 percent, beta 64 percent').map(r => r.value), [40, 64]);
});

test('D3 uses compatible canonical magnitudes and keeps literal displayed units',()=>{
  assert.deepEqual(literalDataRows('Sales grew from 10 million to 2 billion.'),[
    {label:'before',value:10_000_000,displayValue:'10 million'},
    {label:'after',value:2_000_000_000,displayValue:'2 billion'},
  ]);
  assert.deepEqual(literalDataRows('Revenue compared: alpha 10 million dollars, beta 2 billion dollars.').map(r=>r.value),[10_000_000,2_000_000_000]);
  assert.deepEqual(literalDataRows('Sales grew from 10 to 20 million.').map(r=>r.value),[10_000_000,20_000_000]);
  assert.deepEqual(literalDataRows('Chart comparison: alpha 10 dollars, beta 20 rupees.'),[]);
  assert.deepEqual(literalDataRows('Chart comparison: alpha 10 percent, beta 20 dollars.'),[]);
  assert.deepEqual(literalDataRows('Revenue decreased from -10 million to 2 million.'),[]);
  assert.equal(chooseRenderer('Chart comparison: alpha 10 dollars, beta 20 rupees.').kind,'typographic'); // incompatible units: no D3, no default vector
});

test('Three.js wins only where depth/rotation is the meaning; ordinary scenes stay illustration', () => {
  assert.equal(chooseRenderer('The submersible sank deeper beneath the surface toward the trench floor.').kind, 'three3d');
  assert.equal(chooseRenderer('Inside the tunnel, rings of light rushed past the camera.').kind, 'three3d');
  assert.equal(chooseRenderer('The planet rotates while its moon orbits it.').kind, 'three3d');
  assert.equal(chooseRenderer('She stood beneath a tree in the forest.').kind, 'vector');
  assert.equal(chooseRenderer('A farmer walked through the village field at dawn.').kind, 'vector');
  assert.equal(chooseRenderer('The turtle drifted through blue water.').kind, 'vector');
});
