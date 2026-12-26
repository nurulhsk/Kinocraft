import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';

/**
 * Held-out prompt set for Phase 3, written BEFORE the scene engine was built.
 * These prompts were not used while building; the engine must handle them
 * end-to-end (prompt -> composed scene) with zero manual intervention.
 * No hand-tuning to these prompts: only general rules may change, and then
 * the whole set is re-run. Honest failure (null) is the correct outcome for
 * prompts naming subjects the engine cannot draw yet.
 */
const heldOut: {
  prompt: string;
  subjects: string[] | null; // null = must honestly decline
  variant?: string;
  background?: string;
}[] = [
  { prompt: 'Two trees and a house beside a river at sunset', subjects: ['tree', 'tree', 'house', 'river'], variant: 'sunset' },
  { prompt: 'A train crossing a bridge over a river in the rain', subjects: ['train', 'bridge', 'river', 'rain cloud'], variant: 'monsoon' },
  { prompt: 'রাতে শহরে কারখানা আর গাড়ি', subjects: ['city skyline', 'factory', 'car'], variant: 'night', background: 'city' },
  { prompt: 'সূর্য আর পাহাড়ের পাশে নৌকা', subjects: ['sun', 'mountain', 'boat'] },
  { prompt: 'A rocket and a satellite above the earth', subjects: ['rocket', 'satellite', 'globe'], background: 'space' },
  { prompt: 'Children reading a book under a tree', subjects: ['child', 'book', 'tree'] }, // Phase 5: child family
  { prompt: 'বাজারে টাকা আর চার্ট', subjects: ['bazaar', 'coin', 'bar chart'] }, // Phase 5: bazaar subject
  { prompt: 'A doctor with a heart and a shield in a hospital', subjects: ['doctor', 'heart', 'shield', 'hospital'] },
  { prompt: 'Three boats on the ocean at sunrise', subjects: ['boat', 'boat', 'boat', 'ocean wave'], variant: 'sunset', background: 'sea' },
  { prompt: 'A farmer in a green field with rain clouds', subjects: ['farmer', 'farm', 'rain cloud'], variant: 'monsoon', background: 'field' },
  { prompt: 'মোবাইল আর ল্যাপটপ দিয়ে প্রযুক্তি', subjects: ['smartphone', 'laptop'] },
  { prompt: 'An elephant and a giraffe in a forest', subjects: ['elephant', 'giraffe', 'tree'] }, // Phase 5 capability expansion
  { prompt: 'A house with a red roof next to two trees and a car', subjects: ['house', 'tree', 'tree', 'car'] },
  { prompt: 'ঝড়ে সমুদ্রে নৌকা আর ঢেউ', subjects: ['rain cloud', 'ocean wave', 'boat'], variant: 'monsoon', background: 'sea' },
];

for (const entry of heldOut) {
  test('held-out prompt: ' + entry.prompt, () => {
    const scene = directPulseVectorScene({ caption: entry.prompt, durationSec: 6, accentColor: '#B6DCA0' });
    if (entry.subjects === null) {
      assert.equal(scene, null, 'unsupported subjects must decline honestly, never substitute');
      return;
    }
    assert.ok(scene, 'scene must compose end-to-end from the single prompt');
    assert.deepEqual(scene.subjects.map(s => s.subject), entry.subjects);
    if (entry.variant) assert.equal(scene.variant, entry.variant);
    if (entry.background) assert.equal(scene.background.kind, entry.background);
    // Quality self-check inside the engine must pass its own scene.
    assert.equal(scene.quality.ok, true, scene.quality.issues.join('; '));
    // Every layer is addressable and animatable on staggered timing.
    const elements = pulseVectorSceneElements(scene, { x: 5, y: 8, width: 90, height: 84 }, 'heldout', 1);
    assert.ok(elements.length >= scene.subjects.length + 2);
    assert.ok(elements.every(e => e.vectorGraphic && e.imageUrl && e.diagram));
    if (scene.environment && scene.subjects.every(s => ['tree','house','river'].includes(s.subject))) {
      assert.ok(elements.every(e => e.delay === 0 && e.animation === 'none' && !e.motionTracks), 'Source-described static landscape must not acquire arbitrary entrances');
      assert.equal(new Set(elements.map(e => e.id)).size, elements.length);
    } else assert.ok(new Set(elements.map(e => e.delay)).size > 1, 'entrances are staggered');
    assert.ok(elements.every(e => e.delay >= 0 && e.delay < 6));
    // Deterministic: same prompt, same scene, no human in the loop.
    assert.deepEqual(directPulseVectorScene({ caption: entry.prompt, durationSec: 6, accentColor: '#B6DCA0' }), scene);
  });
}
