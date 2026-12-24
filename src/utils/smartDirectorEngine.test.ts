import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileSmartDirectedScenes,
  normalizeDirectorPlans,
  resolveCaptionHighlightIndices,
  type UploadedMediaItem,
} from './smartDirectorEngine';
import {
  analyzeVoiceoverToBlueprints,
  extractAcousticFeatures,
} from './voiceoverEngine';

function makeTestBlueprints() {
  const sr = 16000;
  const durationSec = 14;
  const pcm = new Float32Array(sr * durationSec);
  const windows = [
    { s: 0.2, e: 3.1, a: 0.65, hz: 2.1 },
    { s: 3.7, e: 6.4, a: 0.85, hz: 2.6 },
    { s: 7.0, e: 10.2, a: 0.72, hz: 2.8 },
    { s: 10.8, e: 13.7, a: 0.8, hz: 1.9 },
  ];
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sr;
    let v = Math.sin(i * 0.29) * 0.004;
    for (const w of windows) {
      if (t >= w.s && t <= w.e) {
        const env = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin((t - w.s) * Math.PI * w.hz)), 2);
        v += Math.sin(2 * Math.PI * 220 * t) * w.a * env;
      }
    }
    pcm[i] = Math.max(-1, Math.min(1, v));
  }
  const profile = extractAcousticFeatures(pcm, sr);
  return analyzeVoiceoverToBlueprints(profile, {
    cutMode: 'pauses',
    minPauseMs: 240,
    beatSensitivity: 0.6,
    visualStyle: 'editorial',
    audioName: 'Solar Grid Pitch',
  }).segments;
}

const SAMPLE_MEDIA: UploadedMediaItem[] = [
  {
    id: 'media-solar-roof',
    name: 'solar-panels-roof.jpg',
    mimeType: 'image/jpeg',
    previewUrl: 'blob:http://localhost:3000/solar-panels',
    thumbnailBase64: 'AAAA',
    width: 1280,
    height: 720,
    userNote: 'Rooftop solar panels at sunset',
  },
  {
    id: 'media-mobile-app',
    name: 'energy-app-dashboard.png',
    mimeType: 'image/png',
    previewUrl: 'blob:http://localhost:3000/energy-app',
    thumbnailBase64: 'BBBB',
    width: 900,
    height: 1600,
    userNote: 'Live home energy monitoring app screen',
  },
];

test('normalizeDirectorPlans binds valid uploaded media, rejects unknown IDs, and avoids consecutive duplicate built-in layouts', () => {
  const blueprints = makeTestBlueprints();
  assert.ok(blueprints.length >= 4);

  const rawFromAi = [
    {
      sceneIndex: 0,
      caption: 'Every rooftop can generate clean solar power from sunrise to sunset.',
      headline: 'Solar Power From Every Roof',
      subcopy: 'Turn unused roof space into clean daily energy.',
      visualSource: 'uploaded-media',
      matchedMediaId: 'media-solar-roof',
      mediaMatchReason: 'Speaker talks about rooftop solar panels — matches solar-panels-roof.jpg',
      layoutId: 'media-hero-showcase',
      lucideIconName: 'Sun',
      graphicShapeKind: 'spark-cluster',
      patternKind: 'prism-rays',
      accentColor: '#F59E0B',
      transition: 'dissolve',
      easing: 'ease-out',
      highlightedWords: ['solar', 'power'],
    },
    {
      sceneIndex: 1,
      caption: 'Old utility grids waste 42% of electricity before it even reaches your home.',
      headline: '42% Lost On Legacy Grids',
      subcopy: 'Outdated transmission leaks power and raises bills.',
      visualSource: 'uploaded-media',
      matchedMediaId: 'nonexistent-media-id', // Invalid ID -> must safely fall back to built-in graphics!
      mediaMatchReason: 'No uploaded chart of grid loss',
      layoutId: 'metric-wave-deck',
      lucideIconName: 'AlertTriangle',
      graphicShapeKind: 'warning-tri',
      patternKind: 'data-matrix',
      accentColor: '#FF5722',
      transition: 'dissolve', // Duplicate transition -> must auto-vary
      easing: 'spring',
      metricValue: '42%',
      metricLabel: 'Grid Energy Waste',
      chartValues: [90, 74, 62, 58],
      chartLabels: ['Gen', 'Line', 'Sub', 'Home'],
      highlightedWords: ['42%', 'waste'],
    },
    {
      sceneIndex: 2,
      caption: 'Track live battery savings right inside our mobile dashboard.',
      headline: 'Live Savings In Your Pocket',
      subcopy: 'Real-time solar output and instant bill forecasts.',
      visualSource: 'uploaded-media',
      matchedMediaId: 'media-mobile-app',
      mediaMatchReason: 'Speaker mentions mobile dashboard — matches energy-app-dashboard.png',
      layoutId: 'media-split-story',
      lucideIconName: 'Smartphone',
      graphicShapeKind: 'arrow-curved',
      patternKind: 'orbital',
      accentColor: '#10B981',
      transition: 'slide',
      easing: 'spring',
      metricValue: '+$140/mo',
      metricLabel: 'Avg Monthly Savings',
      highlightedWords: ['mobile', 'savings'],
    },
    {
      sceneIndex: 3,
      caption: 'Compare old peak rates against automated smart storage.',
      headline: 'Peak Bills vs Smart Storage',
      subcopy: 'Store cheap midday sun for evening demand.',
      visualSource: 'built-in-graphics',
      matchedMediaId: null,
      mediaMatchReason: 'No uploaded comparison graphic — using Contrast Compare layout',
      layoutId: 'contrast-comparison',
      lucideIconName: 'Zap',
      graphicShapeKind: 'lightning-flash',
      patternKind: 'circuit-board',
      accentColor: '#38BDF8',
      transition: 'wipe',
      easing: 'bounce',
      beforeText: 'Peak Utility Rates',
      afterText: 'Smart Solar Storage',
      highlightedWords: ['smart', 'storage'],
    },
  ];

  const validMediaIds = new Set(SAMPLE_MEDIA.map((m) => m.id));
  const plans = normalizeDirectorPlans(rawFromAi, blueprints, validMediaIds);

  assert.equal(plans.length, blueprints.length);
  assert.equal(plans[0].visualSource, 'uploaded-media');
  assert.equal(plans[0].matchedMediaId, 'media-solar-roof');
  assert.equal(plans[0].layoutId, 'media-hero-showcase');

  // Invalid media ID fell back cleanly to built-in graphics
  assert.equal(plans[1].visualSource, 'built-in-graphics');
  assert.equal(plans[1].matchedMediaId, null);
  // Owner 2026-12-24: clean cuts may repeat; dissolve/blur/wipe/zoom never auto.
  for (const p of plans) assert.ok(['cut', 'slide', 'slide-up', 'dip-black'].includes(p.transition), p.transition);

  assert.equal(plans[2].visualSource, 'uploaded-media');
  assert.equal(plans[2].matchedMediaId, 'media-mobile-app');
  assert.equal(plans[3].visualSource, 'built-in-graphics');
  assert.equal(plans[3].beforeText, 'Peak Utility Rates');
  assert.equal(plans[3].afterText, 'Smart Solar Storage');
});

