import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransparentObjectExportable, transparentObjectSvg } from './transparentObjectExport';
import type { VectorGraphic } from './vectorForge';

const graphic: VectorGraphic = {
  title: 'Farmer arm left',
  paths: [{
    name: 'Farmer arm left', closed: true, fill: '#8a5a3b', stroke: 'none', width: 0,
    nodes: [{ x: 420, y: 520 }, { x: 470, y: 510 }, { x: 455, y: 640 }, { x: 415, y: 605 }],
  }],
};

test('one illustration part layer exports as tight transparent editable SVG', () => {
  const layer = { label: 'Hero / part farmer arm left', vectorGraphic: graphic };
  assert.equal(isTransparentObjectExportable(layer), true);
  const file = transparentObjectSvg(layer, 512)!;
  assert.equal(file.source, 'vectorGraphic');
  assert.equal(file.filename, 'hero-part-farmer-arm-left.svg');
  assert.match(file.svg, /^<svg /);
  assert.doesNotMatch(file.svg, /<rect[^>]*fill=/, 'no background matte on transparency');
  assert.match(file.svg, /<path /, 'editable paths, not flattened pixels');
  assert.ok(Math.max(file.width, file.height) === 512);
  // Tight crop: frame is the arm's ink, not the whole 1000x1000 drawing.
  const viewBox = /viewBox="([\d. -]+)"/.exec(file.svg)![1].split(' ').map(Number);
  assert.ok(viewBox[2] < 200 && viewBox[3] < 300, `tight frame ${viewBox}`);
});

test('legacy vectorForge layer exports transparent with viewBox proportions', () => {
  const file = transparentObjectSvg({
    label: 'Custom vector',
    vectorForge: {
      viewBox: [0, 0, 100, 50],
      paths: [{ d: 'M 10 10 H 90 V 40 H 10 Z', fill: '#72B8AE', stroke: 'none', strokeWidth: 0, opacity: 1 }],
    },
  }, 800)!;
  assert.equal(file.source, 'vectorForge');
  assert.deepEqual([file.width, file.height], [800, 400]);
  assert.doesNotMatch(file.svg, /<rect/);
});

test('non-vector layers are honestly not exportable; bad size rejected', () => {
  assert.equal(isTransparentObjectExportable({ label: 'Photo' }), false);
  assert.equal(transparentObjectSvg({ label: 'Photo' }), null);
  assert.throws(() => transparentObjectSvg({ label: 'x', vectorGraphic: graphic }, 32), /64–8192/);
});
