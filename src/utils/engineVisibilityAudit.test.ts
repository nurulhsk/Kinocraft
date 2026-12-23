import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfflinePlans, compileOfflineScenes } from './offlineDirector';
import { executePulsePlan } from './pulseExecution';
import { getBuiltInAssetCatalog } from '../data/assetCatalog';
import type { Scene } from '../types/studio';

/**
 * Engine visibility audit (owner 2026-12-23: "not all engines working").
 * Runs the REAL UI PulseCut path — compileOfflineScenes (PulseCutModal)
 * -> executePulsePlan (foley on, as in the modal default) — over scripts
 * that need each engine, and proves every one of the 11 engines +
 * renderers visibly/audibly contributes when needed, while the
 * need-based log records selected vs not-needed with reasons.
 * Caption design is not touched; caption-studio is audited only.
 */
function runUiPulseCut(captions: string[]) {
  const blueprints = captions.map((caption, i) => ({
    index: i, caption, durationSec: 5, sceneSeed: i, headline: caption,
  })) as unknown as Parameters<typeof buildOfflinePlans>[0];
  const compiled = compileOfflineScenes(
    blueprints, buildOfflinePlans(blueprints, 'documentary'),
    'documentary', false, { vectorForgeGraphics: true, aspectRatio: '16:9' },
  );
  return executePulsePlan(
    [compiled, getBuiltInAssetCatalog(), [], [], '16:9', [], { enabled: false, counts: {} }] as Parameters<typeof executePulsePlan>[0],
    true,
  );
}
const vis = (s: Scene) => s.elements.filter(e => !e.hidden);
const anyScene = (scenes: Scene[], fn: (s: Scene) => boolean) => scenes.some(fn);

const STORY = [
  'A small village wakes beside the river at sunrise.',
  'Rain falls over the forest and the children run home laughing.',
  'But the well is dry, and the farmers worry about the harvest.',
  'Chapter 2: the village builds a new canal together.',
  'She said "we will not give up" and everyone cheered with joy.',
  'In 1962 the first school opened in the village.',
  'Stars fill the night sky above the quiet fields.',
  'The river flows again, and hope grows in every home.',
];
const DATA = [
  'Solar grew to 40 percent while wind reached 60 percent this year.',
  'On the map, India and Japan trade across the ocean.',
  'The harvest reached 90 percent of the target.',
];
const TECH = [
  'Introducing our new software platform for modern teams.',
  'The product launch brings faster performance and lower pricing.',
  'Benchmark results show 40 percent faster processing.',
  'Compare the plans: basic at 10 dollars, pro at 25 dollars.',
  'Upgrade today and join thousands of happy customers.',
];
const DEPTH = [
  'Rotate the product model to see its depth from every perspective.',
  'What is the meaning of happiness and freedom?',
  'The two armies clash in a fierce battle for the bridge.',
  'A train moves through the mountains at dawn.',
];

