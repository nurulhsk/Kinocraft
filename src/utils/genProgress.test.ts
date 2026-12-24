import { test } from 'node:test';
import assert from 'node:assert/strict';
import { busyElapsedLabel, claimGenBuild, createGenBuildToken, formatElapsed, GenBuildCancelled, genProgressClock, genProgressEta, genProgressIsFinal, genProgressOverall, genProgressQuiet, genProgressStage, nextGenProgress, raceGenBuild, releaseGenBuild, yieldToPaint } from './genProgress';

test('owner verdict: progress bar clock ticks and ETA is honest', () => {
  const t0 = 1_000_000;
  let p = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  // No finished line yet: elapsed only, no invented ETA.
  assert.equal(genProgressEta(p, t0 + 90_000), null);
  assert.match(genProgressClock(p, t0 + 90_000), /^elapsed 1:30 · no new line for 1:30/);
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

test('owner verdict: silence between ticks is explained, not dead air', () => {
  const t0 = 3_000_000;
  let p = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  // Short gap: no noise.
  assert.equal(genProgressQuiet(p, t0 + 30_000), null);
  // Five quiet minutes (her exact complaint): explained,
  // with the real gap, never a false "stuck" claim.
  const quiet = genProgressQuiet(p, t0 + 300_000);
  assert.match(quiet ?? '', /no new line for 5:00/);
  assert.doesNotMatch(quiet ?? '', /stuck|failed|error/i);
  // A fresh tick resets the silence clock.
  p = nextGenProgress(p, 'Qwen3 4B planning… 1/12 lines done', 1, 12, t0 + 300_000);
  assert.equal(genProgressQuiet(p, t0 + 330_000), null);
  // Planning at its own total is not a finished build:
  // illustration/composing still follow, so a long silence
  // there is still explained. Only final commit is silent.
  p = nextGenProgress(p, 'Qwen3 4B planning… 12/12 lines done', 12, 12, t0 + 400_000);
  assert.match(genProgressQuiet(p, t0 + 900_000) ?? '', /no new line/);
  p = nextGenProgress(p, 'Scenes composed — directing sound and landing them on the timeline…', 12, 12, t0 + 900_000);
  assert.equal(genProgressQuiet(p, t0 + 1_400_000), null);
  // Long builds read as hours, not 75:00.
  assert.equal(formatElapsed(75 * 60_000), '1:15:00');
});

test('owner verdict: a long CPU build can be stopped, scenes never land', async () => {
  // Stop wins over work still running: rejection is immediate,
  // not after the current CPU line finishes.
  const token = createGenBuildToken();
  let finishWork!: (v: string) => void;
  const work = new Promise<string>((resolve) => { finishWork = resolve; });
  const raced = raceGenBuild(work, token);
  assert.equal(token.signal.aborted, false);
  token.cancel();
  assert.equal(token.cancelled, true);
  // Stop is a real abort signal for the Ollama call, not
  // only a UI race: her CPU is freed, not left finishing
  // the current line behind the next build.
  assert.equal(token.signal.aborted, true);
  await assert.rejects(raced, GenBuildCancelled);
  // The stopped build settling later changes nothing.
  finishWork('late scenes');
  await new Promise((r) => setTimeout(r, 10));
  // A stopped build failing later is swallowed, not unhandled.
  const token2 = createGenBuildToken();
  let failWork!: (e: Error) => void;
  const work2 = new Promise<string>((_resolve, reject) => { failWork = reject; });
  const raced2 = raceGenBuild(work2, token2);
  token2.cancel();
  await assert.rejects(raced2, GenBuildCancelled);
  failWork(new Error('model died after stop'));
  await new Promise((r) => setTimeout(r, 10));
  // Work finishing first wins normally; a late stop is a no-op.
  const token3 = createGenBuildToken();
  assert.equal(await raceGenBuild(Promise.resolve('scenes'), token3), 'scenes');
  token3.cancel();
  // Real work errors still surface when nobody stopped it.
  const token4 = createGenBuildToken();
  await assert.rejects(raceGenBuild(Promise.reject(new Error('boom')), token4), /boom/);
});

test('owner verdict: pressing Build again cannot start a rival build', () => {
  // First press claims the gate.
  const first = claimGenBuild(null);
  assert.equal(first.started, true);
  // Second press while Qwen thinks: refused, same token, so
  // the running bar/scenes are never cleared by a rival.
  const second = claimGenBuild(first.token);
  assert.equal(second.started, false);
  assert.equal(second.token, first.token);
  // After Stop, building again is allowed immediately even
  // though the stopped line may still settle in background.
  first.token.cancel();
  const third = claimGenBuild(first.token);
  assert.equal(third.started, true);
  assert.notEqual(third.token, first.token);
});

test('owner verdict: final stage paints before synchronous commit, quiet note blames the right worker', async () => {
  // Cached message says "no new thinking" — stage is cached,
  // not planning, or the quiet note talks about CPU lines
  // during a rebuild that does no thinking at all.
  assert.equal(genProgressStage('Cached Qwen plan found for this exact script — rebuilding 12 scenes with the same Qwen direction, no new thinking'), 'cached');
  // Brain/building silence is Kinocraft working, not the
  // model: never send her to Ollama for that wait.
  const t0 = 4_000_000;
  const brain = nextGenProgress(null, 'Brain directing — Ollama is not running', undefined, undefined, t0);
  const quiet = genProgressQuiet(brain, t0 + 300_000);
  assert.match(quiet ?? '', /still working/);
  assert.doesNotMatch(quiet ?? '', /model|CPU/);
  // Planning silence still names the model honestly.
  const planning = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  assert.match(genProgressQuiet(planning, t0 + 300_000) ?? '', /model is still on it/);
  // Yield resolves after two painted frames…
  let frames = 0;
  await yieldToPaint({ raf: (fn) => { frames++; setTimeout(fn, 1); }, timeoutMs: 5_000 });
  assert.equal(frames, 2);
  // …and never hangs a build in a background tab, where
  // requestAnimationFrame simply never fires.
  const started = Date.now();
  await yieldToPaint({ raf: () => { /* background tab */ }, timeoutMs: 30 });
  assert.ok(Date.now() - started < 1_000, 'background-tab yield must time out, not hang the build');
});

test('owner verdict: bar never leaps to 100% then falls back between stages', () => {
  const t0 = 5_000_000;
  let p = nextGenProgress(null, 'Building 12 scenes…', undefined, undefined, t0);
  assert.equal(genProgressOverall(p).percent, 2);
  p = nextGenProgress(p, 'Qwen3 4B planning… 12/12 lines done', 12, 12, t0 + 600_000);
  // Planning done is 65% of the build, not finished, and
  // Stop must still be offered (not a final stage).
  assert.equal(genProgressOverall(p).percent, 65);
  assert.equal(genProgressIsFinal(p), false);
  // Illustrating restarting its count at 0/2 must not drag
  // the bar backwards while work advances.
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 0/2', 0, 2, t0 + 610_000);
  assert.equal(genProgressOverall(p).percent, 65);
  assert.equal(genProgressOverall(p).label, 'illustrating subjects');
  p = nextGenProgress(p, 'Qwen3 4B illustrating beyond-library subjects… 2/2', 2, 2, t0 + 700_000);
  assert.equal(genProgressOverall(p).percent, 90);
  assert.equal(genProgressIsFinal(p), false);
  // Composing/landing are final (Stop hides, bar may clear)
  // but still never claim 100% before scenes actually land.
  p = nextGenProgress(p, 'Direction done — composing 12 scenes…', 12, 12, t0 + 710_000);
  assert.equal(genProgressOverall(p).percent, 92);
  assert.equal(genProgressIsFinal(p), true);
  p = nextGenProgress(p, 'Scenes composed — directing sound and landing them on the timeline…', 12, 12, t0 + 720_000);
  assert.equal(genProgressOverall(p).percent, 97);
  // Cached/brain paths join the same scale without a jump back.
  const cached = nextGenProgress(null, 'Cached Qwen plan found — rebuilding 12 scenes, no new thinking', 0, 12, t0);
  assert.equal(genProgressOverall(cached).percent, 65);
});

test('owner verdict: new build does not inherit the last bar, ETA counts down not up', () => {
  const t0 = 6_000_000;
  // Previous build reached landing (97%) and its bar is
  // still lingering when she builds again.
  let p = nextGenProgress(null, 'Building 12 scenes…', undefined, undefined, t0);
  p = nextGenProgress(p, 'Scenes composed — directing sound and landing them on the timeline…', 12, 12, t0 + 600_000);
  assert.equal(genProgressOverall(p).percent, 97);
  p = nextGenProgress(p, 'Building 12 scenes…', undefined, undefined, t0 + 601_000);
  assert.equal(genProgressOverall(p).percent, 2);
  assert.equal(p.startedAt, t0 + 601_000);
  // ETA: 3 lines in 3 min, 9 left. One quiet minute later
  // it must say about 8, not inflate past 9.
  let q = nextGenProgress(null, 'Qwen3 4B thinking… planning 12 scenes', 0, 12, t0);
  q = nextGenProgress(q, 'Qwen3 4B planning… 3/12 lines done', 3, 12, t0 + 180_000);
  assert.equal(genProgressEta(q, t0 + 180_000), 'about 9 min left at this speed');
  assert.equal(genProgressEta(q, t0 + 240_000), 'about 8 min left at this speed');
  // Long overdue: no invented number, quiet note explains.
  assert.equal(genProgressEta(q, t0 + 900_000), null);
  assert.match(genProgressQuiet(q, t0 + 900_000) ?? '', /no new line/);
});

test('owner verdict: build gate stays claimed through composing, releases only by owner', () => {
  // Qwen finished, composing/landing still running: a second
  // Build press is still refused, not a rival mid-compose.
  const first = claimGenBuild(null);
  assert.equal(claimGenBuild(first.token).started, false);
  // A non-owner cannot release someone else's claim.
  const other = createGenBuildToken();
  assert.equal(releaseGenBuild(first.token, other), first.token);
  assert.equal(claimGenBuild(first.token).started, false);
  // Owner releases in finally (success or error): gate frees.
  assert.equal(releaseGenBuild(first.token, first.token), null);
  assert.equal(claimGenBuild(null).started, true);
});

test('owner verdict: Whisper transcription shows a ticking clock, not dead air', () => {
  const t0 = 7_000_000;
  // First seconds: plain ticking elapsed, no alarm text.
  assert.equal(busyElapsedLabel(t0, t0 + 5_000), 'elapsed 0:05');
  assert.equal(busyElapsedLabel(t0, t0 + 30_000), 'elapsed 0:30');
  // Minutes in (model download / CPU recognition): explained,
  // Cancel named, never a false stuck/failed claim.
  const late = busyElapsedLabel(t0, t0 + 300_000);
  assert.match(late, /^elapsed 5:00 — still working/);
  assert.match(late, /Cancel stops it/);
  assert.doesNotMatch(late, /stuck|failed|error/i);
});
