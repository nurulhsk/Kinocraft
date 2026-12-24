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
  /** Last progress tick. Between ticks a CPU line can take
   * minutes; the bar must explain that silence instead of
   * leaving her to guess whether it died (owner 2026-12-24:
   * five minutes, no movement). */
  lastTickAt: number;
  /** Highest overall percent shown this build. Stage-local
   * counts reset (planning 12/12, then illustrating 0/2), so
   * a bar drawn from done/total alone leaps to 100% and then
   * falls back near zero while work is still advancing. */
  peakPercent: number;
}

export function genProgressStage(msg: string): string {
  if (/illustrat/i.test(msg)) return 'illustrating';
  // Cached before thinking: the cache-hit message says
  // "no new thinking", which the planning test would claim.
  if (/cached/i.test(msg)) return 'cached';
  if (/planning|thinking/i.test(msg)) return 'planning';
  if (/brain directing/i.test(msg)) return 'brain';
  if (/landing/i.test(msg)) return 'landing';
  if (/composing/i.test(msg)) return 'composing';
  return 'building';
}

/** Overall build progress across stages, never stage-local:
 * planning finishing is not the build finishing, and the
 * illustrating count starting at 0 is not going backwards.
 * 100% is never shown on the bar — the bar clearing is the
 * done signal, so composing/landing sit below it. Weights
 * are stage shares, not a time promise; the ETA beside it
 * carries the honest time estimate. */
export function genProgressOverall(p: Pick<GenProgress, 'stage' | 'done' | 'total' | 'peakPercent'>): { percent: number; label: string } {
  const frac = p.total ? Math.min(1, Math.max(0, (p.done ?? 0) / p.total)) : 0;
  const raw = p.stage === 'planning' ? 5 + 60 * frac
    : p.stage === 'illustrating' ? 65 + 25 * frac
    : p.stage === 'cached' || p.stage === 'brain' ? 65
    : p.stage === 'composing' ? 92
    : p.stage === 'landing' ? 97
    : 2;
  const label = p.stage === 'planning' ? 'planning scenes'
    : p.stage === 'illustrating' ? 'illustrating subjects'
    : p.stage === 'cached' ? 'cached plan'
    : p.stage === 'brain' ? 'brain directing'
    : p.stage === 'composing' ? 'composing scenes'
    : p.stage === 'landing' ? 'landing on timeline'
    : 'starting';
  return { percent: Math.max(raw, p.peakPercent ?? 0), label };
}

/** Final commit stages: scenes are landing, Stop can no
 * longer honestly promise an untouched timeline, and a
 * done=total bar here is the one that must not linger.
 * Planning/illustrating reaching their own total is NOT
 * final — the next stage is still coming. */
export function genProgressIsFinal(p: Pick<GenProgress, 'stage'>): boolean {
  return p.stage === 'composing' || p.stage === 'landing';
}

