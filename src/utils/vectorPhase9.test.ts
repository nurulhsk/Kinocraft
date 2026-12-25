import assert from 'node:assert/strict';
import test from 'node:test';
import { directPulseScript, executePulseScript } from './pulseSceneDirector';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';
import { curvedVectorBoolean, flattenVectorContour } from './vectorBooleanCurved';
import { createVectorPdf } from './vectorPdfExport';
import { generateOfflineVectorFromPrompt } from './vectorPromptPlanner';
import {
  assignSemanticTokens, chooseContrastDirection, chooseSceneTemplate, extractDate,
  extractSource, extractStat, graphemes, semanticTokenFor, textTierFor,
  typographyElementsForCaption,
} from './vectorSceneTemplates';
import {
  createVectorPointText, vectorPointTextSvg, vectorSvgWithText, vectorTextScript,
} from './vectorTextTool';
import type { VectorPath } from './vectorForge';

const box = { x: 0, y: 0, width: 100, height: 100 };

test('phase9: contrast direction chosen deterministically by template', () => {
  assert.equal(chooseContrastDirection({ template: 'kinetic-statement' }).direction, 'saturated-bg');
  assert.equal(chooseContrastDirection({ template: 'map', mapStyle: 'dark-highlight' }).direction, 'saturated-bg');
  assert.equal(chooseContrastDirection({ template: 'map', mapStyle: 'cream' }).direction, 'muted-bg');
  assert.equal(chooseContrastDirection({ template: 'dialogue' }).direction, 'muted-bg');
  assert.equal(chooseContrastDirection({ template: 'data-diagram' }).direction, 'muted-bg');
  assert.equal(chooseContrastDirection({ template: 'scene' }).direction, 'balanced');
  // Metaphor/split alternate by scene index so a script breathes both ways.
  assert.equal(chooseContrastDirection({ template: 'metaphor-prop', sceneIndex: 0 }).direction, 'saturated-bg');
  assert.equal(chooseContrastDirection({ template: 'metaphor-prop', sceneIndex: 1 }).direction, 'muted-bg');
  const scene = directPulseVectorScene({ caption: 'कर्ज़ का बोझ किसान पर भारी है', durationSec: 6, sceneIndex: 0 });
  assert.ok(scene);
  assert.equal(scene.contrast.direction, 'saturated-bg');
  assert.ok(scene.contrast.bgSaturationAfter > scene.contrast.bgSaturationBefore, 'bg more saturated');
  assert.ok(scene.contrast.bgValueAfter < scene.contrast.bgValueBefore, 'bg deeper value');
  assert.ok(scene.contrast.fgSaturationAfter < scene.contrast.fgSaturationBefore, 'fg paler');
});

test('phase9: templates chosen from EN/BN/HI caption cues', () => {
  assert.equal(chooseSceneTemplate('The map of the region shows the border').template, 'map');
  assert.equal(chooseSceneTemplate('মানচিত্রে অঞ্চলটি দেখুন').template, 'map');
  assert.equal(chooseSceneTemplate('नक्शे में क्षेत्र दिख रहा है').template, 'map');
  assert.equal(chooseSceneTemplate('On one side the map, on the other side a photo of the village').template, 'split-screen');
  assert.equal(chooseSceneTemplate('एक तरफ नक्शा, दूसरी तरफ गाँव की तस्वीर').template, 'split-screen');
  assert.equal(chooseSceneTemplate('72% of farmers depend on rain').template, 'data-diagram');
  assert.equal(chooseSceneTemplate('कर्ज़ का बोझ बढ़ता जा रहा है').template, 'metaphor-prop');
  assert.equal(chooseSceneTemplate('কৃষক বললেন, "ফসল বাঁচবে।"').template, 'dialogue');
  assert.equal(chooseSceneTemplate('Never give up!').template, 'kinetic-statement');
  assert.equal(chooseSceneTemplate('A farmer and a house in a field').template, 'scene');
  // Substring guard: বন্যায় (in flood) is not ন্যায় (justice).
  assert.equal(chooseSceneTemplate('বন্যায় ডুবে যাওয়া গ্রাম আর নৌকা').template, 'scene');
  assert.equal(chooseSceneTemplate('कर्ज़ का बोझ').propSubject, 'anchor');
});

