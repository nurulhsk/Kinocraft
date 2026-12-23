import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primaryVisualType } from './sentenceStyle';

const BUSINESS = [
  'The small company saves money every month.',
  'Salary arrives and the family budget finally balances.',
  'The bank account grows while debt slowly falls.',
  'Market prices rise but savings protect the home.',
  'Investment income helps the business hire workers.',
  'A careful budget turns profit into security.',
];
const NATURE = [
  'Monsoon rain fills the village pond again.',
  'The farmer walks to the green paddy field at sunrise.',
  'Children sail paper boats beside the bamboo hut.',
  'Birds return to the trees after the storm.',
];
const HISTORY = [
  'Centuries ago a king built a monument by the river.',
  'Soldiers crossed the ancient bridge at dawn.',
  'Ruins of the palace still stand after the war.',
];

test('business/data sentences are diagram or typographic, never illustration stamp', () => {
  const types = BUSINESS.map(c => primaryVisualType(BUSINESS, c).type);
  assert.ok(types.every(t => t === 'diagram' || t === 'typographic'));
  assert.ok(types.includes('diagram'));
  assert.ok(types.includes('typographic'));
});

test('concrete story sentences stay illustration', () => {
  for (const c of NATURE) {
    assert.ok(['poster-landscape', 'editorial-spot', 'papercut']
      .includes(primaryVisualType(NATURE, c).type), c);
  }
  for (const c of HISTORY) {
    assert.ok(['poster-landscape', 'editorial-spot', 'papercut']
      .includes(primaryVisualType(HISTORY, c).type), c);
  }
});

test('literal figure comparison is diagram', () => {
  const caps = ['Efficiency rose from 40% to 85% this year.'];
  assert.equal(primaryVisualType(caps, caps[0]).type, 'diagram');
});

test('repeated generic family breaks to type/diagram', () => {
  const c = 'Heritage crafts survived through generations of families.';
  const caps = [...HISTORY, c];
  assert.equal(primaryVisualType(caps, c, { repeatedFamily: 2 }).type, 'typographic');
});
