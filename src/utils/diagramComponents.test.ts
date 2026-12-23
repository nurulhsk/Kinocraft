import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDiagram, scaleLadderSteps, nodeLinkPoints, zoomMapFrames, labelPillFit, wrapBalanced } from './diagramComponents';

test('diagram selection follows sentence meaning', () => {
  assert.equal(selectDiagram('Rendering grew from 40 percent to 85 percent efficiency.')?.kind, 'scale-ladder');
  assert.equal(selectDiagram('Compare basic at 10 dollars and pro at 25 dollars.')?.kind, 'scale-ladder');
  assert.equal(selectDiagram('Rotate the product model to see every side in depth.')?.kind, 'zoom-map');
  assert.equal(selectDiagram('The timeline stays smooth at sixty frames per second.')?.kind, 'node-link');
  assert.equal(selectDiagram('Upgrade today and finish the film tonight.')?.kind, 'scale-ladder');
  assert.equal(selectDiagram('The farmer walks to the green paddy field at sunrise.'), null);
  assert.equal(selectDiagram('A satellite passes the moon in silence.'), null);
});

test('scale ladder keeps both values proportional on one baseline', () => {
  const steps = scaleLadderSteps([40, 85], { x: 10, y: 20, w: 80, h: 40 });
  assert.equal(steps.length, 2);
  assert.ok(Math.abs(steps[0].h / steps[1].h - 40 / 85) < 1e-9);
  assert.equal(steps[0].y + steps[0].h, steps[1].y + steps[1].h);
  assert.ok(steps.every(s => s.w <= 15));
});

test('node-link and zoom-map geometry stays in its box', () => {
  const box = { x: 60, y: 20, w: 35, h: 45 };
  for (const pt of nodeLinkPoints(5, box)) {
    assert.ok(pt.x >= box.x && pt.x <= box.x + box.w);
    assert.ok(pt.y >= box.y && pt.y <= box.y + box.h);
  }
  const frames = zoomMapFrames(box, 3);
  assert.equal(frames.length, 3);
  assert.ok(frames[2].w < frames[0].w && frames[2].x > frames[0].x);
});

test('label pill and balanced wrap fit measured text', () => {
  const measure = (t: string, fs = 34) => t.length * fs * 0.035;
  const fit = labelPillFit('EVERY SIDE', measure, 32);
  assert.ok(fit.pillWidth >= fit.textWidth + 8 && fit.pillWidth <= 32);
  const lines = wrapBalanced('ROTATE THE PRODUCT MODEL TO SEE EVERY', t => measure(t, 82), 56);
  assert.ok(lines.length >= 2);
  assert.ok(lines.every(l => measure(l, 82) <= 56), lines.join('|'));
});

import { selectDiagramRotated, priorDiagramKinds } from './diagramComponents';

test('diagram structure rotates instead of stamping same motif', () => {
  const caps = [
    'The bank account grows while debt slowly falls.',
    'Market prices rise but savings protect the home.',
    'Investment income grows and profit rises again.',
    'Savings grow every month for the family.',
  ];
  const kinds = caps.map((c, i) => selectDiagramRotated(c, priorDiagramKinds(caps, i))?.kind);
  assert.deepEqual(kinds, ['scale-ladder', 'trend-line', 'comparison-pair', 'scale-ladder']);
  const nodes = ['The timeline workflow connects every editor step.', 'The system pipeline links render nodes in sequence.'];
  assert.equal(selectDiagramRotated(nodes[1], priorDiagramKinds(nodes, 1))?.kind, 'timeline-track');
});
