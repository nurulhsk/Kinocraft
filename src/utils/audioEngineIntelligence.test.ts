import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import {
  decideSegmentMix, planAutonomousAudioMix, effectiveAudioMaster, speechDensityOf,
} from './audioEngineIntelligence';

const planFor = (captions: string[]) => {
  const decisions = directPulseScript(captions);
  const brain = analyzePulseScript(decisions);
  return planAutonomousAudioMix(decisions, brain.segments);
};

test('speech density normalises words per second', () => {
  assert.equal(speechDensityOf('', 4), 0);
  assert.ok(speechDensityOf('one two three four five six seven eight', 3) > 0.9);
  assert.ok(speechDensityOf('one two', 6) < 0.2);
});

test('every segment gets bounded professional mix decisions', () => {
  const plan = planFor([
    'A farmer walks through the green field at dawn.',
    'Then the river rose and danger came to the village!',
    'But hope returned with the morning light.',
  ]);
  assert.equal(plan.segments.length, 3);
  for (const s of plan.segments) {
    // Audible floors: section trim multiplies VoxScore base+duck,
    // so a low trim made royalty BGM/SFX inaudible (owner 2026-12-24).
    assert.ok(s.musicLevel >= 0.45 && s.musicLevel <= 0.95, `musicLevel ${s.musicLevel}`);
    assert.ok(s.foleyLevel >= 0.45 && s.foleyLevel <= 0.85, `foleyLevel ${s.foleyLevel}`);
    assert.ok(s.duckDepthDb >= 5 && s.duckDepthDb <= 15);
    assert.ok(s.duckReleaseMs >= 300 && s.duckReleaseMs <= 900);
    assert.ok(s.duckLookaheadMs >= 50 && s.duckLookaheadMs <= 180);
    assert.ok(s.loudnessTargetLufs <= -15 && s.loudnessTargetLufs >= -17);
    assert.equal(s.truePeakCeilingDbtp, -1);
    assert.ok(s.eqPocket.gainDb <= -2 && s.eqPocket.gainDb >= -9);
    assert.ok(s.voiceChain.compRatio >= 2 && s.voiceChain.compRatio <= 4.5);
    assert.ok(s.ambienceDb <= -20 && s.ambienceDb >= -34);
  }
  assert.equal(plan.master.enabled, true);
  assert.ok(plan.master.musicDuck > 0.2 && plan.master.musicDuck <= 0.8);
});

test('directed silence stands music and foley down', () => {
  const plan = planFor(['A moment of silence for the fallen.']);
  const s = plan.segments[0];
  assert.equal(s.silence, true);
  assert.equal(s.musicLevel, 0);
  assert.equal(s.foleyBudget, 0);
  assert.equal(s.transition, 'none');
});

test('dense narration ducks deeper and pockets EQ more', () => {
  const decisions = directPulseScript(['word '.repeat(30).trim(), 'slow line here']);
  const dense = decideSegmentMix({ ...decisions[0], timing: { ...decisions[0].timing, durationSec: 4 } }, undefined);
  const sparse = decideSegmentMix({ ...decisions[1], timing: { ...decisions[1].timing, durationSec: 8 } }, undefined);
  assert.ok(dense.duckDepthDb > sparse.duckDepthDb);
  assert.ok(dense.eqPocket.gainDb < sparse.eqPocket.gainDb);
  assert.ok(dense.duckAttackMs < sparse.duckAttackMs);
});

test('music level continuity: no abrupt fader jumps', () => {
  const plan = planFor([
    'Calm peaceful morning in the quiet village.',
    'Explosion! Danger! The city burns in urgent chaos now!',
    'Calm peaceful evening returns to the quiet village.',
  ]);
  for (let i = 1; i < plan.segments.length; i++) {
    const a = plan.segments[i - 1], b = plan.segments[i];
    if (!a.silence && !b.silence) assert.ok(Math.abs(b.musicLevel - a.musicLevel) <= 0.23);
  }
});

test('manual AudioMaster override always wins', () => {
  const plan = planFor(['A farmer walks through the field.']);
  const manual = { enabled: true, voice: 0.8, music: 0.3, foley: 0.4, musicDuck: 0.5, foleyDuck: 0.5, headroom: 0.9 };
  const eff = effectiveAudioMaster(manual, plan);
  assert.equal(eff.source, 'manual');
  assert.equal(eff.config.music, 0.3);
  const auto = effectiveAudioMaster(undefined, plan);
  assert.equal(auto.source, 'autonomous');
  assert.equal(auto.config.enabled, true);
  const disabledManual = effectiveAudioMaster({ ...manual, enabled: false }, plan);
  assert.equal(disabledManual.source, 'autonomous');
});
