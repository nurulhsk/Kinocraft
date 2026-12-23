import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCueMotionLayers, chooseTransition, sceneCues, verifyCueMotion, scoreCueMotion, TRANSITION_PRESETS } from './cueMotionLayers';
import type { Scene } from '../types/studio';

const scene = (caption: string, i: number): Scene => ({
  id: `s${i}`, title: caption, duration: 8, backgroundType: 'solid', backgroundColor: '#0b3d5c',
  transition: 'cut', caption,
  elements: Array.from({ length: 7 }, (_, j) => ({
    id: `s${i}e${j}`, type: j ? 'shape' : 'text', label: j ? `Layer ${j}` : 'Type Motion / headline',
    x: 5 + j * 8, y: 10 + j * 8, width: j === 3 ? 34 : 16, height: 12, color: '#fff',
    fontSize: 40, opacity: 1, animation: 'fade', delay: 0, zIndex: j, text: j ? undefined : caption,
  })) as Scene['elements'],
});
const SEA = ['Everest peak underwater', 'At 30 meters red light gone', 'At 1000 meters sunlight gone forever',
  'At 3,800 meters Titanic', 'At 8,300 meters snailfish', 'Almost 11,000 meters Challenger Deep', 'Better maps of Mars'];

test('cue motion: transitions varied, layers staggered, route, VF-free, gate passes', () => {
  const input = SEA.map(scene);
  const { scenes, issues } = applyCueMotionLayers(input);
  assert.deepEqual(issues, []);
  assert.deepEqual(verifyCueMotion(scenes), []);
  const kinds = scenes.slice(1).map(s => s.transition);
  assert.ok(new Set(kinds).size >= 3, kinds.join(','));
  assert.equal(scenes[1].transition, 'slide-up'); // descent
  assert.equal(scenes[6].transition, 'dip-black'); // chapter to Mars
  for (const s of scenes) {
    assert.ok(s.elements.filter(e => !e.hidden).length >= 14, 'more layers');
    assert.ok(s.elements.some(e => e.label.startsWith('Story route / step')));
    assert.ok(s.elements.some(e => e.label.includes('foreground depth mote')));
    assert.ok(s.elements.some(e => e.label.startsWith('Story route / number')), 'numbered route');
    assert.ok(s.elements.some(e => e.label.startsWith('Word anchor / keyword chip')), 'word chip');
    assert.ok(s.elements.some(e => e.label.includes('headline rule')), 'headline rule');
    assert.ok(s.elements.some(e => e.label.startsWith('Evidence / diagram')), 'diagram kind');
    assert.ok(!s.elements.some(e => e.vectorForge));
    const delays = s.elements.filter(e => !e.label.startsWith('Story route')).map(e => e.delay);
    assert.ok(Math.max(...delays) > Math.min(...delays), 'staggered entrances');
  }
  // Deterministic frame cues.
  const cues = sceneCues(scenes[0]);
  assert.deepEqual(cues.map(c => c.name), ['enter', 'headline', 'subject', 'detail', 'hold', 'exit']);
  assert.ok(cues.every(c => c.frame === Math.round(c.atSec * 60)));
  // Input untouched.
  assert.equal(input[1].transition, 'cut');
  assert.ok(TRANSITION_PRESETS.every(p => p.duration >= 0.3 && p.duration <= 0.8));
  assert.equal(chooseTransition(scene('before', 0), scene('after compared', 1), 1).transition, 'wipe');
  assert.ok(scoreCueMotion(scenes) > scoreCueMotion(input), 'round2 beats baseline score');
});