test('phase9: illustrations carry no burned-in text, any template', () => {
  const captions = [
    'किसान ने कहा, "धान की फसल बचेगी।"',
    '72% किसान बारिश पर निर्भर हैं। Source: Census 2011',
    'The map of the region in 1947',
    'On one side the map, on the other side a photo of the village',
    'कर्ज़ का बोझ किसान पर भारी है',
    'Never give up!',
    'A farmer and a house in a field',
  ];
  for (const caption of captions) {
    const scene = directPulseVectorScene({ caption, durationSec: 6 });
    assert.ok(scene, caption);
    const elements = pulseVectorSceneElements(scene, box, 't', 0);
    assert.ok(!elements.some(e => e.text), caption + ' -> no text elements');
    assert.ok(!elements.some(e => /speech bubble|data pill|date banner|source pill|kinetic letter/i.test(e.label)), caption);
  }
});

test('phase9: typography tiers are explicit-only function outputs', () => {
  assert.equal(textTierFor(chooseSceneTemplate('72% किसान'), '72% किसान'), 'data-pill');
  const data = typographyElementsForCaption('72% किसान बारिश पर निर्भर हैं।', box, 't', 0);
  assert.equal(data.tier, 'data-pill');
  assert.ok(data.elements.some(e => e.text?.includes('72%')));
  const kinetic = typographyElementsForCaption('कभी नहीं हारो!', box, 't', 0);
  assert.equal(kinetic.tier, 'kinetic');
  const letters = kinetic.elements.filter(e => e.label.includes('kinetic letter'));
  assert.ok(letters.length >= 5);
  assert.ok(letters.every((e, i, a) => i === 0 || e.delay > a[i - 1].delay), 'letters stagger');
  // Devanagari conjuncts stagger as grapheme clusters, never broken.
  assert.deepEqual(graphemes('क्षत्रिय'), ['क्ष', 'त्रि', 'य']);
  const dated = typographyElementsForCaption('12 March 1947 को घोषणा हुई। Source: Gazette', box, 't', 0);
  assert.ok(dated.elements.some(e => e.label.includes('date')));
  assert.ok(dated.elements.some(e => e.text?.includes('Gazette')));
  assert.equal(extractStat('₹500 करोड़ का बजट'), '₹500 करोड़');
  assert.equal(extractDate('in 1947 the region changed'), '1947');
  assert.equal(extractSource('तथ्य। स्रोत: जनगणना 2011'), 'जनगणना 2011');
  // Director: typography absent by default, present only when explicit.
  const plain = executePulseScript(['सोचिए, ऐसा क्यों होता है?'], 6);
  assert.equal(plain[0].typography, null);
  const explicit = executePulseScript(['सोचिए, ऐसा क्यों होता है?'], 6, { typography: true });
  assert.ok(explicit[0].typography?.elements.length);
});

test('phase9: semantic colour tokens consistent across a script', () => {
  const tokens = assignSemanticTokens(['farmer', 'house']);
  const later = assignSemanticTokens(['house', 'farmer', 'boat'], tokens);
  assert.equal(later.farmer, tokens.farmer);
  assert.equal(later.house, tokens.house);
  assert.notEqual(later.boat, later.farmer);
  assert.equal(semanticTokenFor('farmer'), semanticTokenFor('farmer'), 'stable hash fallback');
  const decisions = directPulseScript([
    'A farmer and a house in a field',
    'The farmer returns to the house at sunset',
  ]);
  assert.equal(decisions[0].semanticTokens.farmer, decisions[1].semanticTokens.farmer);
});

test('phase9: motion metadata, puppet intents, rhythm and chapters', () => {
  const scene = directPulseVectorScene({ caption: 'A farmer and a woman in a field', durationSec: 6 });
  assert.ok(scene);
  assert.ok(['slow-pan', 'slow-zoom', 'pan-zoom'].includes(scene.motion.camera.type));
  assert.ok(scene.motion.puppetIntents.length >= 1, 'rigged parts get puppet intents');
  assert.ok(scene.motion.puppetIntents.every(p =>
    ['arm-rotate', 'head-tilt', 'eye-swap', 'mouth-swap'].includes(p.intent)));
  const decisions = directPulseScript([
    'Chapter 1: A farmer and a house in a field',
    'Rain clouds gather over the village and the river rises slowly',
    'But the farmer returns to the house with hope',
  ]);
  assert.ok(decisions[0].chapter);
  assert.ok(decisions.every(d => d.timing.visualBeatsSec.length >= 1));
  assert.ok(decisions.every(d => d.timing.durationSec >= 2.5));
  assert.ok(decisions[1].timing.startSec >= decisions[0].timing.endSec - 0.01);
  const callback = decisions.find(d => d.callbackSceneIndex !== undefined);
  if (callback) assert.equal(callback.motion.callback?.reuseSceneIndex, callback.callbackSceneIndex);
  const map = directPulseVectorScene({ caption: 'The map of the region shows the border', durationSec: 6 });
  assert.ok(map);
  assert.equal(map.motion.camera.type, 'pan-zoom');
});

