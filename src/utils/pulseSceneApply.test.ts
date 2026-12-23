import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPulseEngineDecisions } from './pulseSceneApply';
import type { CanvasElement, Scene } from '../types/studio';

const SCRIPT = [
  'The elephant walked beside the house and the tree under the morning sun.',
  'The count reached 85 percent in the village this year.',
  'Chapter 2 begins as rain falls on the river and the village.',
  'Why does freedom always feel so far away from us?',
];

function textElement(id: string, type: 'heading' | 'body', text: string, y: number, zIndex: number): CanvasElement {
  return {
    id, type, label: type === 'heading' ? 'Narration' : 'Supporting line',
    x: 7, y, width: 86, height: type === 'heading' ? 18 : 14,
    text, color: '#F4F6F8', fontSize: type === 'heading' ? 36 : 26, opacity: 1,
    animation: 'fade', easing: 'ease-out', animDuration: 0.35, delay: 0, zIndex,
  };
}

function sampleScenes(): Scene[] {
  return SCRIPT.map((caption, i) => ({
    id: `scene-${i + 1}`,
    title: caption.slice(0, 40),
    duration: 5,
    backgroundType: 'solid' as const,
    backgroundColor: '#14241D',
    transition: 'cut' as const,
    caption,
    captionWindow: { startSec: 0, endSec: 5 },
    elements: [
      textElement(`scene-${i + 1}-heading`, 'heading', caption, 10, 1),
      textElement(`scene-${i + 1}-body`, 'body', 'Supporting line', 82, 2),
    ],
  }));
}

