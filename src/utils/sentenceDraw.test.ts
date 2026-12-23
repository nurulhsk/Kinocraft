import assert from 'node:assert/strict';
import test from 'node:test';
import { D } from './sentenceDraw';

test('pen anchors: corner has no handles, smooth has handles, explicit wins', () => {
  const d = new D(true);
  const p = d.pen('shape', [
    { p: [0.2, 0.8], corner: true },
    { p: [0.5, 0.2] },
    { p: [0.8, 0.8], hin: [0.7, 0.5], hout: [0.9, 0.9] },
  ], '#336699');
  assert.equal(p.nodes[0].in, undefined);
  assert.ok(p.nodes[1].in && p.nodes[1].out);
  assert.ok(p.nodes[2].in && p.nodes[2].out);
  assert.equal(p.closed, true);
});

test('taper stroke outline narrows toward the tip', () => {
  const d = new D(true);
  const p = d.taper('limb', [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]], [0.05, 0.035, 0.015], '#a06a42');
  const xs = p.nodes.map((n) => n.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 20);
  assert.equal(p.fill, '#a06a42');
});

test('loop13: D.person is the unified drawingPeople figure', () => {
  const paths = new D(true).person('Hero', 0.5, 0.95, 0.5, '#c68863', '#31435c', '#22304a');
  assert.ok(paths.length > 8);
  assert.ok(paths.some((p) => /head/i.test(p.name)));
});
test('loop13: taper is a closed smooth width-tool outline', () => {
  const t = new D(true).taper('stem', [[0.5, 0.9], [0.52, 0.6], [0.5, 0.3]], [0.04, 0.025, 0.006], '#3f7d55');
  assert.equal(t.closed, true);
  assert.ok(t.nodes.some((n) => n.in && n.out));
});
