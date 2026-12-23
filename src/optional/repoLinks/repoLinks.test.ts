import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_LINK_CAPABILITIES, combinedProductionPlan, cueTransitionPlan, repoCapabilitySummary } from './index';
import type { Scene } from '../../types/studio';

const scene = (caption: string, duration = 4): Scene => ({
  id: caption.slice(0, 8), caption, duration, backgroundColor: '#123',
  transition: 'fade', elements: [],
} as unknown as Scene);

test('all 16 repos Alisha sent are mapped, all opt-in OFF', () => {
  assert.equal(REPO_LINK_CAPABILITIES.length, 16);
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

test('combined plan gathers only the tools turned ON, in order', () => {
  const plan = combinedProductionPlan([
    { repo: 'a/one', capability: 'camera', plan: 'Scene 1: slow-push' },
    { repo: 'b/two', capability: 'cues', plan: 'Scene 1: enter@f0' },
  ], 3);
  assert.match(plan, /Scenes read: 3/);
  assert.match(plan, /Repo tools included: 2 of 16/);
  assert.ok(plan.indexOf('a/one') < plan.indexOf('b/two'));
  assert.match(plan, /PulseCut scene building was not changed/);
  assert.match(combinedProductionPlan([], 0), /No repo tool is ON yet/);
});

test('wiring: only RepoLinksPanel imports it; PulseCut files never do; no local model', () => {
  const root = join(process.cwd(), 'src');
  const walk = (d: string): string[] => readdirSync(d).flatMap(n => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
  for (const f of walk(root)) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, new RegExp('qw'+'en','i'), f);
    const inModule = f.includes(join('src', 'optional', 'repoLinks'));
    const isPanel = f.endsWith('RepoLinksPanel.tsx');
    if (!inModule && !isPanel)
      assert.doesNotMatch(src, /optional\/repoLinks|repoCapabilities|cuePlan/, f);
    if (/PulseCut|pulse[A-Z]|offlineDirector/.test(f))
      assert.doesNotMatch(src, /repoLinks|RepoLinksPanel/, f);
  }
});
