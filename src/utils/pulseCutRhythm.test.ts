import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPulseCutRhythm, shotChunks, shotEmotion } from './pulseCutRhythm';
import type { Scene } from '../types/studio';

const scene = (caption: string, duration: number): Scene => ({
  id: 's', title: 't', duration, backgroundType: 'solid', backgroundColor: '#000',
  transition: 'cut', caption,
  elements: ['far background', 'mid environment', 'subject', 'props', 'foreground'].map((r, i) => ({
    id: `e${i}`, type: 'image', label: `Content world / ocean / ${r}`, x: 0, y: 0,
    width: 100, height: 100, color: '#fff', fontSize: 12, zIndex: i,
  })) as Scene['elements'],
});

test('73s sea narration gets frequent cuts, none longer than ~5s', () => {
  const caps: [string, number][] = [
    ['If you dropped Mount Everest into the deepest ocean trench, its peak would still be 2 km underwater.', 15.1],
    ['At 30 meters, red light is already gone.', 6.7],
    ['At 1000 meters, sunlight is gone forever. Everything down here has to make its own light.', 13.4],
    ['At 3,800 meters, the Titanic is still resting in the dark.', 9.2],
    ['At 8,300 meters, the deepest fish ever filmed, a pale little snailfish, drifts past you.', 12.6],
    ['Almost 11,000 meters, the Challenger Deep.', 5.0],
    ['We have better maps of Mars than of the bottom of our own ocean.', 11.8],
  ];
  const { scenes, cuts, issues } = applyPulseCutRhythm(caps.map(([c, d]) => scene(c, d)));
  assert.deepEqual(issues, []);
  assert.equal(scenes.length, 36); assert.equal(cuts, 35);
  assert.ok(Math.max(...scenes.map(s => s.duration)) <= 3.4);
  assert.ok(Math.abs(scenes.reduce((n, s) => n + s.duration, 0) - 73.8) < 0.05);
  // Continuous motion whole shot, not entry only.
  for (const s of scenes) assert.ok(s.elements.filter(e => e.motionTracks?.scale && e.motionTracks?.x).length >= 3);
  // Mostly hard cuts.
  assert.ok(scenes.slice(1).filter(s => s.transition === 'cut').length >= cuts - 3);
});

test('emotion read from words; chunks align to caption timing', () => {
  assert.equal(shotEmotion('sunlight is gone forever'), 'dread');
  assert.equal(shotEmotion('better maps of Mars'), 'wonder');
  const chunks = shotChunks('one two three, four five six seven eight nine ten eleven twelve', 12);
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].startSec, 0);
  assert.equal(chunks[chunks.length - 1].endSec, 12);
});
