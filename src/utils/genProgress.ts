// Generation progress bar state (owner 2026-12-24): a Qwen CPU
// line can take minutes, so a static bar reads as dead even
// when it is above every panel. The bar therefore carries a
// ticking elapsed clock and, once a stage has finished at
// least one unit, an honest ETA from that stage's own speed.
// Stage changes (planning -> illustrating) reset the ETA
// clock: planning speed must not predict illustration time.
export interface GenProgress {
  msg: string;
  done?: number;
  total?: number;
  startedAt: number;
  stage: string;
  stageStartedAt: number;
  /** Units already done when this stage started (cached /
   * resumed lines). ETA pace counts only units finished
   * DURING the stage, never instant cache hits. */
  stageBaseDone: number;
}

export function genProgressStage(msg: string): string {
  if (/illustrat/i.test(msg)) return 'illustrating';
  if (/planning|thinking/i.test(msg)) return 'planning';
  if (/cached/i.test(msg)) return 'cached';
  if (/brain directing/i.test(msg)) return 'brain';
  return 'building';
}

export function nextGenProgress(
  prev: GenProgress | null,
  msg: string,
  done: number | undefined,
  total: number | undefined,
  now: number,
): GenProgress {
  const stage = genProgressStage(msg);
  // Same build, new stage: keep the total elapsed clock,
  // restart only the stage clock the ETA is measured from.
  // "building"/"cached" are entry stages of the same build,
  // so they also keep the clock; a null prev is a new build.
  const sameStage = !!prev && prev.stage === stage;
  // Instant done-tick at a stage's start = resumed/cached
  // units, not work done at this stage's pace: a partial-plan
  // resume ticks 8/12 within seconds, and counting those 8
  // made the ETA promise seconds for minutes of CPU work.
  // Re-baseline on them; a first tick arriving after real
  // work (>30s) counts from the stage start as before.
  const instantSeed = sameStage && (prev.done ?? 0) === prev.stageBaseDone
    && (done ?? 0) > prev.stageBaseDone && now - prev.stageStartedAt < 30_000;
  return {
    msg, done, total,
    startedAt: prev ? prev.startedAt : now,
    stage,
    stageStartedAt: instantSeed ? now : sameStage ? prev.stageStartedAt : now,
    stageBaseDone: instantSeed ? (done ?? 0)
      : sameStage ? prev.stageBaseDone : (done ?? 0),
  };
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** ETA label from the current stage's own pace, or null when
 * there is not yet one finished unit to measure from — never
 * invent a number before the first line lands. */
export function genProgressEta(p: GenProgress, now: number): string | null {
  const { done, total } = p;
  if (!done || !total || done >= total) return null;
  const worked = done - p.stageBaseDone;
  if (worked <= 0) return null;
  const stageMs = now - p.stageStartedAt;
  if (stageMs <= 0) return null;
  const leftMs = (stageMs / worked) * (total - done);
  if (leftMs < 60_000) return 'under a minute left at this speed';
  return `about ${Math.ceil(leftMs / 60_000)} min left at this speed`;
}

export function genProgressClock(p: GenProgress, now: number): string {
  const eta = genProgressEta(p, now);
  return `elapsed ${formatElapsed(now - p.startedAt)}${eta ? ` · ${eta}` : ''}`;
}
