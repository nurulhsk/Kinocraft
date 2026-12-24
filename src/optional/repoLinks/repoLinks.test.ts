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
    'Director subject visual: Animal',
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
    if (!/qwenModel|pulseBridge|App\.tsx|genProgress|vectorForge(Brain)?\.ts|\.test\.tsx?$/.test(f))
      assert.doesNotMatch(src, new RegExp('qw'+'en','i'), f);
    const inModule = f.includes(join('src', 'optional', 'repoLinks'));
    const isPanel = f.endsWith('RepoLinksPanel.tsx');
    const isEditorBridge = f.endsWith(join('src', 'App.tsx'));
    if (!inModule && !isPanel && !isEditorBridge)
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
      assert.ok(head && (head.text ?? '').split(/\s+/).length <= 3, 'hero few words');
      assert.notEqual(head!.text, input[i].caption, 'never full script headline');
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
  for (const control of [lines[4], lines[5]]) {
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
  // Honest typography scene (no object) keeps its headline.
  assert.ok(b[2].elements.some(e => e.label === 'Director headline'),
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

import { captionBeats, beatTracks } from './pulseBridge';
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
