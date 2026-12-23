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
const ALL_ENGINES = ['vector-forge', 'type-motion', 'evidence', 'scene-template',
  'motion-forge', 'camera-motion', 'chroma-craft', 'caption-studio',
  'audio-engine', 'documentary-studio', 'asset-vault'];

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
  test(`${name}: engines selected only when needed, clean composition`, () => {
    const { scenes, engineSelection, applied } = applyPulseEngineDecisions(
      scenesFor(captions), captions, name === 'typographic' ? '9:16' : '16:9',
    );
    assert.equal(engineSelection.length, captions.length);
    for (const log of engineSelection) {
      // Every engine evaluated: selected or not-needed, with reason.
      const decided = [...log.selected, ...log.notNeeded].map(d => d.engine).sort();
      assert.deepEqual(decided, [...ALL_ENGINES].sort(),
        `${name} scene ${log.sceneIndex + 1} decisions: ${decided}`);
      for (const d of [...log.selected, ...log.notNeeded]) assert.ok(d.reason.length > 3);
      // NOT all engines forced on: some give nothing in every scene.
      assert.ok(log.notNeeded.length >= 2,
        `${name} scene ${log.sceneIndex + 1} forced everything: ${log.engines.join(', ')}`);
      assert.ok(log.motions.length >= 1, `${name} motions: ${log.motions.join(', ')}`);
      assert.ok(log.notNeeded.some(n=>n.engine==='vector-forge'), 'VectorForge OFF');
    }
    // No forced overlays from the old simultaneous pass, ever.
    for (const scene of scenes) {
      assert.ok(!scene.elements.some(e => e.id.includes('-pulse-sim-')),
        `${name} forced overlay survived`);
      // Hierarchy budget: at most one overlay added by selection pass.
      assert.ok(scene.elements.filter(e =>
        e.id.endsWith('-pulse-evidence') || e.id.endsWith('-pulse-lower-third')).length <= 1);
    }
    // At most one documentary strap in the whole video.
    assert.ok(scenes.flatMap(s => s.elements)
      .filter(e => e.id.endsWith('-pulse-lower-third')).length <= 1);
    // Variety kept: colour and hero motion differ across scenes.
    assert.ok(new Set(engineSelection.map(l => l.accent)).size >= 2,
      `${name} accents all same`);
    const heroMotions = engineSelection.map(l => l.motions.find(m => m.startsWith('hero:')));
    assert.ok(new Set(engineSelection.flatMap(l=>l.motions)).size >= 2, `${name} motions variety`);
    assert.ok(applied.some(a => a.includes('NEED-BASED') && a.includes('not-needed')));
  });
}

test('evidence only with a literal figure; documentary only with a cue', () => {
  const captions = [
    'The turtle drifted through quiet blue water.',          // no figure, no cue
    'Sales grew 40 percent in a single year.',               // figure -> evidence
    'In 1857, the village rose against the tax collectors.', // date cue -> strap
    'In 1947, the flag rose over the town.',                 // date cue, but strap already used
  ];
  const { scenes, engineSelection } = applyPulseEngineDecisions(scenesFor(captions), captions, '16:9');
  const sel = (i: number, e: string) => engineSelection[i].selected.some(d => d.engine === e);
  assert.equal(sel(0, 'evidence'), false);
  assert.equal(sel(0, 'documentary-studio'), false);
  assert.ok(!scenes[0].elements.some(e => e.id.endsWith('-pulse-evidence')));
  assert.equal(sel(1, 'evidence'), true);
  assert.equal(sel(2, 'documentary-studio'), true);
  assert.equal(sel(3, 'documentary-studio'), false, 'second strap must be refused');
});

test('old forced overlays are cleaned on rebuild; pass is idempotent', () => {
  const captions = SCRIPTS.money;
  const messy = scenesFor(captions);
  messy[0].elements.push(
    { id: 's1-pulse-sim-headline', type: 'heading', label: 'Type Motion / kinetic keyword',
      x: 4, y: 5, width: 46, height: 12, text: 'price', color: '#fff', fontSize: 54,
      opacity: 1, animation: 'fade', easing: 'ease-out', animDuration: 0.5, delay: 0, zIndex: 99 },
    { id: 's1-pulse-sim-frame', type: 'shape', label: 'Scene Template / accent frame',
      x: 0, y: 12, width: 1.4, height: 40, color: '#fff', fontSize: 30,
      opacity: 1, animation: 'fade', easing: 'ease-out', animDuration: 0.5, delay: 0, zIndex: 100 },
  );
  const once = applyPulseEngineDecisions(messy, captions, '16:9');
  assert.ok(!once.scenes[0].elements.some(e => e.id.includes('-pulse-sim-')));
  const twice = applyPulseEngineDecisions(once.scenes, captions, '16:9');
  for (const scene of twice.scenes) {
    assert.equal(new Set(scene.elements.map(e => e.id)).size, scene.elements.length);
    assert.ok(scene.elements.filter(e => e.id.endsWith('-pulse-evidence')).length <= 1);
  }
});

test('Qwen per-engine decisions apply; invented figure/emphasis rejected', () => {
  const captions = [
    'The price rose 40 percent this year for every family.',
    'Below the reef, a turtle drifted through blue water.',
  ];
  const direction = captions.map((_, i) => ({
    index: i, meaning: 'm', emotion: i ? 'wonder' : 'warning',
    intention: 'statement', subject: i ? 'turtle' : 'rising price chart',
    action: i ? 'drifts' : 'rises', secondary: i ? 'the reef' : 'family budgets',
    relation: i ? 'below' : 'against',
    setting: i ? 'underwater reef' : 'clean colour field',
    style: 'flat vector', camera: 'locked' as const,
    engines: {
      vector: { draw: i ? 'sea turtle swimming' : 'rising price chart', avoid: 'random shapes', background: 'clean' as const },
      motion: { how: i ? 'drift' : 'rise', speed: 'slow' as const },
      camera: { move: 'locked' as const, reason: 'clean hero' },
      chroma: { palette: ['#062a4a', '#f59e0b'], warmth: i ? -20 : 16, saturation: 90 },
      caption: { emphasis: i ? 'turtle' : 'inventedword' },
      type: null,
      evidence: { kind: 'figure', figure: i ? '9999' : '40 percent' },
      template: { layout: 'illustration' },
      documentary: null, asset: null,
      audio: { cue: 'sync-word', word: i ? 'turtle' : 'price' },
    },
  }));
  const { scenes, engineSelection, applied } = applyPulseEngineDecisions(
    scenesFor(captions), captions, '16:9', direction,
  );
  const reasons = engineSelection.flatMap(l => l.selected.map(s => `${s.engine}: ${s.reason}`)).join('\n');
  assert.ok(!reasons.includes('vector-forge:'), 'VectorForge OFF: never selected');
  assert.ok(engineSelection.every(l=>l.notNeeded.some(n=>n.engine==='vector-forge')));
  assert.match(reasons, /motion-forge: Qwen motion/);
  assert.match(reasons, /chroma-craft: Qwen palette/);
  assert.match(reasons, /caption-studio: Qwen emphasis on "turtle"/);
  assert.ok(!reasons.includes('inventedword'), 'invented emphasis must not apply');
  assert.ok(!/(?<![\d.])9999(?![\d.])/.test(JSON.stringify(scenes)), 'invented figure must not appear');
  assert.ok(applied.some(a => a.includes('Qwen')), 'applied log names Qwen decisions');
});