export function nextGenProgress(
  prev: GenProgress | null,
  msg: string,
  done: number | undefined,
  total: number | undefined,
  now: number,
): GenProgress {
  const stage = genProgressStage(msg);
  // A fresh "Building…" entry tick is a NEW build, even if
  // the previous build's final bar has not cleared yet (the
  // 2s linger safeguard, or an error in composing): it must
  // not inherit that build's 97% peak or elapsed clock, or
  // the new build starts looking finished and ancient.
  const prior = stage === 'building' && prev && prev.stage !== 'building' ? null : prev;
  // Same build, new stage: keep the total elapsed clock,
  // restart only the stage clock the ETA is measured from.
  // "building"/"cached" are entry stages of the same build,
  // so they also keep the clock; a null prev is a new build.
  const sameStage = !!prior && prior.stage === stage;
  // Instant done-tick at a stage's start = resumed/cached
  // units, not work done at this stage's pace: a partial-plan
  // resume ticks 8/12 within seconds, and counting those 8
  // made the ETA promise seconds for minutes of CPU work.
  // Re-baseline on them; a first tick arriving after real
  // work (>30s) counts from the stage start as before.
  const instantSeed = !!prior && sameStage && (prior.done ?? 0) === prior.stageBaseDone
    && (done ?? 0) > prior.stageBaseDone && now - prior.stageStartedAt < 30_000;
  const next: GenProgress = {
    msg, done, total,
    startedAt: prior ? prior.startedAt : now,
    stage,
    stageStartedAt: instantSeed || !prior || !sameStage ? now : prior.stageStartedAt,
    stageBaseDone: instantSeed || !prior || !sameStage ? (done ?? 0) : prior.stageBaseDone,
    lastTickAt: now,
    peakPercent: prior?.peakPercent ?? 0,
  };
  next.peakPercent = genProgressOverall(next).percent;
  return next;
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** Silence between ticks, explained. Only while work is
 * unfinished and the gap is long enough to worry about;
 * never claims "stuck" — a CPU line legitimately takes
 * minutes, and the stall salvage upstream owns real hangs. */
export function genProgressQuiet(p: GenProgress, now: number): string | null {
  // Only the final commit stages are finished work. Planning
  // at 12/12 with illustration still to come is a live build:
  // silence there still needs explaining, not suppression.
  if (genProgressIsFinal(p)) return null;
  const quietMs = now - p.lastTickAt;
  if (quietMs < 45_000) return null;
  const what = p.stage === 'illustrating' ? 'drawing' : p.stage === 'planning' ? 'line' : 'step';
  // Only planning/illustrating are the model on CPU; brain
  // directing and the timeline commit are Kinocraft itself,
  // and blaming the model there would send her to Ollama
  // for a wait Ollama is not causing.
  if (p.stage !== 'planning' && p.stage !== 'illustrating') {
    return `no new ${what} for ${formatElapsed(quietMs)} — still working, this stage can take a while on a long video`;
  }
  return `no new ${what} for ${formatElapsed(quietMs)} — the model is still on it, one ${what} can take minutes on CPU`;
}

/** ETA label from the current stage's own pace, or null when
 * there is not yet one finished unit to measure from — never
 * invent a number before the first line lands. */
export function genProgressEta(p: GenProgress, now: number): string | null {
  const { done, total } = p;
  if (!done || !total || done >= total) return null;
  const worked = done - p.stageBaseDone;
  if (worked <= 0) return null;
  // Pace is measured at the last finished unit, then the
  // estimate counts DOWN between ticks. Measuring pace at
  // `now` instead made the ETA grow every quiet minute
  // (the unfinished line inflates the average), so the bar
  // promised 9 min, then 12, then 15 — reading as broken.
  // Overdue past the estimate: no number, the quiet note
  // beside it explains the silence honestly.
  const stageMs = p.lastTickAt - p.stageStartedAt;
  if (stageMs <= 0) return null;
  const leftMs = (stageMs / worked) * (total - done) - (now - p.lastTickAt);
  if (leftMs <= 0) return null;
  if (leftMs < 60_000) return 'under a minute left at this speed';
  return `about ${Math.ceil(leftMs / 60_000)} min left at this speed`;
}

export function genProgressClock(p: GenProgress, now: number): string {
  const eta = genProgressEta(p, now);
  const quiet = genProgressQuiet(p, now);
  return `elapsed ${formatElapsed(now - p.startedAt)}${eta ? ` · ${eta}` : ''}${quiet ? ` · ${quiet}` : ''}`;
}

/** Stopping a build (owner 2026-12-24: a CPU line can take
 * minutes and there was no way out but waiting). The race
 * below rejects at once, the scenes never land, the timeline
 * is untouched, and the stopped build's late progress ticks
 * are ignored by the caller checking `cancelled`. The token
 * also carries a real AbortSignal wired into the Ollama
 * calls, so Stop frees her CPU instead of leaving the model
 * finishing its current line behind the next build; finished
 * lines stay in the partial-plan cache, so building again
 * resumes instead of starting over. */
export interface GenBuildToken {
  readonly cancelled: boolean;
  readonly signal: AbortSignal;
  cancel(): void;
  onCancel(fn: () => void): void;
}

export function createGenBuildToken(): GenBuildToken {
  let cancelled = false;
  const ctl = new AbortController();
  const listeners: Array<() => void> = [];
  return {
    get cancelled() { return cancelled; },
    signal: ctl.signal,
    cancel() {
      if (cancelled) return;
      cancelled = true;
      ctl.abort();
      for (const fn of listeners.splice(0)) fn();
    },
    onCancel(fn) { if (cancelled) fn(); else listeners.push(fn); },
  };
}

export class GenBuildCancelled extends Error {
  constructor() { super('Build stopped'); this.name = 'GenBuildCancelled'; }
}

/** Work vs stop button: whichever settles first wins. A
 * stopped build's work may still settle later in the
 * background — its late rejection is swallowed here so it
 * never surfaces as an unhandled error over the editor. */
export function raceGenBuild<T>(work: Promise<T>, token: GenBuildToken): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    token.onCancel(() => {
      if (settled) return;
      settled = true;
      reject(new GenBuildCancelled());
    });
    work.then(
      (value) => { if (!settled) { settled = true; resolve(value); } },
      (error) => { if (!settled) { settled = true; reject(error); } },
    );
  });
}

