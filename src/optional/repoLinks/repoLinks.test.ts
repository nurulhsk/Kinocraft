import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DESIGN_WORLDS, REPO_LINK_CAPABILITIES, TRANSITION_PRESETS, applyCameraTransitionPlan, combinedProductionPlan, cueTransitionPlan, enhanceGeneratedScenes, fixQualityIssues, qualityGateSummary, repoCapabilitySummary, sceneQualityGate } from './index';
import type { Scene } from '../../types/studio';

const scene = (caption: string, duration = 4): Scene => ({
  id: caption.slice(0, 8), caption, duration, backgroundColor: '#123',
  transition: 'fade', elements: [],
} as unknown as Scene);

test('14 working repos are mapped direct, Duix/CogVideo removed', () => {
  assert.equal(REPO_LINK_CAPABILITIES.length, 14);
  assert.ok(!REPO_LINK_CAPABILITIES.some(r => /duix|cogvideo/i.test(r.repo)));
  assert.ok(REPO_LINK_CAPABILITIES.every(r => r.enabled === false));
  assert.ok(REPO_LINK_CAPABILITIES.every(r => r.url.startsWith('https://github.com/')));
});

test('cue plan is pure metadata and never mutates scenes', () => {
  const scenes = [scene('At 30 meters the light fades'), scene('At 1000 meters sunlight is gone forever'), scene('On Mars it would still be shallow')];
  const before = JSON.stringify(scenes);
  const plan = cueTransitionPlan(scenes);
  assert.equal(plan.length, 3);
  assert.equal(plan[0].transitionIn, null);
  assert.ok(plan[1].transitionIn && plan[2].transitionIn);
  assert.equal(JSON.stringify(scenes), before);
  assert.match(repoCapabilitySummary(scenes), /pipeline/);
});

test('combined plan gathers the tools in order', () => {
  const plan = combinedProductionPlan([
    { repo: 'a/one', capability: 'camera', plan: 'Scene 1: slow-push' },
    { repo: 'b/two', capability: 'cues', plan: 'Scene 1: enter@f0' },
  ], 3);
  assert.match(plan, /Scenes read: 3/);
  assert.match(plan, /Repo tools included: 2 of 14/);
  assert.ok(plan.indexOf('a/one') < plan.indexOf('b/two'));
  assert.match(plan, /PulseCut scene building was not changed/);
  assert.match(combinedProductionPlan([], 0), /No repo tools in this plan yet/);
});

test('apply plan sets transition, background never moves, originals untouched', () => {
  const scenes = [scene('Meet the team'), scene('At 1000 meters sunlight is gone forever'), scene('Look inside closer')];
  const before = JSON.stringify(scenes);
  const applied = applyCameraTransitionPlan(scenes);
  assert.equal(JSON.stringify(scenes), before);
  assert.notEqual(applied[0], scenes[0]);
  assert.equal(applied[0].caption, scenes[0].caption);
  assert.equal(applied[0].duration, scenes[0].duration);
  // Depth scene: background never moves (owner 2026-12-24), earned transition in.
  assert.equal(applied[1].cameraMotion?.enabled, false);
  assert.deepEqual(applied[1].cameraMotion?.from, applied[1].cameraMotion?.to);
  assert.ok(applied[1].transition === 'cut' ? applied[1].transitionDuration === 0 : (applied[1].transitionDuration ?? 0) > 0, 'transition only when needed; clean cut has no duration');
  assert.equal(applied[1].transitionSource, 'smart');
  assert.match(applied[1].transitionReason ?? '', /repo-tools:/);
  // Reveal scene: no push-in dragging the background.
  assert.equal(applied[2].cameraMotion?.enabled, false);
  assert.deepEqual(applied[2].cameraMotion?.from, applied[2].cameraMotion?.to);
});

test('apply plan staggers layer delays on cues, locked/hidden untouched', () => {
  const el = (id: string, delay: number, extra: object = {}) =>
    ({ id, delay, zIndex: 1, hidden: false, locked: false, ...extra }) as never;
  const sceneWithLayers = {
    ...scene('A journey down', 4),
    elements: [el('a', 0), el('b', 0.1), el('c', 0.2), el('d', 0.3),
      el('locked', 0.4, { locked: true }), el('hidden', 0.5, { hidden: true })],
  } as Scene;
  const [applied] = applyCameraTransitionPlan([sceneWithLayers]);
  const delayOf = (id: string) => applied.elements.find(e => e.id === id)?.delay ?? -1;
  assert.ok(delayOf('a') < delayOf('b') && delayOf('b') < delayOf('c') && delayOf('c') < delayOf('d'));
  assert.ok(delayOf('d') <= 4 - 0.8);
  assert.equal(delayOf('locked'), 0.4);
  assert.equal(delayOf('hidden'), 0.5);
  assert.equal(sceneWithLayers.elements[0].delay, 0);
});

test('quality gate passes clean scenes and names problem scenes', () => {
  const layer = { id: 'x', label: 'Hero', delay: 0.2, hidden: false } as never;
  const clean = { ...scene('A clean scene', 4), elements: [layer] } as Scene;
  assert.match(qualityGateSummary([clean]), /PASS/);
  const empty = { ...scene('', 4), elements: [] } as unknown as Scene;
  const late = { ...scene('Late layer', 3), transition: 'cut',
    elements: [{ id: 'y', label: 'Late', delay: 5, hidden: false }] } as unknown as Scene;
  const results = sceneQualityGate([clean, empty, late]);
  assert.equal(results[0].ok, true);
  assert.ok(results[1].issues.some(i => /caption/.test(i)));
  assert.ok(results[1].issues.some(i => /no visible layer/.test(i)));
  assert.ok(results[2].issues.some(i => /after the scene ends/.test(i)));
  assert.ok(results[2].issues.some(i => /hard cut/.test(i)));
  assert.match(qualityGateSummary([clean, empty]), /Scene 2:/);
});

test('quality fix repairs safe issues, never invents caption or layers', () => {
  const clean = { ...scene('Clean', 4),
    elements: [{ id: 'x', label: 'Hero', delay: 0.2, hidden: false }] } as unknown as Scene;
  const broken = { ...scene('Broken', 3), transition: 'cut', transitionDuration: 3,
    elements: [{ id: 'y', label: 'Late', delay: 5, hidden: false }] } as unknown as Scene;
  const empty = { ...scene('', 4), elements: [] } as unknown as Scene;
  const fixed = fixQualityIssues([clean, broken, empty]);
  assert.equal(fixed[1].elements[0].delay, 2.2);
  assert.equal(fixed[1].transition, 'cut', 'owner: no dissolve/blur, clean cut stays');
  assert.equal(fixed[1].transitionDuration, 1.5);
  assert.equal(broken.elements[0].delay, 5);
  const remaining = sceneQualityGate(fixed);
  assert.equal(remaining[0].ok, true);
  assert.equal(remaining[1].ok, true);
  assert.equal(remaining[2].ok, false);
  assert.ok(remaining[2].issues.some(i => /caption/.test(i)));
});

test('engine bridge makes scenes visibly different, sync and content untouched', () => {
  const el = (id: string, delay: number) =>
    ({ id, delay, zIndex: 1, hidden: false, locked: false, label: id }) as never;
  const same = (caption: string) => ({
    ...scene(caption, 20), transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [el('a', 0.3), el('b', 1.2)],
  }) as unknown as Scene;
  const input = [same('Forests absorb carbon'), same('Factories produce smoke'), same('Solar versus coal')];
  const { scenes: bridged, enhanced } = enhanceGeneratedScenes(input);
  // No two consecutive scenes share a background, transition or frame.
  for (let i = 1; i < bridged.length; i++) {
    assert.notEqual(bridged[i].backgroundGradient, bridged[i - 1].backgroundGradient);
    // Transition only when caption needs it (owner): clean cut is
    // valid; a non-cut transition must be eased, not jittery-short.
    assert.ok(bridged[i].transition === 'cut' || (bridged[i].transitionDuration ?? 0) >= 0.5, 'smooth eased, not jittery-short');
  }
  assert.ok(bridged.every(s => s.elements.some(e => e.label.startsWith('Director backdrop') || e.label.startsWith('Director background effect'))), 'separate still background/effect layer');
  assert.ok(bridged.every(s => !s.elements.some(e => e.label.startsWith('Repo variety'))));
  assert.ok(bridged.every(s => s.cameraMotion && !s.cameraMotion.enabled), 'background never moves: camera disabled');
  // Caption, duration (voice sync) and engine layer timing/content kept.
  bridged.forEach((s, i) => {
    assert.equal(s.caption, input[i].caption);
    assert.equal(s.duration, 20);
    // Conflicting engine layers suppressed; composition owns frame.
    assert.ok(s.elements.length <= 7); // + brain grade/scrim layers
  });
  assert.equal(enhanced, 3);
  assert.equal(input[0].backgroundType, 'solid'); // originals untouched
  // Re-running replaces variety layers, never stacks them.
  const again = enhanceGeneratedScenes(bridged).scenes;
  assert.equal(
    again[0].elements.filter(e => e.label.startsWith('Director ')).length,
    bridged[0].elements.filter(e => e.label.startsWith('Director ')).length);
});

test('subject visual matches the script line, not a generic template', () => {
  const mk = (caption: string) => ({
    ...scene(caption, 5), transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [{ id: 'h', type: 'heading', label: 'Narration', x: 7, y: 20, width: 86, height: 50, delay: 0, zIndex: 1, hidden: false, locked: false }],
  }) as unknown as Scene;
  const { scenes: bridged } = enhanceGeneratedScenes([
    mk('Bottom trawling is destroying the sea floor'),
    mk('Forests absorb carbon from the sky'),
    mk('A goat grazes in the green field'),
    mk('গাছ আমাদের সম্পদ'),
  ]);
  const labels = bridged.map(s => s.elements.find(e => e.label.startsWith('Director subject'))?.label);
  assert.deepEqual(labels, [
    'Director subject visual: Deep ocean floor',
    'Director subject visual: Forest',
    'Director subject visual: Goat', // named animal draws itself, not generic Animal/cat
    'Director subject visual: Forest',
  ]);
  // Wide text makes room for the subject panel.
  assert.ok((bridged[0].elements.find(e => e.type === 'heading')?.text ?? '').split(/\s+/).length <= 3, 'hero few words');
  // Engine art suppressed; director meaning object owns the frame.
  const illustrated = mk('Forests absorb carbon');
  (illustrated.elements as unknown[]).push(
    { id: 'img', type: 'image', label: 'Art', x: 50, y: 10, width: 40, height: 50, delay: 0, zIndex: 2, hidden: false, locked: false, imageUrl: 'x' });
  const kept = enhanceGeneratedScenes([illustrated]).scenes[0];
  assert.ok(!kept.elements.some(e => e.id === 'img'));
  assert.ok(kept.elements.some(e => e.label.startsWith('Director subject')));
});

test('mismatched engine illustration is replaced by the script subject', () => {
  const art = (kind: string) => ({
    id: kind, type: 'image', label: `Sentence illustration / ${kind} / Hero ${kind}`,
    x: 0, y: 0, width: 100, height: 100, delay: 0, zIndex: 1, hidden: false, locked: false, imageUrl: 'x',
  });
  const mk = (caption: string, kind: string) => ({
    ...scene(caption, 5), transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [art(kind)],
  }) as unknown as Scene;
  const { scenes: bridged } = enhanceGeneratedScenes([
    mk('Forests absorb carbon from the sky', 'ocean-wave'),
    mk('Bottom trawling is destroying the sea floor', 'ocean-wave'),
  ]);
  // Forest line no longer shows ocean art; sea line keeps its art.
  assert.ok(bridged[0].elements.some(e => e.label === 'Director subject visual: Forest'));
  assert.ok(!bridged[0].elements.some(e => e.label.includes('ocean-wave')));
  assert.ok(bridged[1].elements.some(e => e.label === 'Director subject visual: Deep ocean floor'));
});

test('owner verdict: compiled illustration planes stay separate, background still', () => {
  const plane = (id: string, name: string, zIndex: number, extra: object = {}) => ({
    id, type: 'image', label: `Sentence illustration / abstract-arch-sun / ${name}`,
    x: 0, y: 0, width: 100, height: 100, delay: zIndex / 10, zIndex,
    hidden: false, locked: false, imageUrl: 'x', diagram: true, fullBleed: true,
    animation: 'slide-up', loopAnimation: 'float',
    motionTracks: { x: [{ at: 0, value: 0, easing: 'smooth' }, { at: 1, value: 1, easing: 'smooth' }] },
    ...extra,
  });
  const input = {
    ...scene('The promise sounded beautiful, but nobody could prove it.', 5),
    transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [
      plane('bg', 'Setting background', 1),
      plane('mid', 'Setting midground', 2),
      plane('hero', 'Hero abstract-arch-sun', 3, { animation: 'pop', delay: 0.42 }),
      plane('front', 'Foreground and people', 4),
      { id: 'word', type: 'heading', label: 'Sentence illustration / abstract-arch-sun / word',
        text: 'promise', x: 30, y: 20, width: 40, height: 10, delay: 0.3, zIndex: 5,
        hidden: false, locked: false },
    ],
  } as unknown as Scene;
  const out = enhanceGeneratedScenes([input], '16:9').scenes[0];
  const planes = out.elements.filter(e => e.label.startsWith('Sentence illustration /'));
  assert.deepEqual(planes.map(e => e.id), ['bg', 'mid', 'hero', 'front', 'word'],
    'every compiled plane survives as its own layer');
  const [background, , hero] = planes;
  assert.equal(background.animation, 'fade');
  assert.equal(background.exitAnimation, 'none');
  assert.equal(background.loopAnimation, 'none');
  assert.equal(background.motionTracks, undefined, 'background itself never moves');
  assert.ok(background.zIndex < out.elements.find(e => e.label === 'Director background effect v11')!.zIndex,
    'effect layer sits over the still background');
  assert.equal(hero.animation, 'pop', 'object plane keeps its own entrance');
  assert.equal(hero.delay, 0.42, 'object plane keeps its own timing');
  assert.ok(hero.motionTracks?.x?.length, 'object plane keeps its own motion');
  assert.ok(!out.elements.some(e => e.label === 'Director backdrop: poster'),
    'no second baked poster background over the compiled scene');
  assert.ok(!out.elements.some(e => e.label === 'Director headline'),
    'objects + designed word carry it; no unnecessary headline');
});

test('owner verdict: compiled planes keep own drift, no same loop on setting', () => {
  // Live a9351b8: "motion is same in every scene" / all hated.
  // Compiled planes already carry drift tracks; the bridge
  // stacked the same float/bob/sway rotation on every plane,
  // so setting midground, ground and paper grain bobbed too.
  const drift = { x: [{ at: 0, value: 10, easing: 'smooth' }, { at: 1, value: 12, easing: 'smooth' }] };
  const plane = (id: string, name: string, zIndex: number, extra: object = {}) => ({
    id, type: 'image', label: `Sentence illustration / abstract-arch-sun / ${name}`,
    x: 0, y: 0, width: 100, height: 100, delay: 0, zIndex,
    hidden: false, locked: false, imageUrl: 'x', diagram: true, fullBleed: true,
    animation: 'fade', loopAnimation: 'none', motionTracks: drift, ...extra,
  });
  const input = {
    ...scene('The promise sounded beautiful, but nobody could prove it.', 5),
    transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [
      plane('bg', 'Setting background', 1),
      plane('mid', 'Setting midground', 2, { motionTracks: {} }),
      plane('hero', 'Hero abstract-arch-sun', 3),
      plane('ground', 'Foreground and people / Market ground', 4, { motionTracks: {} }),
      plane('basket', 'Foreground and people / Market basket', 5),
      plane('grain', 'Paper grain', 6),
      plane('bare', 'Hero companion', 7, { motionTracks: undefined }),
    ],
  } as unknown as Scene;
  const out = enhanceGeneratedScenes([input], '16:9').scenes[0];
  const byId = (id: string) => out.elements.find(e => e.id === id);
  for (const id of ['mid', 'ground', 'grain']) {
    assert.equal(byId(id)?.loopAnimation, 'none', `${id} setting/effect never bobs`);
  }
  assert.equal(byId('hero')?.loopAnimation, 'none', 'hero keeps own drift, no stacked loop');
  assert.ok(byId('hero')?.motionTracks?.x?.length, 'hero still lives via its drift tracks');
  assert.equal(byId('basket')?.loopAnimation, 'none', 'object with drift gets no second motion');
  assert.ok(byId('bare')?.loopAnimation && byId('bare')?.loopAnimation !== 'none',
    'plane with no motion of its own still gets a living loop');
});

test('wiring: panel + editor bridge import it; PulseCut files never do; Qwen only in its module + bridge + App', () => {
  const root = join(process.cwd(), 'src');
  const walk = (d: string): string[] => readdirSync(d).flatMap(n => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
  for (const f of walk(root)) {
    const src = readFileSync(f, 'utf8');
    // Owner 2026-12-24 assigned Qwen3 4B into PulseCut: the model
    // lives in qwenModel.ts, is applied by the bridge, called by App.
    // The local agent (same assignment, evening) is the model's
    // other host: kinoAgent core + host wiring may name it.
    if (!/qwenModel|pulseBridge|App\.tsx|genProgress|vectorForge(Brain)?\.ts|kinoAgent(Host)?\.ts|\.test\.tsx?$/.test(f))
      assert.doesNotMatch(src, new RegExp('qw'+'en','i'), f);
    const inModule = f.includes(join('src', 'optional', 'repoLinks'));
    const isPanel = f.endsWith('RepoLinksPanel.tsx');
    // Agent host is editor-bridge wiring like App: it fills
    // agent-added objects from the subject library.
    const isEditorBridge = f.endsWith(join('src', 'App.tsx'))
      || f.endsWith(join('src', 'utils', 'kinoAgentHost.ts'));
    // Test files may import the module to guard it (manualEdit
    // preservation of qualityGate fixes); production PulseCut
    // files still never do.
    if (!inModule && !isPanel && !isEditorBridge
      && !/\.test\.tsx?$/.test(f))
      assert.doesNotMatch(src, /optional\/repoLinks|repoCapabilities|cuePlan/, f);
    if (/PulseCut|pulse[A-Z]|offlineDirector/.test(f))
      assert.doesNotMatch(src, /repoLinks|RepoLinksPanel/, f);
  }
});

import { planAutoVideo, autoVideoPlanText, splitScriptLines, layoutForAspect } from './autoVideo';

test('auto-video plan: title + Bengali script -> flat icon scenes, no realistic model', () => {
  const plan = planAutoVideo(
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলে কী হবে?',
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও তার চূড়া পানির প্রায় দুই কিলোমিটার নিচে থাকবে। আরও নিচে নামলে লাল আলো হারিয়ে যায়। সেই অন্ধকারেই আছে টাইটানিকের ধ্বংসাবশেষ।',
  );
  assert.equal(plan.scenes.length, 3);
  assert.match(plan.scenes[0].visual, /Everest/);
  assert.match(plan.scenes[1].visual, /Red light/);
  assert.match(plan.scenes[2].visual, /Titanic/);
  // Caption timing accumulates; every prompt forbids text in the clip.
  assert.equal(plan.scenes[0].captionStartSec, 0);
  assert.ok(plan.scenes[1].captionStartSec > 0);
  assert.ok(plan.scenes.every(s => /Flat/.test(s.visualPrompt) && !/photorealistic/i.test(s.visualPrompt) && s.voiceSec >= 2.5));
  // Her style: icon/illustration/typography, no realistic model.
  assert.equal(plan.provider.status, 'icon-engine');
  assert.match(autoVideoPlanText(plan), /No realistic video model needed/);
  assert.equal(splitScriptLines('এক। দুই।\nতিন।').length, 3);
  // Aspect is the user's choice; layout recomposes, never crops.
  assert.equal(plan.aspect, '16:9');
  assert.match(layoutForAspect('9:16'), /Vertical/);
  assert.match(layoutForAspect('1:1'), /Square/);
  assert.deepEqual(plan.scenes.map(s => s.grammar), ['hook', 'comparison', 'card-list']);
});

import { directAutoVideo, directorStepsText, eventSfxFor, parseDirectorInput } from './director';

test('director: whole script understood, scenes built in-app, quality checked', () => {
  const r = directAutoVideo(
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলে কী হবে?',
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও তার চূড়া পানির প্রায় ২০০০ মিটার নিচে থাকবে। আরও নিচে নামলে লাল আলো হারিয়ে যায়, চারদিকে শুধু গভীর অন্ধকার আর অদ্ভুত আলো। সেই অন্ধকারেই আছে টাইটানিকের ধ্বংসাবশেষ, আর চ্যালেঞ্জার ডিপ ১০৯৩৫ মিটার গভীর।',
    '16:9',
  );
  assert.equal(r.scenes.length, 3);
  assert.match(r.plan.understanding.topic, /Everest/);
  assert.equal(r.plan.scenes[0].grammar, 'hook');
  assert.ok(r.scenes.every(s => s.elements.some(e => e.zIndex >= 3)));
  assert.ok(r.scenes.every(s => s.caption.length > 0));
  assert.ok(r.scenes.flatMap(s => s.elements).some(e => e.soundFx?.enabled));
  assert.equal(r.plan.audio.duckUnderVoice, true);
  assert.match(directorStepsText(r), /Understood the whole/);
  assert.match(r.quality.join(' '), /PASS|added|checked/);
});

test('director: different topic gives different scenes; SRT timings kept; aspect recomposes', () => {
  const script = 'গাছ আমাদের অক্সিজেন দেয়। একটি বড় গাছ বছরে ২১ কেজি কার্বন শোষণ করে, ছায়া দেয়, বৃষ্টি আনে। তাহলে আজই একটি গাছ লাগাই?';
  const h = directAutoVideo('গাছ কেন দরকার?', script, '16:9');
  const v = directAutoVideo('গাছ কেন দরকার?', script, '9:16');
  assert.notEqual(h.plan.understanding.topic, 'Everest underwater');
  assert.ok(h.plan.scenes.some(s => s.grammar === 'card-list' || s.grammar === 'question'));
  const heroH = h.scenes[0].elements.find(e => e.label.startsWith('Director subject'));
  const heroV = v.scenes[0].elements.find(e => e.label.startsWith('Director subject'));
  assert.ok(heroH && heroV && heroH.x !== heroV.x, 'layout recomposes per aspect');
  const srt = parseDirectorInput('1\n00:00:00,000 --> 00:00:03,500\nপ্রথম লাইন।\n\n2\n00:00:03,500 --> 00:00:07,000\nদ্বিতীয় লাইন।');
  assert.equal(srt.source, 'srt');
  assert.equal(srt.lines[1].startSec, 3.5);
});

test('director audio rule: BGM from script mood, SFX only on synced beats', () => {
  const deep = directAutoVideo('গভীর সমুদ্র', 'সমুদ্রের গভীর অন্ধকারে অদ্ভুত আলো জ্বলে।', '16:9');
  assert.equal(deep.plan.audio.trackId, 'track-ambient-glass');
  const plain = directAutoVideo('সহজ কথা', 'আজ আমরা একটি সহজ বিষয় বুঝব।', '16:9');
  const plainSfx = plain.scenes.flatMap(s => s.elements).filter(e => e.soundFx?.enabled);
  assert.equal(plainSfx.length, 0, 'no synced event -> no random SFX');
  assert.match(plain.plan.scenes[0].audioCues[0], /No SFX/);
});

test('director preserves SRT caption timing exactly (PulseCut sync source untouched)', () => {
  const srt = '1\n00:00:00,000 --> 00:00:03,500\nসমুদ্রের নিচে এভারেস্ট।\n\n2\n00:00:03,500 --> 00:00:07,250\nলাল আলো হারিয়ে যায়।';
  const r = directAutoVideo('পরীক্ষা', srt, '16:9');
  assert.equal(r.scenes[0].caption, 'সমুদ্রের নিচে এভারেস্ট।');
  assert.equal(r.scenes[0].duration, 3.5);
  assert.equal(r.scenes[1].caption, 'লাল আলো হারিয়ে যায়।');
  assert.equal(r.scenes[1].duration, 3.8);
  assert.equal(r.plan.scenes[1].startSec, 3.5);
});

import { renderContract } from './director';
test('render contract: platform, loudness, caption sync verify (ffmpeg-skill idea, no dependency)', () => {
  const r = directAutoVideo('পরীক্ষা', 'একটি লাইন।', '9:16');
  const c = renderContract(r.plan);
  assert.equal(c.width, 720); assert.equal(c.height, 1280);
  assert.equal(c.loudnessTargetLufs, -14);
  assert.ok(c.verify.some(v => /caption/.test(v)));
});

test('director SFX are created for named events only, never decorative', () => {
  assert.equal(eventSfxFor('সমুদ্রে ডুবিয়ে দিলে কী হবে')?.preset, 'pro-water-splash');
  assert.equal(eventSfxFor('ভোরে পাখি ডাকে')?.preset, 'pro-bird-chirp');
  assert.equal(eventSfxFor('বৃষ্টি নামল')?.preset, 'pro-rain-patter');
  assert.equal(eventSfxFor('আজ আমরা একটি সহজ বিষয় বুঝব'), null);
  // Absent/non-event lines name no sounding event, however
  // loudly the absent thing is named; a rescued line sounds.
  for (const line of ['The bell almost rang, but the rope snapped.', 'She dreamed the thunder cracked over the hills.', 'The rain nearly fell, then the clouds moved on.', 'Imagine a bell ringing over the sleeping harbour.', 'The dog did not bark at the gate.'])
    assert.equal(eventSfxFor(line), null, line);
  assert.equal(eventSfxFor('The rain hammered the tin roof all night.')?.preset, 'pro-rain-patter');
  assert.equal(eventSfxFor('bell')?.preset, 'pro-bike-bell', 'bare model phrase still maps');
  const r = directAutoVideo('পরীক্ষা', 'ভোরে পাখি ডাকে, বাতাস বয়। আজ আমরা একটি সহজ বিষয় বুঝব।', '16:9');
  const presets = r.scenes.flatMap(s2 => s2.elements).filter(e => e.soundFx?.enabled).map(e => e.soundFx!.preset);
  assert.deepEqual(presets, ['pro-bird-chirp'], 'one named-event SFX, none decorative');
  assert.match(r.plan.scenes[0].audioCues[0], /bird chirp.*পাখি/);
  assert.match(r.plan.scenes[1].audioCues[0], /No SFX/);
});

import { chooseDesignWorld, DIRECTOR_GRID } from './director';
test('director design worlds: script chooses its own style, never one copied style', () => {
  const deep = directAutoVideo('সমুদ্রের নিচে এভারেস্ট', 'সমুদ্রের গভীর অন্ধকারে অদ্ভুত আলো জ্বলে। টাইটানিকের ধ্বংসাবশেষ সেখানে ঘুমিয়ে আছে।', '16:9');
  const nature = directAutoVideo('গ্রামের গাছ', 'গ্রামের বড় গাছ পাখিদের বাড়ি। নদীর পাশে গাছ ছায়া দেয়, বন বাঁচায়।', '16:9');
  const money = directAutoVideo('টাকার হিসাব', 'কোম্পানির লাভ বেড়েছে ৪০ শতাংশ, বাজারে টাকার বৃদ্ধি স্পষ্ট। তথ্য বলছে growth থামেনি।', '16:9');
  const kids = directAutoVideo('ছোটদের মজার খেলা', 'শিশুদের জন্য মজার খেলা। বাচ্চারা হাসে আর খেলে।', '9:16');
  const ids = [deep, nature, money, kids].map(r => r.plan.designWorld.id);
  assert.equal(new Set(ids).size, 4, `different scripts, different worlds: ${ids.join(', ')}`);
  assert.equal(deep.plan.designWorld.id, 'dark-cinematic');
  assert.equal(nature.plan.designWorld.id, 'nature-organic');
  assert.equal(money.plan.designWorld.id, 'swiss-grid');
  assert.equal(kids.plan.designWorld.id, 'playful-sticker');
  // Reference-like bold explainer is not the default for a plain script.
  assert.notEqual(chooseDesignWorld('সহজ কথা', 'আজ আমরা একটি সহজ বিষয় বুঝব।').world.id, 'bold-explainer');
  assert.match(directorStepsText(deep), /Design world for THIS script/);
});

test('director layout grid: margins/padding matched, native per aspect, objects fitted', () => {
  const script = 'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও চূড়া পানির ২০০০ মিটার নিচে থাকবে। আরও নিচে লাল আলো হারিয়ে যায়, অন্ধকার আর অদ্ভুত আলো।';
  for (const aspect of ['16:9', '9:16', '1:1'] as const) {
    const r = directAutoVideo('সমুদ্রের নিচে এভারেস্ট', script, aspect);
    const margin = aspect === '9:16' ? DIRECTOR_GRID.marginVertical : DIRECTOR_GRID.margin;
    for (const scene of r.scenes) {
      for (const e of scene.elements) {
        if (e.type === 'pattern-visual' || e.label.startsWith('Director letterbox') || e.label.startsWith('Director subject visual') || e.label.startsWith('Director backdrop')) continue; // backdrop is the full-frame background layer // illustration bleeds in the one whole frame
        assert.ok(e.x >= margin - 0.01, `${aspect} ${e.label} x=${e.x} inside left margin`);
        assert.ok(e.x + e.width <= 100 - margin + 0.01, `${aspect} ${e.label} right edge ${e.x + e.width}`);
        assert.ok(e.y >= DIRECTOR_GRID.top - 0.01, `${aspect} ${e.label} top`);
        assert.ok(e.y + e.height <= DIRECTOR_GRID.contentBottom + 0.01, `${aspect} ${e.label} above caption zone`);
      }
    }
  }
  // Native landscape: headline in left column, object in right column.
  const land = directAutoVideo('সমুদ্রের নিচে এভারেস্ট', script, '16:9');
  const head = land.scenes[0].elements.find(e => e.label === 'Director headline')!;
  const art = land.scenes[0].elements.find(e => e.label.startsWith('Director subject'))!;
  assert.ok(head.x + head.width <= art.x, 'landscape split: text left, object right, no overlap');
  // Object keeps its own aspect in the frame (not stretched): 480x300 art.
  const frameAspect = 16 / 9;
  const objectAspect = (art.width / 100 * frameAspect) / (art.height / 100);
  assert.ok(Math.abs(objectAspect - 1.6) < 0.05, `object aspect ${objectAspect} ≈ 1.6`);
  // Native vertical: stacked, object below headline, full content width zone.
  const vert = directAutoVideo('সমুদ্রের নিচে এভারেস্ট', script, '9:16');
  const vHead = vert.scenes[0].elements.find(e => e.label === 'Director headline')!;
  const vArt = vert.scenes[0].elements.find(e => e.label.startsWith('Director subject'))!;
  assert.ok(vArt.y >= vHead.y + vHead.height, 'vertical stacked: object below headline');
  assert.notEqual(art.x, vArt.x, 'landscape is its own composition, not a conversion');
});

test('director one frame: illustration in the scene, no inner card frame', () => {
  const r = directAutoVideo('সমুদ্রের নিচে এভারেস্ট',
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও চূড়া পানির ২০০০ মিটার নিচে থাকবে।', '16:9');
  const art = r.scenes[0].elements.find(e => e.label.startsWith('Director subject'))!;
  assert.ok(art.width >= 40, `object large in the one frame, width=${art.width}`);
  assert.ok(art.x >= 0 && art.x + art.width <= 100 && art.width < 100, 'separate object fitted with margin, not full-frame bleed');
  const backdrop = r.scenes[0].elements.find(e => e.label.startsWith('Director backdrop'))!;
  assert.ok(backdrop.width === 100 && backdrop.height === 100, 'backdrop background bleeds full frame');
  const svg = decodeURIComponent(art.imageUrl!.split(',')[1]);
  assert.ok(!svg.includes('rx="30" fill="#FFFFFF"'), 'no white card panel around the object');
});

test('director long video: quality and variety hold at long duration', () => {
  const topics = [
    'সমুদ্রের গভীর অন্ধকারে অদ্ভুত আলো জ্বলে।',
    'গ্রামের গাছ পাখিদের বাড়ি, নদীর পাশে ছায়া দেয়।',
    'কোম্পানির লাভ বেড়েছে ৪০ শতাংশ, বাজারে বৃদ্ধি স্পষ্ট।',
    'স্কুলে ছাত্ররা বই পড়ে, শিক্ষক শেখান।',
    'মহাকাশে তারা জ্বলে, চাঁদ ঘোরে।',
    'বৃষ্টি নামলে নদী ভরে ওঠে।',
    'প্রথমে বীজ, তারপর চারা, শেষে বড় গাছ।',
    'কেন আকাশ নীল দেখায়?',
  ];
  const lines = Array.from({ length: 240 }, (_, i) => topics[i % topics.length]);
  const t0 = Date.now();
  const r = directAutoVideo('লম্বা ভিডিও', lines.join(' '), '16:9');
  const ms = Date.now() - t0;
  assert.equal(r.scenes.length, 240);
  assert.ok(r.plan.totalSec > 600, `long runtime planned: ${r.plan.totalSec}s`);
  assert.ok(ms < 15000, `planning 240 scenes bounded (parallel-load tolerant): ${ms}ms`);
  // Every scene, start to end, gets a hero visual for its own line.
  assert.ok(r.scenes.every(s => s.elements.some(e => e.zIndex >= 3 && e.type !== 'pattern-visual')));
  assert.ok(r.scenes.every(s => s.caption.length > 0));
  // Variety inside one consistent world: tones and grammars rotate.
  assert.ok(new Set(r.scenes.map(s => s.backgroundGradient)).size >= 3);
  assert.ok(new Set(r.plan.scenes.map(s => s.grammar)).size >= 4);
  // No random SFX anywhere in the long run: only named-event presets.
  const sfxScenes = r.scenes.filter(s => s.elements.some(e => e.soundFx?.enabled));
  assert.ok(sfxScenes.every(s => /বৃষ্টি|পাখি|সমুদ্র|নদী|টাকা/.test(s.caption)));
});

import { extractMeaning, understandScript } from './director';
test('semantic director: meaning extracted and shown, scene composed from it', () => {
  const m = extractMeaning('সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও চূড়া পানির ২০০০ মিটার নিচে থাকবে।');
  assert.equal(m.subject, 'Everest underwater');
  assert.equal(m.relation, 'under');
  assert.equal(m.action, 'sinks');
  assert.deepEqual(m.numbers, [2000]);
  const cmp = extractMeaning('এভারেস্টের চেয়ে চ্যালেঞ্জার ডিপ বেশি গভীর, ১০৯৩৫ মিটার বনাম ৮৮৪৯ মিটার।');
  assert.equal(cmp.intent, 'comparison');
  const whole = understandScript('সমুদ্রের নিচে এভারেস্ট', ['কী হবে?', 'আরও নিচে নামলে অন্ধকার।', 'সবচেয়ে গভীরে টাইটানিক।']);
  assert.match(whole.structure, /descent|question/);
  const r = directAutoVideo('সমুদ্রের নিচে এভারেস্ট',
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলে কী হবে? আরও নিচে নামলে লাল আলো হারিয়ে যায়।', '16:9');
  assert.match(directorStepsText(r), /Whole script: for general viewers/);
  assert.match(directorStepsText(r), /Scene 1 means: Everest underwater sinks under/);
  assert.ok(r.plan.scenes.every(s => s.meaning.summary.length > 5));
});

test('object variants: same script, fresh seed = different objects; repeats vary', () => {
  const script = 'গ্রামের বড় গাছ পাখিদের বাড়ি। নদীর পাশে গাছ ছায়া দেয়। বনের গাছ বাতাস পরিষ্কার রাখে।';
  const art = (r: ReturnType<typeof directAutoVideo>) =>
    r.scenes.flatMap(s => s.elements.filter(e => e.imageUrl && e.label.startsWith('Director subject')).map(e => e.imageUrl)); // objects only; backdrop may repeat as background continuity
  const a = directAutoVideo('গ্রামের গাছ', script, '16:9', 1);
  const b = directAutoVideo('গ্রামের গাছ', script, '16:9', 2);
  assert.notDeepEqual(art(a), art(b), 're-creating must not copy the same objects');
  assert.equal(new Set(art(a)).size, art(a).length, 'same subject never renders identically twice');
});

test('holdout generality: unknown topics still get designed heroes, no substring traps', () => {
  // Topics never used in development; system must generalise, not be tuned.
  for (const [title, script] of [
    ['ক্রিকেট ফাইনাল', 'শেষ ওভারে ছয় রান দরকার ছিল। ব্যাটসম্যান বলটা বাইরে পাঠিয়ে দিল। দর্শকরা চিৎকার করে উঠল।'],
    ['হারানো বিড়াল', 'বিড়ালটা কাল থেকে বাড়ি ফেরেনি। পাড়ার গলিতে খুঁজেছি। সন্ধ্যায় দরজায় ডাক দিল।'],
    ['শীতের সকাল', 'কুয়াশায় রাস্তা দেখা যায় না। ঠান্ডা হাওয়ায় হাত জমে আসে। চায়ের দোকানে ভিড়।'],
  ] as const) {
    const r = directAutoVideo(title, script, '16:9', 1);
    assert.ok(r.scenes.every(s => s.elements.some(e => e.zIndex >= 3 && e.type !== 'pattern-visual')),
      `${title}: every scene has a hero`);
    assert.ok(r.scenes.some(s => s.elements.some(e => e.imageUrl)), `${title}: subject art present`);
  }
  // খেলাম (ate) is not খেলা (play); এক ঘণ্টা (one hour) is not a bell.
  const plain = directAutoVideo('সহজ কথা', 'আজ সকালে হাঁটলাম। বাড়ি ফিরে চা খেলাম। এক ঘণ্টা বিশ্রাম নিলাম।', '16:9', 1);
  assert.notEqual(plain.plan.designWorld.id, 'playful-sticker');
  assert.ok(!plain.scenes.some(s => s.elements.some(e => e.soundFx?.preset === 'pro-bike-bell')));
});

test('repeat Make is unmistakably different in first scene (owner: as it is)', () => {
  const script = 'সকালে ঘুম থেকে উঠে দেখি দরজার চাবিটা কোথাও নেই। টেবিলের নিচে খুঁজলাম। শেষে জানালার পাশে রোদে চকচক করছে সেই চাবি।';
  const a = directAutoVideo('হারানো চাবি', script, '16:9', 12345);
  const b = directAutoVideo('হারানো চাবি', script, '16:9', 67890, a.plan.designWorld.id);
  assert.notEqual(b.plan.designWorld.id, a.plan.designWorld.id, 'previous world excluded on repeat');
  const first = (r: ReturnType<typeof directAutoVideo>) => JSON.stringify(r.scenes[0].elements.map(e => [e.type, e.x, e.y, e.bgColor, e.imageUrl]));
  assert.notEqual(first(a), first(b), 'first scene visibly different, not subtle variant');
});

test('director inside PulseCut: world from captions, sync exact, no script needed', () => {
  // Audio-first flow: Whisper SRT cues -> PulseCut scenes (caption+duration
  // from audio) -> bridge. Director must work from captions alone.
  const mk = (caption: string, duration: number) => ({
    ...scene(caption, duration), transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [{ id: 'h', type: 'heading', label: 'Narration', x: 7, y: 20, width: 60, height: 30, delay: 0, zIndex: 1, hidden: false, locked: false }],
  }) as unknown as Scene;
  const input = [mk('সকালে দরজার চাবিটা কোথাও নেই', 3.2), mk('জানালার পাশে রোদে চকচক করছে চাবি', 2.8)];
  const r = enhanceGeneratedScenes(input);
  assert.ok(r.worldName.length > 3, 'world chosen from captions');
  r.scenes.forEach((s, i) => {
    assert.equal(s.caption, input[i].caption);
    assert.equal(s.duration, input[i].duration, 'caption-audio sync preserved exactly');
    assert.ok(s.elements.some(e => e.label.startsWith('Director background')), 'world background in main flow');
    assert.ok(s.elements.some(e => e.label.startsWith('Director subject')), 'meaning object in main flow');
  });
});

test('English first: English captions get meaning objects in PulseCut flow', () => {
  const mk = (caption: string, duration: number) => ({
    ...scene(caption, duration), transition: 'cut', backgroundType: 'solid', backgroundColor: '#101820',
    elements: [{ id: 'h', type: 'heading', label: 'Narration', x: 7, y: 20, width: 60, height: 30, delay: 0, zIndex: 1, hidden: false, locked: false }],
  }) as unknown as Scene;
  const r = enhanceGeneratedScenes([
    mk('She lost the house key in the morning', 3.5),
    mk('The river flooded the village road', 3.0),
    mk('Money grows when the market rises', 3.0),
  ]);
  const labels = r.scenes.map(s => s.elements.find(e => e.label.startsWith('Director subject'))?.label);
  assert.deepEqual(labels, ['Director subject visual: Home object', 'Director subject visual: Rain & river', 'Director subject visual: Money']);
});


test('long holdout: every scene directed, distinct, frameless, sync exact (owner: only first 3-4 changed)', () => {
  const topics = [
    'The lighthouse keeper climbed the tower at dawn', 'Waves crashed against the harbour wall',
    'She planted tomato seeds in the spring garden', 'The old train crossed the river bridge slowly',
    'Bees returned to the hive before the rain', 'He repaired the bicycle wheel with careful hands',
    'The library opened its doors to morning readers', 'Snow covered the mountain village overnight',
    'A chef tasted the soup and added salt', 'The rocket rose above the launch pad',
    'Children flew kites over the windy field', 'The doctor listened to the patient heartbeat',
    'Markets fell after the surprising report', 'The cat slept beside the warm window',
    'Engineers tested the new solar panel', 'The river carried leaves toward the sea',
    'She practised piano before the concert', 'The farmer harvested wheat under a hot sun',
    'A submarine explored the silent deep water', 'The teacher explained fractions with a cake',
    'Fog hid the city streets at midnight', 'The goalkeeper saved the final penalty kick',
    'Grandmother told stories beside the fire', 'The phone battery died during the journey',
    'Workers built the bridge across the valley', 'The forest path led to a hidden waterfall',
    'He painted the boat bright blue', 'The exam results surprised every student',
    'Rain filled the dry village pond', 'The astronaut watched Earth from the station',
    'She baked bread for the whole family', 'The market sold mangoes and sweet oranges',
    'A dog chased butterflies in the meadow', 'The clock tower struck twelve at noon',
    'Music drifted from the open cafe door', 'The key turned and the door opened',
  ];
  const mk = (caption: string, i: number) => ({
    ...scene(caption, 3 + (i % 3) * 0.5), id: `holdout-${i}`, transition: 'cut',
    backgroundType: i % 4 === 3 ? 'image' : 'solid', backgroundColor: '#101820',
    backgroundImage: i % 4 === 3 ? 'engine-clip.jpg' : undefined,
    elements: [
      { id: `eng-${i}`, type: 'image', label: 'Engine clip', x: 20, y: 20, width: 60, height: 60, delay: 0, zIndex: 2, hidden: false, locked: false, imageUrl: 'same.jpg' },
      { id: `shape-${i}`, type: 'shape', label: 'Engine shape', x: 0, y: 0, width: 100, height: 100, delay: 0, zIndex: 1, hidden: false, locked: false },
    ],
  }) as unknown as Scene;
  const input = topics.map(mk);
  const { scenes: bridged, enhanced } = enhanceGeneratedScenes(input, '16:9');
  assert.equal(enhanced, topics.length, 'every scene directed start to end');
  const fingerprints = new Set<string>();
  bridged.forEach((s, i) => {
    assert.equal(s.caption, input[i].caption);
    assert.equal(s.duration, input[i].duration, 'sync exact');
    assert.ok(!s.backgroundImage, 'engine background clip replaced');
    assert.ok(!s.elements.some(e => e.id.startsWith('eng-') || e.id.startsWith('shape-')), 'conflicting engine layers suppressed');
    const subject = s.elements.find(e => e.label.startsWith('Director subject'));
    assert.ok(subject, `scene ${i + 1} has meaning object`);
    assert.equal(subject?.diagram, true, 'frameless: no inner card');
    // Owner architecture verdict 2026-12-24: backdrop is the full-frame
    // background layer; the object is a separate transparent layer in
    // its own box (never baked into the background).
    const backdrop = s.elements.find(e => e.label.startsWith('Director backdrop'));
    assert.ok(backdrop && backdrop.width === 100 && backdrop.height === 100, 'backdrop background fills frame');
    assert.ok(subject && subject.id !== backdrop?.id && subject.fullBleed !== true, 'object separate from background');
    assert.ok(!s.elements.some(e => e.label === 'Director kicker'), 'no internal style label on canvas');
    const head = s.elements.find(e => e.type === 'heading');
    assert.ok(!head || head.text !== s.caption, 'headline, when needed, is designed phrase not caption duplicate');
    assert.ok((subject?.delay ?? 9) < s.duration - 0.5, 'object lands on its spoken word inside the line, not a line late');
    fingerprints.add(JSON.stringify([s.backgroundGradient,
      s.elements.map(e => [e.label, e.x, e.y, e.width, e.imageUrl])]));
  });
  assert.equal(fingerprints.size, topics.length, 'no repeated clip: all 36 scenes distinct');
  // Vertical native layout: stacked zones, subject below text.
  const v = enhanceGeneratedScenes(input.slice(0, 3), '9:16').scenes;
  v.forEach(s => {
    const subject = s.elements.find(e => e.label.startsWith('Director subject'));
    assert.ok(subject && s.elements.some(e => e.label.startsWith('Director backdrop') && e.width === 100 && e.height === 100), 'vertical backdrop fills frame, object separate');
  });
});

test('v7 meaning composition: relation subjects, calm transitions', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const input = [
    mk('The lighthouse keeper climbed the harbour wall at dawn'),
    mk('The farmer cut golden wheat in the field'),
    mk('Soft music played inside the small cafe'),
    mk('Then everything went quiet for a while'),
  ];
  const { scenes: b } = enhanceGeneratedScenes(input, '16:9');
  const labels = b.map(s => s.elements.find(e => e.label.startsWith('Director subject'))?.label);
  assert.match(labels[0] ?? '', /Lighthouse/);
  assert.match(labels[1] ?? '', /Farm/);
  assert.match(labels[2] ?? '', /Music|Café/);
  assert.ok(labels.every(Boolean), 'every scene has a visual');
  assert.equal(b[3].transition, 'cut', 'quiet/memory line: clean cut, no blur dissolve (owner 2026-12-24)');
  assert.ok(b.every(s => s.elements.some(e => e.label.startsWith('Director backdrop'))), 'separate backdrop background every scene');
});

test('v8 full-frame living environment, designed typography not script', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const input = [
    mk('If you dropped Mount Everest into the deepest part of the ocean,'),
    mk('its peak would still be 2 km underwater'),
    mk('At 1000 meters the sunlight is gone and creatures make their own light'),
    mk('The farmer cut golden wheat in the field'),
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(input, aspect);
    b.forEach((s, i) => {
      const subj = s.elements.find(e => e.label.startsWith('Director subject'));
      // Separate layers (owner verdict): backdrop background fills
      // the frame; object is its own transparent layer.
      const backdrop = s.elements.find(e => e.label.startsWith('Director backdrop'));
      assert.ok(backdrop && backdrop.x === 0 && backdrop.y === 0 && backdrop.width === 100 && backdrop.height === 100,
        `scene ${i} backdrop background is whole frame`);
      assert.ok(subj && subj.id !== backdrop!.id && subj.fullBleed !== true, `scene ${i} object separate layer`);
      const svg = decodeURIComponent(subj!.imageUrl!.split(',')[1]);
      const backdropSvg = decodeURIComponent(backdrop!.imageUrl!.split(',')[1]);
      assert.match(backdropSvg, /preserveAspectRatio="xMidYMid slice"/);
      assert.match(svg, /<animate/, 'living motion inside scene');
      const head = s.elements.find(e => e.type === 'heading');
      // Composed object scenes need no headline (owner rule:
      // typography only when needed); where type exists it is
      // a few designed words, never the script.
      if (head) {
        assert.ok((head.text ?? '').split(/\s+/).length <= 3, 'hero few words');
        assert.notEqual(head.text, input[i].caption, 'never full script headline');
      }
      assert.equal(s.caption, input[i].caption, 'caption sync untouched');
      assert.equal(s.duration, 4);
    });
    assert.match(b[0].elements.find(e => e.type === 'heading')!.text ?? '', /Everest/);
    assert.match(b[1].elements.find(e => e.type === 'heading')!.text ?? '', /2 km/);
  }
});

test('transitions by meaning, not same dissolve everywhere', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4), transition: 'wipe', elements: [] }) as unknown as Scene;
  const { scenes: b } = enhanceGeneratedScenes([
    mk('If you dropped Mount Everest into the deepest part of the ocean'),
    mk('At 1000 meters sunlight is gone and creatures make their own light'),
    mk('Challenger Deep is almost 11000 meters down, deeper still'),
    mk('We have better maps of Mars than the ocean bottom, compared to instead'),
    mk('The snailfish is the deepest fish ever found'),
  ], '16:9');
  const ts = b.slice(1).map(s => s.transition);
  assert.ok(new Set(ts).size >= 3, `varied by meaning: ${ts.join(',')}`);
  assert.ok(ts.includes('dip-black'), 'chapter/world change earns dip');
  // Background never moves (owner): camera disabled everywhere;
  // framing changes via object/typography placement instead.
  assert.ok(b.every(s => !s.cameraMotion?.enabled), 'background still, no camera move');
  const frames = new Set(b.map(s => JSON.stringify(s.elements.filter(e => /Director (subject|headline)/.test(e.label)).map(e => [e.label, e.x, e.y]))));
  assert.ok(frames.size >= 3, 'object/type framing varies, not same frame');
  const svgViews = b.map(s => {
    const o = s.elements.find(e => e.label.startsWith('Director subject'));
    return o ? `${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.width)}` : 'none';
  });
  assert.ok(new Set(svgViews).size >= 3, `separate object placement/framing varies: ${svgViews.join(' | ')}`);
  // Jitter guard: large layers static, only small SMIL life remains.
  const svg = decodeURIComponent((b[1].elements.find(e => e.label.startsWith('Director subject'))?.imageUrl ?? '').split(',')[1] ?? '');
  assert.ok((svg.match(/<animate/g) ?? []).length <= 8, 'few small animations, no stacked full-frame SMIL');
});

test('layers land on their spoken words, never all at t=0', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut', elements: [] }) as unknown as Scene;
  const { scenes: b } = enhanceGeneratedScenes([
    mk('If you dropped Mount Everest into the deepest part of the ocean'),
    mk('Soft music played inside the small cafe'),
  ], '16:9');
  const head = b[0].elements.find(e => e.type === 'heading')!;
  assert.match(head.text ?? '', /Everest/);
  // Hero anticipates its spoken word and LANDS on it (reveal
  // budget), fully readable with hold — not starting at the cue
  // and half-revealed most of the scene.
  const headReveal = (head.typeMotion?.duration ?? 0)
    + (head.typeMotion?.stagger ?? 0) * Math.max(0, (head.text ?? '').length - 1);
  const land = (head.delay ?? 0) + headReveal;
  assert.ok((head.delay ?? 0) > 0.4 && land > 1.4 && land < 2.6,
    `hero lands on its word, delay=${head.delay} land=${land.toFixed(2)}`);
  assert.ok(4.4 - land >= 0.8, 'landed hero holds');
  const eye = b[0].elements.find(e => e.label === 'Director eyebrow')!;
  assert.ok((eye.delay ?? 9) < (head.delay ?? 0), 'eyebrow before hero');
  const delays = new Set(b[0].elements.map(e => e.delay));
  assert.ok(delays.size >= 3, 'staggered, not single moment');
  assert.equal(b[0].duration, 4.4, 'sync untouched');
});

test('v9 no future-line elements, depth-true light, eyebrow clear, typography varies', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const input = [
    mk('If you dropped Mount Everest into the deepest part of the ocean,'),
    mk('its peak would still be 2 km underwater'),
    mk('At 30 meters the red light is gone and blood would look green'),
    mk('At 1000 meters sunlight is gone and creatures make their own light'),
    mk('The snailfish is the deepest fish ever found'),
    mk('Challenger Deep is almost 11000 meters down'),
    mk('We have better maps of Mars than the ocean bottom'),
  ];
  const { scenes: b } = enhanceGeneratedScenes(input, '16:9');
  const svgOf = (s: Scene) => decodeURIComponent(
    (s.elements.find(e => e.label.startsWith('Director subject'))?.imageUrl ?? '').split(',')[1] ?? '');
  assert.ok(!svgOf(b[0]).includes('2 km'), 'scene 1 must not show next line 2 km');
  assert.match(b[1].elements.find(e => e.type === 'heading')?.text ?? '', /2 km/);
  assert.ok(!b[2].elements.some(e => e.label.includes('relation') && /Forest|leaf/i.test(e.label)),
    'blood-green scene: no wrong leaf relation object');
  for (const i of [3, 4, 5]) {
    const pat = b[i].elements.find(e => e.label.startsWith('Director background effect'));
    assert.equal(pat?.patternKind, 'wave-mesh', `scene ${i + 1} deep: no sun-disc pattern`);
  }
  b.forEach((s, i) => {
    const eye = s.elements.find(e => e.label === 'Director eyebrow');
    const head = s.elements.find(e => e.type === 'heading');
    if (eye && head) assert.ok(eye.y + eye.height < head.y, `scene ${i + 1} eyebrow clear of hero`);
    if (eye) assert.ok(eye.x + eye.width <= 94.5, `scene ${i + 1} eyebrow not clipped`);
    assert.equal(s.caption, input[i].caption, 'sync untouched');
    assert.equal(s.duration, 4.4);
  });
  const positions = new Set(b.map(s => {
    const h = s.elements.find(e => e.type === 'heading')
      ?? s.elements.find(e => e.label.startsWith('Director subject'))!;
    return `${h.x},${h.y}`;
  }));
  assert.ok(positions.size >= 3, `typography placement varies: ${[...positions].join(' | ')}`);
  // A generic first line must not inherit a later subject early.
  const early = enhanceGeneratedScenes([
    mk('Then everything went quiet for a while'),
    mk('The Titanic rests in the dark'),
  ], '16:9').scenes;
  assert.ok(!early[0].elements.some(e => /Titanic/i.test(e.label)), 'no future subject in scene 1');
});

test('blind holdout meaning: unseen topics read as their line, abstract gets no wrong object', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const input = [
    mk('The volcano erupted and lava flowed toward the village'),
    mk('Bees carry pollen from flower to flower'),
    mk('Inside the hive, honey is stored for winter'),
    mk('The old library kept every map of the river'),
    mk('Why does time feel faster as we grow older and wiser?'),
    mk('A train crossed the bridge before the rain arrived'),
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(input, aspect);
    const labels = b.map(s => s.elements.find(e => e.label.startsWith('Director subject'))?.label ?? 'typography-only');
    assert.match(labels[0], /Volcano/, `${aspect} beginning`);
    assert.match(labels[1], /Bee/, `${aspect} middle`);
    assert.match(labels[2], /Bee|Winter/);
    assert.match(labels[5], /Train/, `${aspect} end`);
    assert.ok(!/Volcano|Bee|Titanic/.test(labels[4]), `abstract line no wrong object: ${labels[4]}`);
    b.forEach((s, i) => { assert.equal(s.caption, input[i].caption); assert.equal(s.duration, 4.4); });
  }
});

test('emotion drives palette, type scale and pace inside PulseCut generation', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const lines = [
    'What an amazing, magical wonder the ocean held that morning',
    'Fear gripped the village as danger closed in from the forest',
    'Joy and happy celebration filled the market street',
    'Grief sat beside the empty chair, lonely and lost forever',
    'Anger turned to rage: act now or never, this is a crisis',
    'Calm water flowed slowly past the quiet village',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  const sig = b.map(s => {
    const eye = s.elements.find(e => e.label === 'Director eyebrow');
    const head = s.elements.find(e => e.type === 'heading');
    const grade = s.elements.find(e => e.label === 'Director grade overlay');
    return `${eye?.color ?? grade?.bgColor}|${head?.fontSize ?? 'objects'}|${head?.animDuration ?? ''}|${s.backgroundGradient}|${s.elements.filter(e=>e.label.startsWith('Director subject')).map(e=>e.label).join(',')}`;
  });
  assert.ok(new Set(sig).size === lines.length, 'every emotion scene feels different, not recolored template');
  // Typography only when needed: composed-object scenes may have
  // no headline; pace is checked where type exists, else object
  // entrance pace carries it.
  const pace = (s: Scene) => {
    const head = s.elements.find(e => e.type === 'heading');
    if (head) return (head.typeMotion?.duration ?? 9)
      + (head.typeMotion?.stagger ?? 0) * Math.max(0, (head.text ?? '').length - 1);
    const subj = s.elements.find(e => e.label.startsWith('Director subject'));
    return subj?.animDuration ?? 9;
  };
  assert.ok(pace(b[4]) <= pace(b[3]) + 0.001, `urgent pace not slower than grief: ${pace(b[4])} vs ${pace(b[3])}`);
  b.forEach((s, i) => { assert.equal(s.caption, lines[i]); assert.equal(s.duration, 4.4); });
});

test('v10 safe typography, meaning market, long-video hold', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const lines = [
    'The volcano erupted above the sleeping village at dawn',
    'Joy and happy celebration filled the market street',
    'Money grows when the market rises every single year',
    'At 30 meters the red light is gone from the water',
  ];
  for (const aspect of ['16:9', '9:16', '1:1'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), aspect);
    for (const s of b) {
      for (const el of s.elements.filter(e => e.label.startsWith('Director e') || e.label.startsWith('Director h'))) {
        assert.ok(el.x >= 9 && el.x + el.width <= 91.5, `${aspect} ${el.label} inside safe margin x=${el.x} w=${el.width}`);
      }
      assert.ok(!s.cameraMotion?.enabled, 'background never moves: camera disabled');
      assert.deepEqual(s.cameraMotion?.from, s.cameraMotion?.to, 'no background pan/zoom');
    }
    assert.match(b[1].elements.find(e => e.label.startsWith('Director subject'))?.label ?? '', /Market/);
    assert.match(b[2].elements.find(e => e.label.startsWith('Director subject'))?.label ?? '', /Money/);
  }
  // Long video: 240 scenes, captions/durations untouched, transitions vary
  const topics = ['The river carried the boat past the village', 'Why does the moon change its shape?',
    'Fear spread as the storm broke over the forest', 'She planted seeds and waited for rain',
    'The train crossed the bridge at 90 kilometers an hour', 'Music filled the small cafe at night'];
  const long = Array.from({ length: 240 }, (_, i) => mk(topics[i % topics.length]));
  const { scenes: lb } = enhanceGeneratedScenes(long, '16:9');
  assert.equal(lb.length, 240);
  lb.forEach((s, i) => { assert.equal(s.caption, long[i].caption); assert.equal(s.duration, 4.4); });
  const transitions = new Set(lb.slice(1).map(s => s.transition));
  assert.ok(transitions.size >= 2 && [...transitions].every(t => ['cut','slide','dip-black'].includes(t)), `long video transitions earned, no dissolve/blur: ${[...transitions]}`);
  for (let i = 2; i < lb.length; i++)
    assert.ok(lb[i].transition === 'cut' || !(lb[i].transition === lb[i-1].transition && lb[i].transition === lb[i-2].transition),
      `no non-cut transition 3x running at ${i} (clean cut may repeat: transition only when needed)`);
});

test('v11 motion engines: PulseCut calls each engine only when meaning needs it', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut',
    backgroundType: 'solid', backgroundColor: '#101820', elements: [] }) as unknown as Scene;
  const lines = [
    'Rain hammered the village roofs all night long',
    'At 1000 meters sunlight is gone and creatures make their own light',
    'The ball bounced across the cricket field again',
    'Why does the moon change its shape every month?',
    'This bridge is 500 meters, that one is 900 meters, which is longer?',
    'The rocket launch shook the ground at dawn',
    'She read quietly in the old library corner',
    'India and Japan signed the map agreement together',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  const el = (s: Scene, label: string) => s.elements.find(e => e.label.startsWith(label));
  // Every scene: entrance+easing, composer tracks, depth planes, type motion, camera
  for (const s of b) {
    const head = el(s, 'Director headline');
    if (head) {
      assert.ok(head.typeMotion, 'TypeMotion on headline when typography needed');
      assert.ok(head.depthMotion, 'DepthMotion plane on text');
    }
    assert.ok(!s.cameraMotion?.enabled, 'background never moves: no CameraMotion');
    const subj = s.elements.find(e => e.motionTracks);
    if (subj) assert.ok(subj.depthMotion && subj.easing, 'composer tracks + depth + easing on subject');
  }
  // Particles only where atmosphere is named
  assert.equal(el(b[0], 'Director particles')?.particleForge?.kind, 'rain');
  assert.equal(el(b[1], 'Director particles')?.particleForge?.kind, 'bubbles');
  assert.equal(el(b[6], 'Director particles')?.particleForge?.kind, 'dust');
  assert.ok(!el(b[3], 'Director particles') || el(b[3], 'Director particles')?.particleForge?.kind === 'stars');
  for (const s of b) {
    const p = el(s, 'Director particles')?.particleForge;
    if (p) assert.ok(p.count <= 90, 'particle count capped for low-end');
  }
  // Animated graphic / data / geo only with honest meaning
  assert.equal(el(b[5], 'Director motion graphic')?.graphicKind, 'rocket');
  const data = b.map(s => el(s, 'Director motion graphic')).find(e => e?.graphicKind === 'dm-compare');
  assert.ok(data?.dataMotion?.csv.includes('500') && data.dataMotion.csv.includes('900'),
    'DataMotion uses only numbers from the line');
  const geo = b.map(s => el(s, 'Director motion graphic')).find(e => e?.graphicKind === 'gm-highlight');
  assert.ok(geo?.geoMotion?.csv.includes('India') && geo.geoMotion.csv.includes('Japan'),
    'GeoMotion uses only places named in the line');
  // Number headline counts, question headline focuses
  const numScene = enhanceGeneratedScenes([mk('At 3800 meters the Titanic rests in the dark')], '16:9').scenes[0];
  const numHead = el(numScene, 'Director headline');
  assert.ok(!numHead || numHead.typeMotion?.effect === 'counter', 'number type counts when type is used');
  const qHead = el(b[3], 'Director headline');
  assert.ok(!qHead || qHead.typeMotion?.effect === 'focus', 'question type focuses when type is used');
  // Captions/durations untouched
  b.forEach((s, i) => { assert.equal(s.caption, lines[i]); assert.equal(s.duration, 4.4); });
  // Not every engine forced into every scene
  const particleScenes = b.filter(s => el(s, 'Director particles')).length;
  assert.ok(particleScenes < b.length, 'particles not forced everywhere');
  // Preset library / choreography / dynamics / kinetic timing:
  // growth line gets a fitted scale preset on the subject tracks
  const growth = enhanceGeneratedScenes([mk('The little tree kept growing taller and bigger every year')], '16:9').scenes[0];
  const gSubj = growth.elements.find(e => e.motionTracks?.scale);
  assert.ok(gSubj, 'MotionPresetLibrary measured-growth fitted into subject tracks');
  assert.ok(gSubj!.motionTracks!.scale!.every(k => k.at >= 0 && k.at <= 1), 'preset keys valid in scene window');
  // Headline reveal duration/stagger decided by MotionTiming/TypeKinetic
  for (const s of b) {
    const tm = el(s, 'Director headline')?.typeMotion;
    if (tm) assert.ok(tm.duration >= 0.35 && tm.duration <= 1.4 && tm.stagger > 0,
      'kinetic timing decided, not guessed');
  }
});

test('motion exits by meaning and eyebrow never clips the edge', () => {
  const mk = (caption: string) => ({ ...scene(caption, 4.4), transition: 'cut', elements: [] }) as unknown as Scene;
  const lines = [
    'The stone kept sinking deeper below the dark water',
    'Joy and happy celebration filled the market street',
    'The train journey carried them across the country away',
    'An extraordinarily long and complicated explanation of everything imaginable followed',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), aspect);
    const subj = (i: number) => b[i].elements.find(e => e.label.startsWith('Director subject'));
    assert.equal(subj(0)?.exitAnimation, 'slide-down-out', `${aspect} descent exits downward`);
    for (const s of b) {
      const eye = s.elements.find(e => e.label === 'Director eyebrow');
      if (!eye) continue; // typography only when needed
      assert.ok(eye.x >= 9 && eye.x + eye.width <= 91.01, `${aspect} eyebrow inside margins: ${eye.x}+${eye.width}`);
      assert.ok(eye.fontSize >= 17 && eye.fontSize <= 31, 'eyebrow font fitted, readable');
    }
    b.forEach((s, i) => { assert.equal(s.caption, lines[i]); assert.equal(s.duration, 4.4); });
  }
});

test('owner verdict: no auto dissolve/blur in director worlds or cue presets', () => {
  const banned = ['dissolve', 'blur-dissolve', 'wipe', 'zoom'];
  for (const w of DESIGN_WORLDS) {
    assert.ok(!banned.includes(w.transition), `${w.id} auto transition ${w.transition}`);
    assert.notEqual(w.motion.headline, 'blur-in', `${w.id} headline blur`);
    assert.notEqual(w.motion.hero, 'blur-in', `${w.id} hero blur`);
    assert.notEqual(w.motion.card, 'blur-in', `${w.id} card blur`);
  }
  for (const p of TRANSITION_PRESETS)
    assert.ok(!banned.includes(p.transition), `cue preset ${p.id} ${p.transition}`);
});

import { contrastRatio } from './pulseBrain';
test('owner verdict: eyebrow contrast >=4.5 against the backdrop the eye sees', () => {
  // visible4 proof: teal eyebrow on pale green world was ~2:1
  // because colour was judged against a 0.65-darkened scrim
  // that is really ~0.18 effective. Judge against the raw
  // world gradient stops the scene actually paints.
  const lines = [
    'In a small village, one potter still shapes clay on a spinning wheel.',
    'Now plastic buckets fill the market, and nobody orders clay pots.',
    'If you dropped Mount Everest into the deepest ocean trench',
    'The whale swims beside the boat at dawn',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4.4)), aspect);
    let checked = 0;
    for (const s of b) {
      const eye = s.elements.find(e => e.label === 'Director eyebrow');
      if (!eye) continue; // typography only when needed
      checked++;
      const stops = [...String(s.backgroundGradient ?? '').matchAll(/#[0-9a-fA-F]{6}/g)].map(m => m[0]);
      assert.ok(stops.length >= 1, 'world gradient stops found');
      // Effective backdrop: world darkened ~0.18 by the text bed.
      const eff = stops.map(hex => {
        const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        const d = [7, 7, 13];
        return '#' + c.map((v, i) => Math.round(v + (d[i] - v) * 0.18).toString(16).padStart(2, '0')).join('');
      });
      const worst = Math.min(...eff.map(bg => contrastRatio(eye.color, bg)));
      assert.ok(worst >= 4.4, `${aspect} eyebrow ${eye.text} ${eye.color} contrast ${worst.toFixed(2)} on ${eff.join('/')}`);
    }
    assert.ok(checked >= 1, `${aspect} at least one eyebrow contrast-checked`);
  }
});

import { grammarFor, layoutFor } from './pulseBridge';
test('owner verdict: layout variety — every grammar a different type anchor, no grammar repeat within two scenes', () => {
  // Baseline measured 2026-12-24: a 12-line script gave only 4
  // distinct headline anchors in 16:9 and 3 in 9:16, repeating
  // every 4 scenes — 4 of 5 grammars put type at x=9 (16:9) and
  // all five at x=9/w=82 (9:16). Same frame again and again.
  const grammars = ['poster', 'hero-right', 'hero-left', 'close', 'band'] as const;
  for (const aspect of ['16:9', '9:16', '1:1', '4:5'] as const) {
    const anchors = grammars.map(g => {
      const z = layoutFor(aspect, false, 'side', g);
      assert.ok(z.text.x >= 9 && z.text.x + z.text.width <= 91, `${aspect} ${g} type inside margin`);
      assert.ok(z.text.y + z.text.height <= 82, `${aspect} ${g} type clear of caption reserve`);
      assert.ok(z.kicker.y + z.kicker.height <= z.text.y, `${aspect} ${g} eyebrow disjoint from hero`);
      return `${z.text.x},${z.text.y},${z.text.width}`;
    });
    assert.equal(new Set(anchors).size, grammars.length,
      `${aspect} every grammar must anchor type differently: ${anchors.join(' | ')}`);
  }
  // Meaning still leads when free; recent grammars are not recast.
  assert.equal(grammarFor('hook', 0, false, null, false, []), 'poster');
  assert.equal(grammarFor('number', 3, false, 'band', false, ['poster', 'band']), 'close');
  assert.notEqual(grammarFor('center', 4, false, 'band', false, ['poster', 'band']), 'poster');
  const modes = ['hook', 'side', 'side', 'center', 'side', 'side', 'side', 'center', 'side', 'side', 'side', 'side'] as const;
  const cast: string[] = [];
  modes.forEach((m, i) => cast.push(grammarFor(m, i, i === modes.length - 1,
    (cast[cast.length - 1] as never) ?? null, false, cast as never[])));
  for (let i = 1; i < cast.length; i++) {
    assert.notEqual(cast[i], cast[i - 1], `grammar repeats consecutively at ${i}: ${cast.join(',')}`);
    if (i > 1) assert.notEqual(cast[i], cast[i - 2], `grammar repeats within two scenes at ${i}: ${cast.join(',')}`);
  }
  // End to end: a real 12-line script anchors type at >=5 places
  // in both aspects and never repeats the previous anchor.
  const lines = [
    'Imagine a mountain hidden under the ocean', 'The forest drinks the morning rain',
    'A train crossed the valley before dawn', 'Why does the river bend here?',
    'The village woke under a pale sky', 'A boat waited beside the quiet shore',
    'The factory chimney smoked all winter', 'How deep does the sunlight reach?',
    'A goat grazed in the green field', 'The lighthouse turned over dark water',
    'A market opened in the old town', 'The mountain stood above the clouds',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4)), aspect);
    const anchors = b.map(s => {
      // Typography only when needed (owner 2026-12-24): a
      // composed-object scene may carry no headline; its
      // composition anchor is the subject/relation placement.
      const h = s.elements.find(e => e.label === 'Director headline')
        ?? s.elements.find(e => /-director-(relation|subject)$/.test(e.id))!;
      return `${h.x},${h.y},${h.width}`;
    });
    assert.ok(new Set(anchors).size >= 5, `${aspect} distinct anchors ${new Set(anchors).size}: ${anchors.join(' | ')}`);
    for (let i = 1; i < anchors.length; i++)
      assert.notEqual(anchors[i], anchors[i - 1], `${aspect} anchor repeats at scene ${i}`);
  }
});

import { meaningfulHero, meaningfulEyebrow, calmBackground } from './pulseBridge';
test('owner verdict: hero/eyebrow meaningful and grounded, background calm not harsh', () => {
  // Her exact screenshot line: hero was "There's", eyebrow
  // WHERE IT STARTS — random lifted words, no match to the line.
  const cap = "There's a beautiful word that corporations have";
  assert.equal(meaningfulHero(cap, "There's", 'City skyline'), 'Beautiful Word');
  assert.equal(meaningfulEyebrow(cap, 'WHERE IT STARTS', 'Beautiful Word', 'City skyline'), 'CORPORATIONS');
  // Lone adjective / ungrounded word never heroes.
  assert.equal(meaningfulHero('The river bends under the bridge', 'Beautiful', null), 'River');
  assert.equal(meaningfulHero('The river bends under the bridge', 'Galaxy', null), 'River');
  // Grounded needed words stay.
  assert.equal(meaningfulHero('Mount Everest hides under the ocean', 'Everest', null), 'Everest');
  assert.equal(meaningfulHero('At 1000 meters sunlight is gone', '1000 meters', null), '1000 meters');
  // End to end: no filler hero, no generic eyebrow, calm bg.
  const lines = [cap, 'Imagine a mountain hidden under the ocean',
    'At 1000 meters the sunlight is gone forever', 'The village woke under a pale sky',
    'Why does the river bend here?', 'A market opened in the old town'];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4)), '16:9');
  for (const s of b) {
    const hero = s.elements.find(e => e.label === 'Director headline')?.text ?? '';
    const eye = s.elements.find(e => e.label === 'Director eyebrow')?.text ?? '';
    assert.ok(!/^(there|here|it|this|that|what|beautiful)$/i.test(hero.trim()), `filler hero "${hero}" on "${s.caption}"`);
    assert.ok(!/^(THE OPENING|WHERE IT STARTS|FIRST,? THIS|THE FIRST SCENE|WHAT IT MEANS|THE REVEAL)$/.test(eye.trim()), `generic eyebrow "${eye}" on "${s.caption}"`);
    // Calm: gradient stops close, saturation restrained.
    const stops = [...(s.backgroundGradient ?? '').matchAll(/#[0-9a-f]{6}/gi)].map(m => m[0]);
    assert.equal(stops.length, 2, `gradient stops on "${s.caption}"`);
    const rgb = stops.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const dist = Math.hypot(rgb[0][0] - rgb[1][0], rgb[0][1] - rgb[1][1], rgb[0][2] - rgb[1][2]);
    assert.ok(dist < 110, `harsh gradient fall ${dist.toFixed(0)} on "${s.caption}" ${stops.join('/')}`);
    for (const c of rgb) {
      const sat = (Math.max(...c) - Math.min(...c)) / Math.max(1, Math.max(...c));
      assert.ok(sat < 0.62, `harsh saturation ${sat.toFixed(2)} on "${s.caption}" ${stops.join('/')}`);
    }
  }
  const [ca, cb] = calmBackground('#FFD93D', '#E86A2C');
  assert.notEqual(ca.toLowerCase(), '#ffd93d');
  assert.ok(cb.length === 7);
});

test('owner verdict: scenes compose related elements, not one object', () => {
  // Background a little better, but one illustration per scene is
  // not mandatory: the related things the line names compose
  // together, each landing on its spoken word; unrelated or
  // metaphor things still do not stack.
  const lines = [
    'The boat and the lighthouse stood in the rain',
    'The farmer crossed the bridge to the market in the village',
    'The train carried people through the forest to the city',
    'The market crashed and interest rates rose',
    'Time flies when you are happy',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4)), '16:9');
  const art = (i: number) => b[i].elements.filter(e => /-director-(subject|relation|relation-2)$/.test(e.id));
  assert.equal(art(0).length, 3, `boat+lighthouse+rain compose: ${art(0).map(e => e.label)}`);
  assert.equal(art(1).length, 3, `bridge+market+village compose: ${art(1).map(e => e.label)}`);
  assert.equal(art(2).length, 3, `train+forest+city compose: ${art(2).map(e => e.label)}`);
  // Finance market is not a festival, emotion adjective is not a
  // heart: no illogical extra objects on those lines.
  assert.ok(art(3).length <= 1, `no festival market: ${art(3).map(e => e.label)}`);
  assert.ok(!art(4).some(e => /heart/i.test(e.label ?? '')), 'happy does not draw a heart organ');
  // Composed elements land on their words, staggered, not all at 0.
  const delays = art(0).map(e => e.delay ?? 0);
  assert.ok(Math.max(...delays) > Math.min(...delays), `staggered landings ${delays}`);
  // Zones stay inside the frame and clear of the caption reserve.
  // Primary art is the full-frame world; composed relation
  // elements must sit inside the frame above the caption.
  for (const e of [...art(0), ...art(1), ...art(2)].filter(e => /relation/.test(e.id))) {
    assert.ok(e.x >= 0 && e.x + e.width <= 100.01, `inside frame x ${e.label}`);
    assert.ok(e.y + e.height <= 84, `above caption reserve ${e.label} ${e.y}+${e.height}`);
  }
});

test('owner verdict: clean-concept lines compose, not one lone object or bare type', () => {
  // Her greenwashing list: "Clean energy." drew NOTHING (abstract
  // gate killed solar), "Clean transportation."/"A clean future."
  // matched no subject — sparse type or one object per scene.
  // The named clean concept now composes with its canonical
  // companions; abstract controls stay honest typography.
  const lines = ['Clean energy.', 'Clean technology.', 'Clean transportation.', 'A clean future.',
    'Energy flows where attention goes', "There's a beautiful word that corporations have"];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 3.5)), '16:9');
  const art = (i: number) => b[i].elements.filter(e => /-director-(subject|relation|relation-2)$/.test(e.id));
  for (let i = 0; i < 4; i++)
    assert.equal(art(i).length, 3, `${lines[i]} composes 3 elements: ${art(i).map(e => e.label)}`);
  // Controls judged alone: in sequence they inherit the previous
  // scene's established subject by design (continuity), which is
  // a different behaviour from drawing their own wrong object.
  // The corporations hook is no longer a bare-type control:
  // owner verdict live 9638a16 (one repeating object, several
  // scenes empty) — the hook now composes its topic scene
  // (climate/factory/forest) instead of drawing nothing.
  for (const control of [lines[4]]) {
    const solo = enhanceGeneratedScenes([scene(control, 3.5)], '16:9').scenes[0];
    assert.equal(solo.elements.filter(e => /-director-(subject|relation|relation-2)$/.test(e.id)).length, 0,
      `${control} draws no illogical object`);
  }
});

test('owner verdict: eyebrow never duplicates hero or lifts nonsense; background changes calmly', () => {
  // Probe 2026-12-24 (corporations/clean-energy script): eyebrow
  // duplicated the hero (CLEAN ENERGY/Energy, THE RIVER/River),
  // lifted nonsense (THE BECOME, HONEST ACTUALLY, BUT WAIT), and
  // all 12 backgrounds rested to the same sage #c8d4c8-ish.
  assert.equal(meaningfulEyebrow('Clean energy', 'CLEAN ENERGY', 'Energy', 'Energy'), '');
  assert.equal(meaningfulEyebrow('become particularly fond of', 'THE BECOME', 'Become', null), '');
  assert.equal(meaningfulEyebrow('What would honest energy actually look like?', 'HONEST ACTUALLY', 'Energy', 'Energy'), '');
  assert.equal(meaningfulEyebrow('The river carries plastic past the village', 'THE RIVER', 'River', 'Rain & river'), 'PLASTIC VILLAGE');
  assert.equal(meaningfulEyebrow('The price keeps rising while wages stay still', 'THE PRICE', 'Price', 'Money'), 'WAGES');
  // Rebuild lifts context nouns only, never a sentence fragment
  // or an absent thing (probe 2026-12-24: RUN SUMMER, FROZE
  // OVERNIGHT, SINGLE LIT, BURNT TAUGHT, FORTY TREES, BRIDGE
  // CHILDREN over a line with no bridge, WATER SINGLE over a
  // line with no electricity).
  assert.equal(meaningfulEyebrow('The well had run dry by the end of summer', 'THE WELL', 'Well'), 'SUMMER');
  assert.equal(meaningfulEyebrow('The lake froze overnight and the boats stayed locked in ice', 'THE LAKE', 'Lake'), 'BOATS ICE');
  assert.equal(meaningfulEyebrow('A single candle lit the room during the storm', 'THE CANDLE', 'Candle'), 'ROOM STORM');
  assert.equal(meaningfulEyebrow('One burnt batch taught the baker to watch the oven', 'THE BATCH', 'Batch'), 'BAKER OVEN');
  assert.equal(meaningfulEyebrow('She planted forty mango trees along the road', 'THE MANGO', 'Mango'), 'TREES ROAD');
  assert.equal(meaningfulEyebrow('Without a bridge, children crossed the river by boat to reach school', 'THE RIVER', 'River'), 'CHILDREN BOAT');
  assert.equal(meaningfulEyebrow('But her pots keep water cool without a single drop of electricity', 'BUT WAIT', 'Pots'), 'WATER');
  const lines = ["There's a beautiful word that corporations have", 'become particularly fond of',
    'Clean energy', 'It sounds like a promise of a better future',
    'Solar panels on every roof, wind turning over green fields',
    'But the advertisement never shows the factory behind it',
    'The price keeps rising while wages stay still',
    'A family counts coins at the kitchen table',
    'The river carries plastic past the village',
    'Children breathe the smoke near the road',
    'What would honest energy actually look like?', 'It would start with telling the truth'];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 3.2)), '16:9');
  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  let prev: number[] | null = null;
  for (const s of b) {
    const eye = s.elements.find(e => e.label === 'Director eyebrow')?.text ?? '';
    const hero = s.elements.find(e => e.label === 'Director headline')?.text ?? '';
    if (eye) {
      const heroWords = new Set(hero.toLowerCase().split(/\s+/).map(w => w.replace(/s$/, '')));
      assert.ok(!eye.toLowerCase().split(/\s+/).some(w => heroWords.has(w.replace(/s$/, ''))),
        `eyebrow "${eye}" duplicates hero "${hero}" on "${s.caption}"`);
      assert.ok(!/\b(become|actually|particularly|fond|like|while|near|past|behind|every)\b/i.test(eye),
        `nonsense eyebrow "${eye}" on "${s.caption}"`);
    }
    const stops = [...(s.backgroundGradient ?? '').matchAll(/#[0-9a-f]{6}/gi)].map(m => m[0]);
    assert.equal(stops.length, 2);
    const [a, c] = stops.map(rgb);
    const fall = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
    assert.ok(fall < 110, `harsh gradient fall ${fall.toFixed(0)} on "${s.caption}"`);
    const sat = (Math.max(...a) - Math.min(...a)) / Math.max(1, Math.max(...a));
    assert.ok(sat < 0.62, `harsh saturation ${sat.toFixed(2)} on "${s.caption}"`);
    if (prev) {
      const dist = Math.hypot(a[0] - prev[0], a[1] - prev[1], a[2] - prev[2]);
      assert.ok(dist >= 30, `background barely changes (${dist.toFixed(0)}) at "${s.caption}"`);
    }
    prev = a;
  }
  // Lines with no meaningful context carry no eyebrow layer at all.
  assert.ok(!b[1].elements.some(e => e.label === 'Director eyebrow'), 'no blank eyebrow layer');
  assert.ok(!b[2].elements.some(e => e.label === 'Director eyebrow'), 'clean energy: hero alone, no duplicate eyebrow');
});

test('owner verdict: a line naming its own subject does not inherit the previous object', () => {
  // Probe 2026-12-24: "A candle burned in the small home" then
  // "The boat crossed the river at dawn" drew Candle as primary
  // art AND hero — genericProductLine treated "the boat" as the
  // established craft's product. Illogical object, unrelated to
  // the line. The line's own named subject wins.
  const lines = ['A candle burned in the small home', 'The boat crossed the river at dawn'];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 3.2)), '16:9');
  const art = b[1].elements.filter(e => /-director-(subject|relation|relation-2)$/.test(e.id));
  assert.ok(art.some(e => /Boat/.test(e.label ?? '')), `boat drawn: ${art.map(e => e.label)}`);
  assert.ok(!art.some(e => /Candle/.test(e.label ?? '')), `no inherited candle: ${art.map(e => e.label)}`);
  const hero = b[1].elements.find(e => e.label === 'Director headline')?.text ?? '';
  assert.ok(!/candle/i.test(hero), `hero is not the previous object: ${hero}`);
});

test('owner verdict: subject lands on its word; composed objects need no headline', () => {
  // 2026-12-24 evening: no word-level relation (subject arrived
  // at fixed 0.15s before the line named it) and much typography
  // unnecessary — single object + typography will not do; many
  // layers/objects as needed, typography only when needed.
  const lines = [
    'After the long winter the boat finally reached the lighthouse',
    'The train carried people through the forest to the city',
    "There's a beautiful word that corporations have",
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4)), '16:9');
  const subj = b[0].elements.find(e => /-director-subject$/.test(e.id))!;
  assert.ok((subj.delay ?? 0) > 0.5,
    `subject waits for its spoken word, not fixed 0.15s: delay=${subj.delay} ${subj.label}`);
  // Composed multi-object scene (train+forest+city): objects
  // carry it, no headline/eyebrow naming an object again.
  const art = b[1].elements.filter(e => /-director-(subject|relation|relation-2)$/.test(e.id));
  assert.ok(art.length >= 2, `composed objects: ${art.map(e => e.label)}`);
  assert.ok(!b[1].elements.some(e => e.label === 'Director headline'),
    'no unnecessary headline over composed objects');
  assert.ok(!b[1].elements.some(e => e.label === 'Director eyebrow'),
    'no unnecessary eyebrow over composed objects');
  // The corporations line now composes objects (climate +
  // factory + forest), so it needs no headline either; an
  // honest typography scene (no object) keeps its headline.
  const typoScene = enhanceGeneratedScenes(
    [scene('Patience is a quiet strength', 4)], '16:9').scenes[0];
  assert.ok(typoScene.elements.some(e => e.label === 'Director headline'),
    'typography stays where it is the information');
  // Background layer itself never moves: no depth parallax on it.
  for (const s of b) {
    const bg = s.elements.find(e => /-director-pattern$/.test(e.id));
    assert.ok(!bg?.depthMotion, 'background has no depth motion');
  }
});

test('owner verdict: caption interaction inside scene, many objects, type only when needed', () => {
  // 2026-12-24: PulseCut makes scenes by pause/caption, but
  // inside the scene there was no interaction by caption/words,
  // no word level; one object + background held the whole line.
  const lines = [
    'The boat crossed the river past the village, the market and the lighthouse',
    'The boat sank deeper until the light disappeared',
    'First the seed sprouts, then the tree grows, and finally the forest returns',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4.4)), '16:9');
  const objects = (s: typeof b[number]) => s.elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  // Many named things = many separate object layers, each
  // entering on/near its spoken word in word order, readable
  // before the cut (never last-half-second arrivals).
  const many = objects(b[0]);
  assert.ok(many.length >= 4, `many objects: ${many.map(e => e.label)}`);
  for (const e of many) assert.ok((e.delay ?? 0) <= 4.4 - 0.85,
    `${e.label} lands readable, delay=${e.delay}`);
  const boat = many.find(e => /Boat/.test(e.label))!;
  const village = many.find(e => /Village/.test(e.label))!;
  assert.ok((boat.delay ?? 9) < (village.delay ?? 0),
    'objects enter in spoken-word order');
  // No headline over the composed objects.
  assert.ok(!b[0].elements.some(e => e.label === 'Director headline'));
  // Interaction beat: the boat answers "sank" mid-line (scale/
  // rotation track), and a headline that only names the object
  // ("Boat" over the boat) is dropped as unnecessary type.
  const sank = objects(b[1])[0];
  assert.ok(sank.motionTracks?.scale?.length || sank.motionTracks?.rotation?.length,
    'subject reacts on the change-verb word');
  assert.ok(!b[1].elements.some(e => e.label === 'Director headline'),
    'duplicate-object headline dropped');
  // Sequence line evolves: seed object before forest object,
  // both with a grow beat track.
  const seq = objects(b[2]);
  assert.ok(seq.length >= 2, `sequence objects: ${seq.map(e => e.label)}`);
  assert.ok(Math.min(...seq.map(e => e.delay ?? 9)) < Math.max(...seq.map(e => e.delay ?? 0)),
    'sequence objects land at different word times');
});

test('owner verdict: negated/imagined beats do not happen; two changes both answer', () => {
  // 2026-12-24 word-layer round: "the boat did not sink" sank
  // the boat (scale 0.93) — a beat the line negates must not be
  // enacted; "fell, then rose" answered only the first verb.
  const lines = [
    'The boat did not sink in the river',
    'The boat sank deeper and the light disappeared',
    'The tree fell in the storm, then the forest rose again',
    'Why did the boat sink below the waves?',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(l => scene(l, 4.4)), '16:9');
  const objects = (s: typeof b[number]) => s.elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  const boat = objects(b[0]).find(e => /Boat/.test(e.label))!;
  assert.ok(!(boat.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    `negated sink does not shrink the boat: ${JSON.stringify(boat.motionTracks?.scale)}`);
  const sank = objects(b[1])[0];
  assert.ok((sank.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    'real sink still answers on its word');
  // Both changes chain: scale goes down on "fell", back up on "rose".
  const chained = objects(b[2]).map(e => e.motionTracks?.scale ?? [])
    .find(keys => keys.some(k => k.value < 0.97) && keys[keys.length-1].value > 0.99);
  assert.ok(chained, `fell then rose both answered: ${JSON.stringify(objects(b[2]).map(e => [e.label, e.motionTracks?.scale]))}`);
  const asked = objects(b[3])[0];
  assert.ok(!(asked?.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    'question line enacts no sink beat');
});

import { captionBeats, beatTracks, beatsForLayer } from './pulseBridge';
test('owner verdict: asserted beats answer, close beats stay ordered, vanish is not lockstep', () => {
  // 2026-12-24 word-layer round: "not only sank" asserts the
  // sink but the beat was suppressed as negated; two beats
  // 0.3s apart pushed motion keys out of order (0.4545 then
  // 0.3977 — interpolation glitch); a companion layer vanished
  // to the subject's exact opacity despite softer strength.
  const asserted = captionBeats('The boat not only sank, it vanished completely', 4.4);
  assert.ok(asserted.some(b => b.kind === 'sink'), 'not-only sink is asserted, answers');
  assert.ok(asserted.some(b => b.kind === 'vanish'), 'vanish still answers');
  assert.equal(captionBeats('The boat did not sink in the river', 4.4).length, 0,
    'plain negation still enacts nothing');
  type Tracks = Record<string, { at: number; value: number; easing: string }[]> | undefined;
  const close = beatTracks(undefined as Tracks, [
    { word: 'turned', at: 1, kind: 'turn' }, { word: 'turned', at: 1.3, kind: 'turn' },
  ], 4.4);
  const ats = (close?.rotation ?? []).map(k => k.at);
  assert.ok(ats.every((a, i) => i === 0 || a > ats[i - 1]),
    `close-beat keys monotonic: ${JSON.stringify(ats)}`);
  const vanish = captionBeats('The light disappeared over the river', 4.4);
  const subject = beatTracks(undefined as Tracks, vanish, 4.4, 1, 1);
  const companion = beatTracks(undefined as Tracks, vanish, 4.4, 0.92, 0.45);
  const floor = (t: typeof subject) => Math.min(...(t?.opacity ?? []).map(k => k.value));
  assert.ok(Math.abs(floor(subject) - 0.3) < 0.01, 'subject vanishes fully');
  assert.ok(floor(companion) > 0.55, `companion fades softer, not lockstep: ${floor(companion)}`);
});

test('owner verdict: object layers land on the real spoken word, not proportional position', () => {
  // 2026-12-24 word-layer round: hero cue used Whisper word
  // times, but object layers and caption beats used proportional
  // caption position — probe: "boat" spoken at 3.4s after a
  // pause, its layer landed at 1.0s; "sank" spoken 4.6s, the
  // sink beat peaked at 2.45s. No word-layer relation in time.
  const caption = 'The boat sank beside the lighthouse';
  const times = [3.0, 3.4, 4.6, 4.9, 5.0, 5.2];
  const voice = { waveform: Array(200).fill(0.5), durationSec: 6,
    cues: [{ startSec: 0, endSec: 6, text: caption,
      wordTimes: caption.split(' ').map((text, i) =>
        ({ text, startSec: times[i], endSec: times[i] + 0.3 })) }] };
  const { scenes: b } = enhanceGeneratedScenes([scene(caption, 6)], '16:9',
    { voice } as Parameters<typeof enhanceGeneratedScenes>[2]);
  const objects = b[0].elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  const boat = objects.find(e => /Boat/.test(e.label))!;
  assert.ok(Math.abs((boat.delay ?? 0) - 3.4) < 0.35,
    `boat layer lands when "boat" is spoken: delay=${boat.delay}`);
  // Sink beat peaks after the spoken verb (4.6s), not before it.
  const scale = boat.motionTracks?.scale ?? [];
  const sunk = scale.find(k => k.value < 0.97);
  assert.ok(sunk && sunk.at * 6 > 4.6,
    `sink beat answers spoken "sank": ${JSON.stringify(scale)}`);
  // Without voice truth the proportional estimate still works
  // (fallback unchanged, no crash, readable arrival).
  const { scenes: plain } = enhanceGeneratedScenes([scene(caption, 6)], '16:9');
  const plainBoat = plain[0].elements.find(e => /Boat/.test(e.label))!;
  assert.ok((plainBoat.delay ?? 9) < 3, 'no-voice fallback keeps estimate');
});

test('owner verdict: repeated verb answers on its own spoken time', () => {
  // 2026-12-24 word-layer round: "sank, rose, sank again" — the
  // second sink resolved to the FIRST sank's Whisper time, so
  // its beat replayed early and the late change never happened
  // on screen. Occurrence-aware now, end to end.
  const caption = 'The boat sank then rose then sank again beside the lighthouse';
  const times = [0.2, 0.5, 1.0, 1.6, 3.0, 3.6, 6.0, 6.5, 7.0, 7.3, 7.6];
  const voice = { waveform: Array(200).fill(0.5), durationSec: 8,
    cues: [{ startSec: 0, endSec: 8, text: caption,
      wordTimes: caption.split(' ').map((text, i) =>
        ({ text, startSec: times[i], endSec: times[i] + 0.3 })) }] };
  const { scenes: b } = enhanceGeneratedScenes([scene(caption, 8)], '16:9',
    { voice } as Parameters<typeof enhanceGeneratedScenes>[2]);
  const boat = b[0].elements.find(e => /Boat/.test(e.label))!;
  const scale = boat.motionTracks?.scale ?? [];
  const lateSink = scale.find(k => k.at * 8 > 6 && k.at * 8 < 7.5 && k.value < 0.97);
  assert.ok(lateSink,
    `second sink answers after its own spoken word (6s): ${JSON.stringify(scale)}`);
  const earlyKeys = scale.filter(k => k.at * 8 < 5.5);
  assert.ok(earlyKeys.some(k => k.value < 0.97) && earlyKeys.some(k => k.value > 0.99),
    `first sink and rise still answered in order: ${JSON.stringify(scale)}`);
});

test('owner verdict: a future change does not happen in the present scene', () => {
  // 2026-12-24 word-layer round: "the boat will sink tomorrow"
  // sank the boat now, "going to sink" and "plans to leave"
  // enacted too — the scene showed a future event as present.
  // The future auxiliary governs its clause (coordinated verbs
  // included); past/present beats in the same line still answer.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat will sink tomorrow beside the lighthouse'), []);
  assert.deepEqual(kinds('The boat is going to sink beside the lighthouse'), []);
  assert.deepEqual(kinds('The boat plans to leave the harbour at dawn'), []);
  assert.deepEqual(kinds('The boat will sink and vanish beside the lighthouse'), [],
    'coordinated future verbs both stay future');
  assert.deepEqual(kinds('Prices will rise and the market will fall next year'), []);
  assert.deepEqual(kinds('The boat sank yesterday and will rise tomorrow'),
    ['sink:sank'], 'past answers, future does not');
  assert.deepEqual(kinds('Tomorrow the boat will sink, but today it rose'),
    ['grow:rose'], 'contrast clause present beat still answers');
  assert.deepEqual(kinds('The boat sank beside the lighthouse and rose again'),
    ['sink:sank', 'grow:rose'], 'past chain untouched');
  assert.deepEqual(kinds('The boat grows beside the river every spring'),
    ['grow:grows'], 'present beat untouched');
  // End to end: the boat layer does not shrink on a future sink.
  const { scenes: b } = enhanceGeneratedScenes(
    [scene('The boat will sink tomorrow beside the lighthouse', 6)], '16:9');
  const boat = b[0].elements.find(e => /Boat/.test(e.label))!;
  assert.ok(!(boat.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    `future sink does not shrink the boat now: ${JSON.stringify(boat.motionTracks?.scale)}`);
});

test('owner verdict: contrast and relative clauses keep beats on their object', () => {
  // 2026-12-24 word-layer probe: "did not sink but rose"
  // answered nothing (negation scope crossed "but"); "no
  // sooner had the boat sunk than the lighthouse rose" gave
  // both beats to the lighthouse ("than" read as a patient);
  // "the lighthouse, which had risen, fell" gave risen+fell
  // to the boat (first named thing).
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat did not sink but rose with the tide'),
    ['grow:rose'], 'contrast asserts the rise, negation stays on sink');
  assert.deepEqual(kinds('The boat did not sink in the river'), [],
    'plain negation still suppresses');
  const layers = [{ key: 'boat', cue: 'boat' },
    { key: 'lighthouse', cue: 'lighthouse' }];
  const ownerWords = (line: string) => layers.map(l =>
    beatsForLayer(captionBeats(line, 6), line, l, layers, 0, 0.6)
      .map(x => x.word));
  assert.deepEqual(
    ownerWords('No sooner had the boat sunk than the lighthouse rose'),
    [['sunk'], ['rose']], 'than-clause subject is not a patient');
  assert.deepEqual(
    ownerWords('The boat sank, and the lighthouse, which had risen, fell'),
    [['sank'], ['risen', 'fell']],
    'relative antecedent owns its clause and the main verb');
});

test('owner verdict: patient beat lands after its layer, purpose and state do not enact', () => {
  // 2026-12-24 word-layer probe: ownership was right but
  // timing killed the beat — the patient layer lands on its
  // spoken word AFTER the verb ("the wave sank the boat":
  // boat delay 1.9s, sink beat 1.71s, filter dropped it, the
  // boat never sank). Line-initial gerund ("rising prices")
  // and inversion ("down sank the boat") died the same way.
  // The owner's beat beside its mention now retimes to just
  // after the entrance. Purpose infinitives ("built a dam to
  // stop the flood" vanished the flood) and state adjectives
  // ("the closed market", "a faded photograph") are not
  // events and enact nothing; aspectual "began to sink" is.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  // The building is asserted work and arrives the dam; the
  // purpose flood still does not vanish (work-verb round).
  assert.deepEqual(kinds('They built a dam to stop the flood'), ['arrive:built'],
    'purpose infinitive does not vanish the flood');
  assert.deepEqual(kinds('She planted seeds to grow the rice'), ['turn:planted'],
    'planting answers; purpose infinitive does not grow the rice now');
  assert.ok(kinds('The boat began to sink beside the lighthouse')
    .includes('sink:sink'), 'aspectual began-to is the event itself');
  assert.deepEqual(kinds('The closed market opened again at dawn'),
    ['arrive:opened'], 'state adjective closed enacts nothing');
  assert.deepEqual(kinds('A faded photograph hung in the village home'), [],
    'state adjective faded enacts nothing');
  assert.deepEqual(kinds('The market closed at dawn'), ['vanish:closed'],
    'verb after its subject still answers');
  const cast = [{ key: 'boat', cue: 'boat' }, { key: 'wave', cue: 'wave' },
    { key: 'prices', cue: 'prices' }, { key: 'market', cue: 'market' }];
  const atRealDelay = (line: string, cue: string, delay: number) =>
    beatsForLayer(captionBeats(line, 4), line,
      cast.find(l => l.cue === cue)!, cast, delay, 0.6);
  const sank = atRealDelay('The wave sank the boat beside the lighthouse', 'boat', 1.8);
  assert.equal(sank.length, 1, 'patient sink beat survives its layer delay');
  assert.ok(sank[0].at >= 2.4 && sank[0].strength === 1,
    `patient beat retimed after entrance, full: ${JSON.stringify(sank)}`);
  assert.equal(atRealDelay('Rising prices hurt the village market', 'prices', 0.55)
    .map(b => b.word).join(), 'rising', 'line-initial gerund answers its layer');
  assert.equal(atRealDelay('Rising prices hurt the village market', 'market', 2.35)
    .length, 0, 'gerund does not answer a later companion');
  // End to end: the boat layer actually shrinks on "sank".
  const { scenes: b } = enhanceGeneratedScenes(
    [scene('The wave sank the boat beside the lighthouse', 6)], '16:9');
  const boat = b[0].elements.find(e => /Boat/.test(e.label))!;
  assert.ok((boat.motionTracks?.scale ?? []).some(k => k.value < 0.94),
    `boat sinks after landing: ${JSON.stringify(boat.motionTracks?.scale)}`);
});

test('owner verdict: pronoun patient beat lands on its antecedent, not the agent', () => {
  // 2026-12-24 word-layer probe: "the boat crossed the river
  // and the storm sank it" sank the river and storm layers
  // full — the pronoun named no layer, so ownership fell
  // through to the agent and its neighbour, and the boat
  // never moved. The antecedent is the line's topic when a
  // new agent acts on it, and the earlier verb's patient
  // under a coordinated same-subject verb ("opened the gate
  // and closed it" closed the children). With no antecedent
  // the beat stays a softer fallback, never the agent full.
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => `${x.word}:${x.strength}`));
  };
  assert.deepEqual(
    ownerWords('The boat crossed the river and the storm sank it',
      ['boat', 'river', 'storm']),
    [['crossed:1', 'sank:1'], [], []], 'sank it is the boat');
  assert.deepEqual(
    ownerWords('The market opened and the flood closed it',
      ['market', 'flood']),
    [['opened:1', 'closed:1'], []], 'closed it is the market');
  assert.deepEqual(
    ownerWords('The children opened the gate and closed it',
      ['children', 'gate']),
    [[], ['opened:1', 'closed:1']],
    'coordinated verb points at the earlier patient');
  assert.deepEqual(
    ownerWords('The boat waited by the lighthouse until the wave sank it',
      ['boat', 'lighthouse', 'wave']),
    [['sank:1'], [], []], 'topic antecedent across until-clause');
  const noAntecedent = ownerWords(
    'The storm sank it beside the lighthouse', ['storm', 'lighthouse']);
  assert.ok(noAntecedent.flat().every(w => w === 'sank:0.6'),
    `no antecedent: softer fallback only, agent not full: ${JSON.stringify(noAntecedent)}`);
});

test('owner verdict: quantity and phase-change verbs answer on their object', () => {
  // 2026-12-24 word-layer probe: "prices doubled", "the river
  // dried up", "the ice melted" — 26 quantity/phase lines
  // answered nothing; the layer sat still through the line's
  // whole change. The families now cover double/triple/
  // increase/fill/flood/brighten (grow), halve/decrease/melt/
  // dry/thaw/darken/break (sink), burn-with-object (vanish),
  // light/heal/recover (arrive), crack/freeze (turn) — with
  // the guards that keep a burning candle present, "the dry
  // fields" an adjective, and "the flood" a noun.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Prices doubled in a single year'), ['grow:doubled']);
  assert.deepEqual(kinds('The river dried up in the summer heat'), ['sink:dried']);
  assert.deepEqual(kinds('The ice melted on the lake'), ['sink:melted']);
  assert.deepEqual(kinds('Income increased and costs decreased'),
    ['grow:increased', 'sink:decreased']);
  assert.deepEqual(kinds('The well filled with rain water'), ['grow:filled']);
  assert.deepEqual(kinds('The wound healed slowly'), ['arrive:healed']);
  assert.deepEqual(kinds('The lake froze overnight'), ['turn:froze']);
  assert.deepEqual(kinds('The fire burned the dry fields'), ['vanish:burned'],
    'burning something vanishes it; dry stays an adjective');
  assert.deepEqual(kinds('A candle burned in the small home'), [],
    'a burning candle is present, not vanishing');
  assert.deepEqual(kinds('The old wall broke in the flood'), ['sink:broke'],
    'the flood after a determiner is a noun, not a second event');
  assert.deepEqual(kinds('The light disappeared over the river'),
    ['vanish:disappeared'], 'the light is a noun here, not an arrival');
  assert.deepEqual(kinds('The melted ice filled the bucket'), ['grow:filled'],
    'state adjective melted enacts nothing');
  assert.deepEqual(kinds('Prices will double next year'), [],
    'future quantity change stays future');
  assert.deepEqual(kinds('The river did not dry up that year'), [],
    'negated drying does not happen');
  assert.deepEqual(kinds('They built a dam to flood the fields'), ['arrive:built'],
    'purpose infinitive does not flood now');
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => x.word));
  };
  assert.deepEqual(ownerWords('The heat melted the ice on the roof',
    ['heat', 'ice', 'roof']), [[], ['melted'], []],
    'the ice melts, not the heat');
  assert.deepEqual(ownerWords('The sun dried the wet clothes',
    ['sun', 'clothes']), [[], ['dried']], 'the clothes dry, not the sun');
  assert.deepEqual(ownerWords('They doubled the price of rice',
    ['price', 'rice']), [['doubled'], []], 'the price doubles, not the rice');
  assert.deepEqual(ownerWords('The river flooded the village fields',
    ['river', 'fields']), [[], ['flooded']], 'the fields are flooded');
});

test('owner verdict: future time, destructive burn and everyday verbs answer rightly', () => {
  // 2026-12-24 word-layer probe: "Tomorrow the boat sinks"
  // and "next year prices rise" enacted now (future needed
  // "will"); "the village burned to ashes" answered nothing
  // (burn needed a plain object, so a place burning away sat
  // still); "the gate shut / snow covered the trees / the
  // river flowed / clouds gathered / the road widened" had
  // no beat family at all; "Did the boat sink? The lighthouse
  // rose" sank the boat (only a trailing "?" was checked).
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Tomorrow the boat sinks beside the lighthouse'), [],
    'tomorrow + present verb stays future');
  assert.deepEqual(kinds('Next year prices rise in the market'), []);
  assert.deepEqual(kinds('Prices double in a year in the market'), []);
  assert.deepEqual(kinds('The boat sank yesterday, tomorrow it rises again'),
    ['sink:sank'], 'past answers, tomorrow rise does not');
  assert.deepEqual(kinds('Prices rise, next year they fall in the market'),
    ['grow:rise'], 'comma makes next year the fall\'s, not the rise\'s');
  assert.deepEqual(kinds('Tomorrow the tide rose over the harbour'),
    ['grow:rose'], 'past verb is never future');
  assert.deepEqual(kinds('The village burned to ashes in one night'),
    ['vanish:burned'], 'a place burning away vanishes');
  assert.deepEqual(kinds('The forest burned for nine days'), ['vanish:burned']);
  assert.deepEqual(kinds('A candle burned in the small home'), [],
    'a burning candle stays present');
  assert.deepEqual(kinds('The gate shut behind the children'), ['vanish:shut']);
  assert.deepEqual(kinds('Snow covered the pine trees'), ['vanish:covered']);
  assert.deepEqual(kinds('The river flowed past the village'), ['turn:flowed']);
  assert.deepEqual(kinds('Clouds gathered over the hills'), ['grow:gathered']);
  assert.deepEqual(kinds('The road widened near the village'), ['grow:widened']);
  assert.deepEqual(kinds('The mist lifted from the river'), ['vanish:lifted']);
  // Clearing a road is work on the road: it turns, it does
  // not vanish (work-verb round).
  assert.deepEqual(kinds('The workers cleared the road to the village'),
    ['turn:cleared'], 'clearing a road does not vanish it');
  assert.deepEqual(kinds('The snow covered trees stood beside the village'), [],
    'participle describing the trees is not the event');
  assert.deepEqual(kinds('Did the boat sink? The lighthouse rose above the river'),
    ['grow:rose'], 'questioned sink does not happen, answer rises');
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => x.word));
  };
  assert.deepEqual(ownerWords('The village burned to ashes beside the river',
    ['village', 'river']), [['burned'], []], 'the village burns, not the river');
  assert.deepEqual(ownerWords('Snow covered the pine trees beside the village',
    ['snow', 'trees', 'village']), [[], ['covered'], []],
    'the trees are covered, not the snow');
  assert.deepEqual(ownerWords('The children shut the gate behind them',
    ['children', 'gate']), [[], ['shut']], 'the gate shuts, not the children');
  assert.deepEqual(ownerWords('The mist lifted and the river flowed again',
    ['mist', 'river']), [['lifted'], ['flowed']],
    'each everyday verb answers its own layer');
});

test('owner verdict: phrasal particle verbs answer on the thing that leaves or returns', () => {
  // 2026-12-24 word-layer probe: "the boat was carried away",
  // "the flood washed the village away", "the workers tore
  // the bridge down", "she brought the boat back" answered
  // nothing — the particle carries the change and the bare
  // verb had no beat family, so the layer sat still through
  // the line's whole change. "Blew the roof off" turned the
  // wind instead of vanishing the roof.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat was carried away by the wave'), ['vanish:carried']);
  assert.deepEqual(kinds('The flood washed the village away'), ['vanish:washed']);
  assert.deepEqual(kinds('The workers tore the old bridge down'), ['vanish:tore']);
  assert.deepEqual(kinds('They cut the tall trees down'), ['vanish:cut']);
  assert.deepEqual(kinds('The house was knocked down by the storm'), ['vanish:knocked']);
  assert.deepEqual(kinds('The roof was blown off in the night'), ['vanish:blown']);
  assert.deepEqual(kinds('The boat drifted away from the lighthouse'), ['vanish:drifted'],
    'away particle makes a leaving, not a turn in place');
  assert.deepEqual(kinds('She brought the boat back to the harbour'), ['arrive:brought']);
  assert.deepEqual(kinds('The letter was sent back to the village'), ['arrive:sent']);
  assert.deepEqual(kinds('The boat carried the children across the river'), [],
    'bare carry is transport, the boat stays present');
  assert.deepEqual(kinds('They cut down on salt and sugar'), [],
    'reduce idiom is not a felling');
  assert.deepEqual(kinds('The cut down trees lay beside the road'), [],
    'participle phrase describes the trees, not the event');
  assert.deepEqual(kinds('The boat will be carried away tomorrow'), [],
    'future phrasal change does not happen now');
  assert.deepEqual(kinds('The boat was not carried away by the wave'), []);
  assert.deepEqual(kinds('They built a dam to carry the water away'), ['arrive:built'],
    'purpose infinitive is an intention');
  assert.deepEqual(kinds('Did the wave carry the boat away? The lighthouse rose'),
    ['grow:rose'], 'questioned carrying does not happen, answer rises');
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => x.word));
  };
  assert.deepEqual(ownerWords('The wave carried the boat away', ['wave', 'boat']),
    [[], ['carried']], 'the boat leaves, not the wave');
  assert.deepEqual(ownerWords('The boat was carried away by the wave', ['boat', 'wave']),
    [['carried'], []], 'passive subject owns its leaving');
  assert.deepEqual(ownerWords('The wind blew the roof off the house',
    ['wind', 'roof', 'house']), [[], ['blew'], []], 'the roof leaves, not the wind');
  assert.deepEqual(ownerWords('She brought the boat back to the harbour',
    ['boat', 'harbour']), [['brought'], []], 'the boat returns, not the harbour');
  assert.deepEqual(ownerWords('The children were brought back to the village',
    ['children', 'village']), [['brought'], []],
    'the children return, the village is only where to');
  assert.deepEqual(ownerWords('The stone rolled away down the hill', ['stone', 'hill']),
    [['rolled'], []], 'the stone leaves, the hill is only the path');
  assert.deepEqual(ownerWords('The workers cut down the trees and the bushes',
    ['workers', 'trees', 'bushes']), [[], ['cut'], ['cut']],
    'compound patient both fall');
});

test('owner verdict: direction phrasals answer, idiom readings do not', () => {
  // 2026-12-24 word-layer probe: "the price went up", "the
  // sun went down", "the candle went out", "she put out the
  // lamp", "the house caught fire", "the grass burst into
  // flames", "the river ran dry", "the money ran out", "the
  // boat set out at dawn", "the rain set in", "the river
  // slowed down" all answered nothing — everyday direction
  // phrasals had no beat family, so the layer sat still
  // through the line's whole change. The same particles in
  // idiom readings must stay silent, and "leaves fell" must
  // not turn the leaves before they fall.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The price went up again'), ['grow:went']);
  assert.deepEqual(kinds('The sun went down behind the hills'), ['sink:went']);
  assert.deepEqual(kinds('The candle went out in the wind'), ['vanish:went'],
    'a burning thing going out vanishes');
  assert.deepEqual(kinds('The boat went out to sea'), ['turn:went'],
    'a boat going out departs, it does not vanish');
  assert.deepEqual(kinds('She put out the lamp before sleeping'), ['vanish:put']);
  assert.deepEqual(kinds('The lamp was put out by the keeper'), ['vanish:put'],
    'passive subject is the thing extinguished');
  assert.deepEqual(kinds('She put out her hand to the child'), [],
    'putting out a hand is not extinguishing');
  assert.deepEqual(kinds('He put the book out on the table'), []);
  assert.deepEqual(kinds('The old house caught fire at midnight'), ['arrive:caught']);
  assert.deepEqual(kinds('The dry grass burst into flames'), ['arrive:burst']);
  assert.deepEqual(kinds('The river ran dry that summer'), ['sink:ran']);
  assert.deepEqual(kinds('The money ran out before the month ended'),
    ['vanish:ran', 'vanish:ended']);
  assert.deepEqual(kinds('The children ran out of the house to play'), ['vanish:ran'],
    'running out of a house is a leaving, not a resource ending');
  assert.deepEqual(kinds('The boat set out at dawn'), ['turn:set']);
  assert.deepEqual(kinds('They set out the chairs for the meeting'), [],
    'setting out chairs is arranging, not departing');
  assert.deepEqual(kinds('The rain set in for the week'), ['arrive:set']);
  assert.deepEqual(kinds('The river slowed down near the sea'), ['sink:slowed']);
  assert.deepEqual(kinds('She was carried away by the music'), [],
    'emotion idiom does not vanish her');
  assert.deepEqual(kinds('The village was swept away by the flood'),
    ['vanish:swept'], 'a real sweeping still vanishes the village');
  assert.deepEqual(kinds('Leaves fell down from the tree'), ['sink:fell'],
    'leaves is the thing falling, not a leaving verb');
  assert.deepEqual(kinds('The boat leaves the harbour at dawn'), ['turn:leaves'],
    'real leaving verb still answers');
  assert.deepEqual(kinds('The price will go up tomorrow'), [],
    'future direction does not happen now');
  assert.deepEqual(kinds('The candle did not go out in the wind'), []);
  assert.deepEqual(kinds('Did the price go up? The wages fell'), ['sink:fell'],
    'questioned rise does not happen, answer falls');
  assert.deepEqual(kinds('She went to put out the lamp'), [],
    'purpose infinitive is an intention');
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => x.word));
  };
  assert.deepEqual(ownerWords('She put out the lamp before sleeping',
    ['lamp', 'village']), [['put'], []], 'the lamp goes out, not the village');
  assert.deepEqual(ownerWords('The lamp was put out by the keeper',
    ['lamp', 'keeper']), [['put'], []], 'passive lamp owns its going out');
  assert.deepEqual(ownerWords('The price of rice went up again',
    ['price', 'rice']), [['went'], []], 'the price rises, not the rice');
  assert.deepEqual(ownerWords('The sun went down behind the hills',
    ['sun', 'hills']), [['went'], []], 'the sun sets, not the hills');
  assert.deepEqual(ownerWords('The candle went out in the wind',
    ['candle', 'wind']), [['went'], []], 'the candle vanishes, not the wind');
  assert.deepEqual(ownerWords('The boat set out at dawn from the harbour',
    ['boat', 'harbour']), [['set'], []], 'the boat departs, not the harbour');
});

test('owner verdict: takeoff, waking, switching and bursting answer rightly', () => {
  // 2026-12-24 word-layer probe: "the plane took off", "the
  // children woke up", "she sat down", "the soup cooled down",
  // "the bottle burst", "the bird flew" answered nothing,
  // while "prices came down" arrived upward, "the cat climbed
  // down" grew, and "the lights went off" lit the lights —
  // the layer sat still or moved against the line's change.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The plane took off at dawn'), ['grow:took']);
  assert.deepEqual(kinds('The plane landed on the wet field'), ['arrive:landed']);
  assert.deepEqual(kinds('She landed a job in the city'), [],
    'landing a job is not a plane arriving');
  assert.deepEqual(kinds('She took off his coat at the door'), ['vanish:took'],
    'taking off a coat removes the coat, not a departure');
  assert.deepEqual(kinds('Prices came down after the harvest'), ['sink:came'],
    'coming down is a falling, not an arrival');
  assert.deepEqual(kinds('The sun came up over the hills'), ['grow:came']);
  assert.deepEqual(kinds('The issue came up in the meeting'), ['arrive:came'],
    'an issue coming up arrives, it does not rise');
  assert.deepEqual(kinds('The cat climbed down from the tree'), ['sink:climbed'],
    'climbing down is not growing');
  assert.deepEqual(kinds('The children woke up before sunrise'), ['arrive:woke']);
  assert.deepEqual(kinds('The old man stood up slowly'), ['arrive:stood']);
  assert.deepEqual(kinds('She sat down beside the river'), ['sink:sat']);
  assert.deepEqual(kinds('The soup cooled down on the table'), ['sink:cooled']);
  assert.deepEqual(kinds('The room warmed up by noon'), ['grow:warmed']);
  assert.deepEqual(kinds('The bottle burst in the heat'), ['vanish:burst']);
  assert.deepEqual(kinds('The bridge exploded in the night'), ['vanish:exploded']);
  assert.deepEqual(kinds('The rope snapped under the load'), ['sink:snapped']);
  assert.deepEqual(kinds('The river split into two channels'), ['turn:split']);
  assert.deepEqual(kinds('The two villages merged into one town'), ['turn:merged']);
  assert.deepEqual(kinds('The crowd burst into laughter'), ['arrive:burst']);
  assert.deepEqual(kinds('The bird flew over the river'), ['turn:flew']);
  assert.deepEqual(kinds('The fish swam under the bridge'), ['turn:swam']);
  assert.deepEqual(kinds('The horse jumped over the fence'), ['turn:jumped']);
  assert.deepEqual(kinds('She put down the basket'), ['sink:put']);
  assert.deepEqual(kinds('He picked up the fallen book'), ['arrive:picked']);
  assert.deepEqual(kinds('The lamp went on at dusk'), ['arrive:went']);
  assert.deepEqual(kinds('The lights went off at midnight'), ['vanish:went'],
    'the lights are the thing going off, not a lighting verb');
  assert.deepEqual(kinds('She turned on the lamp'), ['arrive:turned']);
  assert.deepEqual(kinds('He turned off the radio'), ['vanish:turned']);
  assert.deepEqual(kinds('She went on talking for an hour'), ['turn:talking'],
    'going on talking switches nothing on; the talking itself answers');
  assert.deepEqual(kinds('The meeting broke up at noon'), ['vanish:broke']);
  assert.deepEqual(kinds('The ice broke up on the lake'), ['sink:broke'],
    'ice breaking up sinks, it does not disperse');
  assert.deepEqual(kinds('The fire died down slowly'), ['sink:died']);
  assert.deepEqual(kinds('The noise faded away'), ['vanish:faded']);
  assert.deepEqual(kinds('The boat slipped away from the shore'), ['vanish:slipped']);
  assert.deepEqual(kinds('The landing was crowded with people'), [],
    'a landing is a place, not an arrival');
  assert.deepEqual(kinds('Tomorrow the plane will take off'), [],
    'future takeoff does not happen now');
  assert.deepEqual(kinds('The plane did not take off in the fog'), []);
  assert.deepEqual(kinds('They waited to wake the children'), [],
    'purpose infinitive is an intention');
  const ownerWords = (line: string, cues: string[]) => {
    const cast = cues.map(c => ({ key: c, cue: c }));
    return cast.map(l => beatsForLayer(captionBeats(line, 6), line,
      l, cast, 0, 0.6).map(x => x.word));
  };
  assert.deepEqual(ownerWords('She took off his coat at the door',
    ['coat', 'door']), [['took'], []], 'the coat leaves, not the door');
  assert.deepEqual(ownerWords('The plane took off at dawn',
    ['plane', 'dawn']), [['took'], []], 'the plane departs, not the dawn');
  assert.deepEqual(ownerWords('She turned off the lamp at midnight',
    ['lamp', 'midnight']), [['turned'], []], 'the lamp goes out');
  assert.deepEqual(ownerWords('She woke the children early',
    ['children', 'village']), [['woke'], []], 'the children wake');
  assert.deepEqual(ownerWords('She put down the basket beside the well',
    ['basket', 'well']), [['put'], []], 'the basket is set down, not the well');
  assert.deepEqual(ownerWords('Prices came down after the harvest',
    ['prices', 'harvest']), [['came'], []], 'prices fall, not the harvest');
  assert.deepEqual(ownerWords('The cat climbed down from the tree',
    ['cat', 'tree']), [['climbed'], []], 'the cat descends, not the tree');
});

test('owner verdict: a beat moves only the object its verb is about', () => {
  // 2026-12-24 word-layer round: every object layer answered
  // every later change-verb softer — probe: "the boat sank
  // beside the lighthouse, then the lighthouse rose" rose the
  // boat back too (scale 0.958 -> 1.0 on the lighthouse's verb).
  // The verb's clause names its owner; only that layer answers,
  // full strength. A compound subject answers on both layers.
  const caption = 'The boat sank beside the lighthouse, then the lighthouse rose above the river';
  const { scenes: b } = enhanceGeneratedScenes([scene(caption, 6)], '16:9');
  const objects = b[0].elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  const boat = objects.find(e => /Boat/.test(e.label))!;
  const lighthouse = objects.find(e => /Lighthouse/.test(e.label))!;
  const boatScale = boat.motionTracks?.scale ?? [];
  assert.ok(boatScale.some(k => k.value < 0.94),
    `boat sinks full on its own verb: ${JSON.stringify(boatScale)}`);
  assert.ok(!boatScale.some(k => k.at > 0.5 && k.value > 0.97),
    `boat does not rise on the lighthouse's verb: ${JSON.stringify(boatScale)}`);
  assert.ok((lighthouse.motionTracks?.scale ?? []).some(k => k.value > 1.05),
    'lighthouse rises full on its own verb');
  assert.ok(!(lighthouse.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    'lighthouse does not sink on the boat\'s verb');
  // Compound subject: both layers sink full, neither softer.
  const both = enhanceGeneratedScenes(
    [scene('The boat and the lighthouse sank below the river', 6)], '16:9').scenes[0];
  for (const label of [/Boat/, /Lighthouse/]) {
    const el = both.elements.filter(e =>
      /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id))
      .find(e => label.test(e.label))!;
    assert.ok((el.motionTracks?.scale ?? []).some(k => k.value < 0.94),
      `${label} compound subject sinks full`);
  }
  // Clause reading: coordinated verb keeps its subject (the
  // river is what was crossed, not who sank); a pronoun points
  // at the nearest named thing; a prepositional neighbour is
  // not the subject.
  const layers = [{ key: 'boat', cue: 'boat' },
    { key: 'lighthouse', cue: 'lighthouse' }, { key: 'river', cue: 'river' }];
  const ownerWords = (line: string) => layers.map(l =>
    beatsForLayer(captionBeats(line, 6), line, l, layers, 0, 0.6)
      .map(x => x.word));
  assert.deepEqual(ownerWords('The boat crossed the river and sank'),
    [['crossed', 'sank'], [], []], 'coordinated verb keeps boat');
  assert.deepEqual(ownerWords('The river carried the boat as it sank'),
    [['sank'], [], []], 'pronoun points at boat');
  assert.deepEqual(ownerWords('The boat beside the lighthouse sank'),
    [['sank'], [], []], 'prepositional neighbour is not subject');
  // Transitive change: the object after the verb is what
  // changes ("the wave sank the boat" — the boat sinks, not
  // the wave; "the storm closed the market" — the market
  // closes). Agent verbs keep their subject.
  const cast = [{ key: 'boat', cue: 'boat' }, { key: 'wave', cue: 'wave' },
    { key: 'market', cue: 'market' }, { key: 'storm', cue: 'storm' },
    { key: 'river', cue: 'river' }];
  const castWords = (line: string) => cast.map(l =>
    beatsForLayer(captionBeats(line, 6), line, l, cast, 0, 0.6)
      .map(x => x.word));
  assert.deepEqual(castWords('The wave sank the boat beside the river'),
    [['sank'], [], [], [], []], 'patient sinks, agent does not');
  assert.deepEqual(castWords('The storm closed the market'),
    [[], [], ['closed'], [], []], 'patient closes, agent does not');
  assert.deepEqual(castWords('The boat sank and the market closed'),
    [['sank'], [], ['closed'], [], []],
    'coordinated clause subject is not a patient');
  assert.deepEqual(castWords('The boat crossed the river'),
    [['crossed'], [], [], [], []], 'agent verb keeps subject');
});

test('owner verdict: beyond-library subject keeps every planned layer on its word', () => {
  // Live 9638a16 verdict: Qwen illustrating beyond library, then
  // ONE illustration repeating, no composed scene. Probe: a
  // five-layer plan over a drawn axolotl rendered only the
  // axolotl + poster backdrop + headline — planned companions
  // required a library captionHit the drawn subject never has,
  // and plan layers past three were dropped outright.
  const caption = 'The axolotl swam past the boat, the lighthouse, the village and the market as the river rose';
  const line = { i: 0, role: 'hook', emotion: 'wonder', subject: 'axolotl',
    action: 'swam', visual: 'axolotl', hero: '', eyebrow: '',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: 'axolotl', sfx: null, bg: null, accent: null,
    left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [], layers: [
      { object: 'axolotl', cueWord: 'axolotl', action: 'swam' },
      { object: 'boat', cueWord: 'boat', action: 'passed' },
      { object: 'lighthouse', cueWord: 'lighthouse', action: 'passed' },
      { object: 'village', cueWord: 'village', action: 'passed' },
      { object: 'market', cueWord: 'market', action: 'passed' },
    ] };
  const options = {
    modelPlan: { topic: 'river', arc: 'journey', bgmMood: 'calm',
      model: 'qwen3:4b', lines: [line] },
    modelArt: { 0: { label: 'Axolotl',
      imageUrl: 'data:image/svg+xml,%3Csvg/%3E' } },
  } as Parameters<typeof enhanceGeneratedScenes>[2];
  const { scenes: b } = enhanceGeneratedScenes([scene(caption, 6)], '16:9', options);
  const objects = b[0].elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  assert.deepEqual(objects.map(e => e.label), [
    'Director subject visual: Axolotl',
    'Director subject visual: Boat',
    'Director subject visual: Lighthouse',
    'Director subject visual: Village',
    'Director subject visual: Market',
  ], `every planned layer is its own object: ${objects.map(e => e.label)}`);
  const delays = objects.map(e => e.delay ?? 0);
  assert.ok(delays.every((d, k) => k === 0 || d > delays[k - 1]),
    `layers land in spoken-word order: ${delays}`);
  assert.ok(!b[0].elements.some(e => e.label === 'Director headline'),
    'composed objects need no headline');
  assert.ok(!b[0].elements.some(e => e.label === 'Director backdrop: poster'),
    'drawn subject scene gets no typography poster backdrop');
});

test('owner verdict live 9638a16: composed scenes, topic background, object motion', () => {
  // Her 12-scene corporations build: one illustration repeating,
  // several scenes with no object, faded white random background,
  // and the single object had no animation at all.
  const lines = ["There's a beautiful word that corporations have",
    'become particularly fond of', 'Clean.', 'Clean energy',
    'clean technology', 'clean transportation', 'a clean future',
    'Put that word beside a product', 'paint the advertisement green',
    'show a few mountains in the background',
    'and suddenly an industrial corporation becomes a guardian of nature',
    'But I have a question. Clean where?'];
  const { scenes: b } = enhanceGeneratedScenes(
    lines.map((l, i) => ({ ...scene(l, 3.2), id: `s${i}` })), '16:9');
  const rgb = (h: string) => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
  const lum = (h: string) => { const [r, g, bl] = rgb(h);
    return (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255; };
  const sat = (h: string) => { const c = rgb(h);
    return (Math.max(...c) - Math.min(...c)) / Math.max(1, Math.max(...c)); };
  const primaries: string[] = [];
  b.forEach((s, i) => {
    const objects = s.elements.filter(e =>
      /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
    assert.ok(objects.length >= 2,
      `scene ${i} "${s.caption}" composes >=2 objects, got ${objects.map(e => e.label)}`);
    assert.equal(new Set(objects.map(e => e.label)).size, objects.length,
      `scene ${i} objects are distinct`);
    primaries.push(objects[0].label);
    // Every object lives: entrance travel + a living loop.
    // Scene 8 ("paint the advertisement green") primary is
    // the one earned exception: the colour cast arrives in
    // place (fade) while its paint-sweep track is the
    // carrying move — not fade-only grammar art.
    for (const e of objects) {
      assert.ok(e.loopAnimation && e.loopAnimation !== 'none',
        `scene ${i} ${e.label} has a living loop`);
      if (!(i === 8 && e.label.startsWith('Director subject')))
        assert.notEqual(e.animation, 'fade',
          `scene ${i} ${e.label} arrives with travel, not only fade`);
    }
    // Background: designed topic colour, never faded white/grey.
    const stops = [...(s.backgroundGradient ?? '').matchAll(/#[0-9a-f]{6}/gi)]
      .map(m => m[0]);
    assert.equal(stops.length, 2);
    assert.ok(lum(stops[0]) < 0.48,
      `scene ${i} background not faded white: ${stops[0]} lum ${lum(stops[0]).toFixed(2)}`);
    assert.ok(sat(stops[0]) > 0.14,
      `scene ${i} background hue reads: ${stops[0]} sat ${sat(stops[0]).toFixed(2)}`);
    // Background itself never moves.
    assert.equal(s.cameraMotion?.enabled, false);
    const backdrop = s.elements.find(e => e.id.endsWith('-backdrop'));
    if (backdrop) {
      assert.ok(!backdrop.loopAnimation || backdrop.loopAnimation === 'none',
        `scene ${i} backdrop still`);
      assert.ok(!backdrop.motionTracks, `scene ${i} backdrop no tracks`);
    }
  });
  // Not one illustration repeating every scene.
  assert.ok(new Set(primaries).size >= 6,
    `primaries vary across scenes: ${primaries.join(' | ')}`);
  // Objects establish early, not in the last half: played proof
  // showed the hook empty for 1.4s and companions at 2.05s.
  b.forEach((s, i) => {
    const objects = s.elements.filter(e =>
      /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
    assert.ok(Math.min(...objects.map(e => e.delay ?? 9)) <= 0.85,
      `scene ${i} first object establishes early`);
    assert.ok(Math.max(...objects.map(e => e.delay ?? 9)) <= 1.9,
      `scene ${i} all objects landed by mid-scene, delays ${objects.map(e => e.delay)}`);
  });
  // Closing question: no warm tan ground, no eyebrow naming a
  // thing the line never says ("FACTORY" over "Clean where?").
  const last = b[b.length - 1];
  const [lr, lg, lb] = rgb(last.backgroundColor ?? '#000000');
  assert.ok(!(lr > lg && lg > lb && lr - lb > 40),
    `question close not warm tan: ${last.backgroundColor}`);
  const eye = last.elements.find(e => e.label === 'Director eyebrow');
  assert.ok(!eye || !/factory/i.test(eye.text ?? ''),
    `eyebrow grounded in the line, got ${eye?.text}`);
  // Deterministic topic world: same script, same backgrounds.
  const again = enhanceGeneratedScenes(
    lines.map((l, i) => ({ ...scene(l, 3.2), id: `s${i}` })), '16:9').scenes;
  assert.deepEqual(again.map(s => s.backgroundGradient),
    b.map(s => s.backgroundGradient), 'same script, same topic backgrounds');
});

test('owner verdict live a9351b8: bad Qwen plan cannot collapse scenes to bare type', () => {
  // "Nothing is good yet": validation demotes a lazy plan to
  // typography grammar (subject emptied, layers zeroed) and the
  // bridge trusted it absolutely — 0 objects every scene, bare
  // headline on a poster, worse than no Qwen at all. Unearned
  // grammar / repeated subject / pale bg must not suppress the
  // brain/topic composition.
  const lines = ["There's a beautiful word that corporations have",
    'become particularly fond of', 'Clean.', 'Clean energy',
    'clean technology', 'clean transportation', 'a clean future',
    'Put that word beside a product', 'paint the advertisement green',
    'show a few mountains in the background',
    'and suddenly an industrial corporation becomes a guardian of nature',
    'But I have a question. Clean where?'];
  const badPlan = (grammar: string, subject: string) => ({
    modelPlan: { topic: 'x', arc: 'x', bgmMood: 'calm', model: 'qwen3:4b',
      lines: lines.map((_, i) => ({ i, role: i ? 'build' : 'hook',
        emotion: 'calm', subject, action: 'floats', visual: 'a boat',
        hero: 'Clean', eyebrow: 'THE BOAT', grammar, transition: 'cut',
        camera: 'static', cueWord: 'word', sfx: null, bg: '#F7F1E4',
        accent: '#E8DCC0', left: null, right: null, leftValue: null,
        rightValue: null, value: grammar === 'data' ? '40' : null,
        items: grammar === 'list' ? ['clean', 'green', 'pure'] : [],
        layers: [] })) },
    modelArt: {} }) as Parameters<typeof enhanceGeneratedScenes>[2];
  for (const [grammar, subject] of [['typography', ''], ['typography', 'clean'],
      ['concept', 'clean'], ['map', 'clean'], ['data', 'clean'],
      ['list', 'clean'], ['subject', 'boat']] as const) {
    const { scenes: b } = enhanceGeneratedScenes(
      lines.map((l, i) => ({ ...scene(l, 3.2), id: `s${i}` })), '16:9',
      badPlan(grammar, subject));
    const primaries: string[] = [];
    b.forEach((s, i) => {
      const objects = s.elements.filter(e =>
        /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
      assert.ok(objects.length >= 2,
        `${grammar}/${subject} scene ${i} composes >=2 objects, got ${objects.map(e => e.label)}`);
      primaries.push(objects[0].label);
      for (const e of objects) {
        assert.ok(e.loopAnimation && e.loopAnimation !== 'none',
          `${grammar} scene ${i} ${e.label} living loop`);
        // Scene 8 ("paint the advertisement green") is the
        // one earned exception: the colour cast arrives in
        // place (fade) while its paint-sweep track is the
        // carrying move — not the grammar fade-only this
        // guard exists to catch. Every other object in
        // every scene must still travel in.
        if (!(i === 8 && e.label.startsWith('Director subject')))
          assert.notEqual(e.animation, 'fade',
            `${grammar} scene ${i} ${e.label} entrance travel`);
      }
      const pattern = s.elements.find(e => e.label === 'Director background effect v11');
      assert.notEqual(pattern?.bgColor, '#F7F1E4',
        `${grammar} scene ${i} pale model bg never washes the frame`);
    });
    assert.ok(new Set(primaries).size >= 5,
      `${grammar}/${subject} primaries vary: ${primaries.join(' | ')}`);
  }
});

test('owner verdict: primary drawn subject lives — loop on every drawn path', () => {
  // Live 9638a16: "the entire video have only one object and
  // which have no animation at all, no motion at all." The
  // subject loop existed only on the subjectMotion path;
  // comparison sides, model-grammar art, concept art, reacting
  // people, compiled object planes and every fourth extra
  // layer bypassed it and froze after their fade.
  const living = (el: { loopAnimation?: string } | undefined, what: string) =>
    assert.ok(el && el.loopAnimation && el.loopAnimation !== 'none',
      `${what} carries a living loop, got ${el?.loopAnimation}`);
  const modelLine = (over: object) => ({ i: 0, role: 'hook', emotion: 'wonder',
    subject: 'axolotl', action: 'swam', visual: 'axolotl', hero: '', eyebrow: '',
    grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'axolotl',
    sfx: null, bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null, items: [],
    layers: [{ object: 'axolotl', cueWord: 'axolotl', action: 'swam' }], ...over });
  const plan = (line: object) => ({ modelPlan: { topic: 'river', arc: 'journey',
    bgmMood: 'calm', model: 'qwen3:4b', lines: [line] },
    modelArt: { 0: { label: 'Axolotl',
      imageUrl: 'data:image/svg+xml,%3Csvg/%3E',
      left: { label: 'Axolotl',
        imageUrl: 'data:image/svg+xml,%3Csvg/%3E' } } } }) as Parameters<typeof enhanceGeneratedScenes>[2];

  // Beyond-library drawn subject: loop + entrance + tracks.
  const drawn = enhanceGeneratedScenes(
    [scene('The axolotl swam through the quiet water', 5)], '16:9',
    plan(modelLine({}))).scenes[0];
  const subject = drawn.elements.find(e => e.id.endsWith('-director-subject'));
  living(subject, 'drawn subject');
  assert.notEqual(subject?.animation, 'none', 'drawn subject arrives');
  assert.ok(subject?.motionTracks
    && Object.values(subject.motionTracks).some(k => k?.length),
    'drawn subject carries motion tracks');

  // Comparison: both drawn sides live, offset from each other.
  const cmp = enhanceGeneratedScenes(
    [scene('The axolotl is longer than the boat', 6)], '16:9',
    plan(modelLine({ grammar: 'comparison', left: 'axolotl', right: 'boat',
      leftValue: '2', rightValue: '1' }))).scenes[0];
  const left = cmp.elements.find(e => e.id.endsWith('-director-cmp-left'));
  const right = cmp.elements.find(e => e.id.endsWith('-director-cmp-right'));
  living(left, 'comparison left'); living(right, 'comparison right');
  assert.notEqual(left?.loopAnimation, right?.loopAnimation,
    'comparison sides never move in lockstep');

  // Model-grammar art is the primary drawn subject of its scene.
  const gram = enhanceGeneratedScenes(
    [scene('Forty taka bought the rice for the family', 5)], '16:9',
    plan(modelLine({ grammar: 'data', subject: '', hero: '40 Taka',
      cueWord: 'forty', value: '40', items: ['40 taka'], layers: [] }))).scenes[0];
  living(gram.elements.find(e => e.id.includes('-director-model-')),
    'model grammar art');

  // Concept art likewise.
  const concept = enhanceGeneratedScenes(
    [scene('Patience carried the family through the long wait', 5)], '16:9',
    plan(modelLine({ grammar: 'concept', subject: 'patience',
      hero: 'Patience', cueWord: 'patience', layers: [] }))).scenes[0];
  living(concept.elements.find(e => e.id.endsWith('-director-concept')),
    'concept art');

  // Square/portrait aspects are the user's choice too: concept
  // art owns a box with margin there, never the full frame —
  // a 100×100 object slides the whole plane on entrance and
  // eats every stage click (object/background separation).
  for (const aspect of ['1:1', '4:5'] as const) {
    const square = enhanceGeneratedScenes(
      [scene('Patience carried the family through the long wait', 5)], aspect,
      plan(modelLine({ grammar: 'concept', subject: 'patience',
        hero: 'Patience', cueWord: 'patience', layers: [] }))).scenes[0];
    const art = square.elements.find(e => e.id.endsWith('-director-concept'));
    assert.ok(art && art.width < 98 && art.height < 98
      && art.x > 0 && art.y > 0
      && art.x + art.width < 100 && art.y + art.height < 100,
      `${aspect} concept art own box with margin, got ${art?.x},${art?.y} ${art?.width}×${art?.height}`);
    living(art, `${aspect} concept art`);
  }

  // Compiled illustration: background plane still, object
  // planes live.
  const planes = [0, 1, 2].map(k => ({ id: `p${k}`, type: 'image',
    label: `Sentence illustration / plane${k}`, fullBleed: true,
    imageUrl: 'data:image/svg+xml,%3Csvg/%3E', x: 0, y: 0, width: 100,
    height: 100, zIndex: k, opacity: 1, animation: 'fade', delay: 0,
    hidden: false, locked: false })) as never[];
  const compiled = enhanceGeneratedScenes(
    [{ ...scene('Something entirely unnamed happened quietly', 5),
      elements: planes }], '16:9').scenes[0];
  const planeEls = compiled.elements.filter(e =>
    e.label.startsWith('Sentence illustration /'));
  assert.equal(planeEls[0]?.loopAnimation, 'none',
    'compiled background plane never moves');
  planeEls.slice(1).forEach((el, k) => living(el, `compiled object plane ${k + 1}`));

  // Grief stays still: living motion is not forced motion.
  const grief = enhanceGeneratedScenes(
    [scene('The axolotl was gone and the water was silent', 5)], '16:9',
    plan(modelLine({ emotion: 'sad' }))).scenes[0];
  assert.equal(grief.elements.find(e =>
    e.id.endsWith('-director-subject'))?.loopAnimation, 'none',
    'grief subject stays still');
});

test('owner verdict: participle change answers, absent-then-present lands present', () => {
  // 2026-12-24 word-layer round: perfect/passive narration
  // ("has sunk", "was sunk", "has risen") produced NO beat —
  // the object never answered its change-verb. And a thing
  // first named absent ("No boat came… but the boat returned")
  // entered on the absent mention, before the line brought it in.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat has sunk beside the lighthouse'), ['sink:sunk']);
  assert.deepEqual(kinds('The boat was sunk by the wave beside the lighthouse'), ['sink:sunk']);
  assert.deepEqual(kinds('The lighthouse has risen above the village'), ['grow:risen']);
  assert.deepEqual(kinds('The boat had fallen below the river'), ['sink:fallen']);
  // Adjective participle is not an event; the real verb answers.
  assert.deepEqual(kinds('The fallen lighthouse rose above the village'), ['grow:rose']);
  // Negated/future participles stay unenacted.
  assert.deepEqual(kinds('The boat has not sunk beside the lighthouse'), []);
  assert.deepEqual(kinds('The boat will have sunk by tomorrow'), []);
  // End to end: only the verb's owner answers the participle.
  const { scenes: b } = enhanceGeneratedScenes(
    [scene('The boat was sunk by the wave beside the lighthouse', 6)], '16:9');
  const objects = b[0].elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id));
  const boat = objects.find(e => /Boat/.test(e.label))!;
  const lighthouse = objects.find(e => /Lighthouse/.test(e.label))!;
  assert.ok((boat.motionTracks?.scale ?? []).some(k => k.value < 0.94),
    'boat sinks on "was sunk"');
  assert.ok(!(lighthouse.motionTracks?.scale ?? []).some(k => k.value < 0.97),
    'lighthouse does not sink on the boat\'s participle');
  // Absent-then-present: entrance waits for the present mention.
  const late = enhanceGeneratedScenes(
    [scene('No boat came that winter, but the boat returned beside the lighthouse in spring', 6)],
    '16:9').scenes[0];
  const lateBoat = late.elements.filter(e =>
    /-director-(subject|relation|relation-2|extra-\d+)$/.test(e.id))
    .find(e => /Boat/.test(e.label))!;
  assert.ok((lateBoat.delay ?? 0) > 1.5,
    `boat lands on its present mention, not "No boat": delay ${lateBoat.delay}`);
});

test('owner verdict: comparative adjective carries the change direction', () => {
  // 2026-12-24 word-layer round: "got wider / got bigger /
  // got higher" answered nothing, and "grew darker / grew
  // narrower / grew quiet" answered GROW — the layer swelled
  // while the line darkened. The adjective is the change.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The river got wider every year'), ['grow:wider']);
  assert.deepEqual(kinds('The crowd got bigger outside the station'), ['grow:bigger']);
  assert.deepEqual(kinds('Prices got higher in the market'), ['grow:higher']);
  assert.deepEqual(kinds('The night grew darker over the village'), ['sink:darker']);
  assert.deepEqual(kinds('The road grew narrower near the bridge'), ['sink:narrower']);
  assert.deepEqual(kinds('The village grew quiet after midnight'), ['sink:quiet']);
  assert.deepEqual(kinds('The bag became heavier with every stone'), ['grow:heavier']);
  assert.deepEqual(kinds('The sky turned dark before the storm'), ['sink:dark']);
  assert.deepEqual(kinds('The room went silent after the bell'), ['sink:silent']);
  assert.deepEqual(kinds('The boat got closer to the lighthouse'), ['arrive:closer']);
  assert.deepEqual(kinds('The market got more crowded by noon'), ['grow:crowded']);
  assert.deepEqual(kinds('The road got less crowded after dark'), ['sink:crowded']);
  assert.deepEqual(kinds('The hall became empty after the fair'), ['vanish:empty']);
  // Controls: comparative describing a noun, state comparison,
  // getting ready, becoming a person, purpose/future/question.
  assert.deepEqual(kinds('The bigger boat crossed the river'), ['turn:crossed']);
  assert.deepEqual(kinds('She was taller than her brother'), []);
  assert.deepEqual(kinds('The children got ready for school'), []);
  assert.deepEqual(kinds('She became a teacher in the village'), ['turn:became']);
  // The purpose comparative stays suppressed; the digging
  // itself is asserted work and answers (work-verb round).
  assert.deepEqual(kinds('They dug the channel to get wider water'), ['turn:dug']);
  assert.deepEqual(kinds('Tomorrow the river gets wider'), []);
  assert.deepEqual(kinds('Did the river get wider that year?'), []);
  assert.deepEqual(kinds('The night did not grow darker'), []);
  // Ownership: the subject answers, the neighbour does not.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The river got wider beside the village',
    ['river', 'village']), [['grow'], []]);
  assert.deepEqual(cast('The night grew darker over the village',
    ['night', 'village']), [['sink'], []]);
  assert.deepEqual(cast('The boat got closer to the lighthouse',
    ['boat', 'lighthouse']), [['arrive'], []]);
});

test('owner verdict: everyday magnitude and structure verbs answer on their word', () => {
  // 2026-12-24 word-layer round: "raised the flag", "lowered
  // the bucket", "sales tumbled", "prices shot up", "the
  // bridge gave way", "the roof caved in", "the market
  // bounced back", "the sun dipped", "the balloon popped",
  // "shadows lengthened" answered nothing; "the lights
  // flickered" arrived the lights and "leaves rustled"
  // turned the leaves (plural noun read as a verb).
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She raised the flag above the school'), ['grow:raised']);
  assert.deepEqual(kinds('He lowered the bucket into the well'), ['sink:lowered']);
  assert.deepEqual(kinds('Sales tumbled after the festival'), ['sink:tumbled']);
  assert.deepEqual(kinds('The crowd surged toward the gate'), ['grow:surged']);
  assert.deepEqual(kinds('Prices shot up in a week'), ['grow:shot']);
  assert.deepEqual(kinds('The bridge gave way under the truck'), ['sink:gave']);
  assert.deepEqual(kinds('The roof caved in during the storm'), ['sink:caved']);
  assert.deepEqual(kinds('The market bounced back in spring'), ['arrive:bounced']);
  assert.deepEqual(kinds('The sun dipped below the hills'), ['sink:dipped']);
  assert.deepEqual(kinds('The balloon popped in her hand'), ['vanish:popped']);
  assert.deepEqual(kinds('The shadows lengthened at dusk'), ['grow:lengthened']);
  assert.deepEqual(kinds('The ground shook under their feet'), ['turn:shook']);
  assert.deepEqual(kinds('The sky cleared after the storm'), ['vanish:cleared']);
  assert.deepEqual(kinds('The lights flickered and died'), ['turn:flickered', 'vanish:died']);
  assert.deepEqual(kinds('Leaves rustled in the trees'), ['turn:rustled']);
  // Controls: visiting idiom, future, negation, question.
  assert.deepEqual(kinds('She popped into the shop for rice'), []);
  assert.deepEqual(kinds('Tomorrow prices will shoot up'), []);
  assert.deepEqual(kinds('The bridge did not give way'), []);
  assert.deepEqual(kinds('Did the roof cave in?'), []);
  // Ownership: the patient/subject answers, neighbour does not.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She raised the flag above the school',
    ['flag', 'school']), [['grow'], []]);
  assert.deepEqual(cast('He lowered the bucket into the well',
    ['bucket', 'well']), [['sink'], []]);
  assert.deepEqual(cast('The bridge gave way under the truck',
    ['bridge', 'truck']), [['sink'], []]);
});

test('owner verdict: near-miss, attempted and modal changes do not enact', () => {
  // 2026-12-24 word-layer round: "the boat almost sank",
  // "failed to rise", "refused to leave", "may close", "must
  // leave", "should have left" all enacted a change the line
  // says did not (yet) happen — the layer moved against the
  // script. Asserted twins must keep answering.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat almost sank in the storm'), []);
  assert.deepEqual(kinds('The children nearly fell from the bridge'), []);
  assert.deepEqual(kinds('The price almost doubled overnight'), []);
  assert.deepEqual(kinds('The boat had almost sunk when help came'), ['arrive:came']);
  assert.deepEqual(kinds('The village nearly completely disappeared under water'), []);
  assert.deepEqual(kinds('The boat all but sank in the storm'), []);
  assert.deepEqual(kinds('The flood nearly washed the village away'), []);
  assert.deepEqual(kinds('The boat failed to rise with the tide'), []);
  assert.deepEqual(kinds('She refused to leave the village'), []);
  assert.deepEqual(kinds('He tried in vain to rise'), []);
  assert.deepEqual(kinds('The boat decided to leave at dawn'), []);
  assert.deepEqual(kinds('The market may close early today'), []);
  assert.deepEqual(kinds('The boat must leave before dawn'), []);
  assert.deepEqual(kinds('The boat should have left at dawn'), []);
  assert.deepEqual(kinds('The boat may have sunk in the storm'), []);
  assert.deepEqual(kinds('The boat has to leave before dawn'), []);
  assert.deepEqual(kinds('The river may get wider this year'), []);
  assert.deepEqual(kinds('The river almost got wider'), []);
  // Controls: almost scoping a quantifier, asserted success,
  // past obligation, inferred actual, just/barely happened.
  assert.deepEqual(kinds('Almost every boat sank that night'), ['sink:sank']);
  assert.deepEqual(kinds('The children nearly all fell asleep'), ['sink:asleep']);
  assert.deepEqual(kinds('The boat almost sank and then it rose again'), ['grow:rose']);
  assert.deepEqual(kinds('She tried hard and the gate opened'), ['arrive:opened']);
  assert.deepEqual(kinds('They failed at first, then the bridge rose'), ['grow:rose']);
  assert.deepEqual(kinds('She managed to rise from the chair'), ['grow:rise']);
  assert.deepEqual(kinds('The boat had to leave before dawn'), ['turn:leave']);
  assert.deepEqual(kinds('The boat must have left before dawn'), ['turn:left']);
  assert.deepEqual(kinds('The boat just sank near the shore'), ['sink:sank']);
  assert.deepEqual(kinds('The water barely rose that day'), ['grow:rose']);
  // Comparative direction words from the same probe.
  assert.deepEqual(kinds('Things got worse in the village'), ['sink:worse']);
  assert.deepEqual(kinds('The road got better after the rain'), ['grow:better']);
  // Ownership: a near-miss moves neither layer; the asserted
  // second change moves only its own.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The boat almost sank beside the lighthouse',
    ['boat', 'lighthouse']), [[], []]);
  assert.deepEqual(cast('The boat almost sank, then the lighthouse rose',
    ['boat', 'lighthouse']), [[], ['grow']]);
});

test('owner verdict: aspectual governor is one beat, degree comparative keeps direction', () => {
  // 2026-12-24 word-layer round: "began to sink" arrived AND
  // sank, "stopped falling" vanished AND sank, "prices
  // stopped rising" vanished the prices while they rose —
  // one spoken change pulsed the layer against itself.
  // "Got much wider" answered nothing and "grew very dark"
  // answered grow. One change, one beat, right direction.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The boat began to sink beside the lighthouse'), ['sink:sink']);
  assert.deepEqual(kinds('The river started rising again'), ['grow:rising']);
  assert.deepEqual(kinds('The market began to empty'), ['vanish:empty']);
  assert.deepEqual(kinds('The night began growing darker'), ['sink:darker']);
  assert.deepEqual(kinds('The rain stopped falling over the village'), ['vanish:stopped']);
  assert.deepEqual(kinds('The snow ceased falling at dawn'), ['vanish:ceased']);
  assert.deepEqual(kinds('Prices stopped rising that winter'), ['turn:stopped']);
  assert.deepEqual(kinds('The boat stopped sinking near the shore'), ['turn:stopped']);
  assert.deepEqual(kinds('The children stopped running to school'), ['turn:stopped']);
  assert.deepEqual(kinds('She stopped the boat near the shore'), ['turn:stopped']);
  assert.deepEqual(kinds('They stopped the fire in the kitchen'), ['vanish:stopped']);
  // Controls: beginning a thing/activity keeps its arrival;
  // negated/future cessation and beginning enact nothing.
  // Weather-verb round: rain itself is the change now, so
  // the aspectual governor yields to it like "began to sink".
  assert.deepEqual(kinds('It began to rain over the fields'), ['turn:rain']);
  assert.deepEqual(kinds('She began the journey at dawn'), ['arrive:began']);
  assert.deepEqual(kinds('The rain did not stop falling'), []);
  assert.deepEqual(kinds('Tomorrow the rain will stop falling'), []);
  assert.deepEqual(kinds('The boat will begin to sink'), []);
  assert.deepEqual(kinds('Prices kept rising that winter'), ['grow:rising']);
  // Degree comparative: direction from the adjective.
  assert.deepEqual(kinds('The river got much wider after the rain'), ['grow:wider']);
  assert.deepEqual(kinds('The night grew very dark over the fields'), ['sink:dark']);
  assert.deepEqual(kinds('The crowd became more and more crowded'), ['grow:crowded']);
  assert.deepEqual(kinds('The room became very empty'), ['vanish:empty']);
  assert.deepEqual(kinds('The bag got very big'), ['grow:big']);
  assert.deepEqual(kinds('The village grew so quiet'), ['sink:quiet']);
  // Ownership: the one beat moves only its own layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The rain stopped falling over the village',
    ['rain', 'village']), [['vanish'], []]);
  assert.deepEqual(cast('Prices stopped rising in the market',
    ['prices', 'market']), [['turn'], []]);
  assert.deepEqual(cast('The boat began to sink beside the lighthouse',
    ['boat', 'lighthouse']), [['sink'], []]);
});

test('owner verdict: everyday movement answers, static and idiom readings do not', () => {
  // 2026-12-24 word-layer round: locomotion and oscillation
  // had no beat at all ("the children ran", "she walked
  // away", "the horse galloped", "the trees swayed", "the
  // sun set" sat still), and blowing out a candle only
  // turned. Negation also reached across a clause comma
  // ("did not sink, it floated away" answered nothing).
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The children ran to the school'), ['turn:ran']);
  assert.deepEqual(kinds('The horse galloped across the field'), ['turn:galloped']);
  assert.deepEqual(kinds('The train sped through the night'), ['turn:sped']);
  assert.deepEqual(kinds('He rode the bicycle to the market'), ['turn:rode']);
  assert.deepEqual(kinds('The baby crawled toward the door'), ['turn:crawled']);
  assert.deepEqual(kinds('She walked away from the village'), ['vanish:walked']);
  assert.deepEqual(kinds('She walked out of the room'), ['vanish:walked']);
  assert.deepEqual(kinds('The children ran out of the house'), ['vanish:ran']);
  assert.deepEqual(kinds('She ran out of breath on the hill'), []);
  assert.deepEqual(kinds('The children ran back home'), ['arrive:ran']);
  assert.deepEqual(kinds('He walked down the road'), ['turn:walked']);
  assert.deepEqual(kinds('The trees swayed in the wind'), ['turn:swayed']);
  assert.deepEqual(kinds('The lamp swung above the boat'), ['turn:swung']);
  assert.deepEqual(kinds('The wheel spun faster and faster'), ['turn:spun']);
  assert.deepEqual(kinds('The stars twinkled over the village'), ['turn:twinkled']);
  assert.deepEqual(kinds('The sun set behind the hills'), ['sink:set']);
  assert.deepEqual(kinds('The sun is setting behind the hills'), ['sink:setting']);
  assert.deepEqual(kinds('She blew out the candle'), ['vanish:blew']);
  assert.deepEqual(kinds('The candle blew out in the wind'), ['vanish:blew']);
  assert.deepEqual(kinds('She turned out the light'), ['vanish:turned']);
  assert.deepEqual(kinds('The flowers blossomed in spring'), ['grow:blossomed']);
  assert.deepEqual(kinds('The crowd dispersed after the meeting'), ['vanish:dispersed']);
  assert.deepEqual(kinds('Rain poured over the village'), ['turn:poured']);
  // Controls: static geography, managing, noun readings and
  // non-asserted movement enact nothing; a clause comma ends
  // negation scope but coordinated negation keeps it.
  assert.deepEqual(kinds('The road ran beside the river'), []);
  assert.deepEqual(kinds('She ran the shop for ten years'), []);
  assert.deepEqual(kinds('She set the table for dinner'), []);
  assert.deepEqual(kinds('A walk in the park calmed her'), []);
  assert.deepEqual(kinds('The waves crashed on the rocks'), ['sink:crashed']);
  assert.deepEqual(kinds('It turned out to be a dream'), ['turn:turned']);
  assert.deepEqual(kinds('The children did not run to school'), []);
  assert.deepEqual(kinds('The children may run to school'), []);
  assert.deepEqual(kinds('She refused to walk home'), []);
  assert.deepEqual(kinds('She almost walked away'), []);
  assert.deepEqual(kinds('Tomorrow the children will run to school'), []);
  assert.deepEqual(kinds('Did the children run to school?'), []);
  assert.deepEqual(kinds('The boat did not sink, it floated away'), ['vanish:floated']);
  assert.deepEqual(kinds('Prices did not rise, they fell'), ['sink:fell']);
  assert.deepEqual(kinds('The boat did not sink, or rise'), []);
  assert.deepEqual(kinds('The boat did not, in fact, sink'), []);
  // Ownership: the movement beat moves only its own layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The children ran past the lighthouse toward the school',
    ['children', 'lighthouse', 'school']), [['turn'], [], []]);
  assert.deepEqual(cast('She walked away from the village',
    ['she', 'village']), [['vanish'], []]);
});

test('owner verdict: change-of-state verbs answer, noun spellings do not', () => {
  // 2026-12-24 word-layer round: everyday change-of-state
  // verbs had no beat ("the volcano erupted", "the water
  // evaporated", "the wall crumbled", "the flood receded",
  // "the lamp dimmed", "the pain eased", "the mist
  // thickened", "the iron rusted", "the kettle steamed" sat
  // still), "dawn broke" sank, and "the tide went out" only
  // turned. Bare noun/adjective spellings stay silent.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The volcano erupted at midnight'), ['grow:erupted']);
  assert.deepEqual(kinds('The water evaporated in the heat'), ['vanish:evaporated']);
  assert.deepEqual(kinds('The old wall crumbled into dust'), ['sink:crumbled']);
  assert.deepEqual(kinds('The flood water receded slowly'), ['sink:receded']);
  assert.deepEqual(kinds('The lamp dimmed in the corner'), ['sink:dimmed']);
  assert.deepEqual(kinds('The pain eased by morning'), ['sink:eased']);
  assert.deepEqual(kinds('The mist thickened over the field'), ['grow:thickened']);
  assert.deepEqual(kinds('The seeds germinated in the wet soil'), ['grow:germinated']);
  assert.deepEqual(kinds('His voice softened as he spoke'), ['sink:softened', 'turn:spoke'],
    'the softening sinks and the speaking itself answers');
  assert.deepEqual(kinds('The iron rusted in the rain'), ['turn:rusted']);
  assert.deepEqual(kinds('The milk curdled in the sun'), ['turn:curdled']);
  assert.deepEqual(kinds('The kettle steamed on the stove'), ['turn:steamed']);
  assert.deepEqual(kinds('The soup simmered on low heat'), ['turn:simmered']);
  assert.deepEqual(kinds('Dawn broke over the village'), ['arrive:broke']);
  assert.deepEqual(kinds('The day broke cold and grey'), ['arrive:broke']);
  assert.deepEqual(kinds('The tide went out before dawn'), ['sink:went']);
  // Controls: noun/adjective spellings, a thing breaking, a
  // boat departing, and non-asserted change enact nothing.
  assert.deepEqual(kinds('A dim lamp stood in the corner'), []);
  assert.deepEqual(kinds('She crossed the river with ease'), ['turn:crossed']);
  assert.deepEqual(kinds('The rusted gate opened slowly'), ['arrive:opened']);
  assert.deepEqual(kinds('At low ebb the boats rested'), []);
  assert.deepEqual(kinds('The wall broke in the flood'), ['sink:broke']);
  assert.deepEqual(kinds('The boat went out at dawn'), ['turn:went']);
  assert.deepEqual(kinds('Night fell over the village'), ['sink:fell']);
  assert.deepEqual(kinds('Tomorrow the mist will thicken'), []);
  assert.deepEqual(kinds('The water may evaporate'), []);
  assert.deepEqual(kinds('Did the volcano erupt?'), []);
  // Ownership: the patient answers, not the agent or neighbour.
  const line = 'She dimmed the lamp beside the boat';
  const layers = ['she', 'lamp', 'boat'].map((cue, i) => ({ key: String(i), cue }));
  assert.deepEqual(layers.map((l, i) => beatsForLayer(captionBeats(line, 6), line,
    l, layers, 0, 0.6).map(b => b.kind)), [[], ['sink'], []]);
});

test('owner verdict: magnitude and life verbs answer, noun spellings do not', () => {
  // 2026-12-24 word-layer round: everyday magnitude/life
  // verbs had no beat ("the line shortened", "the well
  // deepened", "trade dwindled", "the market revived", "the
  // rope tightened", "snow blanketed the village", "tears
  // streamed" sat still), and the noun "tears" matched the
  // tear-down phrasal across its own verb, vanishing the
  // tears. Bare adjective/noun spellings stay silent.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The line shortened by noon'), ['sink:shortened']);
  assert.deepEqual(kinds('The well deepened every summer'), ['grow:deepened']);
  assert.deepEqual(kinds('Trade dwindled through the winter'), ['sink:dwindled']);
  assert.deepEqual(kinds('The market revived after the rains'), ['arrive:revived']);
  assert.deepEqual(kinds('The garden flourished in the rain'), ['grow:flourished']);
  assert.deepEqual(kinds('The village prospered under the new road'), ['grow:prospered']);
  assert.deepEqual(kinds('The wind strengthened through the night'), ['grow:strengthened']);
  assert.deepEqual(kinds('The fruit ripened on the tree'), ['grow:ripened']);
  assert.deepEqual(kinds('Demand lessened after the harvest'), ['sink:lessened']);
  assert.deepEqual(kinds('The bridge weakened in the flood'), ['sink:weakened']);
  assert.deepEqual(kinds('The flowers withered in the heat'), ['sink:withered']);
  assert.deepEqual(kinds('Her hair greyed with age'), ['turn:greyed']);
  assert.deepEqual(kinds('His face paled at the news'), ['sink:paled']);
  assert.deepEqual(kinds('The milk soured in the heat'), ['turn:soured']);
  assert.deepEqual(kinds('The bread staled on the shelf'), ['turn:staled']);
  assert.deepEqual(kinds('The rope tightened around the post'), ['turn:tightened']);
  assert.deepEqual(kinds('The knot loosened slowly'), ['turn:loosened']);
  assert.deepEqual(kinds('The glue hardened overnight'), ['turn:hardened']);
  assert.deepEqual(kinds('The paint peeled from the wall'), ['turn:peeled']);
  assert.deepEqual(kinds('Dust settled on the shelves'), ['sink:settled']);
  assert.deepEqual(kinds('The channel silted up over years'), ['sink:silted']);
  assert.deepEqual(kinds('The bank eroded in the flood'), ['sink:eroded']);
  assert.deepEqual(kinds('Snow blanketed the village'), ['vanish:blanketed']);
  assert.deepEqual(kinds('Weeds choked the garden path'), ['turn:choked']);
  assert.deepEqual(kinds('The lake iced over in winter'), ['turn:iced']);
  assert.deepEqual(kinds('Prices steadied after the harvest'), ['turn:steadied']);
  assert.deepEqual(kinds('Trade slowed after the fair'), ['sink:slowed']);
  assert.deepEqual(kinds('The garden was blooming in spring'), ['grow:blooming']);
  // The particle belongs to the intervening verb, not the
  // noun before it; a real tear-down still vanishes.
  assert.deepEqual(kinds('Tears streamed down her face'), ['turn:streamed']);
  assert.deepEqual(kinds('Tears stream down her face'), ['turn:stream']);
  assert.deepEqual(kinds('She tears the poster down'), ['vanish:tears']);
  assert.deepEqual(kinds('She carried the folded blanket away'), ['vanish:carried']);
  assert.deepEqual(kinds('She carried the light away'), ['vanish:carried']);
  // Controls: adjective/noun spellings and non-asserted
  // change enact nothing.
  assert.deepEqual(kinds('The sour milk stood on the shelf'), []);
  assert.deepEqual(kinds('The stale bread sat on the plate'), []);
  assert.deepEqual(kinds('A very slow river flowed past the village'), ['turn:flowed']);
  assert.deepEqual(kinds('A mountain stream flowed past the village'), ['turn:flowed']);
  assert.deepEqual(kinds('The tightened rope held the boat'), []);
  assert.deepEqual(kinds('The mature tree stood by the road'), []);
  assert.deepEqual(kinds('Tomorrow the line shortens'), []);
  assert.deepEqual(kinds('The line did not shorten'), []);
  assert.deepEqual(kinds('Did the well deepen?'), []);
  assert.deepEqual(kinds('The market may revive'), []);
  assert.deepEqual(kinds('She almost loosened the knot'), []);
  assert.deepEqual(kinds('He tried to tighten the rope'), []);
  // Ownership: the patient answers, not the agent or neighbour.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She tightened the rope around the boat',
    ['she', 'rope', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers deepened the well beside the road',
    ['workers', 'well', 'road']), [[], ['grow'], []]);
  assert.deepEqual(cast('Snow blanketed the village beside the river',
    ['snow', 'village', 'river']), [[], ['vanish'], []]);
  assert.deepEqual(cast('Tears streamed down her face',
    ['tears', 'face']), [['turn'], []]);
});

test('owner verdict: audible activity and progressive change answer, noun spellings do not', () => {
  // 2026-12-24 word-layer round: audible activity had no
  // beat ("the dog barked", "the children laughed", "the
  // bell rang", "the kettle whistled" sat still) and the
  // progressive forms of vanish/arrive/turn were missing
  // ("the market was closing", "the ferry was returning",
  // "the gate was opening" answered nothing while "was
  // sinking / were rising" already answered). Purpose
  // infinitives of the same verbs ("waited to return",
  // "raised her hand to wave") enacted the intention.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The dog barked at the gate'), ['turn:barked']);
  assert.deepEqual(kinds('The children laughed in the yard'), ['turn:laughed']);
  assert.deepEqual(kinds('The baby cried in the cradle'), ['turn:cried']);
  assert.deepEqual(kinds('The bell rang over the village'), ['turn:rang']);
  assert.deepEqual(kinds('The kettle whistled on the stove'), ['turn:whistled']);
  assert.deepEqual(kinds('The clock ticked through the night'), ['turn:ticked']);
  assert.deepEqual(kinds('The hens clucked in the yard'), ['turn:clucked']);
  assert.deepEqual(kinds('She sang beside the river'), ['turn:sang']);
  assert.deepEqual(kinds('The drum beat through the night'), ['turn:beat']);
  assert.deepEqual(kinds('She knocked on the door'), ['turn:knocked']);
  assert.deepEqual(kinds('The fire crackled in the hearth'), ['turn:crackled']);
  assert.deepEqual(kinds('The market was closing for the night'), ['vanish:closing']);
  assert.deepEqual(kinds('The boat was disappearing into the mist'), ['vanish:disappearing']);
  assert.deepEqual(kinds('The ferry was returning to the harbour'), ['arrive:returning']);
  assert.deepEqual(kinds('The train was arriving at the station'), ['arrive:arriving']);
  assert.deepEqual(kinds('The gate was opening slowly'), ['arrive:opening']);
  assert.deepEqual(kinds('The ice was breaking under the boat'), ['sink:breaking']);
  assert.deepEqual(kinds('The fire was dying in the hearth'), ['vanish:dying']);
  assert.deepEqual(kinds('The boat was turning toward the shore'), ['turn:turning']);
  assert.deepEqual(kinds('The dog kept barking at the gate'), ['turn:barking']);
  assert.deepEqual(kinds('The gate kept opening and closing'),
    ['arrive:opening', 'vanish:closing']);
  // Controls: noun spellings, closing/opening compounds,
  // purpose intention and non-asserted sound enact nothing.
  assert.deepEqual(kinds('The ring slipped from her finger'), []);
  assert.deepEqual(kinds('A thin cry hung in the air'), []);
  assert.deepEqual(kinds('The beat stopped at midnight'), ['vanish:stopped']);
  assert.deepEqual(kinds('The crowd clapped at the end'), ['turn:clapped']);
  assert.deepEqual(kinds('Closing time came for the market'), ['arrive:came']);
  assert.deepEqual(kinds('Opening day drew a crowd'), []);
  assert.deepEqual(kinds('The market closing bell rang'), ['turn:rang']);
  assert.deepEqual(kinds('She waited to return home'), []);
  assert.deepEqual(kinds('He opened the gate to enter the yard'), ['arrive:opened']);
  assert.deepEqual(kinds('She raised her hand to wave at the boat'), ['grow:raised']);
  assert.deepEqual(kinds('The dog did not bark at the gate'), []);
  assert.deepEqual(kinds('Tomorrow the dog will bark'), []);
  assert.deepEqual(kinds('The crowd may cheer tomorrow'), []);
  assert.deepEqual(kinds('She tried to whisper the secret'), []);
  assert.deepEqual(kinds('Was the dog barking at the gate?'), []);
  assert.deepEqual(kinds('A thin cry hung in the air'), []);
  assert.deepEqual(kinds('A loud bark woke the village'), ['arrive:woke']);
  assert.deepEqual(kinds('Her whisper reached the child'), ['arrive:reached']);
  assert.deepEqual(kinds('Their return surprised the village'), []);
  assert.deepEqual(kinds('The narrow lane led to the river'), []);
  assert.deepEqual(kinds('An open door stood in the wall'), []);
  assert.deepEqual(kinds('The door stood open all day'), []);
  assert.deepEqual(kinds('The market stayed closed for a week'), []);
  assert.deepEqual(kinds('The gate swung open in the wind'),
    ['turn:swung', 'arrive:open']);
  assert.deepEqual(kinds('The children laugh in the yard'), ['turn:laugh']);
  // Ownership: the sound moves only its own layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The dog barked beside the lighthouse',
    ['dog', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('The market was closing beside the river',
    ['market', 'river']), [['vanish'], []]);
});

test('owner verdict: comparison sides move as what they are, not one slot cast', () => {
  // Probe 2026-12-24 late: both comparison sides faded in at
  // exactly 0.8s, looped by (scene+side)%3 slot rotation at
  // the subject's copied speed, and left on the same exit for
  // the same duration — whale/bus, candle/lighthouse and
  // mountain/village all shared one cast ("motion is same in
  // every scene"). Each side now arrives/lives/leaves by its
  // own nature, the right answering on a different channel.
  const sidesOf = (caption: string, before: string[] = []) => {
    const scenes = [...before, caption].map(c => scene(c, 5));
    const out = enhanceGeneratedScenes(scenes, '16:9').scenes.at(-1)!;
    const left = out.elements.find(e => e.id.endsWith('-director-cmp-left'))!;
    const right = out.elements.find(e => e.id.endsWith('-director-cmp-right'))!;
    assert.ok(left && right, `${caption}: both sides present`);
    return { left, right };
  };
  for (const caption of [
    'The blue whale is bigger than a bus',
    'The candle is smaller than the lighthouse',
    'The mountain is taller than the village',
  ]) {
    const { left, right } = sidesOf(caption);
    assert.notEqual(left.animation, 'fade', `${caption}: left arrives with travel`);
    assert.notEqual(right.animation, 'fade', `${caption}: right arrives with travel`);
    assert.notEqual(left.animation, right.animation, `${caption}: entrances differ`);
    assert.notEqual(left.loopAnimation, right.loopAnimation, `${caption}: loops differ`);
    assert.notEqual(left.exitAnimation, right.exitAnimation, `${caption}: exits differ`);
    assert.notEqual(left.loopSpeed, right.loopSpeed, `${caption}: loop speeds differ`);
    assert.ok(left.animDuration !== 0.8 || right.animDuration !== 0.8,
      `${caption}: entrance tempo is the object's own, not constant 0.8s`);
  }
  // Nature, not slot: the same comparison cast identically
  // wherever it sits in the video — no index rotation.
  const alone = sidesOf('The blue whale is bigger than a bus');
  const later = sidesOf('The blue whale is bigger than a bus',
    ['The river crossed the quiet village']);
  for (const side of ['left', 'right'] as const)
    assert.deepEqual(
      [later[side].animation, later[side].loopAnimation, later[side].exitAnimation],
      [alone[side].animation, alone[side].loopAnimation, alone[side].exitAnimation],
      `${side} cast follows the object, not the scene index`);
  // Stillness stays still, scoped to its owner: the still
  // candle only fades, while the lighthouse beside it lives
  // (a stopped subject must not freeze the whole cast).
  const still = sidesOf('The still candle is smaller than the lighthouse');
  assert.equal(still.left.animation, 'fade');
  assert.equal(still.left.loopAnimation, 'none');
  assert.equal(still.left.exitAnimation, 'fade-out');
  assert.notEqual(still.right.loopAnimation, 'none',
    'the unstilled side keeps its living motion');
});

test('owner verdict: everyday work answers on its patient, noun spellings do not', () => {
  // 2026-12-24 word-layer round: everyday work verbs had no
  // beat ("the workers dug the well", "he built a house",
  // "they painted the boat", "he rowed the boat", "he lifted
  // the sack" sat still) while sound and travel already
  // answered. Building arrives the thing built; other work
  // turns the patient it is done to.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The workers dug the well deeper'), ['turn:dug']);
  assert.deepEqual(kinds('He built a small house by the river'), ['arrive:built']);
  assert.deepEqual(kinds('They painted the boat bright red'), ['turn:painted']);
  assert.deepEqual(kinds('She sewed a new shirt for her son'), ['turn:sewed']);
  assert.deepEqual(kinds('The farmer harvested the rice'), ['turn:harvested']);
  assert.deepEqual(kinds('He sold the mangoes at the market'), ['turn:sold']);
  assert.deepEqual(kinds('She bought a new bicycle'), ['turn:bought']);
  assert.deepEqual(kinds('He read the letter twice'), ['turn:read']);
  assert.deepEqual(kinds('She wrote a song about the river'), ['turn:wrote']);
  assert.deepEqual(kinds('The tailor measured the cloth'), ['turn:measured']);
  assert.deepEqual(kinds('She cooked rice for the family'), ['turn:cooked']);
  assert.deepEqual(kinds('The boatman rowed across the river'), ['turn:rowed']);
  assert.deepEqual(kinds('The women washed clothes at the ghat'), ['turn:washed']);
  assert.deepEqual(kinds('Rain soaked the dry fields'), ['turn:soaked']);
  assert.deepEqual(kinds('The wind bent the young trees'), ['turn:bent']);
  assert.deepEqual(kinds('She tied the goat to the fence'), ['turn:tied']);
  assert.deepEqual(kinds('The mason laid bricks all morning'), ['turn:laid']);
  assert.deepEqual(kinds('She swept the courtyard clean'), ['turn:swept']);
  assert.deepEqual(kinds('He sharpened the knife on the stone'), ['turn:sharpened']);
  assert.deepEqual(kinds('The children splashed in the pond'), ['turn:splashed']);
  assert.deepEqual(kinds('He lifted the heavy sack'), ['grow:lifted']);
  assert.deepEqual(kinds('Workers cleared the road after the storm'), ['turn:cleared']);
  assert.deepEqual(kinds('She began to paint the boat'), ['turn:paint']);
  assert.deepEqual(kinds('He kept digging the well'), ['turn:digging']);
  assert.deepEqual(kinds('The house was built in a year'), ['arrive:built']);
  // Controls: noun/adjective spellings, intention, modal,
  // negation, future and stillness enact nothing; weather
  // lifting/clearing still vanishes.
  assert.deepEqual(kinds('The paint dried on the boat'), ['sink:dried']);
  assert.deepEqual(kinds('The harvest came early this year'), ['arrive:came']);
  // "cook" is the noun here; the tasting itself answers
  // since the contact round (2026-12-25).
  assert.deepEqual(kinds('The cook tasted the rice'), ['turn:tasted']);
  assert.deepEqual(kinds('A row of houses lined the street'), []);
  assert.deepEqual(kinds('The building stood by the river'), []);
  assert.deepEqual(kinds('The newly built house stood by the river'), []);
  assert.deepEqual(kinds('A written letter lay on the table'), []);
  assert.deepEqual(kinds('Her written song travelled far'), []);
  assert.deepEqual(kinds('She wove a mat from palm leaves'), ['turn:wove']);
  assert.deepEqual(kinds('Her cooking filled the house'), ['grow:filled']);
  assert.deepEqual(kinds('The mist lifted over the river'), ['vanish:lifted']);
  assert.deepEqual(kinds('The fog cleared by morning'), ['vanish:cleared']);
  assert.deepEqual(kinds('She wanted to paint the boat'), []);
  assert.deepEqual(kinds('They did not build the bridge'), []);
  assert.deepEqual(kinds('Tomorrow they build the bridge'), []);
  assert.deepEqual(kinds('The baby slept through the storm'), []);
  assert.deepEqual(kinds('She waited beside the gate'), []);
  // Ownership: the work moves only its patient layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('They painted the boat beside the lighthouse',
    ['boat', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('He built a house beside the river',
    ['house', 'river']), [['arrive'], []]);
  assert.deepEqual(cast('He lifted the sack beside the cart',
    ['sack', 'cart']), [['grow'], []]);
  assert.deepEqual(cast('Workers cleared the road beside the market',
    ['road', 'market']), [['turn'], []]);
});

test('owner verdict: weather and waking/landing answer, noun spellings and distant tomorrow do not', () => {
  // 2026-12-24 word-layer round: weather verbs and the
  // present forms of waking/landing had no beat ("it rained
  // all night", "lightning flashed", "she wakes before
  // dawn", "the plane lands at noon" sat still) while their
  // past/noun twins answered; a determiner-led -ing noun
  // ("the painting hung") turned its layer; and a future
  // marker four words after its verb ("leaves for the city
  // tomorrow") enacted the leaving now.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('It rained all night over the village'), ['turn:rained']);
  assert.deepEqual(kinds('It snowed through the long night'), ['turn:snowed']);
  assert.deepEqual(kinds('It drizzled through the morning'), ['turn:drizzled']);
  assert.deepEqual(kinds('It hailed on the tin roofs'), ['turn:hailed']);
  assert.deepEqual(kinds('Lightning flashed across the sky'), ['turn:flashed']);
  assert.deepEqual(kinds('Thunder thundered over the valley'), ['turn:thundered']);
  assert.deepEqual(kinds('She wakes before dawn every day'), ['arrive:wakes']);
  assert.deepEqual(kinds('The plane lands at noon'), ['arrive:lands']);
  assert.deepEqual(kinds('The ferry docks at the ghat'), ['arrive:docks']);
  assert.deepEqual(kinds('She was painting the boat at dawn'), ['turn:painting']);
  // Controls: noun spellings keep only the real verb's beat;
  // negation/future weather enacts nothing.
  assert.deepEqual(kinds('The rain fell on the village'), ['sink:fell']);
  assert.deepEqual(kinds('The snow covered the fields'), ['vanish:covered']);
  assert.deepEqual(kinds('Rain clouds gathered over the hills'), ['grow:gathered']);
  assert.deepEqual(kinds('Rain is falling on the fields'), ['sink:falling']);
  assert.deepEqual(kinds('A flash lit the dark sky'), ['arrive:lit']);
  assert.deepEqual(kinds('The land dried in the summer heat'), ['sink:dried']);
  assert.deepEqual(kinds('The dock stood empty at dawn'), []);
  assert.deepEqual(kinds('The painting hung on the wall'), []);
  assert.deepEqual(kinds('The cooking filled the house with smell'), ['grow:filled']);
  assert.deepEqual(kinds('It did not rain that summer'), []);
  assert.deepEqual(kinds('It will rain tomorrow over the village'), []);
  // Distant trailing future marker belongs to its verb's
  // phrase; a comma/today/next clause keeps its own beat.
  assert.deepEqual(kinds('She leaves for the city tomorrow'), []);
  assert.deepEqual(kinds('The boat returns to the harbour tomorrow'), []);
  assert.deepEqual(kinds('Prices rise in the market next year'), []);
  assert.deepEqual(kinds('The train arrives in the village tomorrow morning'), []);
  assert.deepEqual(kinds('Prices rise, next year they fall'), ['grow:rise']);
  assert.deepEqual(kinds('He arrives today, not tomorrow'), ['arrive:arrives']);
  assert.deepEqual(kinds('She sings when the ferry returns tomorrow'),
    ['turn:sings']);
  assert.deepEqual(kinds('The ferry leaves at dawn every day'), ['turn:leaves']);
  // Ownership: waking/landing move only their patient layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She wakes the children beside the lamp',
    ['children', 'lamp']), [['arrive'], []]);
  assert.deepEqual(cast('The ferry lands passengers beside the market',
    ['passengers', 'market']), [['arrive'], []]);
});

test('owner verdict: handling and craft answer on their patient, noun spellings and idioms do not', () => {
  // 2026-12-24 word-layer round: handling/craft/care verbs
  // had no beat ("she pushed the cart", "the farmer planted
  // the seedlings", "workers loaded the sacks", "the
  // children ate the mangoes", "she folded the clothes",
  // "he locked the gate", "she wove the cloth" sat still)
  // while digging/painting/washing already answered. Bare
  // carry stays silent transport; holding is a state.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She pushed the cart up the lane'), ['turn:pushed']);
  assert.deepEqual(kinds('He pulled the rope from the well'), ['turn:pulled']);
  assert.deepEqual(kinds('She threw the stone into the pond'), ['turn:threw']);
  assert.deepEqual(kinds('The farmer planted the seedlings'), ['turn:planted']);
  assert.deepEqual(kinds('Workers loaded the sacks onto the truck'), ['turn:loaded']);
  assert.deepEqual(kinds('The children ate the mangoes'), ['turn:ate']);
  assert.deepEqual(kinds('She drank the water from the pot'), ['turn:drank']);
  assert.deepEqual(kinds('The mother fed the baby'), ['turn:fed']);
  assert.deepEqual(kinds('She taught the children under the tree'), ['turn:taught']);
  assert.deepEqual(kinds('The doctor treated the patients'), ['turn:treated']);
  assert.deepEqual(kinds('She served the rice to the guests'), ['turn:served']);
  assert.deepEqual(kinds('He caught the fish in the net'), ['turn:caught']);
  assert.deepEqual(kinds('She picked the mangoes from the tree'), ['turn:picked']);
  assert.deepEqual(kinds('She collected the shells on the beach'), ['turn:collected']);
  assert.deepEqual(kinds('The women sorted the grain'), ['turn:sorted']);
  assert.deepEqual(kinds('He packed the bags for the journey'), ['turn:packed']);
  assert.deepEqual(kinds('She folded the clothes'), ['turn:folded']);
  assert.deepEqual(kinds('He locked the gate at dusk'), ['turn:locked']);
  assert.deepEqual(kinds('She unlocked the door'), ['turn:unlocked']);
  assert.deepEqual(kinds('She cleaned the courtyard'), ['turn:cleaned']);
  assert.deepEqual(kinds('She mended the net'), ['turn:mended']);
  assert.deepEqual(kinds('She ground the spices'), ['turn:ground']);
  assert.deepEqual(kinds('She wove the cloth on the loom'), ['turn:wove']);
  assert.deepEqual(kinds('He carved the wood'), ['turn:carved']);
  assert.deepEqual(kinds('She stitched the quilt'), ['turn:stitched']);
  assert.deepEqual(kinds('She began to fold the clothes'), ['turn:fold']);
  assert.deepEqual(kinds('He kept pushing the cart'), ['turn:pushing']);
  // Controls: noun/adjective spellings and idioms enact
  // nothing; intention/negation/future handling neither.
  assert.deepEqual(kinds('The plant grew beside the wall'), ['grow:grew']);
  assert.deepEqual(kinds('The plants grew beside the wall'), ['grow:grew']);
  assert.deepEqual(kinds('A throw of the dice decided it'), []);
  assert.deepEqual(kinds('The catch filled the basket'), ['grow:filled']);
  assert.deepEqual(kinds('The feed filled the trough'), ['grow:filled']);
  assert.deepEqual(kinds('A drink waited on the table'), []);
  assert.deepEqual(kinds('The load bent the cart'), ['turn:bent']);
  assert.deepEqual(kinds('The ground shook under their feet'), ['turn:shook']);
  assert.deepEqual(kinds('Clean energy grew across the village'), ['grow:grew']);
  assert.deepEqual(kinds('The clean water flowed to the fields'), ['turn:flowed']);
  assert.deepEqual(kinds('She pushed her luck too far'), []);
  assert.deepEqual(kinds('He pulled her leg about the fish'), []);
  assert.deepEqual(kinds('They threw a party for her'), []);
  assert.deepEqual(kinds('She planted a rumour in the market'), []);
  assert.deepEqual(kinds('He ate his words'), []);
  assert.deepEqual(kinds('She drank in the view'), []);
  assert.deepEqual(kinds('She caught a cold'), []);
  assert.deepEqual(kinds('He was fed up with waiting'), []);
  assert.deepEqual(kinds('The bridge serves as a road in winter'), []);
  assert.deepEqual(kinds('She wanted to plant the seedlings'), []);
  assert.deepEqual(kinds('She did not eat the mangoes'), []);
  assert.deepEqual(kinds('Tomorrow they load the truck'), []);
  assert.deepEqual(kinds('He held the lantern high'), []);
  // Ownership: handling moves only its patient layer.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She pushed the cart beside the market',
    ['cart', 'market']), [['turn'], []]);
  assert.deepEqual(cast('The farmer planted the seedlings beside the well',
    ['seedlings', 'well']), [['turn'], []]);
  assert.deepEqual(cast('She folded the clothes beside the lamp',
    ['clothes', 'lamp']), [['turn'], []]);
});

test('owner verdict: transfer answers on the thing given, recipient and idioms do not', () => {
  // 2026-12-24 word-layer round: ditransitive transfer had
  // no beat ("she gave the letter to the postman", "he
  // handed her the basket", "she sent the parcel", "she
  // received the letter", "he took the basket" sat still)
  // while pushing/folding the same thing already answered.
  // Passing away turned instead of vanishing, and the noun
  // "pass" turned before its real verb.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She gave the letter to the postman'), ['turn:gave']);
  assert.deepEqual(kinds('She gave the postman the letter'), ['turn:gave']);
  assert.deepEqual(kinds('He handed the basket to the woman'), ['turn:handed']);
  assert.deepEqual(kinds('He handed her the basket'), ['turn:handed']);
  assert.deepEqual(kinds('They passed the rope to the boatman'), ['turn:passed']);
  assert.deepEqual(kinds('She sent the parcel to the village'), ['turn:sent']);
  assert.deepEqual(kinds('He offered the tea to the guest'), ['turn:offered']);
  assert.deepEqual(kinds('She lent the bicycle to her brother'), ['turn:lent']);
  assert.deepEqual(kinds('He shared the rice with the children'), ['turn:shared']);
  assert.deepEqual(kinds('She delivered the medicine to the clinic'), ['turn:delivered']);
  assert.deepEqual(kinds('He brought the lamp into the room'), ['turn:brought']);
  assert.deepEqual(kinds('She received the letter from the postman'), ['turn:received']);
  assert.deepEqual(kinds('He took the basket from the shelf'), ['turn:took']);
  assert.deepEqual(kinds('She showed the photograph to the children'), ['turn:showed']);
  assert.deepEqual(kinds('The gift was given to the children'), ['turn:given']);
  assert.deepEqual(kinds('She began to hand the baskets to the women'), ['turn:hand']);
  assert.deepEqual(kinds('He kept passing the bricks to the mason'), ['turn:passing']);
  assert.deepEqual(kinds('The old man passed away in the night'), ['vanish:passed']);
  assert.deepEqual(kinds('She showed up at the market'), ['arrive:showed']);
  // Controls: idioms, noun spellings and unasserted transfer
  // enact nothing; giving way keeps its sink.
  assert.deepEqual(kinds('He gave up the boat'), []);
  assert.deepEqual(kinds('The bridge gave way under the cart'), ['sink:gave']);
  assert.deepEqual(kinds('She handed in her notice'), []);
  assert.deepEqual(kinds('She gave a speech in the hall'), []);
  assert.deepEqual(kinds('He gave her a smile'), []);
  assert.deepEqual(kinds('She lent a hand in the kitchen'), []);
  assert.deepEqual(kinds('She sent for the doctor'), []);
  assert.deepEqual(kinds('He offered to carry the basket'), []);
  assert.deepEqual(kinds('She brought up the children in the village'), []);
  assert.deepEqual(kinds('He passed the exam in spring'), []);
  assert.deepEqual(kinds('She took a photo of the river'), []);
  assert.deepEqual(kinds('The meeting took place in the hall'), []);
  assert.deepEqual(kinds('Her hand shook as she held the lamp'), ['turn:shook']);
  assert.deepEqual(kinds('The pass opened through the hills'), ['arrive:opened']);
  assert.deepEqual(kinds('The show began at dusk'), ['arrive:began']);
  assert.deepEqual(kinds('She wanted to give the letter to the postman'), []);
  assert.deepEqual(kinds('She did not give the letter to the postman'), []);
  assert.deepEqual(kinds('Tomorrow she gives the letter to the postman'), []);
  // Ownership: the thing given answers in both orders; the
  // recipient and the neighbour stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She gave the letter to the postman beside the lighthouse',
    ['letter', 'postman', 'lighthouse']), [['turn'], [], []]);
  assert.deepEqual(cast('She gave the postman the letter beside the lighthouse',
    ['letter', 'postman', 'lighthouse']), [['turn'], [], []]);
  assert.deepEqual(cast('He handed her the basket beside the well',
    ['basket', 'well']), [['turn'], []]);
  assert.deepEqual(cast('He kept passing the bricks to the mason beside the wall',
    ['bricks', 'mason', 'wall']), [['turn'], [], []]);
});

test('owner verdict: speech answers on the person or thing spoken to, noun spellings and idioms do not', () => {
  // 2026-12-24 word-layer round: speech/communication had no
  // beat ("she asked the boatman", "he told the story", "she
  // warned the farmers", "she explained the map" sat still)
  // while shouting/whispering/laughing already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She asked the boatman about the river'), ['turn:asked']);
  assert.deepEqual(kinds('He answered the teacher slowly'), ['turn:answered']);
  assert.deepEqual(kinds('They argued beside the market'), ['turn:argued']);
  assert.deepEqual(kinds('She called the children home'), ['turn:called']);
  assert.deepEqual(kinds('He told the story to the village'), ['turn:told']);
  assert.deepEqual(kinds('She promised the children a boat'), ['turn:promised']);
  assert.deepEqual(kinds('She warned the farmers about the flood'), ['turn:warned']);
  assert.deepEqual(kinds('She thanked the postman at the gate'), ['turn:thanked']);
  assert.deepEqual(kinds('She invited the neighbours to the feast'), ['turn:invited']);
  assert.deepEqual(kinds('He questioned the officer in the hall'), ['turn:questioned']);
  assert.deepEqual(kinds('She replied to the letter at night'), ['turn:replied']);
  assert.deepEqual(kinds('They discussed the bridge all evening'), ['turn:discussed']);
  assert.deepEqual(kinds('He announced the results in the square'), ['turn:announced']);
  assert.deepEqual(kinds('She explained the map to the students'), ['turn:explained']);
  assert.deepEqual(kinds('He spoke to the village at dusk'), ['turn:spoke']);
  assert.deepEqual(kinds('They talked about the bridge all evening'), ['turn:talked']);
  assert.deepEqual(kinds('She complained about the road to the officer'), ['turn:complained']);
  assert.deepEqual(kinds('He admitted the mistake in the report'), ['turn:admitted']);
  assert.deepEqual(kinds('She mentioned the bridge in her letter'), ['turn:mentioned']);
  assert.deepEqual(kinds('She begged the officer for mercy'), ['turn:begged']);
  assert.deepEqual(kinds('They chanted the prayer at dawn'), ['turn:chanted']);
  assert.deepEqual(kinds('He recited the poem to the children'), ['turn:recited']);
  assert.deepEqual(kinds('She began to explain the map'), ['turn:explain']);
  assert.deepEqual(kinds('He kept telling the story'), ['turn:telling']);
  // Calling off cancels; a commanded infinitive has not
  // happened yet ("ordered the workers to leave" must not
  // leave the workers on screen).
  assert.deepEqual(kinds('She called off the fair in the rain'), ['vanish:called']);
  assert.deepEqual(kinds('He ordered the workers to leave'), ['turn:ordered']);
  // Controls: noun spellings, idioms and unasserted speech
  // enact nothing; the line's real verb still answers.
  assert.deepEqual(kinds('The call came at dawn'), ['arrive:came']);
  assert.deepEqual(kinds('Her answer surprised the teacher'), []);
  assert.deepEqual(kinds('The question rose in the hall'), ['grow:rose']);
  assert.deepEqual(kinds('A warning sounded over the river'), ['turn:sounded']);
  assert.deepEqual(kinds('The report arrived at noon'), ['arrive:arrived']);
  assert.deepEqual(kinds('His promise held through the winter'), []);
  assert.deepEqual(kinds('The spoken word filled the hall'), ['grow:filled']);
  assert.deepEqual(kinds('Thanks to the rain the river rose'), ['grow:rose']);
  assert.deepEqual(kinds('The job calls for patience'), []);
  assert.deepEqual(kinds('She wanted to ask the boatman'), []);
  assert.deepEqual(kinds('She did not ask the boatman'), []);
  assert.deepEqual(kinds('Tomorrow she asks the boatman'), []);
  // Ownership: the person/thing spoken to or about answers;
  // the neighbour and the recipient stay still. Telling and
  // promising name recipient and thing in either order, like
  // transfer — the thing told/promised owns the beat.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She asked the boatman about the river beside the lighthouse',
    ['boatman', 'river', 'lighthouse']), [['turn'], [], []]);
  assert.deepEqual(cast('He told the story to the village beside the well',
    ['story', 'village', 'well']), [['turn'], [], []]);
  assert.deepEqual(cast('He told the children the story beside the well',
    ['story', 'children', 'well']), [['turn'], [], []]);
  assert.deepEqual(cast('She promised the children a boat beside the well',
    ['boat', 'children', 'well']), [['turn'], [], []]);
  assert.deepEqual(cast('She warned the farmers about the flood beside the market',
    ['farmers', 'flood', 'market']), [['turn'], [], []]);
  assert.deepEqual(cast('She explained the map to the students beside the school',
    ['map', 'students', 'school']), [['turn'], [], []]);
  assert.deepEqual(cast('She called off the fair beside the market',
    ['fair', 'market']), [['vanish'], []]);
  assert.deepEqual(cast('She replied to the letter beside the lamp',
    ['letter', 'lamp']), [['turn'], []]);
});

test('owner verdict: gesture and placement answer on their target, state and noun spellings do not', () => {
  // 2026-12-25 word-layer round: gesture/placement had no
  // beat ("she nodded to the boatman", "she pointed at the
  // lighthouse", "she hung the lantern", "workers stacked
  // the sacks" sat still) while waving/laying answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She nodded to the boatman at the ghat'), ['turn:nodded']);
  assert.deepEqual(kinds('He bowed before the teacher in the hall'), ['turn:bowed']);
  assert.deepEqual(kinds('She pointed at the lighthouse across the river'), ['turn:pointed']);
  assert.deepEqual(kinds('He stamped his foot on the deck'), ['turn:stamped']);
  assert.deepEqual(kinds('She shrugged at the market gate'), ['turn:shrugged']);
  assert.deepEqual(kinds('She hung the lantern on the wall'), ['turn:hung']);
  assert.deepEqual(kinds('He hung up the coat by the door'), ['turn:hung']);
  assert.deepEqual(kinds('He placed the basket on the table'), ['turn:placed']);
  assert.deepEqual(kinds('She removed the cloth from the boat'), ['vanish:removed']);
  assert.deepEqual(kinds('He wrapped the parcel in paper'), ['turn:wrapped']);
  assert.deepEqual(kinds('She arranged the flowers in the vase'), ['turn:arranged']);
  assert.deepEqual(kinds('Workers stacked the sacks by the door'), ['turn:stacked']);
  assert.deepEqual(kinds('She set the table for dinner'), []);
  assert.deepEqual(kinds('She put out her hand to the child'), []);
  assert.deepEqual(kinds('Lay the cloth on the table'), ['turn:lay']);
  assert.deepEqual(kinds('She began to arrange the flowers'), ['turn:arrange']);
  assert.deepEqual(kinds('He kept nodding to the boatman'), ['turn:nodding']);
  // Phrasal readings keep their own direction.
  assert.deepEqual(kinds('She nodded off in the chair'), ['sink:nodded']);
  assert.deepEqual(kinds('He bowed out of the race'), ['vanish:bowed']);
  assert.deepEqual(kinds('She took down the picture from the wall'), ['vanish:took']);
  assert.deepEqual(kinds('The sun set behind the hills'), ['sink:set']);
  assert.deepEqual(kinds('He put out the lamp at night'), ['vanish:put']);
  // Controls: state, noun spellings, idioms and unasserted
  // gesture/placement enact nothing; the real verb answers.
  assert.deepEqual(kinds('The picture hung on the wall'), []);
  assert.deepEqual(kinds('The price hung over the market'), []);
  assert.deepEqual(kinds('The boat lay beside the jetty'), []);
  assert.deepEqual(kinds('She hung up on the officer'), []);
  assert.deepEqual(kinds('He took down her name in the book'), []);
  assert.deepEqual(kinds('A nod answered her at the gate'), ['turn:answered']);
  assert.deepEqual(kinds('The place filled with people'), ['grow:filled']);
  assert.deepEqual(kinds('The stack grew taller by the door'), ['grow:taller']);
  assert.deepEqual(kinds('The point rose in the meeting'), ['grow:rose']);
  assert.deepEqual(kinds('She wanted to hang the lantern'), []);
  assert.deepEqual(kinds('She did not place the basket'), []);
  assert.deepEqual(kinds('Tomorrow she stacks the sacks'), []);
  assert.deepEqual(kinds('She hoped for rain over the village'), []);
  assert.deepEqual(kinds('She hoped for rain and then it rained'),
    ['turn:rained']);
  // Ownership: the person/thing gestured to and the thing
  // placed/removed answer; neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The children pointed at the lighthouse beside the boat',
    ['children', 'lighthouse', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She nodded to the boatman beside the lighthouse',
    ['boatman', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('He bowed before the teacher beside the bell',
    ['teacher', 'bell']), [['turn'], []]);
  assert.deepEqual(cast('She hung the lantern beside the lighthouse',
    ['lantern', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('Workers stacked the sacks beside the door',
    ['sacks', 'door']), [['turn'], []]);
  assert.deepEqual(cast('She removed the cloth beside the boat',
    ['cloth', 'boat']), [['vanish'], []]);
});

test('owner verdict: farm kitchen and cleaning work answer on their patient, noun spellings and idioms do not', () => {
  // 2026-12-25 word-layer round: daily farm/kitchen/cleaning
  // work had no beat ("the farmer ploughed the field", "she
  // milked the cow", "he chopped the onions", "she scrubbed
  // the floor" sat still) while digging/painting/washing
  // already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The farmer ploughed the field at dawn'), ['turn:ploughed']);
  assert.deepEqual(kinds('She sowed the seeds in the wet earth'), ['turn:sowed']);
  assert.deepEqual(kinds('He watered the plants by the well'), ['turn:watered']);
  assert.deepEqual(kinds('They water the plants every morning'), ['turn:water']);
  assert.deepEqual(kinds('She milked the cow in the yard'), ['turn:milked']);
  assert.deepEqual(kinds('He chopped the onions on the board'), ['turn:chopped']);
  assert.deepEqual(kinds('She sliced the mango for the children'), ['turn:sliced']);
  assert.deepEqual(kinds('She stirred the curry in the pot'), ['turn:stirred']);
  assert.deepEqual(kinds('He mixed the flour with water'), ['turn:mixed']);
  assert.deepEqual(kinds('She kneaded the dough on the table'), ['turn:kneaded']);
  assert.deepEqual(kinds('He fried the fish in the pan'), ['turn:fried']);
  assert.deepEqual(kinds('She baked the bread in the clay oven'), ['turn:baked']);
  assert.deepEqual(kinds('He scrubbed the floor with a brush'), ['turn:scrubbed']);
  assert.deepEqual(kinds('She rinsed the rice in the bowl'), ['turn:rinsed']);
  assert.deepEqual(kinds('He wiped the table after dinner'), ['turn:wiped']);
  assert.deepEqual(kinds('She polished the lamp before dark'), ['turn:polished']);
  assert.deepEqual(kinds('He dusted the shelves in the shop'), ['turn:dusted']);
  assert.deepEqual(kinds('She pruned the mango tree in winter'), ['turn:pruned']);
  assert.deepEqual(kinds('Workers threshed the rice on the yard'), ['turn:threshed']);
  assert.deepEqual(kinds('She winnowed the grain in the wind'), ['turn:winnowed']);
  assert.deepEqual(kinds('She began to knead the dough'), ['turn:knead']);
  assert.deepEqual(kinds('He kept scrubbing the floor'), ['turn:scrubbing']);
  assert.deepEqual(kinds('The seeds were sown in the field'), ['turn:sown']);
  // Wiping out destroys; bare wiping cleans.
  assert.deepEqual(kinds('The flood wiped out the village'), ['vanish:wiped']);
  // Controls: noun spellings, idioms and unasserted work
  // enact nothing; the real verb answers.
  assert.deepEqual(kinds('The water filled the pond'), ['grow:filled']);
  assert.deepEqual(kinds('She poured water into the pot'), ['turn:poured']);
  assert.deepEqual(kinds('The milk filled the pail'), ['grow:filled']);
  assert.deepEqual(kinds('He swept dust from the floor'), ['turn:swept']);
  assert.deepEqual(kinds('A slice of mango fell'), ['sink:fell']);
  assert.deepEqual(kinds('The plough broke in the field'), ['sink:broke']);
  assert.deepEqual(kinds('The sow fed her piglets'), ['turn:fed']);
  assert.deepEqual(kinds('The sown field waited for rain'), []);
  assert.deepEqual(kinds('She watered down the story'), []);
  assert.deepEqual(kinds('He stirred up trouble in the village'), []);
  assert.deepEqual(kinds('She milked the crowd for applause'), []);
  assert.deepEqual(kinds('She wanted to chop the onions'), []);
  assert.deepEqual(kinds('She did not stir the curry'), []);
  assert.deepEqual(kinds('Tomorrow she bakes the bread'), []);
  // Ownership: the thing worked on answers; neighbours
  // stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('He chopped the onions beside the boat',
    ['onions', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She watered the plants beside the well',
    ['plants', 'well']), [['turn'], []]);
  assert.deepEqual(cast('He scrubbed the floor beside the door',
    ['floor', 'door']), [['turn'], []]);
  assert.deepEqual(cast('The flood wiped out the village beside the river',
    ['village', 'river']), [['vanish'], []]);
});

test('owner verdict: making arrives, destroying vanishes, mending turns its patient, idioms do not', () => {
  // 2026-12-25 word-layer round: making/destroying/mending
  // had no beat ("she made a clay pot", "the flood destroyed
  // the bridge", "he fixed the gate", "she drew a boat",
  // "she knitted a shawl" sat still) while building/shaping/
  // mending/breaking already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She made a clay pot by the river'), ['arrive:made']);
  assert.deepEqual(kinds('The workers created a new road through the village'), ['arrive:created']);
  assert.deepEqual(kinds('He crafted a wooden chair in the workshop'), ['arrive:crafted']);
  assert.deepEqual(kinds('They formed a circle in the courtyard'), ['arrive:formed']);
  assert.deepEqual(kinds('He assembled the bicycle from its parts'), ['arrive:assembled']);
  assert.deepEqual(kinds('Workers constructed a dam across the river'), ['arrive:constructed']);
  assert.deepEqual(kinds('The farm produced rice for the village'), ['arrive:produced']);
  assert.deepEqual(kinds('The flood destroyed the bridge at night'), ['vanish:destroyed']);
  assert.deepEqual(kinds('The fire ruined the harvest in one night'), ['vanish:ruined']);
  assert.deepEqual(kinds('He demolished the old wall beside the school'), ['vanish:demolished']);
  assert.deepEqual(kinds('The storm wrecked the boat on the rocks'), ['vanish:wrecked']);
  assert.deepEqual(kinds('He fixed the broken gate before dawn'), ['turn:fixed']);
  assert.deepEqual(kinds('She drew a boat on the paper'), ['turn:drew']);
  assert.deepEqual(kinds('She drew water from the well'), ['turn:drew']);
  assert.deepEqual(kinds('She knitted a warm shawl for winter'), ['turn:knitted']);
  assert.deepEqual(kinds('She decorated the hall with flowers'), ['turn:decorated']);
  assert.deepEqual(kinds('They restored the old temple by the river'), ['turn:restored']);
  assert.deepEqual(kinds('She designed a new bridge for the town'), ['turn:designed']);
  assert.deepEqual(kinds('The pot was made by the river'), ['arrive:made']);
  assert.deepEqual(kinds('The bridge was destroyed by the flood'), ['vanish:destroyed']);
  assert.deepEqual(kinds('She was making a pot at dawn'), ['arrive:making']);
  assert.deepEqual(kinds('He kept drawing the boat'), ['turn:drawing']);
  assert.deepEqual(kinds('She began to knit the shawl'), ['turn:knit']);
  // Controls: noun/state spellings, idioms and unasserted
  // making enact nothing; the real verb answers.
  assert.deepEqual(kinds('The made bed waited in the room'), []);
  assert.deepEqual(kinds('A fixed price hung on the wall'), []);
  // "drawn" stays an adjective; "hid" now answers as the
  // movement/concealing verb it is (movement round).
  assert.deepEqual(kinds('The drawn curtain hid the window'), ['turn:hid']);
  assert.deepEqual(kinds('She made up her mind before dawn'), []);
  assert.deepEqual(kinds('He made a decision at the market'), []);
  assert.deepEqual(kinds('He created a scene at the market'), []);
  assert.deepEqual(kinds('She formed an opinion at the meeting'), []);
  assert.deepEqual(kinds('The flood destroyed her hopes in one night'), []);
  assert.deepEqual(kinds('She fixed her eyes on the boat'), []);
  assert.deepEqual(kinds('He drew a conclusion from the letter'), []);
  assert.deepEqual(kinds('He drew near the gate'), []);
  assert.deepEqual(kinds('The boat drew closer to the jetty'), ['arrive:closer']);
  assert.deepEqual(kinds('The soldiers restored order in the town'), []);
  assert.deepEqual(kinds('The form filled the page'), ['grow:filled']);
  assert.deepEqual(kinds('Her craft fed the family'), ['turn:fed']);
  assert.deepEqual(kinds('The design covered the cloth'), ['vanish:covered']);
  assert.deepEqual(kinds('Making a pot took all morning'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to make a pot'), []);
  assert.deepEqual(kinds('She did not destroy the bridge'), []);
  assert.deepEqual(kinds('Tomorrow he fixes the gate'), []);
  assert.deepEqual(kinds('She will make a pot tomorrow'), []);
  // Ownership: the thing made/destroyed/mended answers;
  // neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She made a clay pot beside the river',
    ['pot', 'river']), [['arrive'], []]);
  assert.deepEqual(cast('The flood destroyed the bridge beside the lighthouse',
    ['bridge', 'lighthouse']), [['vanish'], []]);
  assert.deepEqual(cast('He fixed the gate beside the boat',
    ['gate', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She drew a boat on the paper',
    ['boat', 'paper']), [['turn'], []]);
});

test('owner verdict: money and social verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: money/social/cognition had
  // no beat ("she paid the boatman", "he earned money", "she
  // counted the coins", "she visited her grandmother", "he
  // met the teacher", "she chose the seeds" sat still), and
  // "she repaid the loan after harvest" turned the noun
  // harvest instead of the repayment.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She paid the boatman at the jetty'), ['turn:paid']);
  assert.deepEqual(kinds('He earned enough money at the market'), ['turn:earned']);
  assert.deepEqual(kinds('They spent the savings on seeds'), ['turn:spent']);
  assert.deepEqual(kinds('She saved the coins in a tin'), ['turn:saved']);
  assert.deepEqual(kinds('He borrowed the boat from the farmer'), ['turn:borrowed']);
  assert.deepEqual(kinds('She repaid the loan after harvest'), ['turn:repaid']);
  assert.deepEqual(kinds('He charged the passengers at the gate'), ['turn:charged']);
  assert.deepEqual(kinds('She counted the coins beside the boat'), ['turn:counted']);
  assert.deepEqual(kinds('She visited her grandmother in the village'), ['turn:visited']);
  assert.deepEqual(kinds('He met the teacher near the river'), ['turn:met']);
  assert.deepEqual(kinds('They helped the farmers in the field'), ['turn:helped']);
  assert.deepEqual(kinds('She chose the red boat at the jetty'), ['turn:chose']);
  assert.deepEqual(kinds('He remembered the road to the village'), ['turn:remembered']);
  assert.deepEqual(kinds('She forgot the basket at the market'), ['turn:forgot']);
  assert.deepEqual(kinds('She learned the song from her grandmother'), ['turn:learned']);
  assert.deepEqual(kinds('The loan was repaid after harvest'), ['turn:repaid']);
  assert.deepEqual(kinds('The boat was chosen at dawn'), ['turn:chosen']);
  assert.deepEqual(kinds('She began to count the coins'), ['turn:count']);
  assert.deepEqual(kinds('He kept counting the money'), ['turn:counting']);
  assert.deepEqual(kinds('They are meeting at the market'), ['turn:meeting']);
  // A prevented change does not happen beside its saving.
  assert.deepEqual(kinds('She saved the boat from sinking'), ['turn:saved']);
  assert.deepEqual(kinds('He stopped her from leaving'), ['vanish:stopped']);
  // Controls: idioms, noun/state spellings, owing (a state)
  // and unasserted money/social enact nothing.
  assert.deepEqual(kinds('She paid attention to the river'), []);
  assert.deepEqual(kinds('He spent time at the market'), []);
  assert.deepEqual(kinds('She earned her trust over the years'), []);
  assert.deepEqual(kinds('She counted on the boatman'), []);
  assert.deepEqual(kinds('She met the deadline at noon'), []);
  assert.deepEqual(kinds('They helped themselves to mangoes'), []);
  assert.deepEqual(kinds('He owed the shopkeeper money'), []);
  assert.deepEqual(kinds('They decided to leave at dawn'), []);
  assert.deepEqual(kinds('The pay arrived late'), ['arrive:arrived']);
  assert.deepEqual(kinds('The visit lasted an hour'), []);
  assert.deepEqual(kinds('A meeting followed the market'), []);
  assert.deepEqual(kinds('The meeting ended at noon'), ['vanish:ended']);
  assert.deepEqual(kinds('The chosen boat crossed the river'), ['turn:crossed']);
  assert.deepEqual(kinds('Help arrived at dawn'), ['arrive:arrived']);
  assert.deepEqual(kinds('Counting the coins took all morning'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to pay the boatman'), []);
  assert.deepEqual(kinds('He did not earn money'), []);
  assert.deepEqual(kinds('Tomorrow she saves the coins'), []);
  assert.deepEqual(kinds('She will pay the boatman tomorrow'), []);
  // Ownership: the thing counted/chosen and the person
  // visited/met answer; paying names thing and recipient in
  // either order and the thing owns it, neighbours still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She counted the coins beside the boat',
    ['coins', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He met the teacher near the river',
    ['teacher', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She paid the coins to the teacher',
    ['coins', 'teacher']), [['turn'], []]);
  assert.deepEqual(cast('She paid the teacher the coins',
    ['coins', 'teacher']), [['turn'], []]);
  assert.deepEqual(cast('She chose the boat beside the lighthouse',
    ['boat', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: finding arrives, losing vanishes, wearing and using turn their patient, idioms do not', () => {
  // 2026-12-25 word-layer round: finding/losing/winning/
  // wearing/using had no beat ("she searched for the key",
  // "he found the coin", "they lost the boat", "she won
  // the prize", "she wore the blue sari", "she brushed her
  // hair", "he used the old pump", "she put on her shawl"
  // sat still), while catching/throwing/drinking answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She searched for the key in the basket'), ['turn:searched']);
  assert.deepEqual(kinds('He found the coin under the mat'), ['arrive:found']);
  assert.deepEqual(kinds('They lost the boat in the storm'), ['vanish:lost']);
  assert.deepEqual(kinds('She won the prize at school'), ['turn:won']);
  assert.deepEqual(kinds('She wore the blue sari at the fair'), ['turn:wore']);
  assert.deepEqual(kinds('She brushed her hair beside the mirror'), ['turn:brushed']);
  assert.deepEqual(kinds('He used the old pump at dawn'), ['turn:used']);
  assert.deepEqual(kinds('She tried the door twice'), ['turn:tried']);
  assert.deepEqual(kinds('She put on her shawl'), ['turn:put']);
  assert.deepEqual(kinds('She put her shawl on'), ['turn:put']);
  assert.deepEqual(kinds('The coin was found under the mat'), ['arrive:found']);
  assert.deepEqual(kinds('The boat was lost in the storm'), ['vanish:lost']);
  assert.deepEqual(kinds('She has worn the blue sari'), ['turn:worn']);
  assert.deepEqual(kinds('He began to search the basket'), ['turn:search']);
  assert.deepEqual(kinds('She kept searching for the key'), ['turn:searching']);
  assert.deepEqual(kinds('The shoes wore out on the road'), ['vanish:wore']);
  assert.deepEqual(kinds('She wore out the old shoes'), ['vanish:wore']);
  assert.deepEqual(kinds('He used up the rice in the tin'), ['vanish:used']);
  // Controls: idioms, noun/state spellings and unasserted
  // finding/losing enact nothing; holding/carrying/waiting
  // stay silent states.
  assert.deepEqual(kinds('She lost her temper at the market'), []);
  assert.deepEqual(kinds('He lost his way in the forest'), []);
  assert.deepEqual(kinds('He lost in thought beside the river'), []);
  assert.deepEqual(kinds('She won her heart at the fair'), []);
  assert.deepEqual(kinds('He found time for the children'), []);
  assert.deepEqual(kinds('She found her voice at last'), []);
  assert.deepEqual(kinds('He searched his heart for an answer'), []);
  assert.deepEqual(kinds('She brushed aside the question'), []);
  assert.deepEqual(kinds('She wore a smile all morning'), []);
  assert.deepEqual(kinds('He used to sing at dawn'), []);
  assert.deepEqual(kinds('She tried to leave at dawn'), []);
  assert.deepEqual(kinds('He tried his luck at the fair'), []);
  assert.deepEqual(kinds('She put on a show for the village'), []);
  assert.deepEqual(kinds('He put on weight over winter'), []);
  assert.deepEqual(kinds('The search began at dawn'), ['arrive:began']);
  assert.deepEqual(kinds('The brush fell from the table'), ['sink:fell']);
  assert.deepEqual(kinds('The lost boat returned at dawn'), ['arrive:returned']);
  assert.deepEqual(kinds('The found coin shone in her hand'), ['turn:shone']);
  assert.deepEqual(kinds('Worn shoes waited by the door'), []);
  assert.deepEqual(kinds('Searching for the key took all morning'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to find the coin'), []);
  assert.deepEqual(kinds('He did not lose the boat'), []);
  assert.deepEqual(kinds('Tomorrow she wins the prize'), []);
  assert.deepEqual(kinds('She will wear the sari tomorrow'), []);
  assert.deepEqual(kinds('He carried the basket to the market'), []);
  assert.deepEqual(kinds('She waited for the ferry at the jetty'), []);
  // Ownership: the thing searched for/found/lost/won/worn/
  // used answers; neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She searched for the key beside the boat',
    ['key', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He found the coin beside the boat',
    ['coin', 'boat']), [['arrive'], []]);
  assert.deepEqual(cast('They lost the boat beside the lighthouse',
    ['boat', 'lighthouse']), [['vanish'], []]);
  assert.deepEqual(cast('She won the prize beside the boat',
    ['prize', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She wore the blue sari beside the river',
    ['sari', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He used the old pump beside the boat',
    ['pump', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She put on her shawl beside the river',
    ['shawl', 'river']), [['turn'], []]);
});

test('owner verdict: home and image work answer on their patient, extinguishing vanishes, idioms do not', () => {
  // 2026-12-25 word-layer round: home/kitchen/image work
  // had no beat ("she mopped the floor", "he ironed the
  // shirt", "she unpacked the suitcase", "he churned the
  // curd", "she grated the coconut", "he squeezed the
  // lemon", "she fanned the fire", "he sculpted the clay",
  // "she photographed the sunset", "he filmed the
  // festival" sat still), while sweeping/washing/packing/
  // drawing answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She mopped the floor'), ['turn:mopped']);
  assert.deepEqual(kinds('He ironed the shirt'), ['turn:ironed']);
  assert.deepEqual(kinds('She unpacked the suitcase'), ['turn:unpacked']);
  assert.deepEqual(kinds('He churned the curd'), ['turn:churned']);
  assert.deepEqual(kinds('She grated the coconut'), ['turn:grated']);
  assert.deepEqual(kinds('He squeezed the lemon'), ['turn:squeezed']);
  assert.deepEqual(kinds('She fanned the fire'), ['turn:fanned']);
  assert.deepEqual(kinds('He stoked the stove'), ['turn:stoked']);
  assert.deepEqual(kinds('She extinguished the candle'), ['vanish:extinguished']);
  assert.deepEqual(kinds('He sculpted the clay'), ['turn:sculpted']);
  assert.deepEqual(kinds('She photographed the sunset'), ['turn:photographed']);
  assert.deepEqual(kinds('He filmed the festival'), ['turn:filmed']);
  assert.deepEqual(kinds('The shirt was ironed'), ['turn:ironed']);
  assert.deepEqual(kinds('The candle was extinguished'), ['vanish:extinguished']);
  assert.deepEqual(kinds('She began to mop the floor'), ['turn:mop']);
  assert.deepEqual(kinds('He kept ironing the shirt'), ['turn:ironing']);
  assert.deepEqual(kinds('He mopped up the spilled water'), ['turn:mopped']);
  assert.deepEqual(kinds('She fanned the flames'), ['turn:fanned']);
  // Controls: idioms, noun spellings/compounds and
  // unasserted work enact nothing.
  assert.deepEqual(kinds('She ironed out the differences'), []);
  assert.deepEqual(kinds('He fanned the anger in the crowd'), []);
  assert.deepEqual(kinds('He stoked fear among the workers'), []);
  assert.deepEqual(kinds('The noise grated on her nerves'), []);
  assert.deepEqual(kinds('She unpacked the argument slowly'), []);
  assert.deepEqual(kinds('He extinguished her hope'), []);
  assert.deepEqual(kinds('She squeezed through the narrow gap'), []);
  assert.deepEqual(kinds('His stomach churned with worry'), []);
  assert.deepEqual(kinds('The mop fell beside the bucket'), ['sink:fell']);
  assert.deepEqual(kinds('The film began at dusk'), ['arrive:began']);
  assert.deepEqual(kinds('A fan spun above the desk'), ['turn:spun']);
  assert.deepEqual(kinds('The iron gate opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Iron rusted in the rain'), ['turn:rusted']);
  assert.deepEqual(kinds('The film festival opened in town'), ['arrive:opened']);
  assert.deepEqual(kinds('The ironed shirt hung by the window'), []);
  assert.deepEqual(kinds('Grated coconut filled the bowl'), ['grow:filled']);
  assert.deepEqual(kinds('Ironing the shirt took all morning'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to iron the shirt'), []);
  assert.deepEqual(kinds('He did not mop the floor'), []);
  assert.deepEqual(kinds('Tomorrow she films the festival'), []);
  assert.deepEqual(kinds('She will photograph the sunset tomorrow'), []);
  // Ownership: the thing worked on answers; neighbours
  // stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She mopped the floor beside the boat',
    ['floor', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He ironed the shirt beside the river',
    ['shirt', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She extinguished the candle beside the boat',
    ['candle', 'boat']), [['vanish'], []]);
  assert.deepEqual(cast('He sculpted the clay beside the river',
    ['clay', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She photographed the sunset beside the boat',
    ['sunset', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He filmed the festival beside the river',
    ['festival', 'river']), [['turn'], []]);
});

test('owner verdict: contact verbs answer on the thing touched, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: contact had no beat ("she
  // kicked the ball", "he touched the wet paint" turned
  // the noun paint instead, "she hugged her daughter", "he
  // kissed the baby", "she tasted the soup", "he patted
  // the dog", "she stroked the cat", "he grabbed the rope",
  // "she embraced her mother", "he tapped the window" sat
  // still), while pushing/knocking/shaking already
  // answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She kicked the ball across the yard'), ['turn:kicked']);
  assert.deepEqual(kinds('He touched the wet paint'), ['turn:touched']);
  assert.deepEqual(kinds('She hugged her daughter at the gate'), ['turn:hugged']);
  assert.deepEqual(kinds('He kissed the baby on the forehead'), ['turn:kissed']);
  assert.deepEqual(kinds('She tasted the soup'), ['turn:tasted']);
  assert.deepEqual(kinds('He patted the dog'), ['turn:patted']);
  assert.deepEqual(kinds('She stroked the cat'), ['turn:stroked']);
  assert.deepEqual(kinds('He grabbed the rope'), ['turn:grabbed']);
  assert.deepEqual(kinds('She embraced her mother'), ['turn:embraced']);
  assert.deepEqual(kinds('He tapped the window'), ['turn:tapped']);
  assert.deepEqual(kinds('The ball was kicked across the yard'), ['turn:kicked']);
  assert.deepEqual(kinds('The soup was tasted'), ['turn:tasted']);
  assert.deepEqual(kinds('She began to taste the soup'), ['turn:taste']);
  assert.deepEqual(kinds('He kept tapping the window'), ['turn:tapping']);
  // Controls: idioms, noun spellings and unasserted contact
  // enact nothing; holding stays a silent state.
  assert.deepEqual(kinds('She kicked the habit at last'), []);
  assert.deepEqual(kinds('He touched her heart with the song'), []);
  assert.deepEqual(kinds('She touched on the subject briefly'), []);
  assert.deepEqual(kinds('She tasted success at last'), []);
  assert.deepEqual(kinds('He grabbed her attention at once'), []);
  assert.deepEqual(kinds('She embraced change at the school'), []);
  assert.deepEqual(kinds('He tapped into savings for the roof'), []);
  assert.deepEqual(kinds('He patted himself on the back'), []);
  assert.deepEqual(kinds('The tap stood beside the bucket'), []);
  assert.deepEqual(kinds('A touch of colour filled the room'), ['grow:filled']);
  assert.deepEqual(kinds('A stroke of luck saved the boat'), ['turn:saved']);
  assert.deepEqual(kinds('The taste lingered after lunch'), []);
  assert.deepEqual(kinds('Kicking the ball took all morning'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to kick the ball'), []);
  assert.deepEqual(kinds('He did not hug his daughter'), []);
  assert.deepEqual(kinds('Tomorrow she kicks the ball'), []);
  assert.deepEqual(kinds('She will tap the window tomorrow'), []);
  assert.deepEqual(kinds('She held the lantern at the gate'), []);
  // Ownership: the thing or person contacted answers;
  // neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She kicked the ball beside the boat',
    ['ball', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She hugged her daughter beside the river',
    ['daughter', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She tasted the soup beside the boat',
    ['soup', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He grabbed the rope beside the lighthouse',
    ['rope', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('She embraced her mother beside the river',
    ['mother', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He tapped the window beside the boat',
    ['window', 'boat']), [['turn'], []]);
});

test('owner verdict: social-response verbs answer on the person or thing responded to, idioms do not', () => {
  // 2026-12-25 word-layer round: social response had no beat
  // ("she apologised to the teacher", "he forgave his
  // brother", "they blamed the boatman", "she refused the
  // money", "he accepted the letter", "they welcomed the
  // visitors", "she introduced the singer", "he donated the
  // books", "she praised the children", "he scolded the
  // boys" sat still), while thanking/greeting already
  // answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She apologised to the teacher'), ['turn:apologised']);
  assert.deepEqual(kinds('She apologized to the teacher'), ['turn:apologized']);
  assert.deepEqual(kinds('He forgave his brother'), ['turn:forgave']);
  assert.deepEqual(kinds('They blamed the boatman'), ['turn:blamed']);
  assert.deepEqual(kinds('She refused the money'), ['turn:refused']);
  assert.deepEqual(kinds('He accepted the letter'), ['turn:accepted']);
  assert.deepEqual(kinds('They welcomed the visitors'), ['turn:welcomed']);
  assert.deepEqual(kinds('She introduced the singer'), ['turn:introduced']);
  assert.deepEqual(kinds('He donated the books'), ['turn:donated']);
  assert.deepEqual(kinds('She praised the children'), ['turn:praised']);
  assert.deepEqual(kinds('He scolded the boys'), ['turn:scolded']);
  assert.deepEqual(kinds('The visitors were welcomed at the gate'), ['turn:welcomed']);
  assert.deepEqual(kinds('The letter was accepted'), ['turn:accepted']);
  assert.deepEqual(kinds('The debt was forgiven'), ['turn:forgiven']);
  assert.deepEqual(kinds('She began to praise the children'), ['turn:praise']);
  assert.deepEqual(kinds('He kept scolding the boys'), ['turn:scolding']);
  // Controls: refusing to act, accepting defeat, introducing
  // oneself, noun spellings and unasserted response enact
  // nothing.
  assert.deepEqual(kinds('She refused to leave the village'), []);
  assert.deepEqual(kinds('He accepted defeat at last'), []);
  assert.deepEqual(kinds('She accepted her fate quietly'), []);
  assert.deepEqual(kinds('She introduced herself to the class'), []);
  assert.deepEqual(kinds('The welcome filled the hall'), ['grow:filled']);
  assert.deepEqual(kinds('Her praise filled the room'), ['grow:filled']);
  assert.deepEqual(kinds('Apologising to the teacher took courage'), ['turn:took']);
  assert.deepEqual(kinds('She wanted to apologise to the teacher'), []);
  assert.deepEqual(kinds('He did not forgive his brother'), []);
  assert.deepEqual(kinds('Tomorrow she welcomes the visitors'), []);
  assert.deepEqual(kinds('She will praise the children tomorrow'), []);
  // Ownership: the person or thing responded to answers;
  // neighbours stay still. Donating/forgiving name recipient
  // and thing in either order — the thing owns it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She apologised to the teacher beside the boat',
    ['teacher', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He forgave his brother beside the river',
    ['brother', 'river']), [['turn'], []]);
  assert.deepEqual(cast('They blamed the boatman beside the lighthouse',
    ['boatman', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('She refused the money beside the boat',
    ['money', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He accepted the letter beside the river',
    ['letter', 'river']), [['turn'], []]);
  assert.deepEqual(cast('They welcomed the visitors beside the river',
    ['visitors', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She introduced the singer beside the boat',
    ['singer', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She donated money to the school beside the boat',
    ['money', 'school', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('She donated the school books beside the boat',
    ['school', 'books', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('He forgave her the debt beside the boat',
    ['debt', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She praised the children beside the river',
    ['children', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He scolded the boys beside the boat',
    ['boys', 'boat']), [['turn'], []]);
});

test('owner verdict: movement verbs answer on the mover or vehicle, idioms do not', () => {
  // 2026-12-25 word-layer round: movement had no beat ("she
  // approached the gate", "the dog followed the children",
  // "the cat chased the mouse", "the goat escaped from the
  // pen", "she hid behind the tree", "he drove the bus",
  // "she cycled to school", "the children skipped across
  // the yard", "the frog dived into the pond", "the leaf
  // floated on the water", "he paddled the canoe", "she
  // steered the boat" sat still), while walking/running/
  // swimming already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She approached the gate'), ['turn:approached']);
  assert.deepEqual(kinds('The dog followed the children'), ['turn:followed']);
  assert.deepEqual(kinds('The cat chased the mouse'), ['turn:chased']);
  assert.deepEqual(kinds('The goat escaped from the pen'), ['turn:escaped']);
  assert.deepEqual(kinds('She hid behind the tree'), ['turn:hid']);
  assert.deepEqual(kinds('He drove the bus to the market'), ['turn:drove']);
  assert.deepEqual(kinds('She cycled to school'), ['turn:cycled']);
  assert.deepEqual(kinds('The children skipped across the yard'), ['turn:skipped']);
  assert.deepEqual(kinds('The frog dived into the pond'), ['turn:dived']);
  assert.deepEqual(kinds('The leaf floated on the water'), ['turn:floated']);
  assert.deepEqual(kinds('He paddled the canoe across the river'), ['turn:paddled']);
  assert.deepEqual(kinds('She steered the boat through the channel'), ['turn:steered']);
  assert.deepEqual(kinds('The mouse was chased by the cat'), ['turn:chased']);
  assert.deepEqual(kinds('The bus was driven to the market'), ['turn:driven']);
  assert.deepEqual(kinds('The boat was hidden behind the reeds'), ['turn:hidden']);
  assert.deepEqual(kinds('She began to paddle the canoe'), ['turn:paddle']);
  assert.deepEqual(kinds('He kept steering the boat'), ['turn:steering']);
  // Chasing/floating away still vanishes the thing that
  // leaves; the bare movement only turns.
  assert.deepEqual(kinds('The dog chased the goat away'), ['vanish:chased']);
  assert.deepEqual(kinds('The leaf floated away'), ['vanish:floated']);
  // Controls: idioms, noun spellings and unasserted movement
  // enact nothing.
  assert.deepEqual(kinds('She approached the problem carefully'), []);
  assert.deepEqual(kinds('The meeting approached its end'), []);
  assert.deepEqual(kinds('He followed the rules'), []);
  assert.deepEqual(kinds('She followed the recipe'), []);
  assert.deepEqual(kinds('Dinner was followed by songs'), []);
  assert.deepEqual(kinds('He chased his dreams'), []);
  assert.deepEqual(kinds('She escaped poverty'), []);
  assert.deepEqual(kinds('The letter escaped her notice'), []);
  assert.deepEqual(kinds('He hid his feelings'), []);
  assert.deepEqual(kinds('She drove her mother mad'), []);
  assert.deepEqual(kinds('The rain drove us indoors'), []);
  assert.deepEqual(kinds('He cycled through his notes'), []);
  assert.deepEqual(kinds('She skipped lunch'), []);
  assert.deepEqual(kinds('He skipped the meeting'), []);
  assert.deepEqual(kinds('The price dived'), []);
  assert.deepEqual(kinds('She dived into the book'), []);
  assert.deepEqual(kinds('The idea floated around'), []);
  assert.deepEqual(kinds('She floated a proposal at the meeting'), []);
  assert.deepEqual(kinds('She steered the conversation'), []);
  assert.deepEqual(kinds('He steered clear of the market'), []);
  assert.deepEqual(kinds('The chase filled the hall'), ['grow:filled']);
  assert.deepEqual(kinds('The following morning came'), ['arrive:came']);
  assert.deepEqual(kinds('The hidden boat waited beside the jetty'), []);
  assert.deepEqual(kinds('She wanted to follow the dog'), []);
  assert.deepEqual(kinds('He did not chase the cat'), []);
  assert.deepEqual(kinds('Tomorrow she cycles to school'), []);
  assert.deepEqual(kinds('She will steer the boat tomorrow'), []);
  // Ownership: the mover answers for approach/follow/chase/
  // escape/hide/dive/float; a driven/paddled/steered vehicle
  // is the thing that moves. Neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The woman approached the gate beside the boat',
    ['woman', 'gate', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The dog followed the children beside the river',
    ['dog', 'children', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The cat chased the mouse beside the river',
    ['cat', 'mouse', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The dog chased the goat away beside the river',
    ['dog', 'goat', 'river']), [[], ['vanish'], []]);
  assert.deepEqual(cast('The goat escaped from the pen beside the river',
    ['goat', 'pen', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The girl hid behind the tree beside the boat',
    ['girl', 'tree', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('He drove the bus beside the river',
    ['bus', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He paddled the canoe beside the lighthouse',
    ['canoe', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('She steered the boat beside the river',
    ['boat', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The frog dived into the pond beside the boat',
    ['frog', 'pond', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The leaf floated on the water beside the boat',
    ['leaf', 'water', 'boat']), [['turn'], [], []]);
});

test('owner verdict: animal and vehicle sounds answer on the sounding thing, idioms do not', () => {
  // 2026-12-25 word-layer round: animal/vehicle sound had
  // no beat ("the cat meowed", "the cow mooed", "the crow
  // cawed", "the pigeons cooed", "the donkey brayed", "the
  // elephant trumpeted", "the rooster crowed", "the duck
  // quacked", "the owl hooted", "the hens cackled" sat
  // still, and "the bus honked at the crossing" turned the
  // noun crossing instead), while barking/purring/croaking
  // already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The cat meowed at the door'), ['turn:meowed']);
  assert.deepEqual(kinds('The cow mooed in the field'), ['turn:mooed']);
  assert.deepEqual(kinds('The crow cawed from the roof'), ['turn:cawed']);
  assert.deepEqual(kinds('The pigeons cooed under the eaves'), ['turn:cooed']);
  assert.deepEqual(kinds('The donkey brayed beside the cart'), ['turn:brayed']);
  assert.deepEqual(kinds('The elephant trumpeted by the river'), ['turn:trumpeted']);
  assert.deepEqual(kinds('The bus honked at the crossing'), ['turn:honked']);
  assert.deepEqual(kinds('The rooster crowed before dawn'), ['turn:crowed']);
  assert.deepEqual(kinds('The sheep baaed in the pen'), ['turn:baaed']);
  assert.deepEqual(kinds('The pig oinked near the trough'), ['turn:oinked']);
  assert.deepEqual(kinds('The duck quacked on the pond'), ['turn:quacked']);
  assert.deepEqual(kinds('The owl hooted in the tree'), ['turn:hooted']);
  assert.deepEqual(kinds('The birds twittered at dawn'), ['turn:twittered']);
  assert.deepEqual(kinds('The hens cackled in the yard'), ['turn:cackled']);
  assert.deepEqual(kinds('The horse snorted and whinnied'),
    ['turn:snorted', 'turn:whinnied']);
  assert.deepEqual(kinds('She honked the horn twice'), ['turn:honked']);
  assert.deepEqual(kinds('The cat kept meowing'), ['turn:meowing']);
  assert.deepEqual(kinds('She began to honk the horn'), ['turn:honk']);
  // Controls: boasting idioms, noun spellings and
  // unasserted sound enact nothing.
  assert.deepEqual(kinds('The crow sat on the roof'), []);
  assert.deepEqual(kinds('He crowed about his victory'), []);
  assert.deepEqual(kinds('She trumpeted her success'), []);
  assert.deepEqual(kinds('The trumpet sounded'), ['turn:sounded']);
  assert.deepEqual(kinds('A hoot of laughter filled the room'), ['grow:filled']);
  assert.deepEqual(kinds('He honked his nose'), []);
  assert.deepEqual(kinds('The moo of the cow filled the shed'), ['grow:filled']);
  assert.deepEqual(kinds('She twittered about the festival'), []);
  assert.deepEqual(kinds('She wanted the cat to meow'), []);
  assert.deepEqual(kinds('The cat did not meow'), []);
  assert.deepEqual(kinds('Tomorrow the rooster crows'), []);
  // Ownership: the sounding animal/vehicle answers, a honked
  // horn is the patient, neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The cat meowed beside the boat',
    ['cat', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The bus honked at the crossing beside the river',
    ['bus', 'crossing', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('She honked the horn beside the river',
    ['horn', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The elephant trumpeted beside the boat',
    ['elephant', 'boat']), [['turn'], []]);
});

test('owner verdict: departure, finish, reveal, weighing and body verbs answer, idioms do not', () => {
  // 2026-12-25 word-layer round: departure/finish/reveal/
  // weighing/body verbs had no beat ("the bird ascended",
  // "she exited the hall", "the train departed", "he
  // finished the work", "she uncovered the basket", "he
  // weighed the rice", "she blinked/yawned", "he stretched
  // his arms", "she knelt", "he leaned against the wall"
  // sat still), while entering/arriving/beginning/covering/
  // measuring/nodding already answered.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The bird ascended into the sky'), ['grow:ascended']);
  assert.deepEqual(kinds('She exited the hall'), ['vanish:exited']);
  assert.deepEqual(kinds('The train departed the station'), ['vanish:departed']);
  assert.deepEqual(kinds('He finished the work'), ['vanish:finished']);
  assert.deepEqual(kinds('The work finished at noon'), ['vanish:finished']);
  assert.deepEqual(kinds('She uncovered the basket'), ['arrive:uncovered']);
  assert.deepEqual(kinds('He unveiled the statue'), ['arrive:unveiled']);
  assert.deepEqual(kinds('She revealed the letter'), ['arrive:revealed']);
  assert.deepEqual(kinds('He weighed the rice'), ['turn:weighed']);
  assert.deepEqual(kinds('She blinked at the light'), ['turn:blinked']);
  assert.deepEqual(kinds('He yawned in the morning'), ['turn:yawned']);
  assert.deepEqual(kinds('She stretched her arms'), ['turn:stretched']);
  assert.deepEqual(kinds('He knelt by the river'), ['turn:knelt']);
  assert.deepEqual(kinds('She leaned against the wall'), ['turn:leaned']);
  assert.deepEqual(kinds('She kept weighing the rice'), ['turn:weighing']);
  assert.deepEqual(kinds('He began to depart'), ['vanish:depart']);
  // Finishing governs its gerund like stopping: one beat.
  assert.deepEqual(kinds('She finished eating the rice'), ['vanish:finished']);
  // Controls: idioms, noun spellings, unasserted departure
  // and silent states enact nothing.
  assert.deepEqual(kinds('He weighed his options carefully'), []);
  assert.deepEqual(kinds('The worry weighed on her mind'), []);
  assert.deepEqual(kinds('She stretched the truth'), []);
  assert.deepEqual(kinds('He leaned on his friend for help'), []);
  assert.deepEqual(kinds('The exit stood open'), []);
  assert.deepEqual(kinds('She crossed the finish line'), ['turn:crossed']);
  assert.deepEqual(kinds('A stretch of road led home'), []);
  assert.deepEqual(kinds('She wanted to depart'), []);
  assert.deepEqual(kinds('The train did not depart'), []);
  assert.deepEqual(kinds('Tomorrow the train departs'), []);
  assert.deepEqual(kinds('She sat on the bench'), []);
  assert.deepEqual(kinds('He slept under the tree'), []);
  // Ownership: the leaver/finished/revealed/weighed thing
  // answers; station, wall and neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The train departed the station beside the river',
    ['train', 'station', 'river']), [['vanish'], [], []]);
  assert.deepEqual(cast('He finished the work beside the river',
    ['work', 'river']), [['vanish'], []]);
  assert.deepEqual(cast('She uncovered the basket beside the river',
    ['basket', 'river']), [['arrive'], []]);
  assert.deepEqual(cast('He weighed the rice beside the boat',
    ['rice', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The bird ascended beside the boat',
    ['bird', 'boat']), [['grow'], []]);
  assert.deepEqual(cast('The girl leaned against the wall beside the boat',
    ['girl', 'wall', 'boat']), [['turn'], [], []]);
});

test('owner verdict: tool work answers on the thing worked on, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: tool-work verbs had no
  // beat ("he hammered the nail", "she drilled the board",
  // "he nailed the picture", "she screwed the hinge", "he
  // glued the paper", "she taped the box", "he welded the
  // gate", "she sawed the plank", "he sanded the chair"
  // sat still), while polishing/carving/fixing already
  // answered. Bare "saw" stays seeing, not sawing.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('He hammered the nail'), ['turn:hammered']);
  assert.deepEqual(kinds('She drilled the board'), ['turn:drilled']);
  assert.deepEqual(kinds('He nailed the picture to the wall'), ['turn:nailed']);
  assert.deepEqual(kinds('She screwed the hinge'), ['turn:screwed']);
  assert.deepEqual(kinds('He glued the paper'), ['turn:glued']);
  assert.deepEqual(kinds('She taped the box'), ['turn:taped']);
  assert.deepEqual(kinds('He welded the gate'), ['turn:welded']);
  assert.deepEqual(kinds('She sawed the plank'), ['turn:sawed']);
  assert.deepEqual(kinds('He sanded the chair'), ['turn:sanded']);
  assert.deepEqual(kinds('He bolted the door'), ['turn:bolted']);
  assert.deepEqual(kinds('She soldered the wire'), ['turn:soldered']);
  assert.deepEqual(kinds('He chiselled the stone'), ['turn:chiselled']);
  assert.deepEqual(kinds('She kept hammering the nail'), ['turn:hammering']);
  assert.deepEqual(kinds('He began to drill the board'), ['turn:drill']);
  assert.deepEqual(kinds('The nail was hammered'), ['turn:hammered']);
  assert.deepEqual(kinds('The horse bolted across the yard'), ['turn:bolted']);
  // Controls: seeing, idioms, noun spellings/compounds and
  // unasserted tool work enact nothing of their own.
  assert.deepEqual(kinds('She saw the boat'), []);
  assert.deepEqual(kinds('He hammered home the point'), []);
  assert.deepEqual(kinds('They hammered out an agreement'), []);
  assert.deepEqual(kinds('She nailed the interview'), []);
  assert.deepEqual(kinds('He screwed up the plan'), []);
  assert.deepEqual(kinds('She was glued to the screen'), []);
  assert.deepEqual(kinds('He taped the conversation'), []);
  assert.deepEqual(kinds('The speech welded the team together'), []);
  assert.deepEqual(kinds('The hammer fell'), ['sink:fell']);
  assert.deepEqual(kinds('Nail polish covered the table'), ['vanish:covered']);
  assert.deepEqual(kinds('The tape measure stretched'), ['turn:stretched']);
  assert.deepEqual(kinds('Sand covered the path'), ['vanish:covered']);
  assert.deepEqual(kinds('The drill sounded'), ['turn:sounded']);
  assert.deepEqual(kinds('She wanted to hammer the nail'), []);
  assert.deepEqual(kinds('He did not drill the board'), []);
  assert.deepEqual(kinds('Tomorrow she welds the gate'), []);
  // Ownership: the thing worked on answers; neighbours
  // stay still, and a bolting horse owns its own beat
  // while a bolted door is the patient.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('He hammered the nail beside the river',
    ['nail', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She welded the gate beside the boat',
    ['gate', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He bolted the door beside the river',
    ['door', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The horse bolted across the yard',
    ['horse', 'yard']), [['turn'], []]);
});

test('owner verdict: expression and low speech answer on their target, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: expression/low-speech
  // verbs had no beat ("she frowned at the letter", "he
  // grinned at the children", "she glared at the boatman",
  // "he stared at the lighthouse", "she winked at her
  // sister", "he muttered/mumbled/stammered", "she
  // exclaimed/gasped", "he interrupted the teacher", "she
  // scowled/beamed" sat still), while smiling/laughing/
  // whispering/shouting already answered. Bare "beam" is
  // the noun and stays silent.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She frowned at the letter'), ['turn:frowned']);
  assert.deepEqual(kinds('He grinned at the children'), ['turn:grinned']);
  assert.deepEqual(kinds('She glared at the boatman'), ['turn:glared']);
  assert.deepEqual(kinds('He stared at the lighthouse'), ['turn:stared']);
  assert.deepEqual(kinds('She winked at her sister'), ['turn:winked']);
  assert.deepEqual(kinds('He muttered to himself'), ['turn:muttered']);
  assert.deepEqual(kinds('She mumbled the words'), ['turn:mumbled']);
  assert.deepEqual(kinds('He stammered the answer'), ['turn:stammered']);
  assert.deepEqual(kinds('She exclaimed in surprise'), ['turn:exclaimed']);
  assert.deepEqual(kinds('He interrupted the teacher'), ['turn:interrupted']);
  assert.deepEqual(kinds('She gasped at the sight'), ['turn:gasped']);
  assert.deepEqual(kinds('He scowled at the crowd'), ['turn:scowled']);
  assert.deepEqual(kinds('She beamed at the baby'), ['turn:beamed']);
  assert.deepEqual(kinds('She kept frowning at the letter'), ['turn:frowning']);
  assert.deepEqual(kinds('He began to mutter'), ['turn:mutter']);
  assert.deepEqual(kinds('The teacher was interrupted'), ['turn:interrupted']);
  // Controls: idioms, adjective/compound spellings, noun
  // spellings and unasserted expression enact nothing.
  assert.deepEqual(kinds('They frowned upon the practice'), []);
  assert.deepEqual(kinds('The light winked out'), []);
  assert.deepEqual(kinds('A glaring mistake filled the page'), ['grow:filled']);
  assert.deepEqual(kinds('The staring contest ended'), ['vanish:ended']);
  assert.deepEqual(kinds('A bell interrupted the silence'), []);
  assert.deepEqual(kinds('The frown deepened'), ['grow:deepened']);
  assert.deepEqual(kinds('Her grin widened'), ['grow:widened']);
  assert.deepEqual(kinds('A stare held the room'), []);
  assert.deepEqual(kinds('The beam fell'), ['sink:fell']);
  assert.deepEqual(kinds('She wanted to frown at the letter'), []);
  assert.deepEqual(kinds('He did not grin at the children'), []);
  assert.deepEqual(kinds('Tomorrow she winks at her sister'), []);
  // Ownership: the thing/person the expression aims at,
  // the words mumbled and the person interrupted answer;
  // neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She frowned at the letter beside the river',
    ['letter', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He stared at the lighthouse beside the boat',
    ['lighthouse', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He interrupted the teacher beside the river',
    ['teacher', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She mumbled the words beside the boat',
    ['words', 'boat']), [['turn'], []]);
});

test('owner verdict: booking, study, prep, care, play and farm verbs answer on their patient, cancelling vanishes, idioms do not', () => {
  // 2026-12-25 word-layer round: booking/study/kitchen-
  // prep/care/play/farm patient verbs had no beat ("she
  // rented a room", "he booked a ticket", "she reserved a
  // seat", "she studied the map", "he practised the song",
  // "they rehearsed the play", "she husked the coconut",
  // "he shelled the peas", "she bathed the baby", "he
  // dressed the child", "she combed her hair", "he bounced/
  // dribbled the ball", "she irrigated the field", "he
  // weeded the garden" sat still), while reading/learning/
  // chopping/brushing/planting already answered. Cancelling
  // vanishes the cancelled thing. Boarding/alighting and
  // body states stay out — mover/person ownership is a
  // separate read.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She rented a room'), ['turn:rented']);
  assert.deepEqual(kinds('He booked a ticket'), ['turn:booked']);
  assert.deepEqual(kinds('He reserved a seat'), ['turn:reserved']);
  assert.deepEqual(kinds('She cancelled the trip'), ['vanish:cancelled']);
  assert.deepEqual(kinds('She studied the map'), ['turn:studied']);
  assert.deepEqual(kinds('He practised the song'), ['turn:practised']);
  assert.deepEqual(kinds('They rehearsed the play'), ['turn:rehearsed']);
  assert.deepEqual(kinds('She memorised the poem'), ['turn:memorised']);
  assert.deepEqual(kinds('He revised the lesson'), ['turn:revised']);
  assert.deepEqual(kinds('She husked the coconut'), ['turn:husked']);
  assert.deepEqual(kinds('He shelled the peas'), ['turn:shelled']);
  assert.deepEqual(kinds('She diced the onions'), ['turn:diced']);
  assert.deepEqual(kinds('She bathed the baby'), ['turn:bathed']);
  assert.deepEqual(kinds('He dressed the child'), ['turn:dressed']);
  assert.deepEqual(kinds('She combed her hair'), ['turn:combed']);
  assert.deepEqual(kinds('He shaved his beard'), ['turn:shaved']);
  assert.deepEqual(kinds('He bounced the ball'), ['turn:bounced']);
  assert.deepEqual(kinds('She dribbled the ball'), ['turn:dribbled']);
  assert.deepEqual(kinds('She irrigated the field'), ['turn:irrigated']);
  assert.deepEqual(kinds('He weeded the garden'), ['turn:weeded']);
  assert.deepEqual(kinds('She transplanted the seedlings'), ['turn:transplanted']);
  assert.deepEqual(kinds('She kept studying the map'), ['turn:studying']);
  assert.deepEqual(kinds('He began to rehearse'), ['turn:rehearse']);
  assert.deepEqual(kinds('The ticket was cancelled'), ['vanish:cancelled']);
  assert.deepEqual(kinds('The map was studied'), ['turn:studied']);
  // Controls: idioms, noun compounds/spellings and
  // unasserted patient work enact nothing.
  assert.deepEqual(kinds('They weeded out the weak seedlings'), []);
  assert.deepEqual(kinds('The cheque bounced'), []);
  assert.deepEqual(kinds('He bounced a cheque'), []);
  assert.deepEqual(kinds('She shaved seconds off the record'), []);
  assert.deepEqual(kinds('The village bathed in light'), []);
  assert.deepEqual(kinds('He reserved judgement'), []);
  assert.deepEqual(kinds('The booking office opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The study room opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Her study filled the room'), ['grow:filled']);
  assert.deepEqual(kinds('The shell company vanished'), ['vanish:vanished']);
  assert.deepEqual(kinds('The dress rehearsal began'), ['arrive:began']);
  assert.deepEqual(kinds('The practice session ended'), ['vanish:ended']);
  assert.deepEqual(kinds('A rented room waited'), []);
  assert.deepEqual(kinds('A booked seat waited'), []);
  assert.deepEqual(kinds('Her comb fell'), ['sink:fell']);
  assert.deepEqual(kinds('She wanted to study the map'), []);
  assert.deepEqual(kinds('He did not book a ticket'), []);
  assert.deepEqual(kinds('He did not cancel the trip'), []);
  assert.deepEqual(kinds('Tomorrow she books a ticket'), []);
  // Ownership: the thing booked/studied/cared for/tended
  // and the cancelled thing answer; neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('He booked a ticket beside the river',
    ['ticket', 'river']), [['turn'], []]);
  assert.deepEqual(cast('She studied the map beside the boat',
    ['map', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She cancelled the trip beside the boat',
    ['trip', 'boat']), [['vanish'], []]);
  assert.deepEqual(cast('She bathed the baby beside the river',
    ['baby', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He weeded the garden beside the boat',
    ['garden', 'boat']), [['turn'], []]);
});

test('owner verdict: boarding and body verbs answer on the mover or person, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: boarding/alighting and
  // body-state verbs had no beat ("she boarded the ferry",
  // "he alighted from the train", "they embarked on the
  // boat", "she disembarked at the jetty", "she breathed
  // slowly", "he shivered in the cold", "she fainted in
  // the heat", "he sweated in the sun", "he panted after
  // the run" sat still), while trembling/gasping/shaking
  // already answered. The mover/person owns the beat,
  // never the vehicle boarded or a neighbour; a boarded
  // ferry in the passive keeps its subject beat.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She boarded the ferry'), ['turn:boarded']);
  assert.deepEqual(kinds('He alighted from the train'), ['turn:alighted']);
  assert.deepEqual(kinds('They embarked on the boat'), ['turn:embarked']);
  assert.deepEqual(kinds('She disembarked at the jetty'), ['turn:disembarked']);
  assert.deepEqual(kinds('Passengers alight here'), ['turn:alight']);
  assert.deepEqual(kinds('He embarked on a journey'), ['turn:embarked']);
  assert.deepEqual(kinds('She breathed slowly'), ['turn:breathed']);
  assert.deepEqual(kinds('He shivered in the cold'), ['turn:shivered']);
  assert.deepEqual(kinds('She fainted in the heat'), ['turn:fainted']);
  assert.deepEqual(kinds('He sweated in the sun'), ['turn:sweated']);
  assert.deepEqual(kinds('He panted after the run'), ['turn:panted']);
  assert.deepEqual(kinds('She kept shivering'), ['turn:shivering']);
  assert.deepEqual(kinds('He began to breathe slowly'), ['turn:breathe']);
  assert.deepEqual(kinds('He began to shiver'), ['turn:shiver']);
  assert.deepEqual(kinds('She was shivering'), ['turn:shivering']);
  // Controls: idioms, noun/adjective spellings and
  // unasserted boarding/body work enact nothing.
  assert.deepEqual(kinds('She boarded up the windows'), []);
  assert.deepEqual(kinds('The boarding house opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The boarding pass fell'), ['sink:fell']);
  assert.deepEqual(kinds('Boarding began at dawn'), ['arrive:began']);
  assert.deepEqual(kinds('He embarked on a new project'), []);
  assert.deepEqual(kinds('She breathed a sigh of relief'), []);
  assert.deepEqual(kinds('He breathed his last'), []);
  assert.deepEqual(kinds('She set the lamp alight'), []);
  assert.deepEqual(kinds('The lamp was alight'), []);
  assert.deepEqual(kinds('He felt faint'), []);
  assert.deepEqual(kinds('A faint light faded'), ['sink:faded']);
  assert.deepEqual(kinds('A faint smell lingered'), []);
  assert.deepEqual(kinds('The board fell'), ['sink:fell']);
  assert.deepEqual(kinds('A shiver ran through her'), ['turn:ran']);
  assert.deepEqual(kinds('A shivering child waited'), []);
  assert.deepEqual(kinds('The panting dog rested'), []);
  assert.deepEqual(kinds('The fainted girl recovered'), ['arrive:recovered']);
  assert.deepEqual(kinds('His breathing slowed'), ['sink:slowed']);
  assert.deepEqual(kinds('She wanted to board the ferry'), []);
  assert.deepEqual(kinds('He did not board the ferry'), []);
  assert.deepEqual(kinds('Tomorrow she boards the ferry'), []);
  assert.deepEqual(kinds('They built a jetty to board the ferry'), ['arrive:built']);
  // Ownership: the mover/person answers; the vehicle
  // boarded and neighbours stay still. The passive
  // subject (the boarded ferry) keeps its beat.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The children boarded the ferry beside the river',
    ['children', 'ferry', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The children disembarked beside the river',
    ['children', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The ferry was boarded beside the river',
    ['ferry', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The children shivered beside the river',
    ['children', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The dog panted beside the boat',
    ['dog', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The girl fainted beside the river',
    ['girl', 'river']), [['turn'], []]);
});

test('owner verdict: getting aboard, queueing, marking, switching and dripping answer on mover, patient or thing, idioms do not', () => {
  // 2026-12-25 word-layer round: everyday small events had
  // no beat ("she got on the bus", "he got off the train",
  // "she stepped aboard the ferry", "children queued at
  // the counter", "they lined up at the gate", "she
  // underlined the sentence", "she switched off the fan",
  // "water dripped from the tap", "the roof leaked", "she
  // spilled the milk", "the birds flocked to the tree" sat
  // still), while boarding/ticking/crossing already
  // answered. The mover owns boarding/queueing, the thing
  // marked/switched/plugged/spilled owns its beat as
  // patient, and the dripping/leaking/flocking thing owns
  // its own; neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She got on the bus'), ['turn:got']);
  assert.deepEqual(kinds('He got off the train'), ['turn:got']);
  assert.deepEqual(kinds('They got onto the ferry'), ['turn:got']);
  assert.deepEqual(kinds('She got out of the car'), ['turn:got']);
  assert.deepEqual(kinds('He got into the boat'), ['turn:got']);
  assert.deepEqual(kinds('She stepped aboard the ferry'), ['turn:stepped']);
  assert.deepEqual(kinds('He stepped onto the platform'), ['turn:stepped']);
  assert.deepEqual(kinds('She stepped off the train'), ['turn:stepped']);
  assert.deepEqual(kinds('They climbed aboard the boat'), ['turn:climbed']);
  assert.deepEqual(kinds('He hopped on the bus'), ['turn:hopped']);
  assert.deepEqual(kinds('Children queued at the counter'), ['turn:queued']);
  assert.deepEqual(kinds('She queues for tickets'), ['turn:queues']);
  assert.deepEqual(kinds('They lined up at the gate'), ['turn:lined']);
  assert.deepEqual(kinds('She underlined the sentence'), ['turn:underlined']);
  assert.deepEqual(kinds('He highlighted the paragraph'), ['turn:highlighted']);
  assert.deepEqual(kinds('She circled the answer'), ['turn:circled']);
  assert.deepEqual(kinds('She circled the house on the map'), ['turn:circled']);
  assert.deepEqual(kinds('He ticked the box'), ['turn:ticked']);
  assert.deepEqual(kinds('She crossed out the word'), ['turn:crossed']);
  assert.deepEqual(kinds('He marked the page'), ['turn:marked']);
  assert.deepEqual(kinds('She switched off the fan'), ['vanish:switched']);
  assert.deepEqual(kinds('He switched on the light'), ['arrive:switched']);
  assert.deepEqual(kinds('She switched the fan off'), ['vanish:switched']);
  assert.deepEqual(kinds('The fan was switched off'), ['vanish:switched']);
  assert.deepEqual(kinds('She plugged in the charger'), ['turn:plugged']);
  assert.deepEqual(kinds('He plugged the charger in'), ['turn:plugged']);
  assert.deepEqual(kinds('He unplugged the kettle'), ['turn:unplugged']);
  assert.deepEqual(kinds('Water dripped from the tap'), ['turn:dripped']);
  assert.deepEqual(kinds('Water drips from the tap'), ['turn:drips']);
  assert.deepEqual(kinds('The roof leaked'), ['turn:leaked']);
  assert.deepEqual(kinds('Milk spilled on the floor'), ['turn:spilled']);
  assert.deepEqual(kinds('She spilled the milk'), ['turn:spilled']);
  assert.deepEqual(kinds('The stream trickled'), ['turn:trickled']);
  assert.deepEqual(kinds('The birds flocked to the tree'), ['turn:flocked']);
  assert.deepEqual(kinds('He began to queue'), ['turn:queue']);
  assert.deepEqual(kinds('She was queueing'), ['turn:queueing']);
  assert.deepEqual(kinds('She kept dripping water'), ['turn:dripping']);
  // Controls: idioms, noun spellings and unasserted small
  // events enact nothing.
  assert.deepEqual(kinds('She got on with her work'), []);
  assert.deepEqual(kinds('He got off lightly'), []);
  assert.deepEqual(kinds('She got into trouble'), []);
  assert.deepEqual(kinds('He got out of work'), []);
  assert.deepEqual(kinds('She stepped down as leader'), []);
  assert.deepEqual(kinds('She lined up a job'), []);
  assert.deepEqual(kinds('They lined up behind the leader'), []);
  assert.deepEqual(kinds('The queues at the counter grew'), ['grow:grew']);
  assert.deepEqual(kinds('The queueing children waited'), []);
  assert.deepEqual(kinds('She underlined the importance'), []);
  assert.deepEqual(kinds('He highlighted the risk'), []);
  assert.deepEqual(kinds('She circled back to the topic'), []);
  // Circling a place is movement now (2026-12-25
  // stepped/circled round), not a marking idiom.
  assert.deepEqual(kinds('The plane circled the village'), ['turn:circled']);
  assert.deepEqual(kinds('He ticked all the boxes'), []);
  assert.deepEqual(kinds('She crossed out the idea'), []);
  assert.deepEqual(kinds('She marked a marked improvement'), []);
  assert.deepEqual(kinds('The question mark faded'), ['sink:faded']);
  assert.deepEqual(kinds('Her highlights in the book faded'), ['sink:faded']);
  assert.deepEqual(kinds('She switched off after work'), []);
  assert.deepEqual(kinds('She switched topics'), []);
  assert.deepEqual(kinds('She plugged the leak in the pipe'), []);
  assert.deepEqual(kinds('She unplugged from work'), []);
  assert.deepEqual(kinds('The news leaked'), []);
  assert.deepEqual(kinds('He spilled the secret'), []);
  assert.deepEqual(kinds('Her voice dripped with sarcasm'), []);
  assert.deepEqual(kinds('A flock of birds arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('An oil spill spread'), ['grow:spread']);
  assert.deepEqual(kinds('She wanted to get on the bus'), []);
  assert.deepEqual(kinds('He did not queue'), []);
  assert.deepEqual(kinds('Tomorrow she underlines the sentence'), []);
  assert.deepEqual(kinds('Tomorrow she gets on the bus'), []);
  assert.deepEqual(kinds('They built a platform to step onto the train'),
    ['arrive:built']);
  // Ownership: mover, patient and dripping thing answer;
  // vehicle, counter and neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The children got on the bus beside the river',
    ['children', 'bus', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The children stepped aboard the ferry beside the river',
    ['children', 'ferry', 'river']), [['turn'], [], []]);
  assert.deepEqual(cast('The children queued beside the river',
    ['children', 'river']), [['turn'], []]);
  assert.deepEqual(cast('The teacher lined up the children beside the river',
    ['teacher', 'children', 'river']), [[], ['turn'], []]);
  assert.deepEqual(cast('She underlined the sentence beside the boat',
    ['sentence', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She circled the answer beside the boat',
    ['answer', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She crossed out the word beside the boat',
    ['word', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She switched off the fan beside the boat',
    ['fan', 'boat']), [['vanish'], []]);
  assert.deepEqual(cast('She plugged in the charger beside the boat',
    ['charger', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She spilled the milk beside the boat',
    ['milk', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('Water dripped beside the boat',
    ['water', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The roof leaked beside the boat',
    ['roof', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The drum leaked oil beside the boat',
    ['drum', 'oil', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The birds flocked beside the river',
    ['birds', 'river']), [['turn'], []]);
});

test('owner verdict: document and message work answers on its patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: document/message work had
  // no beat ("she annotated the page", "she typed the
  // letter", "he printed the report", "she copied the
  // notes", "he signed the form", "she listed the names",
  // "he noted the address", "she emailed the teacher", "he
  // phoned the clinic", "she texted her sister", "he filed
  // the papers", "he sealed the envelope", "she posted the
  // letter", "he mailed the parcel" sat still), while
  // writing/reading/marking/stamping already answered. The
  // document worked on, and the person emailed/phoned/
  // texted, own the beat; neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She annotated the page'), ['turn:annotated']);
  assert.deepEqual(kinds('He footnoted the chapter'), ['turn:footnoted']);
  assert.deepEqual(kinds('She typed the letter'), ['turn:typed']);
  assert.deepEqual(kinds('He printed the report'), ['turn:printed']);
  assert.deepEqual(kinds('She copied the notes'), ['turn:copied']);
  assert.deepEqual(kinds('He signed the form'), ['turn:signed']);
  assert.deepEqual(kinds('She listed the names'), ['turn:listed']);
  assert.deepEqual(kinds('He noted the address'), ['turn:noted']);
  assert.deepEqual(kinds('She emailed the teacher'), ['turn:emailed']);
  assert.deepEqual(kinds('He phoned the clinic'), ['turn:phoned']);
  assert.deepEqual(kinds('She texted her sister'), ['turn:texted']);
  assert.deepEqual(kinds('He filed the papers'), ['turn:filed']);
  assert.deepEqual(kinds('He sealed the envelope'), ['turn:sealed']);
  assert.deepEqual(kinds('She posted the letter'), ['turn:posted']);
  assert.deepEqual(kinds('He mailed the parcel'), ['turn:mailed']);
  assert.deepEqual(kinds('She types the letter'), ['turn:types']);
  assert.deepEqual(kinds('He signs the form'), ['turn:signs']);
  assert.deepEqual(kinds('She emails the teacher'), ['turn:emails']);
  assert.deepEqual(kinds('He phones the clinic'), ['turn:phones']);
  assert.deepEqual(kinds('She posts the letter'), ['turn:posts']);
  assert.deepEqual(kinds('The letter was typed'), ['turn:typed']);
  assert.deepEqual(kinds('The form was signed'), ['turn:signed']);
  assert.deepEqual(kinds('The envelope was sealed'), ['turn:sealed']);
  assert.deepEqual(kinds('She began to type'), ['turn:type']);
  assert.deepEqual(kinds('She kept typing'), ['turn:typing']);
  assert.deepEqual(kinds('He was emailing the teacher'), ['turn:emailing']);
  // Controls: idioms, noun spellings and unasserted
  // document work enact nothing.
  assert.deepEqual(kinds('The type of boat changed'), ['turn:changed']);
  assert.deepEqual(kinds('Types of boats filled the harbour'), ['grow:filled']);
  assert.deepEqual(kinds('She wore a print dress'), ['turn:wore']);
  assert.deepEqual(kinds('Prints of the painting sold'), ['turn:sold']);
  assert.deepEqual(kinds('The copy book filled'), ['grow:filled']);
  assert.deepEqual(kinds('Copies of the letter arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The sign board fell'), ['sink:fell']);
  assert.deepEqual(kinds('Signs of rain appeared'), ['arrive:appeared']);
  assert.deepEqual(kinds('The waiting list grew'), ['grow:grew']);
  assert.deepEqual(kinds('Lists of names filled the book'), ['grow:filled']);
  assert.deepEqual(kinds('Her note book filled'), ['grow:filled']);
  assert.deepEqual(kinds('Notes of the meeting arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The email arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('Her emails in the book faded'), ['sink:faded']);
  assert.deepEqual(kinds('The phone rang'), ['turn:rang']);
  assert.deepEqual(kinds('Phones in the office rang'), ['turn:rang']);
  assert.deepEqual(kinds('A text message arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('Texts from her sister arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The file cabinet stood'), []);
  assert.deepEqual(kinds('Files on the desk faded'), ['sink:faded']);
  assert.deepEqual(kinds('The seal swam'), ['turn:swam']);
  assert.deepEqual(kinds('Seals in the water swam'), ['turn:swam']);
  assert.deepEqual(kinds('The post office opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Posts in the fence fell'), ['sink:fell']);
  assert.deepEqual(kinds('The mail boat arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('Mail in the box faded'), ['sink:faded']);
  assert.deepEqual(kinds('She signed up for the class'), []);
  assert.deepEqual(kinds('He signed off'), []);
  assert.deepEqual(kinds('She sealed her fate'), []);
  assert.deepEqual(kinds('He sealed the deal'), []);
  assert.deepEqual(kinds('She filed for divorce'), []);
  assert.deepEqual(kinds('He posted online'), []);
  assert.deepEqual(kinds('She wanted to type the letter'), []);
  assert.deepEqual(kinds('He did not email the teacher'), []);
  assert.deepEqual(kinds('Tomorrow she types the letter'), []);
  assert.deepEqual(kinds('Tomorrow she emails the teacher'), []);
  assert.deepEqual(kinds('They built a desk to type the letter'),
    ['arrive:built']);
  assert.deepEqual(kinds('The typing children waited'), []);
  assert.deepEqual(kinds('A printing press stood'), []);
  assert.deepEqual(kinds('The listed building stood'), []);
  assert.deepEqual(kinds('A noted singer sang'), ['turn:sang']);
  assert.deepEqual(kinds('Her highlights faded'), ['sink:faded']);
  // Ownership: the document or person contacted answers;
  // neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She typed the letter beside the boat',
    ['letter', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She annotated the page beside the boat',
    ['page', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She emailed the teacher beside the boat',
    ['teacher', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He phoned the clinic beside the river',
    ['clinic', 'river']), [['turn'], []]);
  assert.deepEqual(cast('He sealed the envelope beside the boat',
    ['envelope', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She posted the letter beside the boat',
    ['letter', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The form was signed beside the boat',
    ['form', 'boat']), [['turn'], []]);
});

test('owner verdict: assessment and medical work answers on its patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: assessment/medical patient
  // verbs had no beat ("the doctor examined the child",
  // "she tested the water", "he graded the papers", "they
  // vaccinated the children", "she bandaged the wound",
  // "the medicine cured the fever", "she checked the
  // ticket", "he inspected the bridge", "she prescribed
  // the medicine", "they operated on the child" sat
  // still), while treating/measuring/weighing/marking
  // already answered. The person or thing examined,
  // tested, graded, vaccinated, bandaged, cured or
  // operated on owns the beat; neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The doctor examined the child'), ['turn:examined']);
  assert.deepEqual(kinds('She tested the water'), ['turn:tested']);
  assert.deepEqual(kinds('He graded the papers'), ['turn:graded']);
  assert.deepEqual(kinds('They vaccinated the children'), ['turn:vaccinated']);
  assert.deepEqual(kinds('She bandaged the wound'), ['turn:bandaged']);
  assert.deepEqual(kinds('The medicine cured the fever'), ['turn:cured']);
  assert.deepEqual(kinds('She diagnosed the illness'), ['turn:diagnosed']);
  assert.deepEqual(kinds('She checked the ticket'), ['turn:checked']);
  assert.deepEqual(kinds('He inspected the bridge'), ['turn:inspected']);
  assert.deepEqual(kinds('She prescribed the medicine'), ['turn:prescribed']);
  assert.deepEqual(kinds('He injected the medicine'), ['turn:injected']);
  assert.deepEqual(kinds('They operated on the child'), ['turn:operated']);
  assert.deepEqual(kinds('She nursed the baby'), ['turn:nursed']);
  assert.deepEqual(kinds('He scanned the report'), ['turn:scanned']);
  assert.deepEqual(kinds('She assessed the damage'), ['turn:assessed']);
  assert.deepEqual(kinds('He evaluated the work'), ['turn:evaluated']);
  assert.deepEqual(kinds('She examines the child'), ['turn:examines']);
  assert.deepEqual(kinds('He tests the water'), ['turn:tests']);
  assert.deepEqual(kinds('She grades the papers'), ['turn:grades']);
  assert.deepEqual(kinds('They vaccinate the children'), ['turn:vaccinate']);
  assert.deepEqual(kinds('The child was examined'), ['turn:examined']);
  assert.deepEqual(kinds('The water was tested'), ['turn:tested']);
  assert.deepEqual(kinds('The children were vaccinated'), ['turn:vaccinated']);
  assert.deepEqual(kinds('She began to examine'), ['turn:examine']);
  assert.deepEqual(kinds('She kept testing'), ['turn:testing']);
  assert.deepEqual(kinds('He was vaccinating the children'), ['turn:vaccinating']);
  assert.deepEqual(kinds('She tested positive'), ['turn:tested']);
  // Controls: idioms, noun spellings/compounds, adjective
  // participles and unasserted work enact nothing.
  assert.deepEqual(kinds('The test began'), ['arrive:began']);
  assert.deepEqual(kinds('Tests filled the book'), ['grow:filled']);
  assert.deepEqual(kinds('A grade appeared'), ['arrive:appeared']);
  assert.deepEqual(kinds('Grades rose'), ['grow:rose']);
  assert.deepEqual(kinds('The cure worked'), []);
  assert.deepEqual(kinds('A bandage covered the wound'), ['vanish:covered']);
  assert.deepEqual(kinds('Bandages covered the table'), ['vanish:covered']);
  assert.deepEqual(kinds('The nurses checked the child'), ['turn:checked']);
  assert.deepEqual(kinds('Nurses waited'), []);
  assert.deepEqual(kinds('Her check list filled'), ['grow:filled']);
  assert.deepEqual(kinds('The test paper filled'), ['grow:filled']);
  assert.deepEqual(kinds('A grade book opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The bandage roll fell'), ['sink:fell']);
  assert.deepEqual(kinds('The scan report arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The tested recipes filled the book'), ['grow:filled']);
  assert.deepEqual(kinds('The graded papers filled the desk'), ['grow:filled']);
  assert.deepEqual(kinds('The vaccinated children waited'), []);
  assert.deepEqual(kinds('A bandaged wound healed'), ['arrive:healed']);
  assert.deepEqual(kinds('She checked in at the hotel'), []);
  assert.deepEqual(kinds('He checked out'), []);
  assert.deepEqual(kinds('He tested her patience'), []);
  assert.deepEqual(kinds('She tested the limits'), []);
  assert.deepEqual(kinds('The medicine cured her loneliness'), []);
  assert.deepEqual(kinds('She examined her conscience'), []);
  assert.deepEqual(kinds('He nursed a grudge'), []);
  assert.deepEqual(kinds('She injected humour into the talk'), []);
  assert.deepEqual(kinds('She wanted to examine the child'), []);
  assert.deepEqual(kinds('He did not test the water'), []);
  assert.deepEqual(kinds('Tomorrow she examines the child'), []);
  assert.deepEqual(kinds('Tomorrow she tests the water'), []);
  assert.deepEqual(kinds('They built a clinic to examine the child'),
    ['arrive:built']);
  assert.deepEqual(kinds('The examining doctor waited'), []);
  assert.deepEqual(kinds('A testing station stood'), []);
  // Ownership: the patient answers; neighbours stay still.
  // Prescribing names recipient and medicine in either
  // order — the medicine owns it, never the recipient.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The doctor examined the child beside the boat',
    ['child', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She tested the water beside the boat',
    ['water', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('They vaccinated the children beside the boat',
    ['children', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She bandaged the wound beside the boat',
    ['wound', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The medicine cured the fever beside the boat',
    ['fever', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('They operated on the child beside the boat',
    ['child', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She prescribed the child medicine beside the boat',
    ['child', 'medicine', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She prescribed medicine for the child beside the boat',
    ['medicine', 'child', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('He injected the child with medicine beside the boat',
    ['child', 'medicine', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The child was examined beside the boat',
    ['child', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She nursed the baby beside the boat',
    ['baby', 'boat']), [['turn'], []]);
});

test('owner verdict: home, kitchen and craft work answers on its patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: home/kitchen/craft
  // patient verbs had no beat ("she tidied the room",
  // "he stored the grain", "she seasoned the curry",
  // "he garnished the dish", "she patched the net",
  // "she embroidered the cloth" sat still), while
  // cleaning/cooking/mending/decorating already
  // answered. The room, grain, curry, dish, net or
  // cloth worked on owns the beat; neighbours stay
  // still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She tidied the room'), ['turn:tidied']);
  assert.deepEqual(kinds('He stored the grain'), ['turn:stored']);
  assert.deepEqual(kinds('She seasoned the curry'), ['turn:seasoned']);
  assert.deepEqual(kinds('He garnished the dish'), ['turn:garnished']);
  assert.deepEqual(kinds('She patched the net'), ['turn:patched']);
  assert.deepEqual(kinds('She embroidered the cloth'), ['turn:embroidered']);
  assert.deepEqual(kinds('She tidies the room'), ['turn:tidies']);
  assert.deepEqual(kinds('He stores the grain'), ['turn:stores']);
  assert.deepEqual(kinds('She seasons the curry'), ['turn:seasons']);
  assert.deepEqual(kinds('They garnish the dish'), ['turn:garnish']);
  assert.deepEqual(kinds('She patches the net'), ['turn:patches']);
  assert.deepEqual(kinds('She embroiders the cloth'), ['turn:embroiders']);
  assert.deepEqual(kinds('The room was tidied'), ['turn:tidied']);
  assert.deepEqual(kinds('The grain was stored'), ['turn:stored']);
  assert.deepEqual(kinds('The curry was seasoned'), ['turn:seasoned']);
  assert.deepEqual(kinds('She began to tidy'), ['turn:tidy']);
  assert.deepEqual(kinds('She kept patching'), ['turn:patching']);
  assert.deepEqual(kinds('He was embroidering the cloth'), ['turn:embroidering']);
  assert.deepEqual(kinds('She tidied up the room'), ['turn:tidied']);
  assert.deepEqual(kinds('She patched up the net'), ['turn:patched']);
  assert.deepEqual(kinds('Women season with salt'), ['turn:season']);
  // Controls: idioms, noun/adjective spellings,
  // participle adjectives and unasserted work enact
  // nothing beyond the line's real verb.
  assert.deepEqual(kinds('The tidy room filled'), ['grow:filled']);
  assert.deepEqual(kinds('A tidy room waited'), []);
  assert.deepEqual(kinds('The store opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Stores filled the lane'), ['grow:filled']);
  assert.deepEqual(kinds('The grain store filled'), ['grow:filled']);
  assert.deepEqual(kinds('A store of grain filled'), ['grow:filled']);
  assert.deepEqual(kinds('The season turned'), ['turn:turned']);
  assert.deepEqual(kinds('Seasons changed'), ['turn:changed']);
  assert.deepEqual(kinds('The seasoning packet filled'), ['grow:filled']);
  assert.deepEqual(kinds('Seasoning covered the dish'), ['vanish:covered']);
  assert.deepEqual(kinds('The garnish covered the dish'), ['vanish:covered']);
  assert.deepEqual(kinds('Garnishes covered the plates'), ['vanish:covered']);
  assert.deepEqual(kinds('The patch covered the net'), ['vanish:covered']);
  assert.deepEqual(kinds('Patches of grass filled'), ['grow:filled']);
  assert.deepEqual(kinds('The stored grain filled'), ['grow:filled']);
  assert.deepEqual(kinds('The seasoned curry filled'), ['grow:filled']);
  assert.deepEqual(kinds('The garnished dish waited'), []);
  assert.deepEqual(kinds('The patched net filled'), ['grow:filled']);
  assert.deepEqual(kinds('The embroidered cloth filled'), ['grow:filled']);
  assert.deepEqual(kinds('A seasoned traveller waited'), []);
  assert.deepEqual(kinds('The tidying children waited'), []);
  assert.deepEqual(kinds('An embroidering woman waited'), []);
  assert.deepEqual(kinds('She seasoned her words'), []);
  assert.deepEqual(kinds('He garnished the story'), []);
  assert.deepEqual(kinds('She embroidered the truth'), []);
  assert.deepEqual(kinds('They patched things up'), []);
  assert.deepEqual(kinds('They patched up their quarrel'), []);
  assert.deepEqual(kinds('She tidied her thoughts'), []);
  assert.deepEqual(kinds('He stored his memories'), []);
  assert.deepEqual(kinds('She wanted to tidy the room'), []);
  assert.deepEqual(kinds('He did not store the grain'), []);
  assert.deepEqual(kinds('Tomorrow she seasons the curry'), []);
  assert.deepEqual(kinds('They built a shelf to store the grain'),
    ['arrive:built']);
  // Ownership: the patient answers; neighbours stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She tidied the room beside the boat',
    ['room', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He stored the grain beside the boat',
    ['grain', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She seasoned the curry beside the boat',
    ['curry', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('He garnished the dish beside the boat',
    ['dish', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She patched up the net beside the boat',
    ['net', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She embroidered the cloth beside the boat',
    ['cloth', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The grain was stored beside the boat',
    ['grain', 'boat']), [['turn'], []]);
});

test('owner verdict: animal life answers on the animal or its patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: animal-life verbs had
  // no beat ("birds nested in the tree", "the eggs
  // hatched", "cows grazed in the field", "the owl hunted
  // mice", "bees swarmed around the hive", "birds perched
  // on the wire", "rabbits burrowed under the fence",
  // "goats foraged on the hill", "hens pecked the grain"
  // sat still), while animal sounds and movement already
  // answered. The animal (or eggs) owns the beat, except
  // hatching/hunting/pecking, whose patient owns it;
  // neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Birds nested in the tree'), ['turn:nested']);
  assert.deepEqual(kinds('The eggs hatched'), ['turn:hatched']);
  assert.deepEqual(kinds('Cows grazed in the field'), ['turn:grazed']);
  assert.deepEqual(kinds('The owl hunted mice'), ['turn:hunted']);
  assert.deepEqual(kinds('Bees swarmed around the hive'), ['turn:swarmed']);
  assert.deepEqual(kinds('Birds perched on the wire'), ['turn:perched']);
  assert.deepEqual(kinds('Rabbits burrowed under the fence'), ['turn:burrowed']);
  assert.deepEqual(kinds('Goats foraged on the hill'), ['turn:foraged']);
  assert.deepEqual(kinds('Hens pecked the grain'), ['turn:pecked']);
  assert.deepEqual(kinds('Birds nest in the tree'), ['turn:nest']);
  assert.deepEqual(kinds('Cows graze in the field'), ['turn:graze']);
  assert.deepEqual(kinds('Bees swarm around the hive'), ['turn:swarm']);
  assert.deepEqual(kinds('The bird nests in the tree'), ['turn:nests']);
  assert.deepEqual(kinds('The egg hatches'), ['turn:hatches']);
  assert.deepEqual(kinds('The cow grazes'), ['turn:grazes']);
  assert.deepEqual(kinds('The owl hunts mice'), ['turn:hunts']);
  assert.deepEqual(kinds('The hen pecks grain'), ['turn:pecks']);
  assert.deepEqual(kinds('She hatched the eggs'), ['turn:hatched']);
  assert.deepEqual(kinds('The eggs were hatched'), ['turn:hatched']);
  assert.deepEqual(kinds('Birds began to nest'), ['turn:nest']);
  assert.deepEqual(kinds('Cows kept grazing'), ['turn:grazing']);
  assert.deepEqual(kinds('Bees were swarming around the hive'), ['turn:swarming']);
  // Controls: noun spellings, participle adjectives,
  // idioms and unasserted acts enact nothing beyond the
  // line's real verb.
  assert.deepEqual(kinds('The nest filled'), ['grow:filled']);
  assert.deepEqual(kinds('Nests filled the tree'), ['grow:filled']);
  assert.deepEqual(kinds('A swarm gathered'), ['grow:gathered']);
  assert.deepEqual(kinds('Swarms gathered'), ['grow:gathered']);
  assert.deepEqual(kinds('The hunt began'), ['arrive:began']);
  assert.deepEqual(kinds('The perch stood empty'), []);
  assert.deepEqual(kinds('Perches filled'), ['grow:filled']);
  assert.deepEqual(kinds('The burrow filled'), ['grow:filled']);
  assert.deepEqual(kinds('Burrows filled the bank'), ['grow:filled']);
  assert.deepEqual(kinds('The hatch opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The forage filled'), ['grow:filled']);
  assert.deepEqual(kinds('Pecks covered the grain'), ['vanish:covered']);
  assert.deepEqual(kinds('The grazing cows waited'), []);
  assert.deepEqual(kinds('Grazing cows waited'), []);
  assert.deepEqual(kinds('The hatched eggs waited'), []);
  assert.deepEqual(kinds('The perched birds waited'), []);
  assert.deepEqual(kinds('The swarming bees filled the air'), ['grow:filled']);
  assert.deepEqual(kinds('She hatched a plan'), []);
  assert.deepEqual(kinds('They hatched a plot'), []);
  assert.deepEqual(kinds('He hunted for the truth'), []);
  assert.deepEqual(kinds('She foraged for the truth'), []);
  assert.deepEqual(kinds('He pecked her cheek'), []);
  assert.deepEqual(kinds('She grazed her knee'), []);
  assert.deepEqual(kinds('Thoughts swarmed'), []);
  assert.deepEqual(kinds('He burrowed into the blanket'), []);
  assert.deepEqual(kinds('Birds wanted to nest'), []);
  assert.deepEqual(kinds('Cows did not graze'), []);
  assert.deepEqual(kinds('Tomorrow bees swarm around the hive'), []);
  assert.deepEqual(kinds('They built a fence to hunt mice'),
    ['arrive:built']);
  // Ownership: the animal owns its living act, the
  // hatched/hunted/pecked patient owns those; neighbours
  // stay still.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Birds nested in the tree beside the boat',
    ['birds', 'tree', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The eggs hatched beside the boat',
    ['eggs', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('She hatched the eggs beside the boat',
    ['eggs', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('Cows grazed in the field beside the boat',
    ['cows', 'field', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The owl hunted mice beside the boat',
    ['owl', 'mice', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Bees swarmed around the hive beside the boat',
    ['bees', 'hive', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Hens pecked the grain beside the boat',
    ['hens', 'grain', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Rabbits burrowed under the fence beside the boat',
    ['rabbits', 'fence', 'boat']), [['turn'], [], []]);
});

test('owner verdict: journey and life-event verbs answer on the mover, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: journey/life-event verbs
  // had no beat ("families travelled to the island", "she
  // journeyed across the hills", "they toured the old
  // fort", "workers commuted to the city", "birds
  // migrated south", "villagers celebrated the harvest",
  // "Tara married Mina" sat still), while walking/riding/
  // cheering already answered. The mover or celebrating/
  // marrying person owns the beat; neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Families travelled to the island'), ['turn:travelled']);
  assert.deepEqual(kinds('She journeyed across the hills'), ['turn:journeyed']);
  assert.deepEqual(kinds('Visitors toured the old fort'), ['turn:toured']);
  assert.deepEqual(kinds('Workers commuted to the city'), ['turn:commuted']);
  assert.deepEqual(kinds('Birds migrated south'), ['turn:migrated']);
  assert.deepEqual(kinds('Villagers celebrated the harvest'), ['turn:celebrated']);
  assert.deepEqual(kinds('Tara married Mina'), ['turn:married']);
  assert.deepEqual(kinds('Families travel to the island'), ['turn:travel']);
  assert.deepEqual(kinds('She journeys across the hills'), ['turn:journeys']);
  assert.deepEqual(kinds('Visitors tour the old fort'), ['turn:tour']);
  assert.deepEqual(kinds('Workers commute to the city'), ['turn:commute']);
  assert.deepEqual(kinds('Birds migrate south'), ['turn:migrate']);
  assert.deepEqual(kinds('Villagers celebrate the harvest'), ['turn:celebrate']);
  assert.deepEqual(kinds('Tara marries Mina'), ['turn:marries']);
  assert.deepEqual(kinds('She travels to the island'), ['turn:travels']);
  assert.deepEqual(kinds('The family was travelling'), ['turn:travelling']);
  assert.deepEqual(kinds('Birds were migrating'), ['turn:migrating']);
  assert.deepEqual(kinds('Families began to travel'), ['turn:travel']);
  assert.deepEqual(kinds('Workers kept commuting'), ['turn:commuting']);
  // Controls: noun spellings, participle adjectives,
  // figurative uses and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The journey began'), ['arrive:began']);
  assert.deepEqual(kinds('Journeys filled the winter'), ['grow:filled']);
  assert.deepEqual(kinds('The long journey filled the winter'), ['grow:filled']);
  assert.deepEqual(kinds('The tour began'), ['arrive:began']);
  assert.deepEqual(kinds('Tours filled the summer'), ['grow:filled']);
  assert.deepEqual(kinds('The commute began'), ['arrive:began']);
  assert.deepEqual(kinds('Travel filled the summer'), ['grow:filled']);
  assert.deepEqual(kinds('Migrating birds waited'), []);
  assert.deepEqual(kinds('The travelling families waited'), []);
  assert.deepEqual(kinds('The married couple waited'), []);
  assert.deepEqual(kinds('The celebrating villagers filled the street'),
    ['grow:filled']);
  assert.deepEqual(kinds('News travelled fast'), []);
  assert.deepEqual(kinds('Her thoughts journeyed far'), []);
  assert.deepEqual(kinds('She was married to her work'), []);
  assert.deepEqual(kinds('The judge commuted her sentence'), []);
  assert.deepEqual(kinds('Families wanted to travel'), []);
  assert.deepEqual(kinds('Birds did not migrate'), []);
  assert.deepEqual(kinds('Tomorrow workers commute'), []);
  assert.deepEqual(kinds('They saved money to travel'), ['turn:saved']);
  // Ownership: the mover/celebrant owns the beat, not the
  // place toured, the harvest celebrated or the neighbour.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Families travelled to the island beside the boat',
    ['families', 'island', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Visitors toured the old fort beside the boat',
    ['visitors', 'fort', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Workers commuted to the city beside the boat',
    ['workers', 'city', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Birds migrated south beside the boat',
    ['birds', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('Villagers celebrated the harvest beside the boat',
    ['villagers', 'harvest', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Tara married Mina beside the boat',
    ['tara', 'mina', 'boat']), [['turn'], [], []]);
});

test('owner verdict: market, work and civic verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: market/work/civic verbs
  // had no beat ("she bargained with the seller", "they
  // negotiated the fare", "he invested the savings", "the
  // factory hired/fired workers", "villagers elected
  // Tara", "villagers voted for Tara" sat still), while
  // buying/selling/paying/choosing already answered. The
  // fare, savings, workers or person elected/voted for
  // own the beat; neighbours stay still.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Women bargained with the seller'), ['turn:bargained']);
  assert.deepEqual(kinds('Traders negotiated the fare'), ['turn:negotiated']);
  assert.deepEqual(kinds('Women invested the savings'), ['turn:invested']);
  assert.deepEqual(kinds('The factory hired workers'), ['turn:hired']);
  assert.deepEqual(kinds('The factory fired workers'), ['turn:fired']);
  assert.deepEqual(kinds('Villagers elected Tara'), ['turn:elected']);
  assert.deepEqual(kinds('Villagers voted for Tara'), ['turn:voted']);
  assert.deepEqual(kinds('Women bargain with sellers'), ['turn:bargain']);
  assert.deepEqual(kinds('Traders negotiate the fare'), ['turn:negotiate']);
  assert.deepEqual(kinds('The factory hires workers'), ['turn:hires']);
  assert.deepEqual(kinds('The factory fires workers'), ['turn:fires']);
  assert.deepEqual(kinds('Villagers elect Tara'), ['turn:elect']);
  assert.deepEqual(kinds('Villagers vote for Tara'), ['turn:vote']);
  assert.deepEqual(kinds('Women began to bargain'), ['turn:bargain']);
  assert.deepEqual(kinds('Traders kept negotiating'), ['turn:negotiating']);
  assert.deepEqual(kinds('Workers were hired'), ['turn:hired']);
  assert.deepEqual(kinds('Tara was elected'), ['turn:elected']);
  // Controls: noun spellings, participle adjectives,
  // figurative uses and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The bargain ended'), ['vanish:ended']);
  assert.deepEqual(kinds('A bargain filled the day'), ['grow:filled']);
  assert.deepEqual(kinds('The vote ended'), ['vanish:ended']);
  assert.deepEqual(kinds('Votes filled the box'), ['grow:filled']);
  assert.deepEqual(kinds('Fire filled the house'), ['grow:filled']);
  assert.deepEqual(kinds('Fires filled the hills'), ['grow:filled']);
  assert.deepEqual(kinds('Hiring began'), ['arrive:began']);
  assert.deepEqual(kinds('Voting filled the morning'), ['grow:filled']);
  assert.deepEqual(kinds('The elected leader waited'), []);
  assert.deepEqual(kinds('Voting villagers waited'), []);
  assert.deepEqual(kinds('Hired workers waited'), []);
  assert.deepEqual(kinds('The firing squad waited'), []);
  assert.deepEqual(kinds('Villagers elected to stay'), []);
  assert.deepEqual(kinds('Women voted with her feet'), []);
  assert.deepEqual(kinds('Women invested in hope'), []);
  assert.deepEqual(kinds('Women invested time in the ferry'), []);
  assert.deepEqual(kinds('Women bargained for time'), []);
  assert.deepEqual(kinds('Women fired questions at him'), []);
  assert.deepEqual(kinds('They wanted to hire workers'), []);
  assert.deepEqual(kinds('The factory did not hire workers'), []);
  assert.deepEqual(kinds('Tomorrow villagers vote'), []);
  assert.deepEqual(kinds('They saved money to invest'), ['turn:saved']);
  // Ownership: the patient owns the beat, except
  // bargaining with a person, investing in a thing,
  // voting in an election and firing at a place, where
  // the actor owns it; the neighbour never does.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Women bargained with the seller beside the boat',
    ['women', 'seller', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Traders negotiated the fare beside the boat',
    ['traders', 'fare', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Women invested the savings beside the boat',
    ['women', 'savings', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Women invested in the ferry beside the boat',
    ['women', 'ferry', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The factory hired workers beside the boat',
    ['factory', 'workers', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The factory fired workers beside the boat',
    ['factory', 'workers', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Villagers elected Tara beside the boat',
    ['villagers', 'tara', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Villagers voted for Tara beside the boat',
    ['villagers', 'tara', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Villagers voted against the plan beside the boat',
    ['villagers', 'plan', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Villagers voted in the election beside the boat',
    ['villagers', 'election', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Soldiers fired at the fort beside the boat',
    ['soldiers', 'fort', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Workers were hired beside the boat',
    ['workers', 'boat']), [['turn'], []]);
});

test('owner verdict: stepping in a direction and circling a place answer on the mover, idioms do not', () => {
  // 2026-12-25 word-layer round: directional stepping
  // and circling movement had no beat ("women stepped
  // up to the counter / back / forward / aside /
  // inside / outside", "the plane circled the village",
  // "birds circled above the lake" sat still), while
  // stepping aboard and circling an answer already
  // answered. The mover owns both beats; a marking
  // object circled keeps its patient beat.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Women stepped up to the counter'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped back from the edge'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped forward'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped aside'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped inside the house'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped outside'), ['turn:stepped']);
  assert.deepEqual(kinds('Women stepped down from the platform'), ['turn:stepped']);
  assert.deepEqual(kinds('Women step forward'), ['turn:step']);
  assert.deepEqual(kinds('Tara steps forward'), ['turn:steps']);
  assert.deepEqual(kinds('Women began to step forward'), ['turn:step']);
  assert.deepEqual(kinds('Women kept stepping back'), ['turn:stepping']);
  assert.deepEqual(kinds('The plane circled the village'), ['turn:circled']);
  assert.deepEqual(kinds('Birds circled above the lake'), ['turn:circled']);
  assert.deepEqual(kinds('Children circled the tree'), ['turn:circled']);
  assert.deepEqual(kinds('The plane circled overhead'), ['turn:circled']);
  assert.deepEqual(kinds('Women circled the answer'), ['turn:circled']);
  assert.deepEqual(kinds('Birds began to circle the lake'), ['turn:circle']);
  assert.deepEqual(kinds('Birds kept circling above the lake'), ['turn:circling']);
  // Controls: idioms, noun spellings, abstract subjects
  // and unasserted acts enact nothing beyond the line's
  // real verb.
  assert.deepEqual(kinds('She stepped down as leader'), []);
  assert.deepEqual(kinds('She stepped down from her post'), []);
  assert.deepEqual(kinds('He stepped up his efforts'), []);
  assert.deepEqual(kinds('He stepped up to the challenge'), []);
  assert.deepEqual(kinds('Prices stepped up'), []);
  assert.deepEqual(kinds('Her step forward echoed'), []);
  assert.deepEqual(kinds('The first step forward filled the day'), ['grow:filled']);
  assert.deepEqual(kinds('The steps led to the door'), []);
  assert.deepEqual(kinds('Women wanted to step forward'), []);
  assert.deepEqual(kinds('Women did not step back'), []);
  assert.deepEqual(kinds('Tomorrow women step forward'), []);
  assert.deepEqual(kinds('She circled back to the topic'), []);
  assert.deepEqual(kinds('Thoughts circled in her mind'), []);
  assert.deepEqual(kinds('Rumours circled the village'), []);
  assert.deepEqual(kinds('The circling birds waited'), []);
  assert.deepEqual(kinds('Circles filled the page'), ['grow:filled']);
  assert.deepEqual(kinds('Birds did not circle the lake'), []);
  assert.deepEqual(kinds('Tomorrow birds circle the lake'), []);
  // Ownership: the mover owns stepping and circling a
  // place; the answer circled owns the marking beat;
  // the neighbour never does.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Women stepped up to the counter beside the boat',
    ['women', 'counter', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Women stepped back from the edge beside the boat',
    ['women', 'edge', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The plane circled the village beside the boat',
    ['plane', 'village', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Birds circled above the lake beside the boat',
    ['birds', 'lake', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('Women circled the answer beside the boat',
    ['women', 'answer', 'boat']), [[], ['turn'], []]);
});

test('owner verdict: fastening, dressing and grooming verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: fastening/dressing/
  // grooming had no beat ("he fastened the belt", "she
  // buttoned her coat", "he zipped his bag", "she laced
  // her shoes", "he threaded the needle", "she braided
  // her hair", "he buckled the strap" sat still), while
  // tying/untying/combing/dressing already answered. The
  // thing fastened, buttoned, zipped, laced, threaded,
  // braided, buckled or strapped owns the beat.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('He fastened the belt'), ['turn:fastened']);
  assert.deepEqual(kinds('She buttoned her coat'), ['turn:buttoned']);
  assert.deepEqual(kinds('He zipped his bag'), ['turn:zipped']);
  assert.deepEqual(kinds('She laced her shoes'), ['turn:laced']);
  assert.deepEqual(kinds('He threaded the needle'), ['turn:threaded']);
  assert.deepEqual(kinds('She braided her hair'), ['turn:braided']);
  assert.deepEqual(kinds('He buckled the strap'), ['turn:buckled']);
  assert.deepEqual(kinds('She strapped the bag to the bicycle'), ['turn:strapped']);
  assert.deepEqual(kinds('He unbuttoned his coat'), ['turn:unbuttoned']);
  assert.deepEqual(kinds('She unzipped the bag'), ['turn:unzipped']);
  assert.deepEqual(kinds('He unfastened the belt'), ['turn:unfastened']);
  assert.deepEqual(kinds('She unbuckled the strap'), ['turn:unbuckled']);
  assert.deepEqual(kinds('Women fasten their belts'), ['turn:fasten']);
  assert.deepEqual(kinds('Tara buttons her coat'), ['turn:buttons']);
  assert.deepEqual(kinds('Women began to braid their hair'), ['turn:braid']);
  assert.deepEqual(kinds('Women kept threading needles'), ['turn:threading']);
  assert.deepEqual(kinds('The belt was fastened'), ['turn:fastened']);
  assert.deepEqual(kinds('Hair was braided'), ['turn:braided']);
  // Controls: idioms, noun/adjective spellings and
  // unasserted acts enact nothing beyond the line's
  // real verb.
  assert.deepEqual(kinds('She buttoned her lip'), []);
  assert.deepEqual(kinds('She buttoned up the project'), []);
  assert.deepEqual(kinds('He zipped through the market'), []);
  assert.deepEqual(kinds('She threaded her way through the crowd'), []);
  assert.deepEqual(kinds('She threaded through the lanes'), []);
  assert.deepEqual(kinds('She fastened her eyes on the boat'), []);
  assert.deepEqual(kinds('He fastened on the idea'), []);
  assert.deepEqual(kinds('She laced the tea with honey'), []);
  assert.deepEqual(kinds('He strapped for cash'), []);
  assert.deepEqual(kinds('She buckled under pressure'), []);
  assert.deepEqual(kinds('The buttoned coat waited'), []);
  assert.deepEqual(kinds('The zipped bag waited'), []);
  assert.deepEqual(kinds('The threaded needle waited'), []);
  assert.deepEqual(kinds('The braided river split'), ['turn:split']);
  assert.deepEqual(kinds('Her braid swung'), ['turn:swung']);
  assert.deepEqual(kinds('The button fell'), ['sink:fell']);
  assert.deepEqual(kinds('The zip broke'), ['sink:broke']);
  assert.deepEqual(kinds('Women wanted to braid their hair'), []);
  assert.deepEqual(kinds('Women did not braid their hair'), []);
  assert.deepEqual(kinds('Tomorrow women braid their hair'), []);
  // Ownership: the patient owns the beat; the actor and
  // the neighbour never do. A passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Women buttoned the coat beside the boat',
    ['women', 'coat', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Women braided the hair beside the boat',
    ['women', 'hair', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Women threaded the needle beside the boat',
    ['women', 'needle', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The belt was fastened beside the boat',
    ['belt', 'boat']), [['turn'], []]);
});

test('owner verdict: rescue, protection and attack verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: rescue/protection/
  // attack had no beat ("workers rescued the children",
  // "the wall protected the village", "villagers
  // defended the bridge", "wolves attacked the sheep",
  // "guards guarded the gate", "trees shielded the
  // houses", "the roof sheltered the family" sat
  // still), while helping/curing/chasing already
  // answered. The person or thing rescued, protected,
  // defended, attacked, guarded, shielded or sheltered
  // owns the beat; sheltering from rain is the
  // subject's own act.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers rescued the children'), ['turn:rescued']);
  assert.deepEqual(kinds('The wall protected the village'), ['turn:protected']);
  assert.deepEqual(kinds('Villagers defended the bridge'), ['turn:defended']);
  assert.deepEqual(kinds('Wolves attacked the sheep'), ['turn:attacked']);
  assert.deepEqual(kinds('Guards guarded the gate'), ['turn:guarded']);
  assert.deepEqual(kinds('Trees shielded the houses'), ['turn:shielded']);
  assert.deepEqual(kinds('The roof sheltered the family'), ['turn:sheltered']);
  assert.deepEqual(kinds('They sheltered from the rain'), ['turn:sheltered']);
  assert.deepEqual(kinds('Women rescue children'), ['turn:rescue']);
  assert.deepEqual(kinds('Tara guards the gate'), ['turn:guards']);
  assert.deepEqual(kinds('Workers began to rescue the children'), ['turn:rescue']);
  assert.deepEqual(kinds('Workers kept guarding the gate'), ['turn:guarding']);
  assert.deepEqual(kinds('Children were rescued'), ['turn:rescued']);
  assert.deepEqual(kinds('The village was protected'), ['turn:protected']);
  // Controls: figurative objects, noun/adjective/
  // compound spellings and unasserted acts enact
  // nothing beyond the line's real verb.
  assert.deepEqual(kinds('She rescued her reputation'), []);
  assert.deepEqual(kinds('He protected his pride'), []);
  assert.deepEqual(kinds('They defended their decision'), []);
  assert.deepEqual(kinds('She guarded her secret'), []);
  assert.deepEqual(kinds('They attacked the problem'), []);
  assert.deepEqual(kinds('The rescue began'), ['arrive:began']);
  assert.deepEqual(kinds('The attack began'), ['arrive:began']);
  assert.deepEqual(kinds('The guard stood'), []);
  assert.deepEqual(kinds('The shield fell'), ['sink:fell']);
  assert.deepEqual(kinds('The shelter stood'), []);
  assert.deepEqual(kinds('The rescue boat sailed'), ['turn:sailed']);
  assert.deepEqual(kinds('The protected village waited'), []);
  assert.deepEqual(kinds('The rescued children waited'), []);
  assert.deepEqual(kinds('Guarding began'), ['arrive:began']);
  assert.deepEqual(kinds('Rescuing began'), ['arrive:began']);
  assert.deepEqual(kinds('Workers wanted to rescue the children'), []);
  assert.deepEqual(kinds('Workers did not rescue the children'), []);
  assert.deepEqual(kinds('Tomorrow workers rescue the children'), []);
  // Ownership: the patient owns the beat; the actor and
  // the neighbour never do. A passive subject keeps
  // it, and sheltering from rain stays the subject's.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers rescued the children beside the boat',
    ['workers', 'children', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Trees shielded the houses beside the boat',
    ['trees', 'houses', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Wolves attacked the sheep beside the boat',
    ['wolves', 'sheep', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The children were rescued beside the boat',
    ['children', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('Families sheltered from the rain beside the boat',
    ['families', 'rain', 'boat']), [['turn'], [], []]);
});

test('owner verdict: digital file verbs answer on their patient, deleting vanishes it, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: digital file verbs had
  // no beat ("she downloaded the file", "he uploaded the
  // video", "they installed the app", "she deleted the
  // photo" sat still), while printing/copying/emailing/
  // filming already answered. The file, video or app
  // downloaded, uploaded or installed turns as patient;
  // deleting vanishes the deleted thing like cancelling.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She downloaded the file'), ['turn:downloaded']);
  assert.deepEqual(kinds('He uploaded the video'), ['turn:uploaded']);
  assert.deepEqual(kinds('They installed the app'), ['turn:installed']);
  assert.deepEqual(kinds('She deleted the photo'), ['vanish:deleted']);
  assert.deepEqual(kinds('Students download lessons'), ['turn:download']);
  assert.deepEqual(kinds('Tara uploads songs'), ['turn:uploads']);
  assert.deepEqual(kinds('Workers install panels'), ['turn:install']);
  assert.deepEqual(kinds('He deletes messages'), ['vanish:deletes']);
  assert.deepEqual(kinds('She began to download the file'), ['turn:download']);
  assert.deepEqual(kinds('She kept uploading videos'), ['turn:uploading']);
  assert.deepEqual(kinds('The file was downloaded'), ['turn:downloaded']);
  assert.deepEqual(kinds('The photo was deleted'), ['vanish:deleted']);
  // Controls: figurative objects, noun/adjective
  // spellings and unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('She downloaded her worries'), []);
  assert.deepEqual(kinds('He deleted his doubts'), []);
  assert.deepEqual(kinds('She installed hope in the children'), []);
  assert.deepEqual(kinds('He uploaded his anger'), []);
  assert.deepEqual(kinds('The download began'), ['arrive:began']);
  assert.deepEqual(kinds('The upload finished'), ['vanish:finished']);
  assert.deepEqual(kinds('Downloads filled the folder'), ['grow:filled']);
  assert.deepEqual(kinds('The installed app waited'), []);
  assert.deepEqual(kinds('The deleted photo vanished'), ['vanish:vanished']);
  assert.deepEqual(kinds('The downloaded file opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Downloading began'), ['arrive:began']);
  assert.deepEqual(kinds('Installing began'), ['arrive:began']);
  assert.deepEqual(kinds('She wanted to download the file'), []);
  assert.deepEqual(kinds('She did not delete the photo'), []);
  assert.deepEqual(kinds('Tomorrow she downloads the file'), []);
  // Ownership: the patient owns the beat; the actor and
  // the neighbour never do. A passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She downloaded the file beside the boat',
    ['she', 'file', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers installed panels beside the boat',
    ['workers', 'panels', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She deleted the photo beside the boat',
    ['she', 'photo', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('The photo was deleted beside the boat',
    ['photo', 'boat']), [['vanish'], []]);
});

test('owner verdict: performance and production verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: performance/production
  // verbs had no beat ("she performed the song", "children
  // acted the play", "she composed the song", "he directed
  // the film", "she edited the video", "she recorded the
  // song", "he translated the letter", "she summarised
  // the report" sat still), while rehearsing/filming/
  // listing already answered. The thing performed, acted,
  // composed, directed, edited, recorded, translated or
  // summarised turns as patient; performing on stage or
  // acting in a film keeps the performer as owner.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She performed the song'), ['turn:performed']);
  assert.deepEqual(kinds('Children acted the play'), ['turn:acted']);
  assert.deepEqual(kinds('The dancers performed on stage'), ['turn:performed']);
  assert.deepEqual(kinds('He acted in the film'), ['turn:acted']);
  assert.deepEqual(kinds('She composed the song'), ['turn:composed']);
  assert.deepEqual(kinds('He directed the film'), ['turn:directed']);
  assert.deepEqual(kinds('She edited the video'), ['turn:edited']);
  assert.deepEqual(kinds('She recorded the song'), ['turn:recorded']);
  assert.deepEqual(kinds('He translated the letter'), ['turn:translated']);
  assert.deepEqual(kinds('She summarised the report'), ['turn:summarised']);
  assert.deepEqual(kinds('She summarized the report'), ['turn:summarized']);
  assert.deepEqual(kinds('Students perform songs'), ['turn:perform']);
  assert.deepEqual(kinds('Workers edit videos'), ['turn:edit']);
  assert.deepEqual(kinds('He records songs'), ['turn:records']);
  assert.deepEqual(kinds('She began to perform the song'), ['turn:perform']);
  assert.deepEqual(kinds('She kept editing videos'), ['turn:editing']);
  assert.deepEqual(kinds('The song was performed'), ['turn:performed']);
  assert.deepEqual(kinds('The video was edited'), ['turn:edited']);
  // Controls: idioms, noun/adjective spellings and
  // unasserted acts enact nothing beyond the line's real
  // verb. Bare "direct" is the adjective and stays out.
  assert.deepEqual(kinds('She composed herself'), []);
  assert.deepEqual(kinds('He composed his thoughts'), []);
  assert.deepEqual(kinds('The raft was composed of bamboo'), []);
  assert.deepEqual(kinds('She directed her attention to the boat'), []);
  assert.deepEqual(kinds('He acted as guide'), []);
  assert.deepEqual(kinds('The children acted up'), []);
  assert.deepEqual(kinds('Her work translated into fame'), []);
  assert.deepEqual(kinds('The act began'), ['arrive:began']);
  assert.deepEqual(kinds('The record played'), ['turn:played']);
  assert.deepEqual(kinds('Records filled the shelf'), ['grow:filled']);
  assert.deepEqual(kinds('The edit took an hour'), ['turn:took']);
  assert.deepEqual(kinds('The recorded song played'), ['turn:played']);
  assert.deepEqual(kinds('The edited video opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Acting children waited'), []);
  assert.deepEqual(kinds('Performing began'), ['arrive:began']);
  assert.deepEqual(kinds('The record player played'), ['turn:played']);
  assert.deepEqual(kinds('The direct road crossed the river'), ['turn:crossed']);
  assert.deepEqual(kinds('She wanted to perform the song'), []);
  assert.deepEqual(kinds('She did not edit the video'), []);
  assert.deepEqual(kinds('Tomorrow she records the song'), []);
  // Ownership: the patient owns the beat; the actor and
  // the neighbour never do. Performing on stage or acting
  // in a film keeps the performer as owner, and a passive
  // subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The children performed a dance beside the boat',
    ['children', 'dance', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The dancers performed on stage beside the boat',
    ['dancers', 'stage', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('He acted in the film beside the boat',
    ['he', 'film', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('She edited the video beside the boat',
    ['she', 'video', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The song was recorded beside the boat',
    ['song', 'boat']), [['turn'], []]);
});

test('owner verdict: field-treatment and reckoning verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: field-treatment and
  // reckoning verbs had no beat ("farmers fertilised the
  // fields", "farmers sprayed the crops", "he composted
  // the leaves", "she mulched the seedlings", "she
  // grafted the mango", "bees pollinated the flowers",
  // "he sheared the sheep", "she calculated the cost",
  // "she estimated the harvest", "workers surveyed the
  // fields", "she totalled the bill", "he averaged the
  // scores" sat still), while ploughing/sowing/irrigating
  // and measuring/counting/weighing already answered. The
  // field, crop, plant, sheep, cost, harvest, bill or
  // scores worked on turns as patient.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Farmers fertilised the fields'), ['turn:fertilised']);
  assert.deepEqual(kinds('Farmers fertilized the fields'), ['turn:fertilized']);
  assert.deepEqual(kinds('Farmers sprayed the crops'), ['turn:sprayed']);
  assert.deepEqual(kinds('He composted the leaves'), ['turn:composted']);
  assert.deepEqual(kinds('She mulched the seedlings'), ['turn:mulched']);
  assert.deepEqual(kinds('She grafted the mango'), ['turn:grafted']);
  assert.deepEqual(kinds('Bees pollinated the flowers'), ['turn:pollinated']);
  assert.deepEqual(kinds('He sheared the sheep'), ['turn:sheared']);
  assert.deepEqual(kinds('She manured the beds'), ['turn:manured']);
  assert.deepEqual(kinds('She calculated the cost'), ['turn:calculated']);
  assert.deepEqual(kinds('She estimated the harvest'), ['turn:estimated']);
  assert.deepEqual(kinds('Workers surveyed the fields'), ['turn:surveyed']);
  assert.deepEqual(kinds('She totalled the bill'), ['turn:totalled']);
  assert.deepEqual(kinds('He averaged the scores'), ['turn:averaged']);
  assert.deepEqual(kinds('Farmers fertilise fields'), ['turn:fertilise']);
  assert.deepEqual(kinds('She sprays crops'), ['turn:sprays']);
  assert.deepEqual(kinds('Bees pollinate flowers'), ['turn:pollinate']);
  assert.deepEqual(kinds('He shears sheep'), ['turn:shears']);
  assert.deepEqual(kinds('She calculates costs'), ['turn:calculates']);
  assert.deepEqual(kinds('Workers survey fields'), ['turn:survey']);
  assert.deepEqual(kinds('She began to spray the crops'), ['turn:spray']);
  assert.deepEqual(kinds('She kept shearing sheep'), ['turn:shearing']);
  assert.deepEqual(kinds('The fields were fertilised'), ['turn:fertilised']);
  assert.deepEqual(kinds('The sheep were sheared'), ['turn:sheared']);
  assert.deepEqual(kinds('The cost was calculated'), ['turn:calculated']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond the
  // line's real verb.
  assert.deepEqual(kinds('The spray drifted'), ['turn:drifted']);
  assert.deepEqual(kinds('The estimate rose'), ['grow:rose']);
  assert.deepEqual(kinds('The survey began'), ['arrive:began']);
  assert.deepEqual(kinds('The total grew'), ['grow:grew']);
  assert.deepEqual(kinds('Averages filled the page'), ['grow:filled']);
  assert.deepEqual(kinds('Average income rose'), ['grow:rose']);
  assert.deepEqual(kinds('Total cost rose'), ['grow:rose']);
  assert.deepEqual(kinds('The compost heap steamed'), ['turn:steamed']);
  assert.deepEqual(kinds('The mulch pile steamed'), ['turn:steamed']);
  assert.deepEqual(kinds('The spray cans filled'), ['grow:filled']);
  assert.deepEqual(kinds('The graft healed'), ['arrive:healed']);
  assert.deepEqual(kinds('Surveys filled the office'), ['grow:filled']);
  assert.deepEqual(kinds('The calculated risk paid'), ['turn:paid']);
  assert.deepEqual(kinds('The estimated cost rose'), ['grow:rose']);
  assert.deepEqual(kinds('The sprayed crops waited'), []);
  assert.deepEqual(kinds('The sheared sheep waited'), []);
  assert.deepEqual(kinds('The surveyed fields waited'), []);
  assert.deepEqual(kinds('Spraying began'), ['arrive:began']);
  assert.deepEqual(kinds('Calculating began'), ['arrive:began']);
  assert.deepEqual(kinds('She calculated her chances'), []);
  assert.deepEqual(kinds('He estimated the odds'), []);
  assert.deepEqual(kinds('She wanted to spray the crops'), []);
  assert.deepEqual(kinds('She did not spray the crops'), []);
  assert.deepEqual(kinds('Tomorrow she sprays the crops'), []);
  assert.deepEqual(kinds('Workers built beds to fertilise the fields'), ['arrive:built']);
  // Ownership: the patient owns the beat; the actor and
  // the neighbour never do. A passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Farmers fertilised the fields beside the boat',
    ['farmers', 'fields', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Bees pollinated the flowers beside the boat',
    ['bees', 'flowers', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She calculated the cost beside the boat',
    ['she', 'cost', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers surveyed the fields beside the boat',
    ['workers', 'fields', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The sheep were sheared beside the boat',
    ['sheep', 'boat']), [['turn'], []]);
});

test('owner verdict: preserving, processing and admin verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: preserving/processing
  // and admin verbs had no beat ("she diluted the
  // juice", "he filtered the water", "she pickled the
  // mangoes", "he smoked the fish", "she bottled the
  // juice", "she labelled the jars", "workers crated
  // the mangoes", "she budgeted the money", "auditors
  // audited the accounts", "he insured the boat", "she
  // registered the children", "the clinic discharged
  // the patient", "she referred the patient" sat
  // still), while washing/cooking/packing and
  // counting/paying already answered. The thing or
  // person worked on turns as patient. Bare "can" is
  // the modal and stays out.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She diluted the juice'), ['turn:diluted']);
  assert.deepEqual(kinds('He filtered the water'), ['turn:filtered']);
  assert.deepEqual(kinds('They purified the water'), ['turn:purified']);
  assert.deepEqual(kinds('He distilled the water'), ['turn:distilled']);
  assert.deepEqual(kinds('She fermented the batter'), ['turn:fermented']);
  assert.deepEqual(kinds('She pickled the mangoes'), ['turn:pickled']);
  assert.deepEqual(kinds('He smoked the fish'), ['turn:smoked']);
  assert.deepEqual(kinds('She bottled the juice'), ['turn:bottled']);
  assert.deepEqual(kinds('He canned the tomatoes'), ['turn:canned']);
  assert.deepEqual(kinds('She labelled the jars'), ['turn:labelled']);
  assert.deepEqual(kinds('She labeled the jars'), ['turn:labeled']);
  assert.deepEqual(kinds('Workers crated the mangoes'), ['turn:crated']);
  assert.deepEqual(kinds('She budgeted the money'), ['turn:budgeted']);
  assert.deepEqual(kinds('Auditors audited the accounts'), ['turn:audited']);
  assert.deepEqual(kinds('She invoiced the shop'), ['turn:invoiced']);
  assert.deepEqual(kinds('He insured the boat'), ['turn:insured']);
  assert.deepEqual(kinds('She licensed the shop'), ['turn:licensed']);
  assert.deepEqual(kinds('She registered the children'), ['turn:registered']);
  assert.deepEqual(kinds('She enrolled the children'), ['turn:enrolled']);
  assert.deepEqual(kinds('He enrolled in school'), ['turn:enrolled']);
  assert.deepEqual(kinds('The clinic discharged the patient'), ['turn:discharged']);
  assert.deepEqual(kinds('She referred the patient'), ['turn:referred']);
  assert.deepEqual(kinds('She filters water'), ['turn:filters']);
  assert.deepEqual(kinds('Workers crate mangoes'), ['turn:crate']);
  assert.deepEqual(kinds('She labels jars'), ['turn:labels']);
  assert.deepEqual(kinds('She registers children'), ['turn:registers']);
  assert.deepEqual(kinds('She began to pickle the mangoes'), ['turn:pickle']);
  assert.deepEqual(kinds('She kept bottling juice'), ['turn:bottling']);
  assert.deepEqual(kinds('The water was filtered'), ['turn:filtered']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('The filter clogged'), []);
  assert.deepEqual(kinds('The label peeled'), ['turn:peeled']);
  assert.deepEqual(kinds('The budget grew'), ['grow:grew']);
  assert.deepEqual(kinds('The audit began'), ['arrive:began']);
  assert.deepEqual(kinds('Labels filled the page'), ['grow:filled']);
  assert.deepEqual(kinds('The crate stood'), []);
  assert.deepEqual(kinds('Filtering began'), ['arrive:began']);
  assert.deepEqual(kinds('The bottled juice waited'), []);
  assert.deepEqual(kinds('The labelled jars waited'), []);
  assert.deepEqual(kinds('The registered children waited'), []);
  assert.deepEqual(kinds('She diluted the truth'), []);
  assert.deepEqual(kinds('She bottled up her anger'), []);
  assert.deepEqual(kinds('She smoked out the bees'), []);
  assert.deepEqual(kinds('He canned the project'), []);
  assert.deepEqual(kinds('He labelled her a rebel'), []);
  assert.deepEqual(kinds('She registered her protest'), []);
  assert.deepEqual(kinds('She discharged her duty'), []);
  assert.deepEqual(kinds('She referred to the book'), []);
  assert.deepEqual(kinds('She wanted to filter the water'), []);
  assert.deepEqual(kinds('She did not filter the water'), []);
  assert.deepEqual(kinds('Tomorrow she filters the water'), []);
  assert.deepEqual(kinds('Workers built racks to bottle the juice'), ['arrive:built']);
  // Ownership: the patient owns the beat; the actor
  // and the neighbour never do. Enrolling in a place
  // keeps the mover as owner; a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She filtered the water beside the boat',
    ['she', 'water', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She labelled the jars beside the boat',
    ['she', 'jars', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Auditors audited the accounts beside the boat',
    ['auditors', 'accounts', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The clinic discharged the patient beside the boat',
    ['clinic', 'patient', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('He enrolled in school beside the boat',
    ['he', 'school', 'boat']), [['turn'], [], []]);
  assert.deepEqual(cast('The water was filtered beside the boat',
    ['water', 'boat']), [['turn'], []]);
});

test('owner verdict: surface-finishing and fitting verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: surface-finishing and
  // fitting verbs had no beat ("she dyed the cloth",
  // "workers paved the road", "he plastered the wall",
  // "she whitewashed the courtyard", "he varnished the
  // table", "she stained the wood", "workers resurfaced
  // the lane", "he retiled the roof", "she fitted the
  // pipe", "he connected the wires", "she wired the
  // house", "he plumbed the kitchen", "she tiled the
  // bathroom", "workers bricked the wall", "he cemented
  // the floor" sat still), while painting/repairing/
  // installing already answered. The thing worked on
  // turns as patient; resurfacing with no object keeps
  // the thing that reappears as owner.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She dyed the cloth'), ['turn:dyed']);
  assert.deepEqual(kinds('Workers paved the road'), ['turn:paved']);
  assert.deepEqual(kinds('He plastered the wall'), ['turn:plastered']);
  assert.deepEqual(kinds('She whitewashed the courtyard'), ['turn:whitewashed']);
  assert.deepEqual(kinds('He varnished the table'), ['turn:varnished']);
  assert.deepEqual(kinds('She stained the wood'), ['turn:stained']);
  assert.deepEqual(kinds('Workers resurfaced the lane'), ['turn:resurfaced']);
  assert.deepEqual(kinds('He retiled the roof'), ['turn:retiled']);
  assert.deepEqual(kinds('She fitted the pipe'), ['turn:fitted']);
  assert.deepEqual(kinds('He connected the wires'), ['turn:connected']);
  assert.deepEqual(kinds('She wired the house'), ['turn:wired']);
  assert.deepEqual(kinds('He plumbed the kitchen'), ['turn:plumbed']);
  assert.deepEqual(kinds('She tiled the bathroom'), ['turn:tiled']);
  assert.deepEqual(kinds('Workers bricked the wall'), ['turn:bricked']);
  assert.deepEqual(kinds('He cemented the floor'), ['turn:cemented']);
  assert.deepEqual(kinds('She dyes cloth'), ['turn:dyes']);
  assert.deepEqual(kinds('Workers pave roads'), ['turn:pave']);
  assert.deepEqual(kinds('She fits pipes'), ['turn:fits']);
  assert.deepEqual(kinds('He connects wires'), ['turn:connects']);
  assert.deepEqual(kinds('Workers tile bathrooms'), ['turn:tile']);
  assert.deepEqual(kinds('She began to pave the road'), ['turn:pave']);
  assert.deepEqual(kinds('She kept dyeing cloth'), ['turn:dyeing']);
  assert.deepEqual(kinds('The road was paved'), ['turn:paved']);
  assert.deepEqual(kinds('The cloth was dyed'), ['turn:dyed']);
  assert.deepEqual(kinds('The boat resurfaced'), ['turn:resurfaced']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('The dye faded'), ['sink:faded']);
  assert.deepEqual(kinds('The plaster dried'), ['sink:dried']);
  assert.deepEqual(kinds('The stain spread'), ['grow:spread']);
  assert.deepEqual(kinds('The tiles cracked'), ['turn:cracked']);
  assert.deepEqual(kinds('The cement dried'), ['sink:dried']);
  assert.deepEqual(kinds('The bricks fell'), ['sink:fell']);
  assert.deepEqual(kinds('Dyeing began'), ['arrive:began']);
  assert.deepEqual(kinds('Paving began'), ['arrive:began']);
  assert.deepEqual(kinds('The dyed cloth waited'), []);
  assert.deepEqual(kinds('The paved road waited'), []);
  assert.deepEqual(kinds('The fitted kitchen waited'), []);
  assert.deepEqual(kinds('The tiled roof waited'), []);
  assert.deepEqual(kinds('She paved the way'), []);
  assert.deepEqual(kinds('He whitewashed the scandal'), []);
  assert.deepEqual(kinds('She stained her reputation'), []);
  assert.deepEqual(kinds('He fitted the description'), []);
  assert.deepEqual(kinds('She connected the dots'), []);
  assert.deepEqual(kinds('He wired the money'), []);
  assert.deepEqual(kinds('She plumbed the depths'), []);
  assert.deepEqual(kinds('He cemented the friendship'), []);
  assert.deepEqual(kinds('Memories resurfaced'), []);
  assert.deepEqual(kinds('She wanted to pave the road'), []);
  assert.deepEqual(kinds('She did not pave the road'), []);
  assert.deepEqual(kinds('Tomorrow she paves the road'), []);
  assert.deepEqual(kinds('Workers built sheds to pave the road'), ['arrive:built']);
  // Ownership: the patient owns the beat; the actor
  // and the neighbour never do. A passive subject and
  // a resurfacing thing keep it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers paved the road beside the boat',
    ['workers', 'road', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She dyed the cloth beside the boat',
    ['she', 'cloth', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('He connected the wires beside the boat',
    ['he', 'wires', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The road was paved beside the boat',
    ['road', 'boat']), [['turn'], []]);
  assert.deepEqual(cast('The boat resurfaced beside the lighthouse',
    ['boat', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: redo, undo and handling verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: redo/undo and
  // handling verbs had no beat ("she replanted the
  // seedlings", "workers rebuilt the bridge", "she
  // repainted the wall", "he refilled the tank", "she
  // rewrote the letter", "she reopened the shop", "she
  // recharged the battery", "he restarted the engine",
  // "she unfolded the cloth", "he untangled the net",
  // "she scraped the pan", "workers unloaded the
  // sacks", "she piled the bricks", "she aired the
  // quilts" sat still), while planting/building/
  // painting/filling/folding/loading/stacking already
  // answered. Kind follows the base verb: rebuilding,
  // reopening and restarting arrive, refilling grows,
  // the rest turn the patient worked on.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She replanted the seedlings'), ['turn:replanted']);
  assert.deepEqual(kinds('Workers rebuilt the bridge'), ['arrive:rebuilt']);
  assert.deepEqual(kinds('She repainted the wall'), ['turn:repainted']);
  assert.deepEqual(kinds('He refilled the tank'), ['grow:refilled']);
  assert.deepEqual(kinds('She rewrote the letter'), ['turn:rewrote']);
  assert.deepEqual(kinds('She reopened the shop'), ['arrive:reopened']);
  assert.deepEqual(kinds('Workers repaved the road'), ['turn:repaved']);
  assert.deepEqual(kinds('She recharged the battery'), ['turn:recharged']);
  assert.deepEqual(kinds('He restarted the engine'), ['arrive:restarted']);
  assert.deepEqual(kinds('She reconnected the wires'), ['turn:reconnected']);
  assert.deepEqual(kinds('He rewired the house'), ['turn:rewired']);
  assert.deepEqual(kinds('She unfolded the cloth'), ['turn:unfolded']);
  assert.deepEqual(kinds('She unwrapped the parcel'), ['turn:unwrapped']);
  assert.deepEqual(kinds('He untangled the net'), ['turn:untangled']);
  assert.deepEqual(kinds('She scraped the pan'), ['turn:scraped']);
  assert.deepEqual(kinds('Workers unloaded the sacks'), ['turn:unloaded']);
  assert.deepEqual(kinds('She piled the bricks'), ['turn:piled']);
  assert.deepEqual(kinds('She aired the quilts'), ['turn:aired']);
  assert.deepEqual(kinds('She replants seedlings'), ['turn:replants']);
  assert.deepEqual(kinds('Workers rebuild bridges'), ['arrive:rebuild']);
  assert.deepEqual(kinds('She piles bricks'), ['turn:piles']);
  assert.deepEqual(kinds('She airs quilts'), ['turn:airs']);
  assert.deepEqual(kinds('She began to replant the seedlings'), ['turn:replant']);
  assert.deepEqual(kinds('She kept scraping pans'), ['turn:scraping']);
  assert.deepEqual(kinds('The bridge was rebuilt'), ['arrive:rebuilt']);
  assert.deepEqual(kinds('The tank was refilled'), ['grow:refilled']);
  assert.deepEqual(kinds('The sacks were unloaded'), ['turn:unloaded']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('The pile stood'), []);
  assert.deepEqual(kinds('The mulch pile steamed'), ['turn:steamed']);
  assert.deepEqual(kinds('The air cooled'), []);
  assert.deepEqual(kinds('A scrape healed'), ['arrive:healed']);
  assert.deepEqual(kinds('The restart began'), ['arrive:began']);
  assert.deepEqual(kinds('Replanting began'), ['arrive:began']);
  assert.deepEqual(kinds('The rebuilt bridge waited'), []);
  assert.deepEqual(kinds('The repainted wall waited'), []);
  assert.deepEqual(kinds('The refilled tank waited'), []);
  assert.deepEqual(kinds('The rewritten letter waited'), []);
  assert.deepEqual(kinds('The reopened shop waited'), []);
  assert.deepEqual(kinds('The unloaded sacks waited'), []);
  assert.deepEqual(kinds('He rebuilt trust'), []);
  assert.deepEqual(kinds('She rewrote history'), []);
  assert.deepEqual(kinds('She reopened the debate'), []);
  assert.deepEqual(kinds('She recharged her batteries'), []);
  assert.deepEqual(kinds('She reconnected with friends'), []);
  assert.deepEqual(kinds('The story unfolded'), []);
  assert.deepEqual(kinds('He untangled the mystery'), []);
  assert.deepEqual(kinds('She scraped by'), []);
  assert.deepEqual(kinds('She scraped through the exam'), []);
  assert.deepEqual(kinds('She unloaded her worries'), []);
  assert.deepEqual(kinds('She aired her views'), []);
  assert.deepEqual(kinds('She wanted to rebuild the bridge'), []);
  assert.deepEqual(kinds('She did not rebuild the bridge'), []);
  assert.deepEqual(kinds('Tomorrow she rebuilds the bridge'), []);
  assert.deepEqual(kinds('Workers built sheds to unload the sacks'), ['arrive:built']);
  // Ownership: the patient owns the beat; the actor
  // and the neighbour never do. A passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers rebuilt the bridge beside the boat',
    ['workers', 'bridge', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('He refilled the tank beside the boat',
    ['he', 'tank', 'boat']), [[], ['grow'], []]);
  assert.deepEqual(cast('Workers unloaded the sacks beside the boat',
    ['workers', 'sacks', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She aired the quilts beside the boat',
    ['she', 'quilts', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The bridge was rebuilt beside the boat',
    ['bridge', 'boat']), [['arrive'], []]);
});

test('owner verdict: burying vanishes, unearthing arrives, everyday patient verbs answer, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: burying/unearthing
  // and everyday patient verbs had no beat ("she
  // buried the box", "she unearthed the pot", "workers
  // excavated the site", "she concealed the letter",
  // "she exposed the pipes", "workers levelled the
  // ground", "she smoothed the clay", "she hemmed
  // the sari", "she latched the window", "she knotted
  // the string", "she organised the shelf", "she
  // trimmed the hedge", "she trained the workers",
  // "she coached the team", "she distributed the
  // books", "she traded the grain", "she supported
  // the families", "she assisted the elders", "she
  // selected the fish" sat still), while digging/
  // covering/uncovering and arranging/teaching/
  // collecting already answered. Kind follows the
  // change: burying/concealing vanish the patient,
  // unearthing/excavating/exposing arrive it, the
  // rest turn the patient worked on.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('She buried the box'), ['vanish:buried']);
  assert.deepEqual(kinds('Workers buried the pipe'), ['vanish:buried']);
  assert.deepEqual(kinds('She concealed the letter'), ['vanish:concealed']);
  assert.deepEqual(kinds('She unearthed the pot'), ['arrive:unearthed']);
  assert.deepEqual(kinds('Workers excavated the site'), ['arrive:excavated']);
  assert.deepEqual(kinds('She exposed the pipes'), ['arrive:exposed']);
  assert.deepEqual(kinds('Workers levelled the ground'), ['turn:levelled']);
  assert.deepEqual(kinds('She smoothed the clay'), ['turn:smoothed']);
  assert.deepEqual(kinds('She hemmed the sari'), ['turn:hemmed']);
  assert.deepEqual(kinds('She latched the window'), ['turn:latched']);
  assert.deepEqual(kinds('She knotted the string'), ['turn:knotted']);
  assert.deepEqual(kinds('She organised the shelf'), ['turn:organised']);
  assert.deepEqual(kinds('She organized the shelf'), ['turn:organized']);
  assert.deepEqual(kinds('She trimmed the hedge'), ['turn:trimmed']);
  assert.deepEqual(kinds('She trained the workers'), ['turn:trained']);
  assert.deepEqual(kinds('She coached the team'), ['turn:coached']);
  assert.deepEqual(kinds('She distributed the books'), ['turn:distributed']);
  assert.deepEqual(kinds('She traded the grain'), ['turn:traded']);
  assert.deepEqual(kinds('She supported the families'), ['turn:supported']);
  assert.deepEqual(kinds('She assisted the elders'), ['turn:assisted']);
  assert.deepEqual(kinds('She selected the fish'), ['turn:selected']);
  assert.deepEqual(kinds('She buries boxes'), ['vanish:buries']);
  assert.deepEqual(kinds('Workers level ground'), ['turn:level']);
  assert.deepEqual(kinds('She trains workers'), ['turn:trains']);
  assert.deepEqual(kinds('She began to bury the box'), ['vanish:bury']);
  assert.deepEqual(kinds('She kept training workers'), ['turn:training']);
  assert.deepEqual(kinds('The box was buried'), ['vanish:buried']);
  assert.deepEqual(kinds('The pot was unearthed'), ['arrive:unearthed']);
  assert.deepEqual(kinds('The workers were trained'), ['turn:trained']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('The train arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The coach waited'), []);
  assert.deepEqual(kinds('The trade grew'), ['grow:grew']);
  assert.deepEqual(kinds('The level ground waited'), []);
  assert.deepEqual(kinds('The smooth clay waited'), []);
  assert.deepEqual(kinds('Training began'), ['arrive:began']);
  assert.deepEqual(kinds('The buried box waited'), []);
  assert.deepEqual(kinds('The exposed pipes waited'), []);
  assert.deepEqual(kinds('The trained workers waited'), []);
  assert.deepEqual(kinds('The selected children waited'), []);
  assert.deepEqual(kinds('She buried the hatchet'), []);
  assert.deepEqual(kinds('She concealed her feelings'), []);
  assert.deepEqual(kinds('She unearthed the truth'), []);
  assert.deepEqual(kinds('She exposed the lie'), []);
  assert.deepEqual(kinds('She levelled an accusation'), []);
  assert.deepEqual(kinds('She smoothed over the quarrel'), []);
  assert.deepEqual(kinds('She was hemmed in'), []);
  assert.deepEqual(kinds('She latched onto the idea'), []);
  assert.deepEqual(kinds('Her stomach knotted'), []);
  assert.deepEqual(kinds('She trimmed the budget'), []);
  assert.deepEqual(kinds('She trained her eyes'), []);
  assert.deepEqual(kinds('She traded places'), []);
  assert.deepEqual(kinds('She supported the idea'), []);
  assert.deepEqual(kinds('She wanted to bury the box'), []);
  assert.deepEqual(kinds('She did not bury the box'), []);
  assert.deepEqual(kinds('Tomorrow she buries the box'), []);
  assert.deepEqual(kinds('Workers built sheds to train workers'), ['arrive:built']);
  // Ownership: the patient owns the beat; the actor
  // and the neighbour never do. A passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She buried the box beside the boat',
    ['she', 'box', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('She unearthed the pot beside the boat',
    ['she', 'pot', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('Workers levelled the ground beside the boat',
    ['workers', 'ground', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She trained the workers beside the boat',
    ['she', 'workers', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She selected the fish beside the boat',
    ['she', 'fish', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The box was buried beside the boat',
    ['box', 'boat']), [['vanish'], []]);
});

test('owner verdict: recognition and result verbs answer on their patient or subject, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: recognition/
  // appointment and result verbs had no beat ("the
  // committee awarded the prize", "she rewarded the
  // workers", "the village honoured the teacher",
  // "the school promoted the students", "the
  // manager demoted the clerk", "the office
  // transferred the nurse", "the council appointed
  // the teacher", "the school dismissed the guard",
  // "she ranked the boats", "she rated the boats",
  // "she scored forty marks" — marks answered
  // instead — "she failed the exam", "she topped
  // the class", "the students graduated", "the
  // board certified the clinic" sat still), while
  // winning/praising/electing/hiring already
  // answered. Kind follows the change: promoting/
  // graduating/qualifying/scoring/topping grow,
  // demoting/failing sink, dismissing/suspending/
  // expelling vanish the patient, the rest turn
  // the patient recognised, appointed, moved,
  // ranked or certified; scoring/failing/topping
  // keep the subject as owner.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The committee awarded the prize'), ['turn:awarded']);
  assert.deepEqual(kinds('She rewarded the workers'), ['turn:rewarded']);
  assert.deepEqual(kinds('The village honoured the teacher'), ['turn:honoured']);
  assert.deepEqual(kinds('The village honored the teacher'), ['turn:honored']);
  assert.deepEqual(kinds('The school promoted the students'), ['grow:promoted']);
  assert.deepEqual(kinds('The manager demoted the clerk'), ['sink:demoted']);
  assert.deepEqual(kinds('The office transferred the nurse'), ['turn:transferred']);
  assert.deepEqual(kinds('The council appointed the teacher'), ['turn:appointed']);
  assert.deepEqual(kinds('The school dismissed the guard'), ['vanish:dismissed']);
  assert.deepEqual(kinds('The school suspended the student'), ['vanish:suspended']);
  assert.deepEqual(kinds('She expelled the student'), ['vanish:expelled']);
  assert.deepEqual(kinds('She ranked the boats'), ['turn:ranked']);
  assert.deepEqual(kinds('She rated the boats'), ['turn:rated']);
  assert.deepEqual(kinds('The board certified the clinic'), ['turn:certified']);
  assert.deepEqual(kinds('She scored forty marks'), ['grow:scored']);
  assert.deepEqual(kinds('The team scored a goal'), ['grow:scored']);
  assert.deepEqual(kinds('She failed the exam'), ['sink:failed']);
  assert.deepEqual(kinds('The crops failed'), ['sink:failed']);
  assert.deepEqual(kinds('She topped the class'), ['grow:topped']);
  assert.deepEqual(kinds('The students graduated'), ['grow:graduated']);
  assert.deepEqual(kinds('She qualified as a nurse'), ['grow:qualified']);
  assert.deepEqual(kinds('She awards prizes'), ['turn:awards']);
  assert.deepEqual(kinds('Workers rank boats'), ['turn:rank']);
  assert.deepEqual(kinds('She began to award prizes'), ['turn:award']);
  assert.deepEqual(kinds('She kept ranking boats'), ['turn:ranking']);
  assert.deepEqual(kinds('The prize was awarded'), ['turn:awarded']);
  assert.deepEqual(kinds('The students were promoted'), ['grow:promoted']);
  assert.deepEqual(kinds('The guard was dismissed'), ['vanish:dismissed']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb. Passing an exam keeps its
  // established silence.
  assert.deepEqual(kinds('The award waited'), []);
  assert.deepEqual(kinds('Her rank rose'), ['grow:rose']);
  assert.deepEqual(kinds('The rate fell'), ['sink:fell']);
  assert.deepEqual(kinds('The score rose'), ['grow:rose']);
  assert.deepEqual(kinds('The graduates gathered'), ['grow:gathered']);
  assert.deepEqual(kinds('The appointed teacher waited'), []);
  assert.deepEqual(kinds('The dismissed guard waited'), []);
  assert.deepEqual(kinds('The promoted students celebrated'), ['turn:celebrated']);
  assert.deepEqual(kinds('Scoring began'), ['arrive:began']);
  assert.deepEqual(kinds('She honoured her promise'), []);
  assert.deepEqual(kinds('She dismissed the idea'), []);
  assert.deepEqual(kinds('She suspended judgement'), []);
  assert.deepEqual(kinds('She failed to arrive'), []);
  assert.deepEqual(kinds('She awarded herself a rest'), []);
  assert.deepEqual(kinds('She passed the exam'), []);
  assert.deepEqual(kinds('She wanted to award the prize'), []);
  assert.deepEqual(kinds('She did not award the prize'), []);
  assert.deepEqual(kinds('Tomorrow she awards the prize'), []);
  assert.deepEqual(kinds('Workers built sheds to award prizes'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // recognition/appointment verbs; the subject owns
  // scoring/failing; the actor, the recipient after
  // "to" and the neighbour never do. A passive
  // subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The committee awarded the prize beside the boat',
    ['committee', 'prize', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The committee awarded the prize to the children',
    ['committee', 'prize', 'children']), [[], ['turn'], []]);
  assert.deepEqual(cast('The school promoted the students beside the boat',
    ['school', 'students', 'boat']), [[], ['grow'], []]);
  assert.deepEqual(cast('The school dismissed the guard beside the boat',
    ['school', 'guard', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('She scored forty marks beside the boat',
    ['she', 'marks', 'boat']), [['grow'], [], []]);
  assert.deepEqual(cast('She failed the exam beside the boat',
    ['she', 'exam', 'boat']), [['sink'], [], []]);
  assert.deepEqual(cast('The guard was dismissed beside the boat',
    ['guard', 'boat']), [['vanish'], []]);
});

test('owner verdict: conflict, capture and release verbs answer on their patient or leaver, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: conflict/capture/
  // release verbs had no beat ("workers surrounded
  // the village", "soldiers captured the fort",
  // "she seized the boat", "she released the bird",
  // "she trapped the fish", "she fought the
  // wolves", "she defeated the wolves", "she struck
  // the bell", "she hit the ball", "she dragged
  // the sack", "families fled the village", "guards
  // arrested the thief" sat still), while attacking/
  // rescuing/protecting/chasing already answered.
  // Kind follows the change: defeating/surrendering
  // sink, abandoning/evacuating/fleeing/retreating
  // and arresting/detaining/imprisoning vanish,
  // releasing/freeing/liberating arrive the freed
  // thing, the rest turn the patient; fleeing/
  // retreating/surrendering keep the leaver as
  // owner, evacuating a place or abandoning a
  // thing keeps the leaver, evacuating people or
  // abandoning a baby makes them the patient.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers surrounded the village'), ['turn:surrounded']);
  assert.deepEqual(kinds('Workers occupied the house'), ['turn:occupied']);
  assert.deepEqual(kinds('Workers abandoned the house'), ['vanish:abandoned']);
  assert.deepEqual(kinds('Families evacuated the village'), ['vanish:evacuated']);
  assert.deepEqual(kinds('Workers evacuated the families'), ['vanish:evacuated']);
  assert.deepEqual(kinds('Families fled the village'), ['vanish:fled']);
  assert.deepEqual(kinds('Soldiers invaded the village'), ['turn:invaded']);
  assert.deepEqual(kinds('Soldiers conquered the fort'), ['turn:conquered']);
  assert.deepEqual(kinds('Soldiers captured the fort'), ['turn:captured']);
  assert.deepEqual(kinds('She seized the boat'), ['turn:seized']);
  assert.deepEqual(kinds('She released the bird'), ['arrive:released']);
  assert.deepEqual(kinds('She freed the bird'), ['arrive:freed']);
  assert.deepEqual(kinds('She trapped the fish'), ['turn:trapped']);
  assert.deepEqual(kinds('She fought the wolves'), ['turn:fought']);
  assert.deepEqual(kinds('Villagers resisted the soldiers'), ['turn:resisted']);
  assert.deepEqual(kinds('Soldiers ambushed the convoy'), ['turn:ambushed']);
  assert.deepEqual(kinds('Soldiers raided the village'), ['turn:raided']);
  assert.deepEqual(kinds('Soldiers besieged the fort'), ['turn:besieged']);
  assert.deepEqual(kinds('Soldiers liberated the village'), ['arrive:liberated']);
  assert.deepEqual(kinds('Guards imprisoned the thief'), ['vanish:imprisoned']);
  assert.deepEqual(kinds('Guards arrested the thief'), ['vanish:arrested']);
  assert.deepEqual(kinds('Guards detained the thief'), ['vanish:detained']);
  assert.deepEqual(kinds('She defeated the wolves'), ['sink:defeated']);
  assert.deepEqual(kinds('Soldiers surrendered to the guards'), ['sink:surrendered']);
  assert.deepEqual(kinds('Soldiers retreated from the village'), ['vanish:retreated']);
  assert.deepEqual(kinds('She struck the bell'), ['turn:struck']);
  assert.deepEqual(kinds('She hit the ball'), ['turn:hit']);
  assert.deepEqual(kinds('She dragged the sack'), ['turn:dragged']);
  assert.deepEqual(kinds('She captures forts'), ['turn:captures']);
  assert.deepEqual(kinds('Soldiers capture forts'), ['turn:capture']);
  assert.deepEqual(kinds('She releases birds'), ['arrive:releases']);
  assert.deepEqual(kinds('She began to surround the village'), ['turn:surround']);
  assert.deepEqual(kinds('She kept dragging the sack'), ['turn:dragging']);
  assert.deepEqual(kinds('The fort was captured'), ['turn:captured']);
  assert.deepEqual(kinds('The bird was released'), ['arrive:released']);
  assert.deepEqual(kinds('The wolves were defeated'), ['sink:defeated']);
  assert.deepEqual(kinds('She was struck by lightning'), ['turn:struck']);
  assert.deepEqual(kinds('She captured the guard'), ['turn:captured']);
  assert.deepEqual(kinds('She conquered the land'), ['turn:conquered']);
  assert.deepEqual(kinds('She fought the fire'), ['turn:fought']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb. Bare "free" is the
  // adjective and stays silent.
  assert.deepEqual(kinds('The trap waited'), []);
  assert.deepEqual(kinds('The fight waited'), []);
  assert.deepEqual(kinds('The strike closed the factory'), ['vanish:closed']);
  assert.deepEqual(kinds('Traps waited'), []);
  assert.deepEqual(kinds('Capturing began'), ['arrive:began']);
  assert.deepEqual(kinds('The captured fort waited'), []);
  assert.deepEqual(kinds('The released bird waited'), []);
  assert.deepEqual(kinds('Captured fort waited'), []);
  assert.deepEqual(kinds('Hit songs played'), ['turn:played']);
  assert.deepEqual(kinds('The free bird flew'), ['turn:flew']);
  assert.deepEqual(kinds('She seized the opportunity'), []);
  assert.deepEqual(kinds('She captured her attention'), []);
  assert.deepEqual(kinds('She freed her mind'), []);
  assert.deepEqual(kinds('She released her anger'), []);
  assert.deepEqual(kinds('She trapped her thoughts'), []);
  assert.deepEqual(kinds('She fought her fears'), []);
  assert.deepEqual(kinds('She defeated her doubts'), []);
  assert.deepEqual(kinds('She struck a deal'), []);
  assert.deepEqual(kinds('The clock struck twelve'), []);
  assert.deepEqual(kinds('She hit the road'), []);
  assert.deepEqual(kinds('She dragged her feet'), []);
  assert.deepEqual(kinds('The meeting dragged on'), []);
  assert.deepEqual(kinds('She abandoned hope'), []);
  assert.deepEqual(kinds('She evacuated her thoughts'), []);
  assert.deepEqual(kinds('She fled her responsibilities'), []);
  assert.deepEqual(kinds('She invaded her privacy'), []);
  assert.deepEqual(kinds('She conquered her fear'), []);
  assert.deepEqual(kinds('She surrounded herself with friends'), []);
  assert.deepEqual(kinds('Trees surrounded the house'), []);
  assert.deepEqual(kinds('She arrested the decline'), []);
  assert.deepEqual(kinds('Soldiers besieged the fort with questions'), []);
  assert.deepEqual(kinds('She wanted to capture the fort'), []);
  assert.deepEqual(kinds('She did not capture the fort'), []);
  assert.deepEqual(kinds('Tomorrow she captures the fort'), []);
  assert.deepEqual(kinds('Workers built sheds to capture the fort'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // capture/release/defeat/arrest/drag; the leaver
  // owns fleeing, evacuating a place, abandoning a
  // thing and surrendering; evacuating people or
  // abandoning a baby makes them the patient. The
  // actor and the neighbour never own it, and a
  // passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('She captured the fort beside the boat',
    ['she', 'fort', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She released the bird beside the boat',
    ['she', 'bird', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('She defeated the wolves beside the boat',
    ['she', 'wolves', 'boat']), [[], ['sink'], []]);
  assert.deepEqual(cast('Guards arrested the thief beside the boat',
    ['guards', 'thief', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('She dragged the sack beside the boat',
    ['she', 'sack', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Families fled the village beside the boat',
    ['families', 'village', 'boat']), [['vanish'], [], []]);
  assert.deepEqual(cast('Families evacuated the village beside the boat',
    ['families', 'village', 'boat']), [['vanish'], [], []]);
  assert.deepEqual(cast('Workers evacuated the families beside the boat',
    ['workers', 'families', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('She abandoned the house beside the boat',
    ['she', 'house', 'boat']), [['vanish'], [], []]);
  assert.deepEqual(cast('She abandoned the baby beside the boat',
    ['she', 'baby', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('Soldiers surrendered to the guards beside the boat',
    ['soldiers', 'guards', 'boat']), [['sink'], [], []]);
  assert.deepEqual(cast('The fort was captured beside the boat',
    ['fort', 'boat']), [['turn'], []]);
});

test('owner verdict: permission and judgement verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: permission and
  // judgement verbs had no beat ("the council
  // allowed the children", "the council approved
  // the plan", "the officer authorised the
  // payment", "the council banned plastic bags",
  // "workers blocked the road", "the bank rejected
  // the application", "the court convicted the
  // thief", "the judge acquitted the woman", "the
  // police fined the driver", "she sued the
  // company" sat still), while admitting/electing/
  // hiring and arresting/releasing already
  // answered. Kind follows the decision: allowing/
  // permitting/approving/authorising/acquitting/
  // pardoning/including arrive the person or thing
  // let in, passed or cleared; banning/prohibiting/
  // forbidding/rejecting/excluding vanish the thing
  // refused; convicting/sentencing/fining sink the
  // person punished; blocking/accusing/suing/
  // prosecuting turn the road, person or company
  // acted on.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The council allowed the children'), ['arrive:allowed']);
  assert.deepEqual(kinds('The council allowed the children to enter'), ['arrive:allowed']);
  assert.deepEqual(kinds('The council permitted the boats'), ['arrive:permitted']);
  assert.deepEqual(kinds('The council approved the plan'), ['arrive:approved']);
  assert.deepEqual(kinds('The officer authorised the payment'), ['arrive:authorised']);
  assert.deepEqual(kinds('The officer authorized the payment'), ['arrive:authorized']);
  assert.deepEqual(kinds('The judge acquitted the woman'), ['arrive:acquitted']);
  assert.deepEqual(kinds('The governor pardoned the prisoner'), ['arrive:pardoned']);
  assert.deepEqual(kinds('The school included the children'), ['arrive:included']);
  assert.deepEqual(kinds('The council banned plastic bags'), ['vanish:banned']);
  assert.deepEqual(kinds('The council prohibited plastic bags'), ['vanish:prohibited']);
  assert.deepEqual(kinds('She forbade the children to enter'), ['vanish:forbade']);
  assert.deepEqual(kinds('Workers blocked the road'), ['turn:blocked']);
  assert.deepEqual(kinds('The bank rejected the application'), ['vanish:rejected']);
  assert.deepEqual(kinds('The school excluded the girls'), ['vanish:excluded']);
  assert.deepEqual(kinds('The court convicted the thief'), ['sink:convicted']);
  assert.deepEqual(kinds('The judge sentenced the thief'), ['sink:sentenced']);
  assert.deepEqual(kinds('The police fined the driver'), ['sink:fined']);
  assert.deepEqual(kinds('She accused the guard'), ['turn:accused']);
  assert.deepEqual(kinds('She sued the company'), ['turn:sued']);
  assert.deepEqual(kinds('The court prosecuted the manager'), ['turn:prosecuted']);
  assert.deepEqual(kinds('She allows boats'), ['arrive:allows']);
  assert.deepEqual(kinds('Workers permit boats'), ['arrive:permit']);
  assert.deepEqual(kinds('She approves plans'), ['arrive:approves']);
  assert.deepEqual(kinds('She bans bags'), ['vanish:bans']);
  assert.deepEqual(kinds('Workers ban bags'), ['vanish:ban']);
  assert.deepEqual(kinds('She began to allow boats'), ['arrive:allow']);
  assert.deepEqual(kinds('She kept banning bags'), ['vanish:banning']);
  assert.deepEqual(kinds('The plan was approved'), ['arrive:approved']);
  assert.deepEqual(kinds('The bags were banned'), ['vanish:banned']);
  assert.deepEqual(kinds('The thief was convicted'), ['sink:convicted']);
  assert.deepEqual(kinds('The woman was acquitted'), ['arrive:acquitted']);
  assert.deepEqual(kinds('The children were forbidden to enter'), ['vanish:forbidden']);
  assert.deepEqual(kinds('She approved the design'), ['arrive:approved']);
  assert.deepEqual(kinds('She blocked the flow'), ['turn:blocked']);
  // Controls: noun/adjective spellings, figurative
  // objects and unasserted acts enact nothing beyond
  // the line's real verb. Bare "fine" is the
  // adjective and stays silent.
  assert.deepEqual(kinds('The permit waited'), []);
  assert.deepEqual(kinds('Permits waited'), []);
  assert.deepEqual(kinds('The fishing permit waited'), []);
  assert.deepEqual(kinds('The permit office opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The ban ended'), ['vanish:ended']);
  assert.deepEqual(kinds('Bans waited'), []);
  assert.deepEqual(kinds('The plastic ban ended'), ['vanish:ended']);
  assert.deepEqual(kinds('The block waited'), []);
  assert.deepEqual(kinds('Blocks waited'), []);
  assert.deepEqual(kinds('The city block waited'), []);
  assert.deepEqual(kinds('The sentence ended'), ['vanish:ended']);
  assert.deepEqual(kinds('Sentences waited'), []);
  assert.deepEqual(kinds('Fines rose'), ['grow:rose']);
  assert.deepEqual(kinds('Fine sand waited'), []);
  assert.deepEqual(kinds('The approved plan waited'), []);
  assert.deepEqual(kinds('The banned bags waited'), []);
  assert.deepEqual(kinds('The blocked road waited'), []);
  assert.deepEqual(kinds('The rejected application waited'), []);
  assert.deepEqual(kinds('The convicted thief waited'), []);
  assert.deepEqual(kinds('The accused guard waited'), []);
  assert.deepEqual(kinds('The accused waited'), []);
  assert.deepEqual(kinds('The excluded waited'), []);
  assert.deepEqual(kinds('Approving began'), ['arrive:began']);
  assert.deepEqual(kinds('Banning began'), ['arrive:began']);
  assert.deepEqual(kinds('She approved of the plan'), []);
  assert.deepEqual(kinds('She allowed for rain'), []);
  assert.deepEqual(kinds('She allowed herself a rest'), []);
  assert.deepEqual(kinds('She acquitted herself well'), []);
  assert.deepEqual(kinds('Pardon me'), []);
  assert.deepEqual(kinds('The price included tax'), []);
  assert.deepEqual(kinds('Tax included in the price'), []);
  assert.deepEqual(kinds('She rejected the idea'), []);
  assert.deepEqual(kinds('She excluded the possibility'), []);
  assert.deepEqual(kinds('She wanted to ban bags'), []);
  assert.deepEqual(kinds('She did not ban bags'), []);
  assert.deepEqual(kinds('Tomorrow she bans bags'), []);
  assert.deepEqual(kinds('Workers built sheds to ban bags'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // permission and judgement verbs; the actor and
  // the neighbour never do, and a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The council allowed the children beside the boat',
    ['council', 'children', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The council approved the plan beside the boat',
    ['council', 'plan', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The council banned plastic bags beside the boat',
    ['council', 'bags', 'boat']), [[], ['vanish'], []]);
  assert.deepEqual(cast('Workers blocked the road beside the boat',
    ['workers', 'road', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The court convicted the thief beside the boat',
    ['court', 'thief', 'boat']), [[], ['sink'], []]);
  assert.deepEqual(cast('The judge acquitted the woman beside the boat',
    ['judge', 'woman', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('She accused the guard beside the boat',
    ['she', 'guard', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The plan was approved beside the boat',
    ['plan', 'boat']), [['arrive'], []]);
});

test('owner verdict: funding and governance verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: funding and
  // governance verbs had no beat ("the council
  // funded the clinic", "the bank financed the
  // boat", "a charity sponsored the festival",
  // "the government subsidised the farmers", "the
  // council taxed the boats", "the mayor governed
  // the village", "she managed the store", "she
  // represented the workers" sat still), while
  // donating/investing/budgeting and electing/
  // hiring already answered. Kind follows the act:
  // funding/financing/sponsoring/subsidising/
  // allocating/granting arrive the clinic, boat,
  // festival, farmers, funds or loans the money
  // reaches; taxing sinks the boats burdened;
  // governing/managing/representing turn the
  // village, store or workers acted for.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The council funded the clinic'), ['arrive:funded']);
  assert.deepEqual(kinds('The bank financed the boat'), ['arrive:financed']);
  assert.deepEqual(kinds('A charity sponsored the festival'), ['arrive:sponsored']);
  assert.deepEqual(kinds('The government subsidised the farmers'), ['arrive:subsidised']);
  assert.deepEqual(kinds('The government subsidized the farmers'), ['arrive:subsidized']);
  assert.deepEqual(kinds('The council allocated funds'), ['arrive:allocated']);
  assert.deepEqual(kinds('The bank granted loans'), ['arrive:granted']);
  assert.deepEqual(kinds('The council taxed the boats'), ['sink:taxed']);
  assert.deepEqual(kinds('The mayor governed the village'), ['turn:governed']);
  assert.deepEqual(kinds('She managed the store'), ['turn:managed']);
  assert.deepEqual(kinds('She represented the workers'), ['turn:represented']);
  assert.deepEqual(kinds('She funds clinics'), ['arrive:funds']);
  assert.deepEqual(kinds('Workers fund clinics'), ['arrive:fund']);
  assert.deepEqual(kinds('She taxes boats'), ['sink:taxes']);
  assert.deepEqual(kinds('She manages stores'), ['turn:manages']);
  assert.deepEqual(kinds('She began to fund clinics'), ['arrive:fund']);
  assert.deepEqual(kinds('She kept taxing boats'), ['sink:taxing']);
  assert.deepEqual(kinds('The clinic was funded'), ['arrive:funded']);
  assert.deepEqual(kinds('The boats were taxed'), ['sink:taxed']);
  assert.deepEqual(kinds('The store was managed'), ['turn:managed']);
  assert.deepEqual(kinds('She governed the land'), ['turn:governed']);
  assert.deepEqual(kinds('The council funded the design'), ['arrive:funded']);
  // Controls: noun spellings, figurative objects
  // and unasserted acts enact nothing beyond the
  // line's real verb. Managing to reach a place is
  // succeeding, not managing a thing.
  assert.deepEqual(kinds('She managed to reach the village'), ['arrive:reach']);
  assert.deepEqual(kinds('The fund rose'), ['grow:rose']);
  assert.deepEqual(kinds('Funds rose'), ['grow:rose']);
  assert.deepEqual(kinds('The tax rose'), ['grow:rose']);
  assert.deepEqual(kinds('Taxes rose'), ['grow:rose']);
  assert.deepEqual(kinds('The grant arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('Grants arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The finance minister arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The funded clinic waited'), []);
  assert.deepEqual(kinds('The taxed boats waited'), []);
  assert.deepEqual(kinds('The managed store waited'), []);
  assert.deepEqual(kinds('The sponsored festival waited'), []);
  assert.deepEqual(kinds('Funding began'), ['arrive:began']);
  assert.deepEqual(kinds('Taxing began'), ['arrive:began']);
  assert.deepEqual(kinds('She represented herself'), []);
  assert.deepEqual(kinds('Fear governed her choices'), []);
  assert.deepEqual(kinds('She financed her dreams'), []);
  assert.deepEqual(kinds('She wanted to fund clinics'), []);
  assert.deepEqual(kinds('She did not fund clinics'), []);
  assert.deepEqual(kinds('Tomorrow she funds clinics'), []);
  assert.deepEqual(kinds('Workers built sheds to fund clinics'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // funding and governance verbs; the actor and
  // the neighbour never do, and a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The council funded the clinic beside the boat',
    ['council', 'clinic', 'boat']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The council taxed the boats beside the clinic',
    ['council', 'boats', 'clinic']), [[], ['sink'], []]);
  assert.deepEqual(cast('She managed the store beside the boat',
    ['she', 'store', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('She represented the workers beside the boat',
    ['she', 'workers', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The clinic was funded beside the boat',
    ['clinic', 'boat']), [['arrive'], []]);
});

test('owner verdict: environment verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: environment
  // verbs had no beat ("workers recycled the
  // bottles", "families preserved the seeds",
  // "factories polluted the river", "chemicals
  // contaminated the well", "villagers conserved
  // the forest" sat still — or, for bottles, the
  // noun answered instead of the recycling),
  // while composting/protecting/restoring already
  // answered. Kind follows the change: recycling/
  // reusing/preserving/conserving turn the thing
  // kept or used again; polluting/contaminating
  // sink the river or well spoiled.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers recycled the bottles'), ['turn:recycled']);
  assert.deepEqual(kinds('She reused the bottles'), ['turn:reused']);
  assert.deepEqual(kinds('Families preserved the seeds'), ['turn:preserved']);
  assert.deepEqual(kinds('Villagers conserved the forest'), ['turn:conserved']);
  assert.deepEqual(kinds('Factories polluted the river'), ['sink:polluted']);
  assert.deepEqual(kinds('Chemicals contaminated the well'), ['sink:contaminated']);
  assert.deepEqual(kinds('She recycles bottles'), ['turn:recycles']);
  assert.deepEqual(kinds('Workers recycle bottles'), ['turn:recycle']);
  assert.deepEqual(kinds('Factories pollute rivers'), ['sink:pollute']);
  assert.deepEqual(kinds('She preserves seeds'), ['turn:preserves']);
  assert.deepEqual(kinds('She began to recycle bottles'), ['turn:recycle']);
  assert.deepEqual(kinds('She kept polluting the river'), ['sink:polluting']);
  assert.deepEqual(kinds('The river was polluted'), ['sink:polluted']);
  assert.deepEqual(kinds('Bottles were recycled'), ['turn:recycled']);
  assert.deepEqual(kinds('Workers preserved leaves'), ['turn:preserved']);
  assert.deepEqual(kinds('The bottle was recycled'), ['turn:recycled']);
  // Controls: noun spellings, figurative objects
  // and unasserted acts enact nothing beyond the
  // line's real verb.
  assert.deepEqual(kinds('The recycling began'), ['arrive:began']);
  assert.deepEqual(kinds('The recycling plant opened'), ['arrive:opened']);
  assert.deepEqual(kinds('Recycled bottles waited'), []);
  assert.deepEqual(kinds('The polluted river waited'), []);
  assert.deepEqual(kinds('Preserved seeds waited'), []);
  assert.deepEqual(kinds('The conserved forest waited'), []);
  assert.deepEqual(kinds('The preserve stood empty'), []);
  assert.deepEqual(kinds('Preserves waited'), []);
  assert.deepEqual(kinds('Pollution rose'), ['grow:rose']);
  assert.deepEqual(kinds('She preserved her silence'), []);
  assert.deepEqual(kinds('Factories polluted young minds'), []);
  assert.deepEqual(kinds('She recycled old ideas'), []);
  assert.deepEqual(kinds('She wanted to recycle bottles'), []);
  assert.deepEqual(kinds('She did not pollute the river'), []);
  assert.deepEqual(kinds('Tomorrow she recycles bottles'), []);
  assert.deepEqual(kinds('Workers built sheds to recycle bottles'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // environment verbs; the actor and the
  // neighbour never do, and a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers recycled the bottles beside the boat',
    ['workers', 'bottles', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('Factories polluted the river beside the boat',
    ['factories', 'river', 'boat']), [[], ['sink'], []]);
  assert.deepEqual(cast('Families preserved the seeds beside the boat',
    ['families', 'seeds', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The river was polluted beside the boat',
    ['river', 'boat']), [['sink'], []]);
});

test('owner verdict: legal verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: legal verbs
  // had no beat ("families appealed the
  // decision", "workers challenged the
  // ruling", "farmers disputed the claim",
  // "the court overturned the verdict",
  // "judges upheld the law" sat still), while
  // convicting/acquitting/pardoning already
  // answered. Kind follows the act: appealing/
  // challenging/disputing/upholding turn the
  // decision, ruling, claim or law contested
  // or kept standing; overturning sinks the
  // verdict that falls.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Families appealed the decision'), ['turn:appealed']);
  assert.deepEqual(kinds('Workers challenged the ruling'), ['turn:challenged']);
  assert.deepEqual(kinds('Farmers disputed the claim'), ['turn:disputed']);
  assert.deepEqual(kinds('The court overturned the verdict'), ['sink:overturned']);
  assert.deepEqual(kinds('Judges upheld the law'), ['turn:upheld']);
  assert.deepEqual(kinds('She appeals decisions'), ['turn:appeals']);
  assert.deepEqual(kinds('Workers challenge rulings'), ['turn:challenge']);
  assert.deepEqual(kinds('She disputes claims'), ['turn:disputes']);
  assert.deepEqual(kinds('Courts overturn verdicts'), ['sink:overturn']);
  assert.deepEqual(kinds('Judges uphold laws'), ['turn:uphold']);
  assert.deepEqual(kinds('She began to appeal the decision'), ['turn:appeal']);
  assert.deepEqual(kinds('She kept challenging the ruling'), ['turn:challenging']);
  assert.deepEqual(kinds('The verdict was overturned'), ['sink:overturned']);
  assert.deepEqual(kinds('The decision was appealed'), ['turn:appealed']);
  assert.deepEqual(kinds('The law was upheld'), ['turn:upheld']);
  assert.deepEqual(kinds('Workers challenged the guard'), ['turn:challenged']);
  assert.deepEqual(kinds('Families appealed to the court'), ['turn:appealed']);
  // Controls: noun spellings, figurative
  // objects and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The appeal began'), ['arrive:began']);
  assert.deepEqual(kinds('Disputes rose'), ['grow:rose']);
  assert.deepEqual(kinds('The land dispute ended'), ['vanish:ended']);
  assert.deepEqual(kinds('The appeal court opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The challenge cup waited'), []);
  assert.deepEqual(kinds('The overturned boat waited'), []);
  assert.deepEqual(kinds('The upheld law waited'), []);
  assert.deepEqual(kinds('The challenged ruling waited'), []);
  assert.deepEqual(kinds('Challenging began'), ['arrive:began']);
  assert.deepEqual(kinds('The appealing smile waited'), []);
  assert.deepEqual(kinds('Beyond dispute she waited'), []);
  assert.deepEqual(kinds('She appealed to her taste'), []);
  assert.deepEqual(kinds('She appealed for help'), []);
  assert.deepEqual(kinds('She challenged him to a race'), []);
  assert.deepEqual(kinds('She disputed her memory'), []);
  assert.deepEqual(kinds('She wanted to appeal the decision'), []);
  assert.deepEqual(kinds('She did not challenge the ruling'), []);
  assert.deepEqual(kinds('Tomorrow she appeals the decision'), []);
  assert.deepEqual(kinds('Workers built sheds to appeal the decision'), ['arrive:built']);
  // Ownership: the patient owns the beat for
  // legal verbs; the actor and the neighbour
  // never do, and a passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Families appealed the decision beside the boat',
    ['families', 'decision', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The court overturned the verdict beside the boat',
    ['court', 'verdict', 'boat']), [[], ['sink'], []]);
  assert.deepEqual(cast('Judges upheld the law beside the boat',
    ['judges', 'law', 'boat']), [[], ['turn'], []]);
  assert.deepEqual(cast('The verdict was overturned beside the boat',
    ['verdict', 'boat']), [['sink'], []]);
});

test('owner verdict: transport-operation verbs answer on their vehicle, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: transport
  // operation had no beat ("workers launched
  // the boat", "the crew anchored the ferry",
  // "she parked the rickshaw", "workers towed
  // the cart", "the crew moored the boat" sat
  // still), while driving/rowing/sailing
  // already answered. Kind follows the act:
  // launching arrives the boat into the water;
  // anchoring, parking, towing and mooring
  // turn the vehicle handled.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers launched the boat'), ['arrive:launched']);
  assert.deepEqual(kinds('The crew anchored the ferry'), ['turn:anchored']);
  assert.deepEqual(kinds('She parked the rickshaw'), ['turn:parked']);
  assert.deepEqual(kinds('Workers towed the cart'), ['turn:towed']);
  assert.deepEqual(kinds('The crew moored the boat'), ['turn:moored']);
  assert.deepEqual(kinds('She launches boats'), ['arrive:launches']);
  assert.deepEqual(kinds('Crews anchor ferries'), ['turn:anchor']);
  assert.deepEqual(kinds('She parks rickshaws'), ['turn:parks']);
  assert.deepEqual(kinds('Workers tow carts'), ['turn:tow']);
  assert.deepEqual(kinds('Crews moor boats'), ['turn:moor']);
  assert.deepEqual(kinds('She began to launch the boat'), ['arrive:launch']);
  assert.deepEqual(kinds('She kept towing the cart'), ['turn:towing']);
  assert.deepEqual(kinds('The boat was launched'), ['arrive:launched']);
  assert.deepEqual(kinds('The ferry was anchored'), ['turn:anchored']);
  assert.deepEqual(kinds('The rickshaw was parked'), ['turn:parked']);
  assert.deepEqual(kinds('The boat anchored beside the jetty'), ['turn:anchored']);
  assert.deepEqual(kinds('The car parked beside the gate'), ['turn:parked']);
  // Controls: noun spellings, figurative
  // objects and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The launch waited'), []);
  assert.deepEqual(kinds('The anchor fell'), ['sink:fell']);
  assert.deepEqual(kinds('The park filled'), ['grow:filled']);
  assert.deepEqual(kinds('Parking began'), ['arrive:began']);
  assert.deepEqual(kinds('The parked car waited'), []);
  assert.deepEqual(kinds('The anchored ferry waited'), []);
  assert.deepEqual(kinds('The launched boat waited'), []);
  assert.deepEqual(kinds('The towed cart waited'), []);
  assert.deepEqual(kinds('The moored boat waited'), []);
  assert.deepEqual(kinds('The launch pad waited'), []);
  assert.deepEqual(kinds('The parking lot filled'), ['grow:filled']);
  assert.deepEqual(kinds('She launched an attack'), []);
  assert.deepEqual(kinds('She launched a campaign'), []);
  assert.deepEqual(kinds('She anchored her hopes'), []);
  assert.deepEqual(kinds('She parked her worries'), []);
  assert.deepEqual(kinds('She towed the line'), []);
  assert.deepEqual(kinds('She wanted to launch the boat'), []);
  assert.deepEqual(kinds('She did not park the car'), []);
  assert.deepEqual(kinds('Tomorrow she launches the boat'), []);
  assert.deepEqual(kinds('Workers built sheds to launch the boat'), ['arrive:built']);
  // Ownership: the vehicle owns the beat for
  // transport-operation verbs; the actor and
  // the neighbour never do, an intransitive
  // vehicle keeps it, and a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers launched the boat beside the lighthouse',
    ['workers', 'boat', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The crew anchored the ferry beside the lighthouse',
    ['crew', 'ferry', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She parked the rickshaw beside the lighthouse',
    ['she', 'rickshaw', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers towed the cart beside the lighthouse',
    ['workers', 'cart', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The boat anchored beside the jetty',
    ['boat', 'jetty']), [['turn'], []]);
  assert.deepEqual(cast('The boat was launched beside the lighthouse',
    ['boat', 'lighthouse']), [['arrive'], []]);
});

test('owner verdict: water/land-works verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: water/land
  // works had no beat ("workers drained the
  // pond", "workers dammed the stream",
  // "workers diverted the river", "workers
  // dredged the canal", "workers renovated the
  // school" sat still — and "crews dam streams"
  // turned the noun streams instead), while
  // irrigating/levelling/paving already
  // answered. Kind follows the act: draining
  // sinks the pond emptied; damming, diverting,
  // dredging and renovating turn the stream,
  // river, canal or building worked on.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers drained the pond'), ['sink:drained']);
  assert.deepEqual(kinds('Workers dammed the stream'), ['turn:dammed']);
  assert.deepEqual(kinds('Workers diverted the river'), ['turn:diverted']);
  assert.deepEqual(kinds('Workers dredged the canal'), ['turn:dredged']);
  assert.deepEqual(kinds('Workers renovated the school'), ['turn:renovated']);
  assert.deepEqual(kinds('She drains ponds'), ['sink:drains']);
  assert.deepEqual(kinds('Crews dam streams'), ['turn:dam']);
  assert.deepEqual(kinds('She diverts rivers'), ['turn:diverts']);
  assert.deepEqual(kinds('Crews dredge canals'), ['turn:dredge']);
  assert.deepEqual(kinds('She renovates schools'), ['turn:renovates']);
  assert.deepEqual(kinds('She began to drain the pond'), ['sink:drain']);
  assert.deepEqual(kinds('She kept dredging the canal'), ['turn:dredging']);
  assert.deepEqual(kinds('The pond was drained'), ['sink:drained']);
  assert.deepEqual(kinds('The stream was dammed'), ['turn:dammed']);
  assert.deepEqual(kinds('The river was diverted'), ['turn:diverted']);
  assert.deepEqual(kinds('The canal was dredged'), ['turn:dredged']);
  assert.deepEqual(kinds('The school was renovated'), ['turn:renovated']);
  assert.deepEqual(kinds('The pond drained beside the jetty'), ['sink:drained']);
  assert.deepEqual(kinds('The river diverted beside the village'), ['turn:diverted']);
  // Controls: noun spellings, figurative
  // objects and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The drain filled'), ['grow:filled']);
  assert.deepEqual(kinds('The dam held'), []);
  assert.deepEqual(kinds('Draining began'), ['arrive:began']);
  assert.deepEqual(kinds('The drained pond waited'), []);
  assert.deepEqual(kinds('The dammed stream waited'), []);
  assert.deepEqual(kinds('The diverted river waited'), []);
  assert.deepEqual(kinds('The dredged canal waited'), []);
  assert.deepEqual(kinds('The renovated school waited'), []);
  assert.deepEqual(kinds('The drain pipe waited'), []);
  assert.deepEqual(kinds('The dam wall held'), []);
  assert.deepEqual(kinds('Workers constructed a dam across the river'), ['arrive:constructed']);
  assert.deepEqual(kinds('She drained her energy'), []);
  assert.deepEqual(kinds('She dammed her tears'), []);
  assert.deepEqual(kinds('She diverted attention'), []);
  assert.deepEqual(kinds('She dredged up memories'), []);
  assert.deepEqual(kinds('She renovated her image'), []);
  assert.deepEqual(kinds('She wanted to drain the pond'), []);
  assert.deepEqual(kinds('She did not dam the stream'), []);
  assert.deepEqual(kinds('Tomorrow she diverts the river'), []);
  assert.deepEqual(kinds('Workers built sheds to drain the pond'), ['arrive:built']);
  // Ownership: the pond, stream, river, canal
  // or building owns the beat for water/land-
  // works verbs; the actor and the neighbour
  // never do, an intransitive pond keeps it,
  // and a passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers drained the pond beside the lighthouse',
    ['workers', 'pond', 'lighthouse']), [[], ['sink'], []]);
  assert.deepEqual(cast('Workers dammed the stream beside the lighthouse',
    ['workers', 'stream', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers diverted the river beside the lighthouse',
    ['workers', 'river', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers dredged the canal beside the lighthouse',
    ['workers', 'canal', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers renovated the school beside the lighthouse',
    ['workers', 'school', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The pond drained beside the jetty',
    ['pond', 'jetty']), [['sink'], []]);
  assert.deepEqual(cast('The pond was drained beside the lighthouse',
    ['pond', 'lighthouse']), [['sink'], []]);
});

test('owner verdict: monitoring/mapping verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: monitoring/
  // mapping had no beat ("workers mapped the
  // village", "workers charted the river",
  // "workers monitored the water", "workers
  // tracked the ferry", "workers forecast the
  // rain" sat still), while surveying/
  // inspecting/scanning already answered. All
  // five turn the village, river, water, ferry
  // or rain watched.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers mapped the village'), ['turn:mapped']);
  assert.deepEqual(kinds('Workers charted the river'), ['turn:charted']);
  assert.deepEqual(kinds('Workers monitored the water'), ['turn:monitored']);
  assert.deepEqual(kinds('Workers tracked the ferry'), ['turn:tracked']);
  assert.deepEqual(kinds('Workers forecast the rain'), ['turn:forecast']);
  assert.deepEqual(kinds('She maps villages'), ['turn:maps']);
  assert.deepEqual(kinds('Crews chart rivers'), ['turn:chart']);
  assert.deepEqual(kinds('She monitors wells'), ['turn:monitors']);
  assert.deepEqual(kinds('Crews track ferries'), ['turn:track']);
  assert.deepEqual(kinds('She forecasts storms'), ['turn:forecasts']);
  assert.deepEqual(kinds('She forecasted the storm'), ['turn:forecasted']);
  assert.deepEqual(kinds('She began to map the village'), ['turn:map']);
  assert.deepEqual(kinds('She kept tracking the ferry'), ['turn:tracking']);
  assert.deepEqual(kinds('The village was mapped'), ['turn:mapped']);
  assert.deepEqual(kinds('The river was charted'), ['turn:charted']);
  assert.deepEqual(kinds('The water was monitored'), ['turn:monitored']);
  assert.deepEqual(kinds('The ferry was tracked'), ['turn:tracked']);
  assert.deepEqual(kinds('The rain was forecast'), ['turn:forecast']);
  // Controls: noun spellings, figurative
  // objects and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The map waited'), []);
  assert.deepEqual(kinds('The chart waited'), []);
  assert.deepEqual(kinds('The monitor glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('The track waited'), []);
  assert.deepEqual(kinds('The forecast waited'), []);
  assert.deepEqual(kinds('The weather forecast warned the village'), ['turn:warned']);
  assert.deepEqual(kinds('The rain forecast warned the village'), ['turn:warned']);
  assert.deepEqual(kinds('The maps waited'), []);
  assert.deepEqual(kinds('Monitoring began'), ['arrive:began']);
  assert.deepEqual(kinds('The mapped village waited'), []);
  assert.deepEqual(kinds('The charted river waited'), []);
  assert.deepEqual(kinds('The monitored well waited'), []);
  assert.deepEqual(kinds('The tracked ferry waited'), []);
  assert.deepEqual(kinds('The forecasted storm waited'), []);
  assert.deepEqual(kinds('Workers drew a map of the village'), ['turn:drew']);
  assert.deepEqual(kinds('The track record waited'), []);
  assert.deepEqual(kinds('The forecast office waited'), []);
  assert.deepEqual(kinds('She mapped out her future'), []);
  assert.deepEqual(kinds('She charted a course for her life'), []);
  assert.deepEqual(kinds('She monitored her thoughts'), []);
  assert.deepEqual(kinds('She lost track of the ferry'), []);
  assert.deepEqual(kinds('She kept track of the ferry'), []);
  assert.deepEqual(kinds('She wanted to map the village'), []);
  assert.deepEqual(kinds('She did not track the ferry'), []);
  assert.deepEqual(kinds('Tomorrow she monitors the well'), []);
  assert.deepEqual(kinds('Workers built sheds to map the village'), ['arrive:built']);
  // Ownership: the village, river, well, ferry
  // or storm owns the beat for monitoring/
  // mapping verbs; the actor and the neighbour
  // never do, and a passive subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers mapped the village beside the lighthouse',
    ['workers', 'village', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers charted the river beside the lighthouse',
    ['workers', 'river', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers monitored the well beside the lighthouse',
    ['workers', 'well', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers tracked the ferry beside the lighthouse',
    ['workers', 'ferry', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers forecast the storm beside the lighthouse',
    ['workers', 'storm', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The village was mapped beside the lighthouse',
    ['village', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: guidance verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: guidance had
  // no beat ("workers hosted the visitors",
  // "she accompanied the children", "guards
  // escorted the visitors", "teachers mentored
  // the students", "she guided the visitors",
  // "she led the children" sat still), while
  // helping/teaching/coaching already answered.
  // All six turn the visitor, child or student
  // guided.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers hosted the visitors'), ['turn:hosted']);
  assert.deepEqual(kinds('She accompanied the children'), ['turn:accompanied']);
  assert.deepEqual(kinds('Guards escorted the visitors'), ['turn:escorted']);
  assert.deepEqual(kinds('Teachers mentored the students'), ['turn:mentored']);
  assert.deepEqual(kinds('She guided the visitors'), ['turn:guided']);
  assert.deepEqual(kinds('She led the children'), ['turn:led']);
  assert.deepEqual(kinds('She hosts visitors'), ['turn:hosts']);
  assert.deepEqual(kinds('Crews accompany children'), ['turn:accompany']);
  assert.deepEqual(kinds('Guards escort visitors'), ['turn:escort']);
  assert.deepEqual(kinds('Teachers mentor students'), ['turn:mentor']);
  assert.deepEqual(kinds('She guides visitors'), ['turn:guides']);
  assert.deepEqual(kinds('She leads children'), ['turn:leads']);
  assert.deepEqual(kinds('She began to guide the visitors'), ['turn:guide']);
  assert.deepEqual(kinds('She kept mentoring the students'), ['turn:mentoring']);
  assert.deepEqual(kinds('The visitors were hosted'), ['turn:hosted']);
  assert.deepEqual(kinds('The children were accompanied'), ['turn:accompanied']);
  assert.deepEqual(kinds('The visitors were escorted'), ['turn:escorted']);
  assert.deepEqual(kinds('The students were mentored'), ['turn:mentored']);
  assert.deepEqual(kinds('The visitors were guided'), ['turn:guided']);
  assert.deepEqual(kinds('The children were led'), ['turn:led']);
  // Controls: noun spellings, figurative
  // objects, geography/causal leading and
  // unasserted acts enact nothing beyond the
  // line's real verb.
  assert.deepEqual(kinds('The host waited'), []);
  assert.deepEqual(kinds('The guide waited'), []);
  assert.deepEqual(kinds('The escort waited'), []);
  assert.deepEqual(kinds('The mentor waited'), []);
  assert.deepEqual(kinds('The lead waited'), []);
  assert.deepEqual(kinds('The hosts waited'), []);
  assert.deepEqual(kinds('The guides waited'), []);
  assert.deepEqual(kinds('The mentors waited'), []);
  assert.deepEqual(kinds('Hosting began'), ['arrive:began']);
  assert.deepEqual(kinds('Mentoring began'), ['arrive:began']);
  assert.deepEqual(kinds('The hosted visitors waited'), []);
  assert.deepEqual(kinds('The accompanied children waited'), []);
  assert.deepEqual(kinds('The escorted visitors waited'), []);
  assert.deepEqual(kinds('The mentored students waited'), []);
  assert.deepEqual(kinds('The guided visitors waited'), []);
  assert.deepEqual(kinds('The guiding light shone'), ['turn:shone']);
  assert.deepEqual(kinds('The leading singer opened the show'), ['arrive:opened']);
  assert.deepEqual(kinds('The accompanying music filled the hall'), ['grow:filled']);
  assert.deepEqual(kinds('The guide book waited'), []);
  assert.deepEqual(kinds('The host family welcomed the visitors'), ['turn:welcomed']);
  assert.deepEqual(kinds('The mentor programme waited'), []);
  assert.deepEqual(kinds('The escort vehicle waited'), []);
  assert.deepEqual(kinds('The lead singer opened the show'), ['arrive:opened']);
  assert.deepEqual(kinds('A host of problems waited'), []);
  assert.deepEqual(kinds('She took the lead in the village'), ['turn:took']);
  assert.deepEqual(kinds('He acted as guide'), []);
  assert.deepEqual(kinds('She hosted her fears'), []);
  assert.deepEqual(kinds('She accompanied her thoughts'), []);
  assert.deepEqual(kinds('She escorted her memories'), []);
  assert.deepEqual(kinds('She mentored her hopes'), []);
  assert.deepEqual(kinds('She guided her thoughts'), []);
  assert.deepEqual(kinds('She led a quiet life'), []);
  assert.deepEqual(kinds('The narrow lane led to the river'), []);
  assert.deepEqual(kinds('The steps led to the door'), []);
  assert.deepEqual(kinds('The road led home'), []);
  assert.deepEqual(kinds('It led to trouble'), ['arrive:led']);
  assert.deepEqual(kinds('She led her to believe the story'), []);
  assert.deepEqual(kinds('She was guided by fear'), []);
  assert.deepEqual(kinds('She was accompanied by silence'), []);
  assert.deepEqual(kinds('She wanted to guide the visitors'), []);
  assert.deepEqual(kinds('She did not lead the children'), []);
  assert.deepEqual(kinds('Tomorrow she mentors the students'), []);
  assert.deepEqual(kinds('Workers built sheds to guide the visitors'), ['arrive:built']);
  assert.deepEqual(kinds('She guided the guards'), ['turn:guided']);
  assert.deepEqual(kinds('She led the march'), ['turn:led']);
  assert.deepEqual(kinds('Guides led the visitors'), ['turn:led']);
  assert.deepEqual(kinds('The march was led'), ['turn:led']);
  // Ownership: the visitor, child or student
  // owns the beat for guidance verbs; the actor
  // and the neighbour never do, and a passive
  // subject keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers hosted the visitors beside the lighthouse',
    ['workers', 'visitors', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She accompanied the children beside the lighthouse',
    ['she', 'children', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Guards escorted the visitors beside the lighthouse',
    ['guards', 'visitors', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Teachers mentored the students beside the lighthouse',
    ['teachers', 'students', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She guided the visitors beside the lighthouse',
    ['she', 'visitors', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She led the children beside the lighthouse',
    ['she', 'children', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The visitors were guided beside the lighthouse',
    ['visitors', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: technology verbs answer on their patient, idioms and noun spellings do not', () => {
  // 2026-12-25 word-layer round: technology had
  // no beat ("workers programmed the computer",
  // "she coded the application", "he debugged
  // the software", "they updated the database",
  // "the station broadcast the programme", "she
  // published the report" sat still, and "she
  // publishes reports" turned the noun reports
  // instead), while downloading/uploading/
  // installing already answered. All six turn
  // the computer, application, software,
  // database, programme or report acted on.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers programmed the computer'), ['turn:programmed']);
  assert.deepEqual(kinds('She coded the application'), ['turn:coded']);
  assert.deepEqual(kinds('He debugged the software'), ['turn:debugged']);
  assert.deepEqual(kinds('They updated the database'), ['turn:updated']);
  assert.deepEqual(kinds('The station broadcast the programme'), ['turn:broadcast']);
  assert.deepEqual(kinds('She published the report'), ['turn:published']);
  assert.deepEqual(kinds('She programs computers'), ['turn:programs']);
  assert.deepEqual(kinds('Workers code applications'), ['turn:code']);
  assert.deepEqual(kinds('He debugs software'), ['turn:debugs']);
  assert.deepEqual(kinds('They update databases'), ['turn:update']);
  assert.deepEqual(kinds('Stations broadcast programmes'), ['turn:broadcast']);
  assert.deepEqual(kinds('She publishes reports'), ['turn:publishes']);
  assert.deepEqual(kinds('She began to code the application'), ['turn:code']);
  assert.deepEqual(kinds('She kept updating the database'), ['turn:updating']);
  assert.deepEqual(kinds('The computer was programmed'), ['turn:programmed']);
  assert.deepEqual(kinds('The application was coded'), ['turn:coded']);
  assert.deepEqual(kinds('The software was debugged'), ['turn:debugged']);
  assert.deepEqual(kinds('The database was updated'), ['turn:updated']);
  assert.deepEqual(kinds('The programme was broadcast'), ['turn:broadcast']);
  assert.deepEqual(kinds('The report was published'), ['turn:published']);
  // Controls: noun spellings, figurative
  // objects and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('The programme waited'), []);
  assert.deepEqual(kinds('The code waited'), []);
  assert.deepEqual(kinds('The update waited'), []);
  assert.deepEqual(kinds('The broadcast waited'), []);
  assert.deepEqual(kinds('The programs waited'), []);
  assert.deepEqual(kinds('The codes waited'), []);
  assert.deepEqual(kinds('The updates waited'), []);
  assert.deepEqual(kinds('The broadcasts waited'), []);
  assert.deepEqual(kinds('Programming began'), ['arrive:began']);
  assert.deepEqual(kinds('Coding began'), ['arrive:began']);
  assert.deepEqual(kinds('The programmed computer waited'), []);
  assert.deepEqual(kinds('The coded application waited'), []);
  assert.deepEqual(kinds('The updated database waited'), []);
  assert.deepEqual(kinds('The published report waited'), []);
  assert.deepEqual(kinds('The broadcasting station waited'), []);
  assert.deepEqual(kinds('The publishing house waited'), []);
  assert.deepEqual(kinds('The computer programme waited'), []);
  assert.deepEqual(kinds('The dress code waited'), []);
  assert.deepEqual(kinds('The weather update waited'), []);
  assert.deepEqual(kinds('The radio broadcast waited'), []);
  assert.deepEqual(kinds('The programme schedule waited'), []);
  assert.deepEqual(kinds('The code book waited'), []);
  assert.deepEqual(kinds('She programmed her mind'), []);
  assert.deepEqual(kinds('She coded her thoughts'), []);
  assert.deepEqual(kinds('He debugged her fears'), []);
  assert.deepEqual(kinds('They updated her hopes'), []);
  assert.deepEqual(kinds('The station broadcast her silence'), []);
  assert.deepEqual(kinds('She published her fears'), []);
  assert.deepEqual(kinds('She wanted to publish the report'), []);
  assert.deepEqual(kinds('She did not update the database'), []);
  assert.deepEqual(kinds('Tomorrow she publishes the report'), []);
  assert.deepEqual(kinds('Workers built sheds to publish the report'), ['arrive:built']);
  assert.deepEqual(kinds('She published the reports'), ['turn:published']);
  assert.deepEqual(kinds('Workers update the records'), ['turn:update']);
  assert.deepEqual(kinds('She coded the program'), ['turn:coded']);
  // Ownership: the thing acted on owns the beat
  // for technology verbs; the actor and the
  // neighbour never do, and a passive subject
  // keeps it.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers programmed the computer beside the lighthouse',
    ['workers', 'computer', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She coded the application beside the lighthouse',
    ['she', 'application', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('He debugged the software beside the lighthouse',
    ['he', 'software', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers updated the database beside the lighthouse',
    ['workers', 'database', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The station broadcast the programme beside the lighthouse',
    ['station', 'programme', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She published the report beside the lighthouse',
    ['she', 'report', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The report was published beside the lighthouse',
    ['report', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: noun compounds answer on their real verb, neither half enacts', () => {
  // 2026-12-25 word-layer round: a noun compound
  // enacted one half before the line's real verb
  // ("the download speed rose" turned on speed,
  // "the upload button glowed" buttoned, "the
  // washing/sewing machine hummed" washed/sewed,
  // and "she repaired the washing machine" washed
  // in object place too). The compound names a
  // thing; only the clause's verb answers.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The download speed rose'), ['grow:rose']);
  assert.deepEqual(kinds('The upload button glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('The washing machine hummed'), ['turn:hummed']);
  assert.deepEqual(kinds('The sewing machine hummed'), ['turn:hummed']);
  assert.deepEqual(kinds('The swimming pool shone'), ['turn:shone']);
  assert.deepEqual(kinds('The reading room waited'), []);
  assert.deepEqual(kinds('The writing desk waited'), []);
  assert.deepEqual(kinds('The cooking pot steamed'), ['turn:steamed']);
  assert.deepEqual(kinds('The teaching aids waited'), []);
  assert.deepEqual(kinds('The learning centre opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The painting class began'), ['arrive:began']);
  assert.deepEqual(kinds('The singing bowl rang'), ['turn:rang']);
  assert.deepEqual(kinds('The dancing shoes waited'), []);
  assert.deepEqual(kinds('The drawing board waited'), []);
  assert.deepEqual(kinds('The serving spoon waited'), []);
  assert.deepEqual(kinds('The mixing bowl waited'), []);
  assert.deepEqual(kinds('The frying pan steamed'), ['turn:steamed']);
  assert.deepEqual(kinds('The starting line waited'), []);
  assert.deepEqual(kinds('The breaking news spread'), ['grow:spread']);
  assert.deepEqual(kinds('The growing season began'), ['arrive:began']);
  assert.deepEqual(kinds('The harvest season began'), ['arrive:began']);
  assert.deepEqual(kinds('Download speed rose'), ['grow:rose']);
  assert.deepEqual(kinds('Washing machines hummed'), ['turn:hummed']);
  assert.deepEqual(kinds('Interest rates rose'), ['grow:rose']);
  assert.deepEqual(kinds('The work load grew'), ['grow:grew']);
  assert.deepEqual(kinds('The bus stop waited'), []);
  assert.deepEqual(kinds('The ferry crossing waited'), []);
  assert.deepEqual(kinds('The school run began'), ['arrive:began']);
  assert.deepEqual(kinds('The boat ride began'), ['arrive:began']);
  assert.deepEqual(kinds('The price rise came'), ['arrive:came']);
  assert.deepEqual(kinds('The water flow slowed'), ['sink:slowed']);
  assert.deepEqual(kinds('The door lock clicked'), []);
  assert.deepEqual(kinds('The floor board creaked'), ['turn:creaked']);
  assert.deepEqual(kinds('The water level in the tank rose'), ['grow:rose']);
  assert.deepEqual(kinds('Her washing machine hummed'), ['turn:hummed']);
  assert.deepEqual(kinds('The old washing machine hummed'), ['turn:hummed']);
  assert.deepEqual(kinds('The fast download speed rose'), ['grow:rose']);
  assert.deepEqual(kinds('She checked the download speed'), ['turn:checked']);
  assert.deepEqual(kinds('She repaired the washing machine'), ['turn:repaired']);
  assert.deepEqual(kinds('She raised the water level'), ['grow:raised']);
  assert.deepEqual(kinds('She checked the interest rate'), ['turn:checked']);
  assert.deepEqual(kinds('She cleaned the swimming pool'), ['turn:cleaned']);
  assert.deepEqual(kinds('She opened the reading room'), ['arrive:opened']);
  assert.deepEqual(kinds('She lifted the cooking pot'), ['grow:lifted']);
  assert.deepEqual(kinds('She joined the painting class'), ['turn:joined']);
  assert.deepEqual(kinds('She wore the dancing shoes'), ['turn:wore']);
  assert.deepEqual(kinds('She crossed the drawing board'), ['turn:crossed']);
  // Controls: a participle describing its noun, the
  // real verb forms and a verb after its subject all
  // keep their beat.
  assert.deepEqual(kinds('The rising sun shone'), ['grow:rising', 'turn:shone']);
  assert.deepEqual(kinds('The flowing river sparkled'), ['turn:flowing', 'turn:sparkled']);
  assert.deepEqual(kinds('The singing children laughed'), ['turn:singing', 'turn:laughed']);
  assert.deepEqual(kinds('The cooking women laughed'), ['turn:cooking', 'turn:laughed']);
  assert.deepEqual(kinds('The washing women laughed'), ['turn:washing', 'turn:laughed']);
  assert.deepEqual(kinds('She downloaded the file'), ['turn:downloaded']);
  assert.deepEqual(kinds('She washed the clothes'), ['turn:washed']);
  assert.deepEqual(kinds('She sewed the cloth'), ['turn:sewed']);
  assert.deepEqual(kinds('She swam in the pool'), ['turn:swam']);
  assert.deepEqual(kinds('She buttoned the coat'), ['turn:buttoned']);
  assert.deepEqual(kinds('The machine washed the clothes'), ['turn:washed']);
  assert.deepEqual(kinds('Workers update records'), ['turn:update']);
  assert.deepEqual(kinds('The children run to school'), ['turn:run']);
  assert.deepEqual(kinds('The boat leaves the harbour'), ['turn:leaves']);
  assert.deepEqual(kinds('Prices rise in the market'), ['grow:rise']);
  assert.deepEqual(kinds('The river flows to the sea'), ['turn:flows']);
  assert.deepEqual(kinds('Washing began'), ['turn:washing', 'arrive:began']);
  // Ownership: the compound's thing owns the real
  // verb's beat; the neighbour never does.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The washing machine hummed beside the lighthouse',
    ['machine', 'lighthouse']), [['turn'], []]);
  assert.deepEqual(cast('The download speed rose beside the lighthouse',
    ['speed', 'lighthouse']), [['grow'], []]);
  assert.deepEqual(cast('She cleaned the swimming pool beside the lighthouse',
    ['she', 'pool', 'lighthouse']), [[], ['turn'], []]);
});

test('owner verdict: plain noun compounds answer on their real verb, neither half enacts', () => {
  // 2026-12-25 word-layer round: the compound leak
  // ran on in plain noun compounds ("the street
  // light glowed" lit first, "the school play / bus
  // strike began" played/struck, "the price check /
  // climate change / power cut / day break" enacted
  // their head, "the fire station / change room /
  // drop zone / turn over" their modifier, in object
  // place too). The compound names a thing; only
  // the clause's verb answers.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The street light glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('The traffic light changed'), ['turn:changed']);
  assert.deepEqual(kinds('The night light glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('The harbour light faded'), ['sink:faded']);
  assert.deepEqual(kinds('The signal light changed'), ['turn:changed']);
  assert.deepEqual(kinds('The school play began'), ['arrive:began']);
  assert.deepEqual(kinds('The stage play began'), ['arrive:began']);
  assert.deepEqual(kinds('The bus strike began'), ['arrive:began']);
  assert.deepEqual(kinds('The railway strike began'), ['arrive:began']);
  assert.deepEqual(kinds('The price check began'), ['arrive:began']);
  assert.deepEqual(kinds('The health check began'), ['arrive:began']);
  assert.deepEqual(kinds('The climate change spread'), ['grow:spread']);
  assert.deepEqual(kinds('The name change began'), ['arrive:began']);
  assert.deepEqual(kinds('The hairpin turn waited'), []);
  assert.deepEqual(kinds('The price drop came'), ['arrive:came']);
  assert.deepEqual(kinds('The water drop fell'), ['sink:fell']);
  assert.deepEqual(kinds('The power cut began'), ['arrive:began']);
  assert.deepEqual(kinds('The hair cut began'), ['arrive:began']);
  assert.deepEqual(kinds('The day break came'), ['arrive:came']);
  assert.deepEqual(kinds('The lunch break began'), ['arrive:began']);
  assert.deepEqual(kinds('The fire station opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The fire engine arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The fire alarm rang'), ['turn:rang']);
  assert.deepEqual(kinds('The fire bell rang'), ['turn:rang']);
  assert.deepEqual(kinds('The fire brigade arrived'), ['arrive:arrived']);
  assert.deepEqual(kinds('The fire department opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The fire escape waited'), []);
  assert.deepEqual(kinds('The fire exit opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The change room opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The drop zone waited'), []);
  assert.deepEqual(kinds('The turn over came'), ['arrive:came']);
  assert.deepEqual(kinds('The old street light glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('Her street light glowed'), ['turn:glowed']);
  assert.deepEqual(kinds('Climate change spread'), ['grow:spread']);
  assert.deepEqual(kinds('School plays began'), ['arrive:began']);
  assert.deepEqual(kinds('Bus strikes began'), ['arrive:began']);
  assert.deepEqual(kinds('Fire stations opened'), ['arrive:opened']);
  assert.deepEqual(kinds('She repaired the street light'), ['turn:repaired']);
  assert.deepEqual(kinds('She repaired the street lights'), ['turn:repaired']);
  assert.deepEqual(kinds('She checked the traffic light'), ['turn:checked']);
  assert.deepEqual(kinds('Workers joined the bus strike'), ['turn:joined']);
  assert.deepEqual(kinds('Workers joined the bus strikes'), ['turn:joined']);
  assert.deepEqual(kinds('She watched the school play'), []);
  assert.deepEqual(kinds('She visited the fire station'), ['turn:visited']);
  // Controls: a real verb after its subject, and a
  // verb with its object after it, keep their beat.
  assert.deepEqual(kinds('Children play in the yard'), ['turn:play']);
  assert.deepEqual(kinds('Workers strike for wages'), ['turn:strike']);
  assert.deepEqual(kinds('Workers check the price'), ['turn:check']);
  assert.deepEqual(kinds('Prices change in the market'), ['turn:change']);
  assert.deepEqual(kinds('The climate changes slowly'), ['turn:changes']);
  assert.deepEqual(kinds('She cut the hair'), ['turn:cut']);
  assert.deepEqual(kinds('The road turns at the river'), ['turn:turns']);
  assert.deepEqual(kinds('She turned the page'), ['turn:turned']);
  assert.deepEqual(kinds('The light faded'), ['sink:faded']);
  assert.deepEqual(kinds('Workers fire the kiln'), ['turn:fire']);
  assert.deepEqual(kinds('She checked the price'), ['turn:checked']);
  assert.deepEqual(kinds('The school plays football'), ['turn:plays']);
  assert.deepEqual(kinds('The bus strikes the gate'), ['turn:strikes']);
  // Ownership: the compound's thing owns the real
  // verb's beat; the neighbour never does.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The street light glowed beside the jetty',
    ['light', 'jetty']), [['turn'], []]);
  assert.deepEqual(cast('The fire station opened beside the jetty',
    ['station', 'jetty']), [['arrive'], []]);
  assert.deepEqual(cast('She repaired the street light beside the jetty',
    ['she', 'light', 'jetty']), [[], ['turn'], []]);
});

test('owner verdict: comparison verbs grow the thing that passes the mark, figurative and label forms do not', () => {
  // 2026-12-25 word-layer round: comparison/
  // magnitude verbs had no beat ("prices
  // exceeded the limit", "demand surpassed
  // supply", "the ferry overtook the boat",
  // "women outnumbered men", "exports
  // outpaced imports" sat still), while
  // doubling/topping already grew. The thing
  // that passes the mark grows; the limit,
  // boat, men or imports it passes do not.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Prices exceeded the limit'), ['grow:exceeded']);
  assert.deepEqual(kinds('Demand surpassed supply'), ['grow:surpassed']);
  assert.deepEqual(kinds('The ferry overtook the boat'), ['grow:overtook']);
  assert.deepEqual(kinds('Children outgrew their clothes'), ['grow:outgrew']);
  assert.deepEqual(kinds('The boat outran the storm'), ['grow:outran']);
  assert.deepEqual(kinds('The bridge outlasted the flood'), ['grow:outlasted']);
  assert.deepEqual(kinds('Women outnumbered men'), ['grow:outnumbered']);
  assert.deepEqual(kinds('The sack outweighed the basket'), ['grow:outweighed']);
  assert.deepEqual(kinds('Exports outpaced imports'), ['grow:outpaced']);
  assert.deepEqual(kinds('Prices exceed the limit'), ['grow:exceed']);
  assert.deepEqual(kinds('Demand surpasses supply'), ['grow:surpasses']);
  assert.deepEqual(kinds('Ferries overtake boats'), ['grow:overtake']);
  assert.deepEqual(kinds('Children outgrow clothes'), ['grow:outgrow']);
  assert.deepEqual(kinds('Boats outrun storms'), ['grow:outrun']);
  assert.deepEqual(kinds('Bridges outlast floods'), ['grow:outlast']);
  assert.deepEqual(kinds('Women outnumber men'), ['grow:outnumber']);
  assert.deepEqual(kinds('Sacks outweigh baskets'), ['grow:outweigh']);
  assert.deepEqual(kinds('Exports outpace imports'), ['grow:outpace']);
  assert.deepEqual(kinds('Prices exceeded expectations'), ['grow:exceeded']);
  assert.deepEqual(kinds('She began to exceed the limit'), ['grow:exceed']);
  assert.deepEqual(kinds('Prices kept exceeding the limit'), ['grow:exceeding']);
  assert.deepEqual(kinds('The limit was exceeded by prices'), ['grow:exceeded']);
  assert.deepEqual(kinds('Supply was surpassed by demand'), ['grow:surpassed']);
  assert.deepEqual(kinds('The boat was overtaken by the ferry'), ['grow:overtaken']);
  assert.deepEqual(kinds('Men were outnumbered by women'), ['grow:outnumbered']);
  // Controls: figurative references, label
  // forms and unasserted acts enact nothing
  // beyond the line's real verb.
  assert.deepEqual(kinds('She exceeded her hopes'), []);
  assert.deepEqual(kinds('She outran her fears'), []);
  assert.deepEqual(kinds('She outgrew her childhood'), []);
  assert.deepEqual(kinds('She surpassed her dreams'), []);
  assert.deepEqual(kinds('The exceeded limit waited'), []);
  assert.deepEqual(kinds('The outnumbered men waited'), []);
  assert.deepEqual(kinds('The overtaken boat waited'), []);
  assert.deepEqual(kinds('She wanted to exceed the limit'), []);
  assert.deepEqual(kinds('Prices did not exceed the limit'), []);
  assert.deepEqual(kinds('Tomorrow prices exceed the limit'), []);
  assert.deepEqual(kinds('Prices exceed the limit tomorrow'), []);
  assert.deepEqual(kinds('Workers built sheds to exceed the limit'), ['arrive:built']);
  assert.deepEqual(kinds('Prices exceeded the limits'), ['grow:exceeded']);
  assert.deepEqual(kinds('Women outnumbered the men'), ['grow:outnumbered']);
  // Ownership: the subject that passes the
  // mark owns the beat; the reference and
  // the neighbour never do, and a passive
  // by-agent owns it instead of the limit.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Prices exceeded the limit beside the lighthouse',
    ['prices', 'limit', 'lighthouse']), [['grow'], [], []]);
  assert.deepEqual(cast('Women outnumbered men beside the lighthouse',
    ['women', 'men', 'lighthouse']), [['grow'], [], []]);
  assert.deepEqual(cast('The ferry overtook the boat beside the lighthouse',
    ['ferry', 'boat', 'lighthouse']), [['grow'], [], []]);
  assert.deepEqual(cast('Exports outpaced imports beside the lighthouse',
    ['exports', 'imports', 'lighthouse']), [['grow'], [], []]);
  assert.deepEqual(cast('The limit was exceeded by prices beside the lighthouse',
    ['limit', 'prices', 'lighthouse']), [[], ['grow'], []]);
});

test('owner verdict: decision verbs answer on their patient, intention and noun spellings do not', () => {
  // 2026-12-25 word-layer round: decision/
  // agreement verbs had no beat ("workers
  // decided the route", "she planned the
  // journey", "villagers agreed the price",
  // "children preferred the boat" sat
  // still), while choosing the same thing
  // already answered. The thing decided,
  // planned, agreed, disagreed or preferred
  // owns the beat; deciding/agreeing/
  // planning/preferring TO do a thing is
  // intention and stays silent, established.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Workers decided the route'), ['turn:decided']);
  assert.deepEqual(kinds('She planned the journey'), ['turn:planned']);
  assert.deepEqual(kinds('Villagers agreed the price'), ['turn:agreed']);
  assert.deepEqual(kinds('Farmers disagreed the price'), ['turn:disagreed']);
  assert.deepEqual(kinds('Children preferred the boat'), ['turn:preferred']);
  assert.deepEqual(kinds('Workers decide the route'), ['turn:decide']);
  assert.deepEqual(kinds('She plans the journey'), ['turn:plans']);
  assert.deepEqual(kinds('Villagers agree the price'), ['turn:agree']);
  assert.deepEqual(kinds('Farmers disagree the price'), ['turn:disagree']);
  assert.deepEqual(kinds('Children prefer the boat'), ['turn:prefer']);
  assert.deepEqual(kinds('Workers plan journeys'), ['turn:plan']);
  assert.deepEqual(kinds('She decided on the route'), ['turn:decided']);
  assert.deepEqual(kinds('Workers agreed with the farmers'), ['turn:agreed']);
  assert.deepEqual(kinds('Farmers disagreed with the traders'), ['turn:disagreed']);
  assert.deepEqual(kinds('She planned for the journey'), ['turn:planned']);
  assert.deepEqual(kinds('Children preferred boats to ferries'), ['turn:preferred']);
  assert.deepEqual(kinds('Workers agreed'), ['turn:agreed']);
  assert.deepEqual(kinds('She began to decide the route'), ['turn:decide']);
  assert.deepEqual(kinds('Villagers kept agreeing the price'), ['turn:agreeing']);
  assert.deepEqual(kinds('The route was decided by workers'), ['turn:decided']);
  assert.deepEqual(kinds('The journey was planned by workers'), ['turn:planned']);
  assert.deepEqual(kinds('The price was agreed by villagers'), ['turn:agreed']);
  assert.deepEqual(kinds('The boat was preferred by children'), ['turn:preferred']);
  // Controls: intention infinitives, noun and
  // label spellings, figurative objects and
  // unasserted acts enact nothing beyond the
  // line's real verb.
  assert.deepEqual(kinds('The boat decided to leave at dawn'), []);
  assert.deepEqual(kinds('They agreed to meet'), []);
  assert.deepEqual(kinds('She planned to travel'), []);
  assert.deepEqual(kinds('She preferred to leave'), []);
  assert.deepEqual(kinds('The plan waited'), []);
  assert.deepEqual(kinds('Plans waited'), []);
  assert.deepEqual(kinds('The floor plan waited'), []);
  assert.deepEqual(kinds('The plan for the journey waited'), []);
  assert.deepEqual(kinds('Plans for the village grew'), ['grow:grew']);
  assert.deepEqual(kinds('She read the plan in the book'), ['turn:read']);
  assert.deepEqual(kinds('The agreed price waited'), []);
  assert.deepEqual(kinds('The planned journey waited'), []);
  assert.deepEqual(kinds('The preferred boat waited'), []);
  assert.deepEqual(kinds('The deciding vote waited'), []);
  assert.deepEqual(kinds('She decided her fate'), []);
  assert.deepEqual(kinds('They agreed with her hopes'), []);
  assert.deepEqual(kinds('Farmers disagreed with her fears'), []);
  assert.deepEqual(kinds('Children preferred silence'), []);
  assert.deepEqual(kinds('Workers did not decide the route'), []);
  assert.deepEqual(kinds('Tomorrow workers decide the route'), []);
  assert.deepEqual(kinds('Workers wanted to decide the route'), []);
  assert.deepEqual(kinds('Workers built sheds to decide the route'), ['arrive:built']);
  assert.deepEqual(kinds('Workers built sheds to plan the journey'), ['arrive:built']);
  // Ownership: the patient owns the beat,
  // including through on/with/for; the actor
  // and the neighbour never do, and a passive
  // subject keeps its own beat.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Workers decided the route beside the lighthouse',
    ['workers', 'route', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Villagers agreed the price beside the lighthouse',
    ['villagers', 'price', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers agreed with the farmers beside the lighthouse',
    ['workers', 'farmers', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She decided on the route beside the lighthouse',
    ['she', 'route', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She planned for the journey beside the lighthouse',
    ['she', 'journey', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Children preferred the boat beside the lighthouse',
    ['children', 'boat', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The route was decided by workers beside the lighthouse',
    ['route', 'workers', 'lighthouse']), [['turn'], [], []]);
});

test('owner verdict: causal verbs arrive their effect, figurative and noun spellings do not', () => {
  // 2026-12-25 word-layer round: causal
  // verbs had no beat ("the storm caused
  // the flood", "workers caused the delay",
  // "the rain triggered floods", "the news
  // sparked protests" sat still), or
  // answered on the wrong noun ("floods
  // caused damage" grew the floods, "the
  // news sparked protests" turned the
  // protests). The effect owns the beat,
  // never the cause.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The storm caused the flood'), ['arrive:caused']);
  assert.deepEqual(kinds('Floods caused damage'), ['arrive:caused']);
  assert.deepEqual(kinds('Workers caused the delay'), ['arrive:caused']);
  assert.deepEqual(kinds('The rain triggered floods'), ['arrive:triggered']);
  assert.deepEqual(kinds('The news sparked protests'), ['arrive:sparked']);
  assert.deepEqual(kinds('The price rise provoked anger'), ['arrive:provoked']);
  assert.deepEqual(kinds('Smoking causes disease'), ['arrive:causes']);
  assert.deepEqual(kinds('Workers cause delays'), ['arrive:cause']);
  assert.deepEqual(kinds('She triggers alarms'), ['arrive:triggers']);
  assert.deepEqual(kinds('Workers spark protests'), ['arrive:spark']);
  assert.deepEqual(kinds('The price rise provokes anger'), ['arrive:provokes']);
  assert.deepEqual(kinds('She sparked a fire'), ['arrive:sparked']);
  assert.deepEqual(kinds('Workers began to cause the delay'), ['arrive:cause']);
  assert.deepEqual(kinds('The storm kept causing floods'), ['arrive:causing']);
  assert.deepEqual(kinds('The flood was caused by the storm'), ['arrive:caused']);
  assert.deepEqual(kinds('The alarm was triggered by workers'), ['arrive:triggered']);
  // Controls: figurative objects, noun and
  // label spellings, a reduced relative
  // behind the main verb, a prevented
  // effect and unasserted acts enact
  // nothing beyond the line's real verb.
  assert.deepEqual(kinds('The storm caused her fears'), []);
  assert.deepEqual(kinds('The storm sparked her hopes'), []);
  assert.deepEqual(kinds('The news triggered her fears'), []);
  assert.deepEqual(kinds('The cause waited'), []);
  assert.deepEqual(kinds('Causes waited'), []);
  assert.deepEqual(kinds('The trigger waited'), []);
  assert.deepEqual(kinds('She pulled the trigger'), ['turn:pulled']);
  assert.deepEqual(kinds('The spark faded'), ['sink:faded']);
  assert.deepEqual(kinds('The caused damage waited'), []);
  assert.deepEqual(kinds('Damage caused by floods spread'), ['grow:spread']);
  assert.deepEqual(kinds('Protests sparked by the news spread'), ['grow:spread']);
  assert.deepEqual(kinds('The dam prevented floods'), []);
  assert.deepEqual(kinds('The dam prevented flooding'), []);
  assert.deepEqual(kinds('Workers did not cause the delay'), []);
  assert.deepEqual(kinds('Tomorrow the storm causes floods'), []);
  assert.deepEqual(kinds('Workers wanted to cause the delay'), []);
  assert.deepEqual(kinds('Workers built sheds to cause the delay'), ['arrive:built']);
  // Ownership: the effect owns the beat;
  // the cause and the neighbour never do,
  // and a passive subject keeps its own.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The storm caused the flood beside the lighthouse',
    ['storm', 'flood', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('Workers caused the delay beside the lighthouse',
    ['workers', 'delay', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The rain triggered floods beside the lighthouse',
    ['rain', 'floods', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The news sparked protests beside the lighthouse',
    ['news', 'protests', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('Floods caused damage beside the lighthouse',
    ['floods', 'damage', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The flood was caused by the storm beside the lighthouse',
    ['flood', 'storm', 'lighthouse']), [['arrive'], [], []]);
});

test('owner verdict: tenure transactions answer on their patient, owning and owing stay silent', () => {
  // 2026-12-25 word-layer round: tenure
  // transactions had no beat ("farmers
  // leased the field", "workers chartered
  // the ferry", "she sublet the room",
  // "farmers mortgaged the house", "she
  // pawned the necklace" sat still) while
  // renting, hiring, borrowing, lending,
  // buying and selling the same things
  // already answered. Owning and owing
  // are states and stay silent, but their
  // patient noun answered instead
  // ("workers owe rent" turned the rent,
  // "farmers own land" arrived the land).
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('Farmers leased the field'), ['turn:leased']);
  assert.deepEqual(kinds('Farmers leased the land'), ['turn:leased']);
  assert.deepEqual(kinds('Workers chartered the ferry'), ['turn:chartered']);
  assert.deepEqual(kinds('She sublet the room'), ['turn:sublet']);
  assert.deepEqual(kinds('Farmers mortgaged the house'), ['turn:mortgaged']);
  assert.deepEqual(kinds('She pawned the necklace'), ['turn:pawned']);
  assert.deepEqual(kinds('She pawned the watch'), ['turn:pawned']);
  assert.deepEqual(kinds('Workers lease fields'), ['turn:lease']);
  assert.deepEqual(kinds('She leases a shop'), ['turn:leases']);
  assert.deepEqual(kinds('Workers charter ferries'), ['turn:charter']);
  assert.deepEqual(kinds('She sublets rooms'), ['turn:sublets']);
  assert.deepEqual(kinds('She mortgages houses'), ['turn:mortgages']);
  assert.deepEqual(kinds('He pawns watches'), ['turn:pawns']);
  assert.deepEqual(kinds('Workers began to lease the field'), ['turn:lease']);
  assert.deepEqual(kinds('She kept chartering ferries'), ['turn:chartering']);
  assert.deepEqual(kinds('The field was leased'), ['turn:leased']);
  assert.deepEqual(kinds('The ferry was chartered'), ['turn:chartered']);
  assert.deepEqual(kinds('The room was sublet'), ['turn:sublet']);
  assert.deepEqual(kinds('The house was mortgaged'), ['turn:mortgaged']);
  assert.deepEqual(kinds('The necklace was pawned'), ['turn:pawned']);
  // Controls: owning/owing states,
  // figurative objects, noun and label
  // spellings, a reduced relative behind
  // the main verb and unasserted acts
  // enact nothing beyond the real verb.
  assert.deepEqual(kinds('Workers owe rent'), []);
  assert.deepEqual(kinds('Workers owed rent'), []);
  assert.deepEqual(kinds('Farmers own land'), []);
  assert.deepEqual(kinds('Farmers owned land'), []);
  assert.deepEqual(kinds('She owns land'), []);
  assert.deepEqual(kinds('She leased her hopes'), []);
  assert.deepEqual(kinds('He chartered her fears'), []);
  assert.deepEqual(kinds('She mortgaged her dreams'), []);
  assert.deepEqual(kinds('The lease waited'), []);
  assert.deepEqual(kinds('Leases waited'), []);
  assert.deepEqual(kinds('The charter waited'), []);
  assert.deepEqual(kinds('Mortgages waited'), []);
  assert.deepEqual(kinds('She read the lease'), ['turn:read']);
  assert.deepEqual(kinds('She signed the mortgage'), ['turn:signed']);
  assert.deepEqual(kinds('The lease agreement waited'), []);
  assert.deepEqual(kinds('The charter school opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The pawn shop opened'), ['arrive:opened']);
  assert.deepEqual(kinds('The leased field waited'), []);
  assert.deepEqual(kinds('The chartered ferry waited'), []);
  assert.deepEqual(kinds('The sublet room waited'), []);
  assert.deepEqual(kinds('The field leased by farmers spread'), ['grow:spread']);
  assert.deepEqual(kinds('Workers did not lease the field'), []);
  assert.deepEqual(kinds('Tomorrow farmers lease the field'), []);
  assert.deepEqual(kinds('Workers wanted to lease the field'), []);
  assert.deepEqual(kinds('Workers built sheds to charter the ferry'), ['arrive:built']);
  // Ownership: the thing leased,
  // chartered, sublet, mortgaged or
  // pawned owns the beat; the actor and
  // the neighbour never do, and a
  // passive subject keeps its own.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('Farmers leased the field beside the lighthouse',
    ['farmers', 'field', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Workers chartered the ferry beside the lighthouse',
    ['workers', 'ferry', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She sublet the room beside the lighthouse',
    ['she', 'room', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('Farmers mortgaged the house beside the lighthouse',
    ['farmers', 'house', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('She pawned the necklace beside the lighthouse',
    ['she', 'necklace', 'lighthouse']), [[], ['turn'], []]);
  assert.deepEqual(cast('The field was leased beside the lighthouse',
    ['field', 'lighthouse']), [['turn'], []]);
});

test('owner verdict: result phrases arrive their effect, geography and figurative forms do not', () => {
  // 2026-12-25 word-layer round: result
  // phrases had no beat ("the drought
  // resulted in hunger", "the campaign
  // culminated in victory" sat still),
  // answered on every noun ("the talks led
  // to hunger" turned talks and led, "the
  // storm gave rise to floods" answered on
  // gave, rise and floods) or vanished the
  // subject ("the dispute ended in
  // violence"), while causing the same
  // effect already arrived it. The effect
  // owns the beat, never the cause; in
  // "hunger resulted from the drought" the
  // subject is the effect and keeps it.
  const kinds = (line: string) => captionBeats(line, 6).map(b => `${b.kind}:${b.word}`);
  assert.deepEqual(kinds('The drought resulted in hunger'), ['arrive:resulted']);
  assert.deepEqual(kinds('The rain resulted in floods'), ['arrive:resulted']);
  assert.deepEqual(kinds('The drought resulted in severe hunger'), ['arrive:resulted']);
  assert.deepEqual(kinds('Hunger resulted from the drought'), ['arrive:resulted']);
  assert.deepEqual(kinds('Floods resulted from the rain'), ['arrive:resulted']);
  assert.deepEqual(kinds('Drought results in hunger'), ['arrive:results']);
  assert.deepEqual(kinds('The talks led to hunger'), ['arrive:led']);
  assert.deepEqual(kinds('Drought leads to hunger'), ['arrive:leads']);
  assert.deepEqual(kinds('It led to trouble'), ['arrive:led']);
  assert.deepEqual(kinds('Prices led to protests'), ['arrive:led']);
  assert.deepEqual(kinds('The storm gave rise to floods'), ['arrive:gave']);
  assert.deepEqual(kinds('The storm gives rise to floods'), ['arrive:gives']);
  assert.deepEqual(kinds('The news gave rise to protests'), ['arrive:gave']);
  assert.deepEqual(kinds('Workers brought about change'), ['arrive:brought']);
  assert.deepEqual(kinds('Workers bring about change'), ['arrive:bring']);
  assert.deepEqual(kinds('Workers brought about reform'), ['arrive:brought']);
  assert.deepEqual(kinds('The dispute ended in violence'), ['arrive:ended']);
  assert.deepEqual(kinds('The dispute ends in violence'), ['arrive:ends']);
  assert.deepEqual(kinds('The dispute ended in tears'), ['arrive:ended']);
  assert.deepEqual(kinds('The meeting ended in agreement'), ['arrive:ended']);
  assert.deepEqual(kinds('The campaign culminated in victory'), ['arrive:culminated']);
  assert.deepEqual(kinds('The campaign culminated in defeat'), ['arrive:culminated']);
  assert.deepEqual(kinds('Workers began to result in hunger'), ['arrive:result']);
  assert.deepEqual(kinds('The drought kept resulting in hunger'), ['arrive:resulting']);
  assert.deepEqual(kinds('The talks kept leading to hunger'), ['arrive:leading']);
  // Controls: geography, guidance, mental
  // leading, a plain thing brought, an
  // ending with no outcome, figurative
  // effects, noun/label spellings and
  // unasserted acts enact nothing beyond
  // the line's real verb.
  assert.deepEqual(kinds('The path led to the river'), []);
  assert.deepEqual(kinds('The road leads to the village'), []);
  assert.deepEqual(kinds('The narrow lane led to the river'), []);
  assert.deepEqual(kinds('She led the children home'), ['turn:led']);
  assert.deepEqual(kinds('She led her to believe the story'), []);
  assert.deepEqual(kinds('She gave rise to the children'), []);
  assert.deepEqual(kinds('She gave the letter to the postman'), ['turn:gave']);
  assert.deepEqual(kinds('She brought the basket'), ['turn:brought']);
  assert.deepEqual(kinds('Workers bring baskets'), ['turn:bring']);
  assert.deepEqual(kinds('The dispute ended'), ['vanish:ended']);
  assert.deepEqual(kinds('She ended the meeting'), ['vanish:ended']);
  assert.deepEqual(kinds('The dispute ended in the hall'), ['vanish:ended']);
  assert.deepEqual(kinds('The drought resulted in her fears'), []);
  assert.deepEqual(kinds('The talks led to her hopes'), []);
  assert.deepEqual(kinds('Workers brought about her fears'), []);
  assert.deepEqual(kinds('The result waited'), []);
  assert.deepEqual(kinds('Results waited'), []);
  assert.deepEqual(kinds('She read the result'), ['turn:read']);
  assert.deepEqual(kinds('The resulting flood waited'), []);
  assert.deepEqual(kinds('The talks did not lead to hunger'), []);
  assert.deepEqual(kinds('Tomorrow the talks lead to hunger'), []);
  assert.deepEqual(kinds('Workers wanted to bring about change'), []);
  assert.deepEqual(kinds('Workers built sheds to result in hunger'), ['arrive:built']);
  // Ownership: the effect owns the beat;
  // the cause and the neighbour never do,
  // and a resulted-from subject keeps its
  // own.
  const cast = (line: string, cues: string[]) => {
    const layers = cues.map((cue, i) => ({ key: String(i), cue }));
    return cues.map((cue, i) => beatsForLayer(captionBeats(line, 6), line,
      layers[i], layers, 0, 0.6).map(b => b.kind));
  };
  assert.deepEqual(cast('The drought resulted in hunger beside the lighthouse',
    ['drought', 'hunger', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The talks led to hunger beside the lighthouse',
    ['talks', 'hunger', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The storm gave rise to floods beside the lighthouse',
    ['storm', 'floods', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('Workers brought about change beside the lighthouse',
    ['workers', 'change', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The dispute ended in violence beside the lighthouse',
    ['dispute', 'violence', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('The campaign culminated in victory beside the lighthouse',
    ['campaign', 'victory', 'lighthouse']), [[], ['arrive'], []]);
  assert.deepEqual(cast('Hunger resulted from the drought beside the lighthouse',
    ['hunger', 'drought', 'lighthouse']), [['arrive'], [], []]);
});
