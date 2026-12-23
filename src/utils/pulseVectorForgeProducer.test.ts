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

import { directPulseVectorScene, pulseVectorSceneElements, pulseVectorSceneDeclineReason } from './pulseVectorForgeProducer';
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
  assert.equal(directPulseVectorScene({ caption: 'A lion beside a house and a tree.', durationSec: 5 }), null);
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

test('supported animal family composers no longer hit obsolete producer denylist', () => {
  for (const subject of ['bird','deer','butterfly']) {
    const production=directPulseVectorGraphic({caption:`A ${subject}.`,durationSec:5});
    assert.ok(production,subject);
    assert.equal(production.subject,subject);
    assert.ok(production.graphic.paths.length>0);
  }
});
test('a fifth named subject or explicit count beyond actual stage slots declines without single-graphic substitution',()=>{
  const caption='A bird, deer, butterfly, elephant and tiger.';
  assert.match(pulseVectorSceneDeclineReason(caption)??'',/four supported subject slots/);
  assert.equal(directPulseVectorScene({caption,durationSec:5}),null);
  assert.equal(directPulseVectorGraphic({caption,durationSec:5}),null);
  assert.equal(directPulseVectorScene({caption:'Five butterflies beside a tree.',durationSec:5}),null);
  assert.equal(directPulseVectorGraphic({caption:'Five butterflies beside a tree.',durationSec:5}),null);
  assert.equal(directPulseVectorGraphic({caption:'A lion beside a deer.',durationSec:5}),null);
  const blueprints = [{ index:0,caption,durationSec:6,sceneSeed:3,headline:'Animals' }] as unknown as Parameters<typeof buildOfflinePlans>[0];
  const scenes=compileOfflineScenes(blueprints,buildOfflinePlans(blueprints,'documentary'),'documentary',false,{vectorForgeGraphics:true});
  assert.ok(scenes[0].elements.some(e=>e.label.startsWith('Review needed ·')));
  assert.ok(!scenes[0].elements.some(e=>e.label==='Topic illustration'));
});