test('compileSmartDirectedScenes builds editable scenes with matched uploaded images, semantic built-in layers, highlighted captions, and KinetiFoley SFX', () => {
  const blueprints = makeTestBlueprints();
  const validMediaIds = new Set(SAMPLE_MEDIA.map((m) => m.id));
  const plans = normalizeDirectorPlans(
    [
      {
        sceneIndex: 0,
        caption: 'Solar panels power every modern home cleanly.',
        headline: 'Clean Solar At Home',
        subcopy: 'Harvest daylight right from your roof.',
        visualSource: 'uploaded-media',
        matchedMediaId: 'media-solar-roof',
        mediaMatchReason: 'Matches uploaded rooftop photo',
        layoutId: 'media-hero-showcase',
        lucideIconName: 'Sun',
        graphicShapeKind: 'spark-cluster',
        patternKind: 'prism-rays',
        accentColor: '#F59E0B',
        transition: 'dissolve',
        easing: 'ease-out',
        highlightedWords: ['solar', 'cleanly'],
      },
      {
        sceneIndex: 1,
        caption: 'Cut electric costs by 42% using automated battery storage.',
        headline: '42% Lower Energy Bills',
        subcopy: 'Automated storage beats peak rates.',
        visualSource: 'built-in-graphics',
        matchedMediaId: null,
        mediaMatchReason: 'Built-in metric wave visualizes the 42% drop',
        layoutId: 'metric-wave-deck',
        lucideIconName: 'TrendingUp',
        graphicShapeKind: 'arrow-right',
        patternKind: 'data-matrix',
        accentColor: '#10B981',
        transition: 'slide',
        easing: 'spring',
        metricValue: '42%',
        metricLabel: 'Lower Bills',
        chartValues: [32, 48, 66, 84, 96],
        chartLabels: ['M1', 'M2', 'M3', 'M4', 'M5'],
        highlightedWords: ['42%', 'battery'],
      },
      {
        sceneIndex: 2,
        caption: 'Check real-time usage inside our pocket dashboard.',
        headline: 'Live Mobile Control',
        subcopy: 'Monitor every watt from your phone.',
        visualSource: 'uploaded-media',
        matchedMediaId: 'media-mobile-app',
        mediaMatchReason: 'Matches uploaded app screenshot',
        layoutId: 'media-split-story',
        lucideIconName: 'Smartphone',
        graphicShapeKind: 'corner-frame',
        patternKind: 'orbital',
        accentColor: '#38BDF8',
        transition: 'zoom',
        easing: 'spring',
        metricValue: '24/7',
        metricLabel: 'Live Telemetry',
        highlightedWords: ['real-time', 'dashboard'],
      },
      {
        sceneIndex: 3,
        caption: 'Switch from legacy power to smart clean energy today.',
        headline: 'Legacy vs Smart Grid',
        subcopy: 'Upgrade your home in one afternoon.',
        visualSource: 'built-in-graphics',
        matchedMediaId: null,
        mediaMatchReason: 'Built-in comparison illustrates the shift',
        layoutId: 'contrast-comparison',
        lucideIconName: 'Zap',
        graphicShapeKind: 'lightning-flash',
        patternKind: 'circuit-board',
        accentColor: '#FF5722',
        transition: 'wipe',
        easing: 'bounce',
        beforeText: 'Legacy Grid',
        afterText: 'Smart Clean Energy',
        highlightedWords: ['smart', 'clean'],
      },
    ],
    blueprints,
    validMediaIds
  );

  const scenes = compileSmartDirectedScenes({
    blueprints,
    plans,
    uploadedMedia: SAMPLE_MEDIA,
    visualStyle: 'editorial',
    enableAutoFoley: true,
  });

  assert.equal(scenes.length, blueprints.length);

  // Scene 0 uses uploaded solar photo
  const img0 = scenes[0].elements.find((e) => e.type === 'image');
  assert.ok(img0, 'Scene 0 must include matched uploaded image layer');
  assert.equal(img0.imageUrl, SAMPLE_MEDIA[0].previewUrl);
  assert.deepEqual(scenes[0].captionHighlightedWords, [0, 6]);

  // Scene 1 uses built-in metric + line-chart with exact extracted 42% metric
  const metric1 = scenes[1].elements.find((e) => e.type === 'metric');
  assert.ok(metric1, 'Scene 1 must include metric layer');
  assert.equal(metric1.accentValue, '42%');
  assert.equal(metric1.text, 'Lower Bills');

  // Scene 2 uses uploaded mobile app screenshot + 24/7 metric
  const img2 = scenes[2].elements.find((e) => e.type === 'image');
  assert.ok(img2, 'Scene 2 must include matched mobile app screenshot');
  assert.equal(img2.imageUrl, SAMPLE_MEDIA[1].previewUrl);

  // Scene 3 uses built-in comparison with exact before/after
  const comp3 = scenes[3].elements.find((e) => e.type === 'comparison');
  assert.ok(comp3, 'Scene 3 must include comparison layer');
  assert.equal(comp3.subtext, 'Legacy Grid');
  assert.equal(comp3.accentValue, 'Smart Clean Energy');

  // Every layer retains valid bounds; smart Foley intentionally leaves decorative layers silent.
  assert.ok(scenes.some(scene=>scene.elements.some(e=>!e.soundFx?.enabled)),"Expected selective scoring across generated scenes");
  for (const scene of scenes) {
    assert.ok(scene.elements.some(e=>e.soundFx?.enabled),"Expected at least one smart Foley cue");
    for (const el of scene.elements) {
      assert.ok(el.x >= 0 && el.x + el.width <= 100.1, `Invalid X on ${el.label}`);
      assert.ok(el.y >= 0 && el.y + el.height <= 100.1, `Invalid Y on ${el.label}`);
      assert.ok(el.delay >= 0 && el.delay <= scene.duration, `Invalid delay on ${el.label}`);
      if(el.soundFx?.enabled)assert.ok(el.soundFx.volume<=.55, `Unexpectedly loud automatic cue on ${el.label}`);
    }
  }
});

