import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseVectorGraphic, pulseVectorForgeElements } from './pulseVectorForgeProducer';
import { compileVectorForgeDirection, vectorDirectionManifest } from './vectorDirectedDrawing';
import { buildOfflinePlans, compileOfflineScenes } from './offlineDirector';

test('PulseCut directs Vector Forge from a caption with addressable animated parts', () => {
  const production = directPulseVectorGraphic({
    caption: 'The rocket launches toward the satellite in orbit.',
    durationSec: 5,
    accentColor: '#B6DCA0',
  });
  assert.ok(production);
  assert.equal(production.subject, 'satellite'); // specific subject wins deterministically
  assert.ok(production.graphic.paths.length >= 14);
  assert.ok(production.manifest.length >= 3);
  // Every manifest layer owns real paths, back-to-front, with timing intent.
  const owned = production.manifest.flatMap(entry => entry.pathIds);
  assert.equal(new Set(owned).size, owned.length);
  assert.ok(owned.every(id => production.graphic.paths.some(path => path.pathId === id)));
  assert.deepEqual(production.manifest.map(entry => entry.zIndex), [...production.manifest.map(entry => entry.zIndex)].sort((a, b) => a - b));
  for (const entry of production.manifest) {
    assert.ok(entry.bounds.right > entry.bounds.left && entry.bounds.bottom > entry.bounds.top);
    assert.ok(entry.animation);
    assert.ok((entry.animation.delaySec ?? 0) >= 0 && (entry.animation.delaySec ?? 0) < 5);
  }
  assert.deepEqual(production.direction.timing, { startSec: 0, durationSec: 5 });
  assert.deepEqual(production.direction.palette, ['#b6dca0']);
  // The issued direction is executable through the contract, deterministically.
  assert.deepEqual(compileVectorForgeDirection(production.direction).graphic, production.graphic);
  assert.deepEqual(vectorDirectionManifest(production.direction, production.graphic), production.manifest);
  assert.deepEqual(
    directPulseVectorGraphic({ caption: 'The rocket launches toward the satellite in orbit.', durationSec: 5, accentColor: '#B6DCA0' }),
    production,
  );
});

test('producer honestly declines captions with no supported subject', () => {
  assert.equal(directPulseVectorGraphic({ caption: 'Humanity has forgotten its purpose.', durationSec: 4 }), null);
  assert.equal(directPulseVectorGraphic({ caption: '', durationSec: 4 }), null);
  assert.equal(directPulseVectorGraphic({ caption: 'A camera appears.', durationSec: 0 }), null);
});

test('Bengali caption subjects are directed too', () => {
  const production = directPulseVectorGraphic({ caption: 'রকেট মহাকাশে উড়ে যায়।', durationSec: 4 });
  assert.ok(production);
  assert.equal(production.subject, 'rocket');
  assert.ok(production.manifest.some(entry => entry.animation?.loop === 'pulse')); // exhaust flame lives
});

test('part elements are independent editable scene layers on directed timing', () => {
  const production = directPulseVectorGraphic({ caption: 'A camera records the moment.', durationSec: 6, accentColor: '#81D9F4' });
  assert.ok(production);
  const elements = pulseVectorForgeElements(production, { x: 61, y: 18, width: 34, height: 58 }, 'scene-1', 2);
  assert.equal(elements.length, production.manifest.length);
  assert.equal(new Set(elements.map(element => element.id)).size, elements.length);
  for (const [index, element] of elements.entries()) {
    assert.equal(element.type, 'image');
    assert.equal(element.diagram, true);
    assert.ok(element.vectorGraphic && element.vectorGraphic.paths.length >= 1);
    assert.match(element.imageUrl ?? '', /^data:image\/svg\+xml/);
    assert.equal(element.zIndex, 2 + index);
    assert.deepEqual(element.clipWindow, { start: 0, end: 6 });
    assert.ok(element.delay >= 0 && element.delay < 6);
    assert.ok((element.animDuration ?? 0) >= 0.2 && (element.animDuration ?? 0) <= 2.5);
  }
  // Layers are staggered, not one flat whole-element entrance.
  assert.ok(new Set(elements.map(element => element.delay)).size > 1);
});

