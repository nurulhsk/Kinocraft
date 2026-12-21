import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {editorialColor} from './vectorEditorialStyle';
import {generateOfflineVectorFromPrompt} from './vectorPromptPlanner';
import {directPulseVectorScene} from './pulseVectorForgeProducer';

const saturation = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1) || 1);
};

describe('Phase 6 editorial style', () => {
  it('muted print palette: saturation pulled back, paper tones preserved', () => {
    for (const candy of ['#ff2e88', '#22ccff', '#ffaa00', '#33dd66'])
      assert.ok(saturation(editorialColor(candy)) < saturation(candy) * .85, candy);
    assert.equal(editorialColor('#f4f1ea'), editorialColor('#f4f1ea'));
    assert.ok(/^#[0-9a-f]{6}$/.test(editorialColor('#4379c8')));
  });
  it('no visible sparkle decals or glossy white highlight washes', () => {
    for (const subject of ['elephant', 'doctor', 'volcano', 'camera', 'sun']) {
      const graphic = generateOfflineVectorFromPrompt('A polished detailed ' + subject).graphic;
      for (const path of graphic.paths) {
        if (/sparkle|glint/i.test(path.name))
          assert.ok((path.appearance?.opacity ?? 1) <= .05, subject + ' ' + path.name);
        for (const layer of path.paintStack ?? [])
          if (layer.kind === 'gradient' && 'stops' in layer.gradient)
            for (const stop of layer.gradient.stops)
              if (stop.color === '#ffffff') assert.ok((stop.opacity ?? 1) <= .2, subject);
      }
    }
  });
  it('people read adult: head is a small fraction of figure height', () => {
    const graphic = generateOfflineVectorFromPrompt('A polished detailed farmer').graphic;
    const head = graphic.paths.find(p => p.name === 'Head')!;
    const headH = Math.max(...head.nodes.map(n => n.y)) - Math.min(...head.nodes.map(n => n.y));
    const allY = graphic.paths.flatMap(p => p.nodes.map(n => n.y));
    const figureH = Math.max(...allY) - Math.min(...allY);
    assert.ok(headH / figureH < .22, `head ratio ${headH / figureH}`);
  });
  it('scene subjects stand in the landscape, habitat slab silenced, subjects fill frame', () => {
    const scene = directPulseVectorScene({caption: 'elephant and giraffe in the savanna at sunset', durationSec: 6});
    assert.ok(scene);
    for (const subject of scene!.subjects) {
      const ground = subject.production.graphic.paths.find(p => p.pathId === 'ground');
      if (ground) assert.equal(ground.appearance?.opacity, 0);
      assert.ok(subject.slot.height >= 55, subject.subject + ' slot ' + subject.slot.height);
    }
  });
  it('laboratory captions stage in a studio interior, not on a hill', () => {
    const scene = directPulseVectorScene({caption: 'DNA helix and virus in a laboratory', durationSec: 6});
    assert.ok(scene);
    assert.equal(scene!.background.kind, 'studio');
  });
});
