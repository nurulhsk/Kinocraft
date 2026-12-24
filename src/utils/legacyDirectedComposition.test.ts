import test from 'node:test';
import assert from 'node:assert/strict';
import { compileComposition, type DirectedComposition } from './legacyDirectedComposition';
import type { Scene } from '../types/studio';

const scene = {
  id: 's1', title: 't', duration: 4, backgroundType: 'solid',
  backgroundColor: '#000000', transition: 'cut',
  caption: 'The boat crossed the river', elements: [],
} as unknown as Scene;

const boat = {
  label: 'Boat', kind: 'vector' as const, x: 30, y: 25, width: 40, height: 40,
  color: '#335577',
  paths: [{ d: 'M10 70 L90 70 L75 90 L25 90 Z', fill: '#335577', stroke: 'none', strokeWidth: 0, opacity: 1 }],
};
const headline = {
  label: 'Headline', kind: 'text' as const, x: 10, y: 75, width: 80, height: 12,
  color: '#222222', text: 'The boat', fontSize: 32,
};

test('owner verdict: composition camera becomes object-layer motion, background still', () => {
  const comp: DirectedComposition = {
    background: '#dcefe8',
    camera: { fromX: 50, fromY: 50, fromZoom: 1, toX: 58, toY: 46, toZoom: 1.3 },
    layers: [boat, headline],
  };
  const out = compileComposition(scene, comp, []);
  assert.equal(out.cameraMotion, undefined, 'no whole-frame camera: background never moves');
  const [object, text] = out.elements;
  const scale = object.motionTracks?.scale;
  assert.ok(scale?.length === 2 && scale[1].value > 1 && scale[1].value <= 1.06,
    'object itself leans in, capped gentle — movement moved, not deleted');
  assert.ok((object.motionTracks?.x?.[1].value ?? object.x) < object.x,
    'planned pan right becomes a small object drift left');
  assert.deepEqual(text.motionTracks, {}, 'text layer carries no camera motion');
  assert.equal(object.x, boat.x); assert.equal(object.width, boat.width);
});

test('owner verdict: directed backdrop and ground band never move, object keeps full lean', () => {
  const backdrop = {
    label: 'River backdrop', kind: 'vector' as const, x: 0, y: 0, width: 100, height: 100,
    color: '#dcefe8',
    paths: [{ d: 'M0 60 L100 60 L100 100 L0 100 Z', fill: '#7fb3a3', stroke: 'none', strokeWidth: 0, opacity: 1 }],
    motion: [
      { property: 'x', at: 0, value: 0 }, { property: 'x', at: 1, value: -4 },
      { property: 'scale', at: 0, value: 1 }, { property: 'scale', at: 1, value: 1.1 },
      { property: 'opacity', at: 0, value: 0.9 }, { property: 'opacity', at: 1, value: 1 },
    ],
  };
  const ground = {
    label: 'Market ground', kind: 'vector' as const, x: 0, y: 68, width: 100, height: 32,
    color: '#c9a86a',
    paths: [{ d: 'M0 0 L100 0 L100 100 L0 100 Z', fill: '#c9a86a', stroke: 'none', strokeWidth: 0, opacity: 1 }],
  };
  const comp: DirectedComposition = {
    background: '#dcefe8',
    camera: { fromX: 50, fromY: 50, fromZoom: 1, toX: 58, toY: 46, toZoom: 1.3 },
    layers: [backdrop, ground, boat, headline],
  };
  const [bg, band, object, text] = compileComposition(scene, comp, []).elements;
  assert.equal(bg.motionTracks?.x, undefined, 'full-frame backdrop does not drift');
  assert.equal(bg.motionTracks?.y, undefined);
  assert.equal(bg.motionTracks?.scale, undefined, 'authored backdrop scale stripped: background never moves');
  assert.equal(bg.motionTracks?.opacity?.[1].value, 1, 'light may remain on the setting');
  assert.deepEqual(band.motionTracks, {}, 'frame-spanning ground band stays put, no exposed edge');
  assert.ok((object.motionTracks?.scale?.[1].value ?? 0) > 1.05,
    'boat keeps the full first-object lean; the setting does not eat its share');
  assert.deepEqual(text.motionTracks, {});
});

test('pull-back plan leans the object out; still plan adds nothing', () => {
  const pull: DirectedComposition = {
    background: '#dcefe8',
    camera: { fromX: 50, fromY: 50, fromZoom: 1.25, toX: 50, toY: 50, toZoom: 1 },
    layers: [boat, headline],
  };
  const scale = compileComposition(scene, pull, []).elements[0].motionTracks?.scale;
  assert.ok(scale && scale[1].value < 1 && scale[1].value >= 0.94, 'object pulls out gently');

  const still: DirectedComposition = {
    background: '#dcefe8',
    camera: { fromX: 50, fromY: 50, fromZoom: 1, toX: 50, toY: 50, toZoom: 1 },
    layers: [boat, headline],
  };
  const out = compileComposition(scene, still, []);
  assert.equal(out.cameraMotion, undefined);
  assert.deepEqual(out.elements[0].motionTracks, {}, 'no invented motion for a still plan');
});

test('authored object tracks are never fought; her manual camera survives', () => {
  const authored: DirectedComposition = {
    background: '#dcefe8',
    camera: { fromX: 50, fromY: 50, fromZoom: 1, toX: 60, toY: 50, toZoom: 1.4 },
    layers: [{ ...boat, motion: [{ property: 'scale', at: 0, value: 1 }, { property: 'scale', at: 1, value: 1.2 }] }, headline],
  };
  const out = compileComposition(scene, authored, []);
  assert.equal(out.elements[0].motionTracks?.scale?.[1].value, 1.2, 'authored scale kept');
  assert.equal(out.elements[0].motionTracks?.x, undefined, 'no drift stacked on authored motion');

  const manual = { ...scene, cameraMotion: { enabled: true, manual: true, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1.2 }, easing: 'smooth' as const, start: 0, end: 100 } };
  const kept = compileComposition(manual, { background: '#dcefe8', layers: [boat, headline] }, []);
  assert.equal(kept.cameraMotion?.manual, true, 'her own camera choice stays');
});