test('audit: every engine visibly contributes when needed (UI PulseCut path)', () => {
  const runs = [runUiPulseCut(STORY), runUiPulseCut(DATA), runUiPulseCut(TECH), runUiPulseCut(DEPTH)];
  const scenes = runs.flatMap(r => r.scenes);
  const table: Record<string, boolean> = {
    'vector-forge (full-bleed illustration)': anyScene(scenes, s => vis(s).some(e => e.fullBleed && /Sentence illustration|Vector Forge/.test(e.label))),
    'asset-vault (visible icon/asset)': anyScene(scenes, s => vis(s).some(e => e.lucideIconName || e.label.startsWith('AssetVault · '))),
    'scene-template (typographic template layers)': anyScene(scenes, s => vis(s).some(e => e.label.startsWith('Scene Template /'))),
    'evidence (metric/data/geo visible)': anyScene(scenes, s => vis(s).some(e => e.dataMotion || e.geoMotion || e.type === 'metric')),
    'evidence geo-motion (map of literal countries)': anyScene(scenes, s => vis(s).some(e => e.geoMotion && /India/.test(e.geoMotion.csv))),
    'motion-forge (entrance motion + particles)': anyScene(scenes, s => vis(s).some(e => e.particleForge)),
    'motion-forge physics-motion': anyScene(scenes, s => vis(s).some(e => e.physicsMotion)),
    'camera-motion (earned move kept)': anyScene(scenes, s => Boolean(s.cameraMotion?.enabled)),
    'camera depth-motion parallax': anyScene(scenes, s => vis(s).some(e => e.depthMotion && e.depthMotion.factor !== 1)),
    'documentary-studio (visible card/strap)': anyScene(scenes, s => vis(s).some(e => e.documentary || e.label.includes('lower-third'))),
    'caption-studio (emphasis highlights)': anyScene(scenes, s => Boolean(s.captionHighlightedWords?.length)),
    'type-motion (kinetic type visible)': anyScene(scenes, s => vis(s).some(e => e.typeMotion)),
    'chroma-craft (non-neutral autonomous grade)': anyScene(scenes, s => Boolean(s.colorGrade && (s.colorGrade.saturation !== 100 || s.colorGrade.warmth !== 0 || s.colorGrade.exposure !== 0))),
    'audio-engine foley (cue on visible layer)': anyScene(scenes, s => vis(s).some(e => e.soundFx?.enabled)),
    'renderer d3-data': anyScene(scenes, s => vis(s).some(e => e.label.startsWith('D3 data /'))),
    'renderer three3d': anyScene(scenes, s => vis(s).some(e => e.label.startsWith('Three.js 3D /'))),
    'renderer typographic': anyScene(scenes, s => vis(s).some(e => e.label.startsWith('Type Motion /'))),
  };
  console.log('\nENGINE VISIBILITY LOG PROOF (UI path, need-triggering scripts)');
  for (const [engine, ok] of Object.entries(table)) console.log(`  ${ok ? 'VISIBLE ' : 'SILENT  '} ${engine}`);
  for (const [engine, ok] of Object.entries(table)) assert.ok(ok, `${engine} never visibly contributed`);
});

test('audit: need-based log covers all 11 engines per scene with reasons', () => {
  const { engineSelection, appliedLog } = runUiPulseCut(STORY);
  const ELEVEN = ['asset-vault', 'vector-forge', 'scene-template', 'evidence', 'motion-forge',
    'camera-motion', 'documentary-studio', 'caption-studio', 'type-motion', 'chroma-craft', 'audio-engine'];
  assert.equal(engineSelection.length, STORY.length);
  for (const log of engineSelection) {
    const considered = [...log.selected, ...log.notNeeded].map(d => d.engine).sort();
    assert.deepEqual(considered, [...ELEVEN].sort(), `scene ${log.sceneIndex + 1} must consider all 11 engines`);
    for (const d of [...log.selected, ...log.notNeeded]) assert.ok(d.reason.length > 3);
    console.log(`  scene ${log.sceneIndex + 1} selected: ${log.selected.map(d => d.engine).join(', ')} | not-needed: ${log.notNeeded.map(d => `${d.engine} (${d.reason})`).join('; ')}`);
  }
  assert.ok(appliedLog.length > STORY.length);
});

test('audit regressions: chapter is documentary not evidence; rain is audible; headline survives', () => {
  const story = runUiPulseCut(STORY);
  const chapter = story.scenes[3];
  assert.ok(!vis(chapter).some(e => e.type === 'metric' && e.accentValue === '2'), 'Chapter 2 must not become metric "2"');
  assert.ok(vis(chapter).some(e => e.documentary), 'chapter documentary layer must be visible');
  const rain = story.scenes[1];
  assert.ok(vis(rain).some(e => e.soundFx?.preset === 'pro-rain-patter'), 'rain foley on a visible layer');
  const depth = runUiPulseCut(DEPTH);
  assert.ok(vis(depth.scenes[1]).some(e => e.typeMotion && (e.text ?? '').includes('meaning')),
    'typography-primary kinetic headline must stay visible');
  const data = runUiPulseCut(DATA);
  assert.ok(vis(data.scenes[1]).some(e => e.geoMotion), 'map scene shows GeoMotion');
});