test('PulseCut decisions actually land on scenes built from a 4-line script', () => {
  const input = sampleScenes();
  const snapshot = structuredClone(input);
  const { scenes, plan, report, applied } = applyPulseEngineDecisions(input);

  assert.equal(plan.decisions.length, 4);
  assert.ok(report.length > 0 && report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  assert.ok(applied.length >= 12, applied.join('\n'));

  // Identity / timing / narration preserved on every scene.
  scenes.forEach((scene, i) => {
    assert.equal(scene.id, input[i].id);
    assert.equal(scene.duration, input[i].duration);
    assert.equal(scene.caption, input[i].caption);
    assert.deepEqual(scene.captionWindow, input[i].captionWindow);
    // Camera restraint: locked unless earned within budget; grade everywhere.
    if (scene.cameraMotion) {
      assert.equal(scene.cameraMotion.easing, 'smooth');
      assert.ok(Number.isFinite(scene.cameraMotion.from.zoom));
      assert.ok(Number.isFinite(scene.cameraMotion.to.zoom));
    }
    assert.ok(scene.colorGrade, `scene ${i + 1} grade`);
    // Unique element ids after insertions.
    assert.equal(new Set(scene.elements.map(e => e.id)).size, scene.elements.length);
  });

  // Elephant line: brand-new flat Vector Forge layers were created,
  // caption-safe (above the caption band), behind the existing text.
  const elephant = scenes[0];
  const vectorLayers = elephant.elements.filter(e => e.vectorGraphic);
  assert.ok(vectorLayers.length >= 3, `expected vector layers, got ${vectorLayers.length}`);
  assert.ok(vectorLayers.every(e => e.label.startsWith('Vector Forge /')));
  assert.ok(vectorLayers.every(e => e.y + e.height <= 80), 'vector stack stays caption-safe');
  const headingZ = elephant.elements.find(e => e.id === 'scene-1-heading')!.zIndex;
  assert.ok(vectorLayers.every(e => e.zIndex < headingZ), 'illustration behind text');

  // Number line: caption emphasis matched to the literal figure, and a
  // metric element carrying exactly that figure (nothing invented).
  const words = scenes[1].caption.split(/\s+/);
  const highlighted = (scenes[1].captionHighlightedWords ?? []).map(i => words[i]);
  assert.ok(highlighted.includes('85'), `highlights: ${highlighted.join(',')}`);
  assert.ok(highlighted.includes('percent'), `highlights: ${highlighted.join(',')}`);
  const metric = scenes[1].elements.find(e => e.type === 'metric');
  assert.equal(metric?.accentValue, '85 percent');

  // Rain/chapter line: particles on a hero layer + literal chapter card.
  const rainy = scenes[2];
  const particleHost = rainy.elements.find(e => e.particleForge);
  assert.equal(particleHost?.particleForge?.kind, 'rain');
  const chapterCard = rainy.elements.find(e => e.documentary);
  assert.ok(chapterCard, 'chapter card created');
  assert.match(chapterCard!.documentary!.title, /Chapter 2/);
  assert.equal(chapterCard!.documentary!.source, '', 'no invented attribution');

  // Typography line: kinetic type applied to the text layers.
  const typed = scenes[3].elements.filter(e => e.typeMotion);
  assert.ok(typed.length >= 1, 'typeMotion set');
  assert.ok(typed.every(e => e.type === 'heading' || e.type === 'body'));

  // Motion was applied to pre-existing layers (entrance + stagger delays).
  const body = scenes[0].elements.find(e => e.id === 'scene-1-body')!;
  assert.ok(body.delay > 0, 'stagger delay applied');
  assert.ok((body.animDuration ?? 0) >= 0.2);

  // Input untouched.
  assert.deepEqual(input, snapshot);
});

test('applying PulseCut decisions is deterministic and idempotent for created layers', () => {
  const first = applyPulseEngineDecisions(sampleScenes());
  const second = applyPulseEngineDecisions(sampleScenes());
  assert.deepEqual(second.scenes, first.scenes);
  assert.deepEqual(second.applied, first.applied);
  assert.deepEqual(second.plan, first.plan);
  assert.deepEqual(second.report, first.report);

  // Re-running on already-applied scenes creates no duplicate layers.
  const rerun = applyPulseEngineDecisions(first.scenes);
  rerun.scenes.forEach((scene, i) => {
    assert.equal(scene.elements.length, first.scenes[i].elements.length, `scene ${i + 1} layer count`);
    assert.equal(new Set(scene.elements.map(e => e.id)).size, scene.elements.length);
  });
});

test('manual overrides win over PulseCut decisions', () => {
  const input = sampleScenes();
  input[0].cameraMotion = {
    enabled: true, from: { x: 20, y: 30, zoom: 1.1 }, to: { x: 80, y: 60, zoom: 2 },
    easing: 'linear', start: 10, end: 90,
  };
  input[0].captionHighlightedWords = [1];
  input[0].elements[0].locked = true;
  input[0].elements[0].animation = 'none';
  const manualGrade = { enabled: false } as Scene['colorGrade'];
  input[1].colorGrade = manualGrade;

  const { scenes } = applyPulseEngineDecisions(input);
  assert.deepEqual(scenes[0].cameraMotion, input[0].cameraMotion);
  assert.deepEqual(scenes[0].captionHighlightedWords, [1]);
  assert.equal(scenes[0].elements.find(e => e.id === 'scene-1-heading')?.animation, 'none');
  assert.deepEqual(scenes[1].colorGrade, manualGrade);
  // ...while untouched scenes still receive their decisions.
  assert.ok(scenes.filter((sc) => sc.cameraMotion?.enabled).length <= 2, 'camera budget across video');
  assert.ok(scenes[2].colorGrade);
});

test('captions argument drives planning; empty input is a no-op', () => {
  const scenes = sampleScenes();
  const { plan, applied } = applyPulseEngineDecisions(scenes, SCRIPT);
  assert.deepEqual(plan.decisions.map(d => d.caption), SCRIPT);
  assert.ok(applied.some(line => line.includes('vector-forge created')));

  const empty = applyPulseEngineDecisions([]);
  assert.deepEqual(empty.scenes, []);
  assert.deepEqual(empty.applied, []);
});

test('audio-built scenes with no detected subject still get a new illustration each', () => {
  // Regression: audio flow (directPulseLayers -> apply) left generic /
  // unsupported-subject / empty Whisper segments as a lone AssetVault
  // icon on the same background, because the plan primary was
  // asset-vault and carried no vector-forge instruction at all.
  const captions = [
    'This is the story of a small village',
    'पक्षी हरे जंगल के ऊपर उड़ रहा है',
    'Then everything began to change slowly',
    '',
  ];
  const input: Scene[] = captions.map((caption, i) => ({
    id: `audio-${i + 1}`, title: caption.slice(0, 40), duration: 4,
    backgroundType: 'solid' as const, backgroundColor: '#14241D',
    transition: 'cut' as const, caption,
    elements: [{
      id: `audio-${i + 1}-icon`, type: 'pattern-visual' as const,
      label: 'AssetVault · Neural Constellation · Dawn Horizon',
      x: 20, y: 20, width: 60, height: 50, color: '#B6DCA0', fontSize: 30,
      opacity: 1, animation: 'fade' as const, easing: 'ease-out' as const,
      animDuration: 0.35, delay: 0, zIndex: 1,
    }],
  }));
  const { scenes } = applyPulseEngineDecisions(input);
  scenes.forEach((scene, i) => {
    const vector = scene.elements.filter(e => !e.hidden && e.label.startsWith('Vector Forge /'));
    assert.ok(vector.length >= 4, `scene ${i + 1} vector layers ${vector.length}`);
    assert.ok(!scene.cameraMotion || scene.cameraMotion.enabled, `scene ${i + 1} camera locked or earned`);
    assert.ok(scene.colorGrade, `scene ${i + 1} grade`);
    // Generic pattern fallback hidden, not deleted.
    assert.equal(scene.elements.find(e => e.id === `audio-${i + 1}-icon`)?.hidden, true);
  });
  // Consecutive scenes are visibly different illustrations.
  const signatures = scenes.map(s => s.elements.filter(e => e.label.startsWith('Vector Forge /')).map(e => e.label).join('|'));
  assert.equal(new Set(signatures).size, signatures.length);
});

test('finishing balance: earned transitions, exposure floor, effects only where earned', () => {
  const captions = [
    'The sea was calm at dawn, and the fishing boats waited near the shore.',
    'In the village, families gathered beside the fields as the morning light grew.',
    'Below the surface, the water turned darker and colder with every metre.',
    'The village wells held less water than the river carried last year.',
    'Suddenly, a warning bell rang across the harbour.',
    'Finally, at 1000 metres, the deep sea is a world of complete darkness.',
  ];
  const input: Scene[] = captions.map((caption, i) => ({
    id: `bal-${i + 1}`, title: caption.slice(0, 40), duration: 5,
    backgroundType: 'solid' as const,
    backgroundColor: i === captions.length - 1 ? '#020d18' : '#2a5a6e',
    transition: 'cut' as const, caption,
    // Pre-existing full-bleed illustration, as compileOfflineScenes
    // leaves every UI-built scene, so no new illustration overwrites bg.
    elements: [{
      id: `bal-${i + 1}-art`, type: 'shape' as const,
      label: 'Sentence illustration / sea / sky',
      x: 0, y: 0, width: 100, height: 100, color: '#2a5a6e', fontSize: 30,
      opacity: 1, animation: 'fade' as const, easing: 'ease-out' as const,
      animDuration: 0.5, delay: 0, shapeKind: 'rect' as const,
      fullBleed: true, zIndex: 1,
    }],
  }));
  input[1].transition = 'zoom';
  input[1].transitionSource = 'manual';
  const { scenes } = applyPulseEngineDecisions(input, captions, '16:9');

  // Manual transition wins; clean cut is the default (no dissolve on
  // every join); slide-up only for the explicit descent; the
  // comparison right after it is restrained so specials never pile
  // up back-to-back; shock cuts; dip-black only for the chapter turn
  // into complete darkness.
  assert.equal(scenes[1].transition, 'zoom', 'manual transition preserved');
  assert.equal(scenes[2].transition, 'slide-up', `descent: ${scenes[2].transition}`);
  assert.equal(scenes[3].transition, 'cut', `comparison restrained, no pile-up: ${scenes[3].transition}`);
  assert.equal(scenes[4].transition, 'cut', `shock: ${scenes[4].transition}`);
  assert.equal(scenes[5].transition, 'dip-black', `chapter: ${scenes[5].transition}`);
  // Grades subtle and continuity-smoothed: no random jump at a cut
  // (the final exposure lift is the near-black readability floor).
  scenes.forEach((scene, i) => {
    const g = scene.colorGrade!;
    assert.ok(Math.abs(g.warmth) <= 18 && Math.abs(g.hue) <= 5, `scene ${i + 1} subtle warmth/hue`);
    assert.ok(g.saturation >= 86 && g.saturation <= 114, `scene ${i + 1} subtle saturation ${g.saturation}`);
    if (i > 0 && i < scenes.length - 1) {
      const prev = scenes[i - 1].colorGrade!;
      assert.ok(Math.abs(g.saturation - prev.saturation) <= 10, `saturation step ${i}`);
      assert.ok(Math.abs(g.warmth - prev.warmth) <= 12, `warmth step ${i}`);
    }
  });
  // Captions untouched by finishing.
  assert.deepEqual(scenes.map(s => s.caption), captions);

  // No scene crushes to black: exposure floor everywhere, and the
  // near-black final background is lifted with a positive exposure.
  scenes.forEach((scene, i) => {
    assert.ok((scene.colorGrade?.exposure ?? 0) >= -0.18, `scene ${i + 1} exposure floor`);
  });
  const final = scenes[scenes.length - 1];
  assert.ok((final.colorGrade?.exposure ?? 0) > 0, `final exposure lifted: ${final.colorGrade?.exposure}`);
  const maxChannel = Math.max(...[1, 3, 5].map(k => parseInt(final.backgroundColor.slice(k, k + 2), 16)));
  assert.ok(maxChannel >= 0x38, `final bg lifted from near-black: ${final.backgroundColor}`);

  // Vignette-glow only where strongly earned, not on (almost) every scene.
  const fx = scenes.filter(s => s.elements.some(e => !e.hidden && e.label.startsWith('Effects /')));
  assert.ok(fx.length <= Math.ceil(scenes.length / 2), `effects on ${fx.length}/${scenes.length} scenes`);
  assert.ok(final.elements.some(e => e.label.startsWith('Effects /')), 'deep darkness earns effects');
});

test('renderer attaches for data and 3D scenes even with a compiled illustration', () => {
  const captions = [
    'Revenue compared: alpha 40 percent, beta 64 percent in the chart.',
    'Rotate the globe in 3D to see the planet earth from space.',
    'The turtle drifted through blue water near the village.',
  ];
  const input: Scene[] = captions.map((caption, i) => ({
    id: `rend-${i + 1}`, title: caption.slice(0, 40), duration: 5,
    backgroundType: 'solid' as const, backgroundColor: '#c2c9eb',
    transition: 'cut' as const, caption,
    elements: [{
      id: `rend-${i + 1}-art`, type: 'shape' as const,
      label: 'Sentence illustration / generic / sky',
      x: 0, y: 0, width: 100, height: 100, color: '#c2c9eb', fontSize: 30,
      opacity: 1, animation: 'fade' as const, easing: 'ease-out' as const,
      animDuration: 0.5, delay: 0, shapeKind: 'rect' as const,
      fullBleed: true, zIndex: 1,
    }],
  }));
  const { scenes } = applyPulseEngineDecisions(input, captions, '16:9');
  const d3 = scenes[0].elements.find(e => !e.hidden && e.label.startsWith('D3 data /'));
  assert.ok(d3, 'D3 data renderer attached');
  assert.notEqual(scenes[0].elements.find(e => e.id === 'rend-1-art')?.hidden, true, 'illustration stays visible; renderer is inset (owner 2026-12-23)');
  assert.ok(d3.width < 100, 'renderer inset panel, not full-frame replacement');
  const three = scenes[1].elements.find(e => !e.hidden && e.label.startsWith('Three.js 3D /'));
  assert.ok(three, 'Three.js renderer attached despite existing illustration');
  assert.ok(!scenes[2].elements.some(e => /^(Three\.js 3D|D3 data) \//.test(e.label)),
    'ordinary illustration scene is not hijacked into 3D/data');
  // Re-running does not duplicate renderer layers.
  const rerun = applyPulseEngineDecisions(scenes, captions, '16:9');
  rerun.scenes.forEach((scene, i) => {
    assert.equal(
      scene.elements.filter(e => /^(Three\.js 3D|D3 data) \//.test(e.label)).length,
      scenes[i].elements.filter(e => /^(Three\.js 3D|D3 data) \//.test(e.label)).length,
      `scene ${i + 1} renderer not duplicated`,
    );
  });
});

test('model direction is authoritative: redraws over compile-time illustration', () => {
  const captions = ['The animals wait near the fence for her.'];
  const input: Scene[] = [{
    id: 'model-1', title: captions[0], duration: 4, backgroundType: 'solid',
    backgroundColor: '#eff1f5', transition: 'cut', caption: captions[0],
    elements: [{
      id: 'model-1-art', type: 'image', label: 'Sentence illustration / clock-time / Hero clock-time',
      x: 0, y: 0, width: 100, height: 100, color: '#ffffff', fontSize: 30, opacity: 1,
      animation: 'fade', easing: 'ease-out', animDuration: 0.5, delay: 0, zIndex: 1,
      fullBleed: true, imageUrl: 'data:image/svg+xml;utf8,%3Csvg%2F%3E',
    }],
  }];
  const direction = [{
    index: 0, meaning: 'goats waiting for her', emotion: 'warm', intention: 'statement',
    subject: 'goat by bamboo fence', action: 'waits', secondary: 'bamboo fence', relation: 'beside',
    setting: 'village yard', style: 'warm flat vector',
    camera: 'locked' as const,
    engines: { vector: { draw: 'goat standing by bamboo fence', avoid: 'cow', background: 'place' as const } },
  }];
  const { scenes, applied } = applyPulseEngineDecisions(input, captions, '16:9', direction);
  assert.equal(scenes[0].elements.find(e => e.id === 'model-1-art')?.hidden, true,
    'compile-time illustration hidden, not deleted');
  assert.ok(scenes[0].elements.some(e => !e.hidden && /goat/.test(e.label)),
    'model subject drives the hero');
  assert.ok(applied.some(a => a.includes('model direction authoritative')));
  // Without model direction the compiled illustration stands (rules path).
  const rules = applyPulseEngineDecisions(input, captions, '16:9');
  assert.ok(!rules.applied.some(a => a.includes('model direction authoritative')));
});

test('generated provisional cameras cannot bypass final automatic camera budget',()=>{
 const input=Array.from({length:6},(_,i)=>({
  id:`generated-${i}`,title:'Motion',caption:'Imagine a farmer watching the river rise.',duration:3,
  backgroundType:'solid' as const,backgroundColor:'#202020',transition:'cut' as const,elements:[],
  cameraMotion:{enabled:true,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:1.5},easing:'smooth' as const,start:0,end:100}
 }));
 const result=applyPulseEngineDecisions(input,undefined,'16:9',null,{generatedInput:true});
 const moving=result.scenes.filter(s=>s.cameraMotion?.enabled).length;
 assert.ok(moving<=2,`automatic camera budget exceeded: ${moving}`);
 assert.ok(input.every(s=>s.cameraMotion.enabled&&s.cameraMotion.to.zoom===1.5));
});