test('offline director wiring is additive: off by default, layered when enabled', () => {
  const blueprints = [{ index: 0, caption: 'The rocket launches into space.', durationSec: 5, sceneSeed: 1, headline: 'Rocket' }] as unknown as Parameters<typeof buildOfflinePlans>[0];
  const plans = buildOfflinePlans(blueprints, 'documentary');
  const plain = compileOfflineScenes(blueprints, plans, 'documentary', false);
  assert.ok(!plain[0].elements.some(element => element.label.startsWith('Vector Forge /')));
  const directed = compileOfflineScenes(blueprints, plans, 'documentary', false, { vectorForgeGraphics: true });
  const layers = directed[0].elements.filter(element => element.label.startsWith('Vector Forge /'));
  assert.ok(layers.length >= 3);
  assert.ok(layers.every(element => element.vectorGraphic && element.imageUrl));
  assert.equal(directed[0].caption, plain[0].caption);
  assert.equal(directed[0].duration, plain[0].duration);
  // Unsupported captions keep the existing treatment even when enabled.
  const abstract = [{ index: 0, caption: 'Humanity has forgotten its purpose.', durationSec: 5, sceneSeed: 2, headline: 'Purpose' }] as unknown as Parameters<typeof buildOfflinePlans>[0];
  const abstractScenes = compileOfflineScenes(abstract, buildOfflinePlans(abstract, 'documentary'), 'documentary', false, { vectorForgeGraphics: true });
  assert.ok(!abstractScenes[0].elements.some(element => element.label.startsWith('Vector Forge /')));
});

