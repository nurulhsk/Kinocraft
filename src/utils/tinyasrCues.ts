import type {SubtitleCue, SubtitleWord} from './subtitles';

/** TinyASR word as emitted by the wasm file API (seconds, 16 kHz audio). */
export interface TinyAsrWord { text: string; start: number; end: number; join?: boolean }

/** Language code -> self-hosted TinyASR pack (public/tinyasr/models/).
 *  Only these languages have packs; anything else is rejected clearly
 *  instead of silently transcribing with the wrong language. */
export const TINYASR_PACKS: Record<string, string> = {
  en: 'en-ru-uk.tzf.gz',
  bn: 'bn.tzf.gz',
  hi: 'hi-mr-ur.tzf.gz',
  ur: 'hi-mr-ur.tzf.gz',
};
export function tinyAsrPackFor(code: string): string | undefined {
  return TINYASR_PACKS[(code || '').toLowerCase()];
}

/** Group TinyASR words into cues with the same rules PulseCut already
 *  used for word-timed captions: flush on sentence punctuation, on a
 *  >=1 s pause, at the words-per-cue count, or at 5 s. Cue start/end
 *  are exactly the first/last word times, so caption-audio sync is
 *  the model's own word timing, never re-estimated. */
export function tinyAsrWordsToCues(words: readonly TinyAsrWord[], duration: number, wordsPerCue: number): SubtitleCue[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const limit = Math.floor(duration * 1000);
  const count = Math.max(1, Math.min(30, Math.floor(wordsPerCue) || 8));
  const cues: SubtitleCue[] = [];
  let group: SubtitleWord[] = [];
  let end = 0;
  const flush = () => {
    if (!group.length) return;
    const text = group.map(w => w.text).join('').trim();
    if (text) cues.push({startSec: group[0].startSec, endSec: group[group.length - 1].endSec, text, wordTimes: group});
    group = [];
  };
  for (const word of words) {
    if (!word || typeof word.text !== 'string' || !word.text.trim()) continue;
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || word.start < 0) continue;
    const start = Math.max(end, Math.round(word.start * 1000));
    const stop = Math.min(limit, Math.round(word.end * 1000));
    if (stop <= start) continue;
    if (group.length && start - end >= 1000) flush();
    // TinyASR marks words that join the previous one without a space.
    const value = (group.length && !word.join ? ' ' : '') + word.text.replace(/\s+/gu, ' ').trim();
    group.push({startSec: start / 1000, endSec: stop / 1000, text: value});
    end = stop;
    if (group.length >= count || stop / 1000 - group[0].startSec >= 5 || /[.!?।॥！？。…]$/u.test(value.trim())) flush();
  }
  flush();
  return cues;
}

/** Spans of audio that contain speech energy but produced no words —
 *  the Bengali dropped-segment failure seen in testing (a whole
 *  5.9–17.6 s segment missing). Returns [startSec, endSec] spans to
 *  re-run; empty when every speech span has words. Pure energy check
 *  on the same 16 kHz mono audio, no timing is invented here. */
export function speechGapsWithoutWords(
  audio: Float32Array, words: readonly TinyAsrWord[], duration: number,
): Array<[number, number]> {
  const frame = 1600; // 100 ms at 16 kHz
  const frames = Math.floor(audio.length / frame);
  if (!frames || !Number.isFinite(duration) || duration <= 0) return [];
  const rms = new Float32Array(frames);
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) sum += audio[i] * audio[i];
    rms[f] = Math.sqrt(sum / frame);
    if (rms[f] > peak) peak = rms[f];
  }
  if (peak <= 0) return [];
  const threshold = Math.max(0.004, peak * 0.06);
  const covered = new Uint8Array(frames);
  for (const w of words) {
    const a = Math.max(0, Math.floor(w.start * 10)), b = Math.min(frames - 1, Math.floor(w.end * 10));
    for (let f = a; f <= b; f++) covered[f] = 1;
  }
  const gaps: Array<[number, number]> = [];
  let runStart = -1, speechFrames = 0, lastSpeech = -1;
  const closeRun = (endFrame: number) => {
    // Only re-run real dropped speech: >=2.5 s span, mostly speech.
    const speechEnd = lastSpeech + 1;
    if (runStart >= 0 && speechEnd - runStart >= 25 && speechFrames >= (speechEnd - runStart) * 0.5) {
      gaps.push([runStart / 10, Math.min(duration, speechEnd / 10)]);
    }
    runStart = -1; speechFrames = 0; lastSpeech = -1;
  };
  for (let f = 0; f < frames; f++) {
    if (!covered[f]) {
      if (runStart < 0) { runStart = f; speechFrames = 0; }
      if (rms[f] > threshold) { speechFrames++; lastSpeech = f; }
    } else closeRun(f);
  }
  closeRun(frames);
  return gaps;
}

/** Merge words recovered from a gap re-run (already offset to absolute
 *  time) into the main word list, keeping order and dropping any that
 *  overlap words already present. */
export function mergeRecoveredWords(
  words: readonly TinyAsrWord[], recovered: readonly TinyAsrWord[],
): TinyAsrWord[] {
  const merged = [...words];
  for (const w of recovered) {
    if (!w.text?.trim() || !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.end <= w.start) continue;
    if (merged.some(m => w.start < m.end - 0.05 && w.end > m.start + 0.05)) continue;
    merged.push(w);
  }
  return merged.sort((a, b) => a.start - b.start);
}
