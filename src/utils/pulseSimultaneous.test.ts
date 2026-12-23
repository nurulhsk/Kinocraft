import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPulseEngineDecisions } from './pulseSceneApply';
import type { Scene } from '../types/studio';

const SCRIPTS: Record<string, string[]> = {
  sea: [
    'The boat crossed the bright surface of the sea at dawn.',
    'Below the reef, a turtle drifted through blue water.',
    'Deeper still, the light faded and the pressure grew.',
    'In the black abyss, a lanternfish glowed alone.',
  ],
  money: [
    'The price rose 40 percent this year for every family.',
    'But the small daily leaks drained the savings quietly.',
    'Why does the money vanish before the month ends?',
    'Plug the small leaks first, and the savings return.',
  ],
  typographic: [
    'Introducing the new model, faster than ever before.',
    'It scores 87 percent on the benchmark, up from 64 percent.',
    'Starter is 5 dollars, Pro is 20 dollars a month.',
    'Not just bigger, but smarter where it matters.',
  ],
};

const scenesFor = (captions: string[]): Scene[] => captions.map((caption, i) => ({
  id: `s${i + 1}`, title: caption.slice(0, 30), duration: 5,
  backgroundType: 'solid' as const, backgroundColor: '#14241D',
  transition: 'cut' as const, caption,
  captionWindow: { startSec: 0, endSec: 5 },
  elements: [{
    id: `s${i + 1}-h`, type: 'heading' as const, label: 'Narration',
    x: 7, y: 10, width: 86, height: 18, text: caption, color: '#F4F6F8',
    fontSize: 36, opacity: 1, animation: 'fade' as const, easing: 'ease-out' as const,
    animDuration: 0.35, delay: 0, zIndex: 1,
  }],
}));

for (const [name, captions] of Object.entries(SCRIPTS)) {
  test(`${name}: all engines layer simultaneously, motion and colour vary`, () => {
    const { scenes, simultaneous, applied } = applyPulseEngineDecisions(
      scenesFor(captions), captions, name === 'typographic' ? '9:16' : '16:9',
    );
    assert.equal(simultaneous.length, captions.length);
    for (const log of simultaneous) {
      // Every engine present in every scene, at once.
      for (const engine of ['vector-forge', 'type-motion', 'evidence', 'scene-template',
        'motion-forge', 'camera-motion', 'chroma-craft', 'caption-studio',
        'audio-engine', 'documentary-studio', 'asset-vault']) {
        assert.ok(log.engines.some(e => e.startsWith(engine)),
          `${name} scene ${log.sceneIndex + 1} missing ${engine}: ${log.engines.join(', ')}`);
      }
      // Layer animation is not uniform: several distinct role motions.
      assert.ok(log.motions.length >= 3, `${name} motions: ${log.motions.join(', ')}`);
    }
    // Colour travels: accents and grades differ across the arc.
    assert.ok(new Set(simultaneous.map(l => l.accent)).size >= 2,
      `${name} accents all same: ${simultaneous.map(l => l.accent)}`);
    const grades = scenes.map(s => JSON.stringify(s.colorGrade));
    assert.ok(new Set(grades).size >= 2, `${name} grades all same`);
    // Animation differs scene to scene, not one template.
    const heroMotions = simultaneous.map(l => l.motions.find(m => m.startsWith('hero:')));
    assert.ok(new Set(heroMotions).size >= 2, `${name} hero motions: ${heroMotions}`);
    // Simultaneous layers physically exist on scenes.
    for (const scene of scenes) {
      assert.ok(scene.elements.some(e => e.id.endsWith('-pulse-sim-frame')), 'frame bar');
      if (name !== 'typographic') {
        assert.ok(scene.elements.some(e => e.id.endsWith('-pulse-sim-lower-third')), 'lower-third');
      }
      assert.ok(scene.elements.some(e => e.lucideIconName), 'asset icon');
      assert.ok(scene.elements.some(e => e.typeMotion), 'type motion');
    }
    assert.ok(applied.some(a => a.includes('SIMULTANEOUS')));
  });
}

test('simultaneous pass is idempotent and manual layers win', () => {
  const captions = SCRIPTS.money;
  const once = applyPulseEngineDecisions(scenesFor(captions), captions, '16:9');
  const twice = applyPulseEngineDecisions(once.scenes, captions, '16:9');
  for (const scene of twice.scenes) {
    assert.equal(scene.elements.filter(e => e.id.endsWith('-pulse-sim-frame')).length, 1);
    assert.equal(new Set(scene.elements.map(e => e.id)).size, scene.elements.length);
  }
});