import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';
test('PulseCut stages a full scene from one caption: background, subjects, variant, staggered layers', () => {
  const scene = directPulseVectorScene({ caption: 'A boat and a house under storm clouds by the sea', durationSec: 6, accentColor: '#B6DCA0' });
  assert.ok(scene);
  assert.equal(scene.background.kind, 'sea');
  assert.equal(scene.variant, 'monsoon');
  assert.deepEqual(scene.subjects.map(s => s.subject), ['boat', 'house', 'rain cloud']);
  assert.equal(scene.quality.ok, true, scene.quality.issues.join('; '));
  const elements = pulseVectorSceneElements(scene, { x: 5, y: 8, width: 90, height: 84 }, 'scene-x', 1);
  assert.ok(elements.length >= 10);
  assert.ok(elements.every(e => e.vectorGraphic && e.imageUrl && e.diagram));
  assert.ok(new Set(elements.map(e => e.delay)).size > 2, 'background, subjects and parts stagger');
  // Background layers sit behind subject layers.
  const bgZ = Math.max(...elements.filter(e => e.label.includes('Background')).map(e => e.zIndex));
  const subjectZ = Math.min(...elements.filter(e => !e.label.includes('Background')).map(e => e.zIndex));
  assert.ok(bgZ < subjectZ);
  assert.deepEqual(directPulseVectorScene({ caption: 'A boat and a house under storm clouds by the sea', durationSec: 6, accentColor: '#B6DCA0' }), scene);
});
test('scene producer declines single subjects without setting and unsupported subjects', () => {
  assert.equal(directPulseVectorScene({ caption: 'A camera records the moment.', durationSec: 5 }), null);
  assert.ok(directPulseVectorScene({ caption: 'An elephant beside a house and a tree.', durationSec: 5 })); // Phase 5: elephant now supported
  assert.ok(directPulseVectorScene({ caption: 'A lion beside a house and a tree.', durationSec: 5 })); // VectorForge brain: lion now supported
  assert.equal(directPulseVectorScene({ caption: 'An astronaut beside a house and a tree.', durationSec: 5 }), null);
  assert.equal(directPulseVectorScene({ caption: 'Humanity has forgotten its purpose.', durationSec: 5 }), null);
});
test('offline director stages scenes when enabled, unchanged when not', () => {
  const blueprints = [{ index: 0, caption: 'Boats and houses face the storm by the sea.', durationSec: 6, sceneSeed: 3, headline: 'Storm' }] as unknown as Parameters<typeof buildOfflinePlans>[0];
  const plans = buildOfflinePlans(blueprints, 'documentary');
  const plain = compileOfflineScenes(blueprints, plans, 'documentary', false);
  assert.ok(!plain[0].elements.some(element => element.label.startsWith('Vector Forge /')));
  const directed = compileOfflineScenes(blueprints, plans, 'documentary', false, { vectorForgeGraphics: true });
  const layers = directed[0].elements.filter(element => element.label.startsWith('Vector Forge /'));
  assert.ok(layers.length >= 8);
  assert.ok(layers.some(element => element.label.includes('Background')));
});
test('owner verdict: staged background never moves, atmosphere is a separate effect layer', () => {
  for (const caption of [
    'The boat crossed the river beside the lighthouse under rain clouds',
    'Solar panels and a wind turbine powered the village at night under stars',
  ]) {
    const scene = directPulseVectorScene({ caption, durationSec: 6, accentColor: '#e2703a' });
    assert.ok(scene, caption);
    const elements = pulseVectorSceneElements(scene, { x: 0, y: 0, width: 100, height: 100 }, 'bgx', 0);
    const backgrounds = elements.filter(e => /Vector Forge \/ Background (?!effect)/.test(e.label));
    assert.ok(backgrounds.length >= 2, caption);
    for (const bg of backgrounds) {
      assert.equal(bg.animation, 'fade', `${bg.label} entrance moves the background`);
      assert.equal(bg.loopAnimation, undefined, `${bg.label} loop moves the background`);
      assert.equal(bg.motionTracks, undefined, bg.label);
    }
    // Atmosphere still lives, but as a labelled effect layer oversized
    // past the frame so its motion never exposes an edge.
    const effects = elements.filter(e => e.label.includes('Background effect'));
    assert.ok(effects.length >= 1, `${caption}: atmosphere effect layer missing`);
    for (const fx of effects) {
      assert.ok(fx.width > 100 && fx.x < 0 && fx.height > 100 && fx.y < 0, fx.label);
    }
    // Subjects remain their own layers above, with their own entrances.
    const subjects = elements.filter(e => !e.label.includes('Background'));
    assert.ok(subjects.length >= 3, caption);
  }
});
test('owner verdict: VectorForge parts own tight boxes, not one shared slot box', () => {
  const scene = directPulseVectorScene({ caption: 'A boat and a house under storm clouds by the sea', durationSec: 6 });
  assert.ok(scene);
  const elements = pulseVectorSceneElements(scene, { x: 0, y: 0, width: 100, height: 100 }, 'tight', 0);
  const parts = elements.filter(e => e.label.startsWith('Vector Forge / ') && !e.label.includes('Background'));
  assert.ok(parts.length >= 8);
  // No two parts of the same subject share the identical box any more:
  // the flag is a small flag-sized layer, not a 56x56 slot rectangle.
  const boxes = new Set(parts.map(e => `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.width.toFixed(2)},${e.height.toFixed(2)}`));
  assert.ok(boxes.size >= parts.length - 1, 'part boxes still shared');
  const flag = parts.find(e => e.label.endsWith('/ Flag'));
  assert.ok(flag && flag.width < 12 && flag.height < 12, `flag box ${flag?.width}x${flag?.height}`);
  for (const part of parts) {
    assert.ok(part.width < 60 && part.height < 60, `${part.label} still slot-sized`);
    assert.ok(part.x >= -1 && part.y >= -1 && part.x + part.width <= 101 && part.y + part.height <= 101, part.label);
  }
  // Background stays full-frame, effect keeps overscan.
  for (const bg of elements.filter(e => /Vector Forge \/ Background (?!effect)/.test(e.label))) {
    assert.deepEqual([bg.x, bg.y, bg.width, bg.height], [0, 0, 100, 100], bg.label);
  }
  // Composed geometry is unchanged: every remapped node lands exactly
  // where the shared-box rendering put it.
  const slots = [{ x: 0, y: 0, width: 100, height: 100 },
    ...scene.subjects.map(s => ({ x: s.slot.x, y: s.slot.y, width: s.slot.width, height: s.slot.height }))];
  const prods = [scene.background.production, ...scene.subjects.map(s => s.production)];
  prods.forEach((prod, pi) => {
    if (pi === 0) return;
    const slot = slots[pi];
    for (const entry of prod.manifest) {
      const el = elements.find(e => e.id === `tight-s${pi - 1}-vf-${entry.id}`);
      if (!el) continue; // manifest part with no owned paths makes no layer
      assert.ok(el.vectorGraphic, entry.name);
      for (const path of el.vectorGraphic.paths) {
        const orig = prod.graphic.paths.find(p => p.pathId === path.pathId);
        assert.ok(orig);
        path.nodes.forEach((node, i) => {
          assert.ok(Math.abs(el.x + node.x / 1000 * el.width - (slot.x + orig.nodes[i].x / 1000 * slot.width)) < 1e-6, entry.name);
          assert.ok(Math.abs(el.y + node.y / 1000 * el.height - (slot.y + orig.nodes[i].y / 1000 * slot.height)) < 1e-6, entry.name);
        });
        assert.ok(path.width <= 80, `${entry.name} stroke past validated cap`);
      }
    }
  });
});
