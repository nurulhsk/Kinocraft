import { useEffect, useState } from 'react';
import {
  genProgressClock,
  genProgressIsFinal,
  genProgressOverall,
  type GenProgress,
} from '../utils/genProgress';

// The generation progress bar (owner 2026-12-24: five minutes,
// no movement seen — the bar must sit above every panel and
// visibly tick while a CPU line takes minutes).
//
// The one-second clock lives HERE, not in App: when it was App
// state, every tick re-rendered the whole editor (timeline,
// stage, panels) once a second for the entire minutes-long
// build — on her Ryzen 5 / Vega 8 / 8 GB machine that is the
// build itself making the editor heavy while she watches it.
// Now the tick re-renders only this bar.
export function GenProgressBar({
  progress,
  onStop,
}: {
  progress: GenProgress;
  onStop: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const overall = genProgressOverall(progress);
  const final = genProgressIsFinal(progress);
  return (
    <div role="status" aria-live="polite" className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] w-[min(680px,94vw)] rounded-xl bg-[#141822] border-2 border-[#FF5722] shadow-2xl px-5 py-4 pointer-events-none">
      <div className="flex items-center gap-3">
        <span className="w-3 h-3 rounded-full bg-[#FF5722] animate-pulse shrink-0" />
        <p className="text-base md:text-lg font-semibold text-white leading-snug">{progress.msg}</p>
        {!final && (
          <button type="button" onClick={onStop} className="ml-auto shrink-0 pointer-events-auto rounded-lg border border-[#FF5722] px-3 py-1.5 text-sm font-semibold text-[#FFB59D] hover:bg-[#FF5722] hover:text-white transition-colors">Stop build</button>
        )}
      </div>
      <div role="progressbar" aria-label={overall.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overall.percent)} className="mt-3 h-2.5 rounded-full bg-[#262D3D] overflow-hidden">
        <div className={`h-full bg-[#FF5722] rounded-full transition-all duration-500${progress.total ? '' : ' animate-pulse'}`} style={{ width: `${overall.percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-[#CBD5E1]">{Math.round(overall.percent)}% · {overall.label}{progress.total && !final ? ` · ${progress.done ?? 0} / ${progress.total}` : ''} — working · <span aria-hidden="true">{genProgressClock(progress, now)}</span></p>
    </div>
  );
}