test('resolveCaptionHighlightIndices matches case-insensitive spoken keywords accurately', () => {
  const idx = resolveCaptionHighlightIndices(
    'Clean energy, clean technology, and a clean future!',
    ['energy', 'future']
  );
  assert.deepEqual(idx, [1, 7]);
});

test('AI composition bypasses legacy layouts, retains exact duration and caption, and animates an editable object', () => {
  const bp = {...makeTestBlueprints()[0], durationSec: 14, endSec: 14, startSec:0, caption:'The object travels across the stage.'};
  const raw = {sceneIndex:0,headline:'Original art',transition:'cut',composition:{background:'#172639',layers:[{label:'Original silhouette',kind:'vector',x:5,y:10,width:30,height:30,color:'#38BDF8',viewBox:[0,0,200,100],paths:[{d:'M 0 0 L 200 0 L 100 100 Z',fill:'#38BDF8',stroke:'none',strokeWidth:0,opacity:1}],motion:[{property:'x',at:0,value:5},{property:'x',at:1,value:60}]}]}};
  const plans = normalizeDirectorPlans([raw],[bp],new Set(),true);
  const [scene] = compileSmartDirectedScenes({blueprints:[bp],plans,uploadedMedia:[],visualStyle:'documentary',enableAutoFoley:false});
  assert.equal(scene.duration,14);assert.equal(scene.caption,bp.caption);assert.equal(scene.backgroundColor,'#172639');assert.equal(scene.elements.length,1);assert.equal(scene.elements[0].label,'Original silhouette');assert.deepEqual(scene.elements[0].vectorForge?.viewBox,[0,0,200,100]);assert.equal(scene.elements[0].motionTracks?.x?.[1].value,60);
});