/** One build at a time (owner 2026-12-24: bar said do not
 * press again, but the modal re-enabled Build while Qwen was
 * still thinking for minutes). A second press must not start
 * a rival build that clears the first bar and lands its
 * scenes over it; it is refused until the running build
 * finishes or is stopped. A stopped build frees the gate at
 * once so she can build again without waiting for its late
 * background line to settle. */
export class GenBuildAlreadyRunning extends Error {
  constructor() { super('A build is already running'); this.name = 'GenBuildAlreadyRunning'; }
}

/** Let the bar actually paint before synchronous work.
 * "Direction done" was reported and then the bridge/audio/
 * commit ran synchronously on the main thread: React never
 * painted the new stage, the elapsed clock froze with the
 * whole screen, and on her low-end machine that reads as
 * the app dying at the last step. Awaiting two animation
 * frames lets the stage land on screen first. The timeout
 * race matters: requestAnimationFrame never fires in a
 * background tab, and a build must not hang forever just
 * because she switched tabs while it lands. */
export function yieldToPaint(opts: {
  raf?: (fn: () => void) => void;
  timeoutMs?: number;
} = {}): Promise<void> {
  const raf = opts.raf
    ?? (typeof requestAnimationFrame === 'function'
      ? (fn: () => void) => { requestAnimationFrame(fn); }
      : null);
  if (!raf) return new Promise((resolve) => { setTimeout(resolve, 0); });
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    setTimeout(finish, opts.timeoutMs ?? 120);
    raf(() => raf(finish));
  });
}

export function claimGenBuild(
  current: GenBuildToken | null,
): { token: GenBuildToken; started: boolean } {
  if (current && !current.cancelled) return { token: current, started: false };
  return { token: createGenBuildToken(), started: true };
}

/** Release the gate only for the build that owns it. The
 * claim must live through composing/landing, not just the
 * model call: releasing it when Qwen finished let a second
 * Build press start a rival while the first build was still
 * composing, and the first build then landed its scenes over
 * the rival's bar. The owner releases in its finally, on
 * success and on error alike, so the gate never sticks. */
export function releaseGenBuild(
  current: GenBuildToken | null,
  token: GenBuildToken | null,
): GenBuildToken | null {
  return current === token ? null : current;
}

/** Elapsed label for long busy work outside the build bar
 * (Whisper transcription: first-use model download plus CPU
 * recognition, minutes on her machine). It showed one static
 * sentence and nothing moving — the same dead-air complaint
 * as the build bar. The clock ticks every second, and past
 * 45s it says plainly that minutes are normal and Cancel
 * exists, instead of leaving her to guess whether it died. */
export function busyElapsedLabel(startedAt: number, now: number): string {
  const base = `elapsed ${formatElapsed(now - startedAt)}`;
  if (now - startedAt < 45_000) return base;
  return `${base} — still working, this can take minutes on CPU; Cancel stops it`;
}
