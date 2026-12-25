import type {AcousticProfile} from './voiceoverEngine';
import type {DetectedPause} from '../types/studio';
/** The shared acoustic silence detector. No words or captions are generated. */
export function detectVocalPauses(profile:AcousticProfile,minPauseMs:number):DetectedPause[]{
 const {rms,frameDurationSec,noiseFloor,peakRms,durationSec}=profile;
 const dynamicRange=Math.max(.008,peakRms-noiseFloor);
  // Adaptive silence threshold scales cleanly with recording loudness
  const silenceThreshold = noiseFloor + dynamicRange * 0.11;
  const minPauseFrames = Math.max(3, Math.round(minPauseMs / (frameDurationSec * 1000)));

  const pauses: DetectedPause[] = [];
  let inSilence = false;
  let silenceStart = 0;
  let silenceRmsSum = 0;

  for (let i = 0; i < rms.length; i++) {
    const quiet = rms[i] <= silenceThreshold;
    if (quiet && !inSilence) {
      inSilence = true;
      silenceStart = i;
      silenceRmsSum = rms[i];
    } else if (quiet && inSilence) {
      silenceRmsSum += rms[i];
    } else if (!quiet && inSilence) {
      const len = i - silenceStart;
      if (len >= minPauseFrames) {
        const startSec = silenceStart * frameDurationSec;
        const endSec = i * frameDurationSec;
        // Ignore outer leading/trailing padding silence
        if (startSec > 0.35 && endSec < durationSec - 0.35) {
          const avgSil = silenceRmsSum / len;
          const depth = Math.max(0, Math.min(1, 1 - avgSil / Math.max(0.001, silenceThreshold)));
          pauses.push({
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
            midSec: Number(((startSec + endSec) / 2).toFixed(2)),
            durationMs: Math.round((endSec - startSec) * 1000),
            depth: Number(depth.toFixed(2)),
          });
        }
      }
      inSilence = false;
    }
  }
 return pauses;
}
export interface NarrationBoundary {timeSec:number;pauseMs:number}
/** One pause-aware alignment for both scene candidates and estimated
 * script captions. Text weights are only an estimate used to find nearby
 * measured pauses. Source ASR/SRT timestamps never enter this function. */
export function alignNarrationUnitsToPauses(units:readonly string[],totalSec:number,pauses:readonly DetectedPause[],removedCuts:readonly number[]=[]):NarrationBoundary[]{
 if(units.length<2||!Number.isFinite(totalSec)||totalSec/units.length<.5)return [];
    // Spoken weight: characters plus a per-unit breath allowance.
    const weights = units.map((u) => u.replace(/\s/g, '').length + 7);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const expected: number[] = [];
    let cum = 0;
    for (let i = 0; i < weights.length - 1; i++) {
      cum += weights[i];
      expected.push((cum / totalWeight) * totalSec);
    }
    // DP: choose one boundary per unit gap, preferring real pause
    // midpoints near the expected position, monotonic with >=0.5s scenes.
    interface Choice { timeSec: number; pauseMs: number; cost: number; prev: number }
    let layer: Choice[] = [{ timeSec: 0, pauseMs: 0, cost: 0, prev: -1 }];
    const layers: Choice[][] = [layer];
    const safeFallback:number[]=[];
    for(let i=0;i<expected.length;i++){const min=(safeFallback[i-1]??0)+.5,max=totalSec-(expected.length-i)*.5;safeFallback.push(Number(Math.min(max,Math.max(min,expected[i])).toFixed(3)));}
    for (let i = 0; i < expected.length; i++) {
      const exp = expected[i];
      const options = new Map<number, number>();
      options.set(safeFallback[i], 0);
      for (const pause of pauses) {
        if (Math.abs(pause.midSec - exp) > 1.7) continue;
        if (removedCuts.some((r) => Math.abs(r - pause.midSec) < 0.3)) continue;
        options.set(pause.midSec, pause.durationMs);
      }
      const next: Choice[] = [];
      for (const [timeSec, pauseMs] of options) {
        if (timeSec < 0.5 || timeSec > totalSec - 0.5) continue;
        let best: Choice | null = null;
        layer.forEach((prevChoice, prevIndex) => {
          if (timeSec - prevChoice.timeSec < 0.5 - 1e-6) return;
          const cost = prevChoice.cost + Math.abs(timeSec - exp)
            + (pauseMs > 0 ? -0.35 - Math.min(0.7,pauseMs/1000) : 0.45);
          if (!best || cost < best.cost) {
            best = { timeSec, pauseMs, cost, prev: prevIndex };
          }
        });
        if (best) next.push(best);
      }
      if(!next.length)return [];
      layer=next;
      layers.push(layer);
    }
    let cursor = layer.reduce((bi, c, i) => (c.cost < layer[bi].cost ? i : bi), 0);
    const chosen: { timeSec: number; pauseMs: number }[] = [];
    for (let i = layers.length - 1; i >= 1; i--) {
      const choice = layers[i][cursor];
      chosen.unshift({ timeSec: choice.timeSec, pauseMs: choice.pauseMs });
      cursor = Math.max(0, choice.prev);
    }

 return chosen;
}
