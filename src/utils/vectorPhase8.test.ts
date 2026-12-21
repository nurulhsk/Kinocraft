import assert from 'node:assert/strict';
import test from 'node:test';
import { directPulseScript } from './pulseSceneDirector';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';
import {
  diagramLayers, mutedBackgroundGraphic, saturatedHeroGraphic, saturationOf,
  screenProp, speechBubble, speechBubbleElements, titleMoment, titleMomentElements,
  wrapExplainerText,
} from './vectorDesignPrinciples';
import { composeVectorScenePlan, planVectorBackground } from './vectorPromptPlanner';
import { compileVectorForgeDirection } from './vectorDirectedDrawing';

test('phase8: staging variants place subjects by principle', () => {
  const subjects = [{ subject: 'farmer', prompt: 'farmer' }, { subject: 'house', prompt: 'house' }];
  const balanced = composeVectorScenePlan({ subjects, background: 'field', variant: 'day' });
  assert.equal(balanced.staging, 'balanced');
  const scale = composeVectorScenePlan({ subjects, background: 'field', variant: 'day', staging: 'scale-contrast' });
  assert.ok(scale.subjects[0].slot.x < 0, 'hero cropped by frame edge');
  assert.ok(scale.subjects[0].slot.width > scale.subjects[1].slot.width * 2, 'scale contrast');
  const text = composeVectorScenePlan({ subjects, background: 'field', variant: 'day', staging: 'text-space' });
  assert.ok(text.subjects.every(s => s.slot.y >= 50), 'top reserved for text');
  const thirds = composeVectorScenePlan({ subjects, background: 'field', variant: 'day', staging: 'thirds' });
  assert.ok(thirds.subjects[0].slot.x < 10 && thirds.subjects[1].slot.x > 55);
});

test('phase8: saturation contrast mutes background, saturates hero', () => {
  const bg = compileVectorForgeDirection(planVectorBackground('sky', 'day')).graphic;
  const avg = (g: typeof bg) => {
    const fills = g.paths.map(p => p.fill).filter(f => /^#/.test(f));
    return fills.reduce((n, f) => n + saturationOf(f), 0) / fills.length;
  };
  assert.ok(avg(mutedBackgroundGraphic(bg)) < avg(bg));
  assert.ok(avg(saturatedHeroGraphic(bg)) > avg(bg));
});

test('phase8: speech bubble sized by caption, trilingual wrap', () => {
  const short = speechBubble('কৃষক বললেন, ফসল বাঁচবে।');
  const long = speechBubble('किसान ने कहा कि इस साल बारिश समय पर आई तो धान की फसल अच्छी होगी और गाँव में खुशहाली आएगी।');
  assert.ok(long.lines.length >= short.lines.length);
  assert.ok(short.graphic.paths.length >= 3);
  assert.ok(wrapExplainerText('এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ', 8).length > 1);
  const elements = speechBubbleElements('Farmer says the crop will survive', { x: 0, y: 0, width: 100, height: 100 }, 't', 0);
  assert.equal(elements.length, 2);
  assert.equal(elements[0].animation, 'pop');
  assert.ok(elements[1].text?.includes('Farmer'));
});

test('phase8: title, screen and diagram layers', () => {
  const title = titleMoment('बाढ़ क्यों आती है?');
  assert.ok(title.lines.length >= 1 && title.graphic.paths.length >= 4);
  assert.equal(titleMomentElements('Why floods?', { x: 0, y: 0, width: 100, height: 100 }, 't', 0).length, 3);
  const screen = screenProp('72% किसान', 'phone');
  assert.ok(screen.graphic.paths.length >= 4);
  const diagram = diagramLayers();
  assert.equal(diagram.layers.length, 4);
  assert.ok(diagram.layers.every((l, i, a) => i === 0 || l.delaySec > a[i - 1].delaySec), 'stagger builds');
});

test('phase8: PulseCut decides presentation/staging/rhythm, no cards', () => {
  const decisions = directPulseScript([
    'सोचिए, ऐसा क्यों होता है?',
    'किसान ने कहा, "धान की फसल डूब गई।"',
    '72% किसान बारिश पर निर्भर हैं।',
    'हाथी जिराफ़ से बड़ा है, तुलना कीजिए।',
    'मोबाइल ऐप से किसान मौसम देखता है।',
  ]);
  assert.equal(decisions[0].presentation, 'title');
  // Owner correction: no speech bubble / burned-in caption text. Dialogue
  // is a staged scene; the bubble tier is typography-only, explicit.
  assert.equal(decisions[1].template, 'dialogue');
  assert.equal(decisions[1].presentation, 'scene');
  assert.equal(decisions[2].presentation, 'diagram');
  assert.equal(decisions[3].staging, 'scale-contrast');
  assert.equal(decisions[4].presentation, 'screen');
  assert.ok(decisions.every(d => !/card|float/i.test(d.presentation + d.staging)));
});

test('phase8: scene production carries principles into elements', () => {
  const scene = directPulseVectorScene({ caption: 'किसान ने कहा, "धान की फसल बचेगी।"', durationSec: 6 });
  assert.ok(scene);
  assert.equal(scene.template, 'dialogue');
  assert.equal(scene.presentation, 'scene');
  const elements = pulseVectorSceneElements(scene, { x: 0, y: 0, width: 100, height: 100 }, 's', 0);
  assert.ok(!elements.some(e => e.label.includes('speech bubble')), 'no speech bubble in illustration');
  assert.ok(!elements.some(e => e.text), 'no burned-in caption text in illustration');
  const plain = directPulseVectorScene({ caption: 'A farmer and a house in a field', durationSec: 6 });
  assert.ok(plain);
  assert.equal(plain.staging, 'balanced');
  assert.equal(plain.presentation, 'scene');
});
