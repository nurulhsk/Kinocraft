import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineVectorFromPrompt, planVectorBackground, vectorLayerCount} from './vectorPromptPlanner';
import {directPulseVectorScene} from './pulseVectorForgeProducer';
import {directPulseScript, executePulseScript} from './pulseSceneDirector';

/** Phase 7: owner confirmed the original Phase 2/3 bright clean style
 * ("Yeah. That's it."), rejected Phase 5 gloss and Phase 6 editorial muting,
 * and said forget card/floating entirely. Restore + polish within original. */
describe('Phase 7 original style restored, polished', () => {
  it('day background is the original bright sky with oval clouds and sun', () => {
    const bg = planVectorBackground('sky', 'day');
    const names = bg.commands.map(c => c.kind === 'primitive' ? c.name : c.path.name);
    assert.ok(names.includes('Background clouds / 1'));
    assert.ok(names.includes('Background celestial / sun'));
    assert.ok(!names.some(n => /grade|vignette|grain/i.test(n)), 'no grade wash/vignette/grain');
    const sky = bg.commands.find(c => (c.kind === 'primitive' ? c.name : c.path.name) === 'Background sky')!;
    const style = sky.kind === 'primitive' ? sky.style : sky.path;
    // Phase 9 flat: sky is one solid flat fill in the original top colour.
    const skyFill = style.fill !== 'none' ? style.fill
      : style.paintStack?.find(layer => layer.kind === 'fill')?.color;
    assert.equal(skyFill, '#9fd3ec', 'original day sky, flat');
    assert.ok(!style.gradient, 'no gradient volume modelling');
  });
  it('families keep flat animatable detail layers without glossy washes', () => {
    for (const subject of ['person', 'tree', 'house', 'elephant', 'farmer', 'volcano', 'rickshaw']) {
      const graphic = generateOfflineVectorFromPrompt('A polished detailed ' + subject).graphic;
      assert.ok(graphic.paths.length >= 20, subject);
      assert.ok(vectorLayerCount(graphic) >= 40, subject + ' layers ' + vectorLayerCount(graphic));
      for (const path of graphic.paths) {
        const xs = path.nodes.map(n => n.x), ys = path.nodes.map(n => n.y);
        if (Math.max(...xs) - Math.min(...xs) < 300 || Math.max(...ys) - Math.min(...ys) < 300) continue;
        assert.ok(!path.gradient, subject + ' flat: no gradient on ' + path.name);
        for (const layer of path.paintStack ?? [])
          assert.ok(layer.kind !== 'gradient', subject + ' flat: no gradient paint on ' + path.name);
      }
    }
  });
  it('scene staging is the original baseline row, subjects clear and in frame', () => {
    const scene = directPulseVectorScene({caption: 'elephant and giraffe in the savanna at sunset', durationSec: 6});
    assert.ok(scene);
    assert.ok(scene!.quality.ok, scene!.quality.issues.join(';'));
    for (const subject of scene!.subjects) {
      assert.ok(subject.slot.height >= 30 && subject.slot.height <= 75, subject.subject + ' slot ' + subject.slot.height);
      assert.ok(subject.slot.x >= 0 && subject.slot.x + subject.slot.width <= 100.01);
      assert.ok(subject.slot.y + subject.slot.height <= 100.01);
    }
  });
  it('card/floating cues never produce card modes — full scene only', () => {
    const captions = [
      'breaking news headline: elephant in the village',
      'a floating card with a doctor',
      'খবরের কার্ডে হাতি আর গ্রাম',
      'खबर का कार्ड: गाँव में हाथी',
      'sticker cutout of a rickshaw in the bazaar',
      '“We will rebuild,” the farmer said.',
    ];
    for (const d of directPulseScript(captions))
      assert.ok(['scene', 'data-visual', 'typography', 'none'].includes(d.mode), d.caption + ' -> ' + d.mode);
    for (const d of executePulseScript(captions))
      assert.ok(!String(d.mode).includes('card'));
  });
  it('trilingual scenes still compose in the restored style', () => {
    for (const caption of [
      'शाम को नदी के पास हाथी और जिराफ़',
      'বন্যায় ডুবে যাওয়া গ্রাম আর নৌকা',
      'whale and boat in the ocean',
    ]) {
      const scene = directPulseVectorScene({caption, durationSec: 6});
      assert.ok(scene, caption);
      assert.ok(scene!.quality.ok, caption + ' ' + scene!.quality.issues.join(';'));
    }
  });
});