test('phase9: flat illustration — solid fills, no 3D modelling', () => {
  for (const subject of ['person', 'elephant', 'camera', 'house', 'farmer']) {
    const graphic = generateOfflineVectorFromPrompt('A polished detailed ' + subject).graphic;
    assert.ok(graphic.paths.length >= 20, subject + ' detail layers kept');
    for (const path of graphic.paths) {
      assert.ok(!path.gradient && !path.shadow && !path.glow, subject + ' flat ' + path.name);
      assert.ok(!(path.paintStack ?? []).some(l => l.kind === 'gradient' || l.kind === 'pattern'));
    }
  }
});

test('phase9 illustrator: curved pathfinder boolean', () => {
  const circle = (cx: number): VectorPath => ({
    name: 'circle', closed: true, fill: '#4379c8', stroke: 'none', width: 0,
    nodes: [
      { x: cx - 200, y: 500, out: [cx - 200, 390], in: [cx - 200, 610] },
      { x: cx, y: 300, out: [cx + 110, 300], in: [cx - 110, 300] },
      { x: cx + 200, y: 500, out: [cx + 200, 610], in: [cx + 200, 390] },
      { x: cx, y: 700, out: [cx - 110, 700], in: [cx + 110, 700] },
    ],
  });
  assert.ok(flattenVectorContour(circle(400).nodes, 2).length > 12, 'curves flatten adaptively');
  for (const op of ['union', 'subtract', 'intersect'] as const) {
    const result = curvedVectorBoolean(op, circle(400), circle(600));
    assert.ok(result.polygons.length >= 1, op);
    assert.ok(result.polygons.every(p => p.length >= 3 && p.length <= 48), op + ' editable nodes');
    assert.ok(result.tolerance >= 2);
  }
  assert.throws(() => curvedVectorBoolean('union',
    { ...circle(400), contours: [circle(400).nodes] }, circle(600)), /compound/);
});

test('phase9 illustrator: point text tool BN/HI/EN + SVG export', () => {
  assert.equal(vectorTextScript('কৃষক'), 'bengali');
  assert.equal(vectorTextScript('किसान'), 'devanagari');
  assert.equal(vectorTextScript('Farmer'), 'latin');
  const text = createVectorPointText({ text: 'किसान\nFarmer', fontSize: 80, fontWeight: 900, align: 'center' });
  const svg = vectorPointTextSvg(text);
  assert.ok(svg.includes('किसान') && svg.includes('font-weight="900"'));
  assert.ok(svg.includes('Noto Sans Devanagari') && svg.includes('Noto Sans Bengali'));
  const graphic = generateOfflineVectorFromPrompt('A polished detailed farmer').graphic;
  const withText = vectorSvgWithText(graphic, [text]);
  assert.ok(withText.includes('<text') && withText.trimEnd().endsWith('</svg>'));
});

test('phase9 illustrator: PDF export is valid vector PDF', () => {
  const graphic = generateOfflineVectorFromPrompt('A polished detailed house').graphic;
  const { bytes, warnings } = createVectorPdf(graphic, {
    texts: [createVectorPointText({ text: 'House' }), createVectorPointText({ text: 'किसान' })],
  });
  const pdf = new TextDecoder().decode(bytes);
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.includes('/Type /Page') && pdf.includes(' c\n'), 'cubic curve operators');
  assert.ok(pdf.includes('(House) Tj'), 'latin point text');
  assert.ok(warnings.some(w => /Bengali\/Hindi/.test(w)), 'honest Indic PDF warning');
  const xref = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref', 'xref offset valid');
});

test('owner verdict: kinetic letters own distinct layer identities', () => {
  const kinetic = typographyElementsForCaption('NEVER GIVE UP!', box, 't', 0);
  const letters = kinetic.elements.filter(e => e.label.includes('kinetic letter'));
  assert.ok(letters.length >= 10);
  const labels = letters.map(e => e.label);
  assert.equal(new Set(labels).size, labels.length, 'no identical Layers panel rows, repeated E included');
  assert.equal(labels[0], 'Explainer / kinetic letter', 'first letter keeps its exact label');
  assert.ok(labels.some(l => l.includes('"E"')), 'later letters named by their grapheme');
});
