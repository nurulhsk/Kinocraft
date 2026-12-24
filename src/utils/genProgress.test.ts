import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatElapsed, genProgressClock, genProgressEta, nextGenProgress } from './genProgress';

test('owner verdict: progress bar clock ticks and ETA is honest', () => {
  const t0 = 1_000_000;
  let p = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  // No finished line yet: elapsed only, no invented ETA.
  assert.equal(genProgressEta(p, t0 + 90_000), null);
  assert.equal(genProgressClock(p, t0 + 90_000), 'elapsed 1:30');
  // Planning ticks keep the same build/stage clocks.
  p = nextGenProgress(p, 'Qwen3 4B planning… 3/12 lines done', 3, 12, t0 + 180_000);
  assert.equal(p.startedAt, t0);
  assert.equal(p.stageStartedAt, t0);
  // 3 lines in 3 min -> 9 left -> about 9 min.
  assert.equal(genProgressEta(p, t0 + 180_000), 'about 9 min left at this speed');
  // Stage change resets the ETA clock, not total elapsed:
  // illustrating 0/2 must not inherit planning pace.
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 0/2', 0, 2, t0 + 600_000);
  assert.equal(p.startedAt, t0);
  assert.equal(p.stageStartedAt, t0 + 600_000);
  assert.equal(genProgressEta(p, t0 + 660_000), null);
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 1/2', 1, 2, t0 + 660_000);
  assert.equal(genProgressEta(p, t0 + 660_000), 'about 1 min left at this speed');
  assert.equal(genProgressClock(p, t0 + 660_000), 'elapsed 11:00 · about 1 min left at this speed');
  // Finished stage: no ETA.
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 2/2', 2, 2, t0 + 700_000);
  assert.equal(genProgressEta(p, t0 + 700_000), null);
  assert.equal(formatElapsed(5_000), '0:05');
});

test('resumed/cached units do not make the ETA lie', () => {
  const t0 = 2_000_000;
  // Partial-plan resume: 8/12 seeded lines tick within seconds.
  let p = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  p = nextGenProgress(p, 'Qwen3 4B planning… 8/12 lines done', 8, 12, t0 + 3_000);
  // No unit actually worked yet this stage: no ETA promise.
  assert.equal(genProgressEta(p, t0 + 63_000), null);
  // One real line takes 2 min -> 3 left -> about 6 min, not
  // the seconds the seeded 8 would have implied.
  p = nextGenProgress(p, 'Qwen3 4B planning… 9/12 lines done', 9, 12, t0 + 123_000);
  assert.equal(genProgressEta(p, t0 + 123_000), 'about 6 min left at this speed');
  // Illustrating cache hits behave the same.
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 0/4', 0, 4, t0 + 200_000);
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 3/4', 3, 4, t0 + 201_000);
  assert.equal(genProgressEta(p, t0 + 261_000), null);
});
