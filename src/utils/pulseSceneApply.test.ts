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
  assert.ok(report.length>0&&report.every(r=>r.stage==='scene-assembly'&&r.planningStatus==='done'&&r.status!=='failed'));
  assert.ok(report.some(r=>r.operation==='color-grade'&&r.status==='done'));
  assert.ok(report.filter(r=>r.operation==='music-source'||r.operation==='foley-source').every(r=>r.status==='skipped'),'no sound source is created at scene assembly');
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
    // Audio-engine mix actually lands on the scene (preview/export
    // read scene.pulseAudioMix; report-only left VoxScore/KinetiFoley
    // undirected and BGM/SFX inaudible — owner 2026-12-24).
    assert.ok(scene.pulseAudioMix, `scene ${i + 1} pulseAudioMix attached`);
    assert.ok(scene.pulseAudioMix!.musicLevel >= 0.45 && scene.pulseAudioMix!.foleyLevel >= 0.45);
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
    enabled: true, manual: true, from: { x: 20, y: 30, zoom: 1.1 }, to: { x: 80, y: 60, zoom: 2 },
    easing: 'linear', start: 10, end: 90,
  };
  // An unmarked enabled camera is a leftover of an older automatic
  // build: background never moves, so it must not survive.
  input[1].cameraMotion = {
    enabled: true, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1.4 },
    easing: 'smooth', start: 0, end: 100,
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
  // Background never moves: the only enabled camera left anywhere
  // is the one she set by hand.
  assert.equal(scenes[1].cameraMotion, undefined, 'unmarked auto camera removed');
  assert.deepEqual(scenes.filter((sc) => sc.cameraMotion?.enabled).map(sc => sc.id), ['scene-1']);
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
