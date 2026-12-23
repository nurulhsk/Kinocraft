import type { AcousticProfile } from './voiceoverEngine';
import type { Scene } from '../types/studio';

export interface SubtitleWord { startSec: number; endSec: number; text: string }
export interface SubtitleCue { startSec: number; endSec: number; text: string; wordTimes?: SubtitleWord[] }
export interface CaptionWindow { startSec: number; endSec: number }
const ms = (n: number) => Math.round(n * 1000) / 1000;
export function validateCues(cues: readonly SubtitleCue[], duration = Infinity): string | null {
  if (!cues.length) return 'No captions. Generate or import captions first.';
  let previousEnd = 0;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (!Number.isFinite(c.startSec) || !Number.isFinite(c.endSec) || c.startSec < 0 || c.endSec <= c.startSec || ms(c.endSec) <= ms(c.startSec)) return `Caption ${i + 1}: invalid start/end time.`;
    if (c.startSec < previousEnd - 0.000001) return `Caption ${i + 1}: overlaps an earlier caption or is out of order.`;
    if (c.endSec > duration + 0.0005) return `Caption ${i + 1}: ends after the voiceover.`;
    if (!c.text.trim() || /\n\s*\n/.test(c.text)) return `Caption ${i + 1}: text must be nonempty with no blank lines.`;
    if (c.wordTimes !== undefined) {
      if (!Array.isArray(c.wordTimes) || !c.wordTimes.length) return `Caption ${i + 1}: wordTimes must be a nonempty array when present.`;
      let wordPrev = -Infinity;
      for (const w of c.wordTimes) {
        if (!w || typeof w.text !== 'string' || !w.text.trim() || !Number.isFinite(w.startSec) || !Number.isFinite(w.endSec)
          || w.endSec < w.startSec || w.startSec < c.startSec - 0.05 || w.endSec > c.endSec + 0.05 || w.startSec < wordPrev)
          return `Caption ${i + 1}: invalid word timing.`;
        wordPrev = w.startSec;
      }
    }
    previousEnd = c.endSec;
  }
  return null;
}
function parseTime(s: string): number {
  const m = /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(s);
  if (!m) throw new Error(`Invalid SRT timestamp: ${s}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
}
export function formatSrtTime(sec: number, separator = ','): string {
  const n = Math.max(0, Math.round(sec * 1000));
  return `${String(Math.floor(n / 3600000)).padStart(2, '0')}:${String(Math.floor(n / 60000) % 60).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}${separator}${String(n % 1000).padStart(3, '0')}`;
}
export function parseSrt(source: string): SubtitleCue[] {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) throw new Error('SRT file is empty.');
  const cues = normalized.split(/\n[ \t]*\n+/).map((block, i) => {
    const lines = block.split('\n');
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const timing = /^\s*(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/.exec(lines.shift() ?? '');
    if (!timing) throw new Error(`Caption ${i + 1}: missing SRT timing line.`);
    const startSec = parseTime(timing[1]), endSec = parseTime(timing[2]);
    const raw = lines.join('\n').trim();
    // Karaoke SRT (YouTube export) carries real word onsets inline:
    // "<00:00:01,200>word <00:00:01,600>next". Keep them as
    // wordTimes and strip the tags from the displayed text.
    if (/<\d{2,}:\d{2}:\d{2}[,.]\d{3}>/.test(raw)) {
      const wordTimes: SubtitleWord[] = [];
      const tagRe = /<(\d{2,}:\d{2}:\d{2}[,.]\d{3})>([^<]*)/g;
      let m: RegExpExecArray | null;
      const lead = raw.slice(0, raw.indexOf('<')).trim();
      if (lead) wordTimes.push({ startSec, endSec: startSec, text: lead });
      while ((m = tagRe.exec(raw))) {
        const text = m[2].trim();
        if (text) wordTimes.push({ startSec: parseTime(m[1]), endSec, text });
      }
      for (let k = 0; k < wordTimes.length; k++)
        wordTimes[k].endSec = wordTimes[k + 1]?.startSec ?? endSec;
      const text = wordTimes.map(w => w.text).join(' ');
      return { startSec, endSec, text, ...(wordTimes.length ? { wordTimes } : {}) };
    }
    return { startSec, endSec, text: raw };
  });
  const error = validateCues(cues); if (error) throw new Error(error);
  return cues;
}
export function serializeSrt(cues: readonly SubtitleCue[]): string {
  const error = validateCues(cues); if (error) throw new Error(error);
  return cues.map((c, i) => `${i + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${c.text.trim()}`).join('\n\n') + '\n';
}
/** Language-agnostic heuristic: allocate script chunks over detected active speech, not silence.
 * This does not recognize phonemes or verify that spoken words match the script. */
export function estimateScriptCues(script: string, profile: AcousticProfile, wordsPerCue = 8): SubtitleCue[] {
  const text = script.trim();
  if (!text) throw new Error('Paste the spoken script first.');
  const duration = ms(profile.durationSec);
  if (!Number.isFinite(duration) || duration <= 0 || !profile.rms.length || profile.frameDurationSec <= 0) throw new Error('Load a valid voiceover first.');
  const chunks: string[] = [];
  const count = Math.max(1, Math.min(30, Math.floor(wordsPerCue) || 8));
  for (const phrase of text.split(/(?<=[.!?।॥！？。])\s+|\n+/u).filter(p => p.trim())) {
    const words = phrase.trim().split(/\s+/u);
    for (let i = 0; i < words.length; i += count) chunks.push(words.slice(i, i + count).join(' '));
  }
  const threshold = Math.max(0.0001, profile.noiseFloor + (profile.peakRms - profile.noiseFloor) * 0.12);
  const spans: Array<{start: number; end: number; cumulative: number}> = [];
  let active = 0;
  for (let i = 0; i < profile.rms.length; i++) {
    if (profile.rms[i] < threshold) continue;
    const start = i * profile.frameDurationSec, end = Math.min(duration, (i + 1) * profile.frameDurationSec);
    if (end <= start) continue;
    active += end - start;
    spans.push({start, end, cumulative: active});
  }
  if (!spans.length || active < 0.01) throw new Error('No usable speech energy detected. Check the audio.');
  if (active * 1000 < chunks.length * 2) throw new Error('Too many captions for this audio duration.');
  const weights = chunks.map(c => Math.max(1, Array.from(c.replace(/\s/g, '')).length));
  const total = weights.reduce((a, b) => a + b, 0);
  // Start boundaries prefer the next active frame; end boundaries prefer the preceding one.
  function locate(target: number, start: boolean) {
    if (target <= 0) return spans[0].start;
    if (target >= active) return spans[spans.length - 1].end;
    let lo = 0, hi = spans.length - 1;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (spans[mid].cumulative < target || (start && spans[mid].cumulative === target)) lo = mid + 1; else hi = mid; }
    const s = spans[lo]; return Math.max(s.start, s.end - (s.cumulative - target));
  }
  let consumed = 0;
  const cues = chunks.map((text, i) => {
    const startSec = ms(locate(active * consumed / total, true));
    consumed += weights[i];
    const endSec = ms(locate(active * consumed / total, false));
    return {startSec, endSec, text};
  });
  const error = validateCues(cues, duration); if (error) throw new Error(error + ' Try fewer caption chunks.');
  return cues;
}
/** Scene spans from cues. Fragment cues (Whisper splitting one sentence:
 * "…made on" / "their back.", "…crush you like" / "a soda can.") merge
 * into the previous scene — a 0.3s fragment scene is never a scene.
 * Complete short sentences ("Keep going.") stay their own scene.
 * Leading silence belongs to the first scene, gaps hold the visual. */
export function mergeFragmentCues(cues: readonly SubtitleCue[]): SubtitleCue[] {
  const terminal = /[.!?।॥][\"”’']?\s*$/;
  const out: SubtitleCue[] = [];
  for (const cue of cues) {
    const prev = out[out.length - 1];
    const words = cue.text.trim().split(/\s+/).filter(Boolean).length;
    const prevWords = prev ? prev.text.trim().split(/\s+/).filter(Boolean).length : 0;
    const dangling = /[,;:]\s*$/.test(prev?.text ?? '')
      || /\b(on|like|the|a|an|and|or|to|of|in|with|for|from|into|than|that|would|will|has|have|is|are|was|were|by|at|as|but|if|when|while)\s*$/i.test(prev?.text.trim() ?? '');
    const fragment = prev && prevWords >= 3 && !terminal.test(prev.text.trim())
      && (dangling || (words <= 3 && /^[a-z]/.test(cue.text.trim())));
    if (fragment) {
      prev.text = `${prev.text.trim()} ${cue.text.trim()}`;
      prev.endSec = cue.endSec;
      prev.wordTimes = [...(prev.wordTimes ?? []), ...(cue.wordTimes ?? [])];
      if (!prev.wordTimes.length) prev.wordTimes = undefined;
    } else out.push({ ...cue });
  }
  return out;
}
export function cueSceneSpans(cues: readonly SubtitleCue[], duration: number) {
  const error = validateCues(cues, duration); if (error) throw new Error(error);
  const merged = mergeFragmentCues(cues);
  // Real word onsets (Whisper / karaoke SRT) are the speech truth:
  // a cue box may start before the first word or end after the
  // last, so the scene cut and caption window follow the words.
  const speechStart = (cue: SubtitleCue) =>
    cue.wordTimes?.length ? Math.max(cue.startSec, Math.min(cue.endSec, cue.wordTimes[0].startSec)) : cue.startSec;
  const speechEnd = (cue: SubtitleCue) =>
    cue.wordTimes?.length ? Math.min(cue.endSec, Math.max(cue.startSec, cue.wordTimes[cue.wordTimes.length - 1].endSec)) : cue.endSec;
  return merged.map((cue, i) => {
    const startSec = i === 0 ? 0 : speechStart(cue);
    const endSec = merged[i + 1] ? speechStart(merged[i + 1]) : duration;
    const wordTimes = cue.wordTimes?.map(w => ({
      text: w.text,
      startSec: ms(Math.max(0, w.startSec - startSec)),
      endSec: ms(Math.max(0, Math.min(duration, w.endSec) - startSec)),
    }));
    // Original cue rows inside this scene, scene-relative, timed by
    // their word onsets when present (captionRows drives the
    // row-by-row caption display in preview/export).
    const captionRows = cues
      .filter(c => c.startSec >= cue.startSec - 0.001 && c.endSec <= cue.endSec + 0.001)
      .map(c => ({
        text: c.text.trim(),
        startSec: ms(Math.max(0, speechStart(c) - startSec)),
        endSec: ms(Math.max(0, Math.min(duration, speechEnd(c)) - startSec)),
      }))
      .filter(r => r.endSec > r.startSec);
    return {startSec, endSec, durationSec: ms(endSec - startSec), caption: cue.text,
      captionWindow: {startSec: ms(speechStart(cue) - startSec), endSec: ms(Math.min(duration, speechEnd(cue)) - startSec)},
      ...(wordTimes?.length ? {wordTimes} : {}),
      ...(captionRows.length ? {captionRows} : {})};
  });
}
export function sceneCaptionTiming(scene: Scene) {
  const duration = sceneDurationSec(scene);
  const start = Math.max(0, Math.min(duration, scene.captionWindow?.startSec ?? 0));
  const end = Math.max(start, Math.min(duration, scene.captionWindow?.endSec ?? duration));
  return {start, end, duration: end - start};
}
export function sceneDurationSec(scene: Pick<Scene, 'duration' | 'captionWindow'>) {
  // Positive authored or decoded durations are exact even without subtitle cues.
  return Number.isFinite(scene.duration) && scene.duration > 0 ? Math.max(0.001, scene.duration) : 0.5;
}

/** Trim a cue without crossing its neighbors, while preserving at least one millisecond. */
export function trimCueBoundary(cues: readonly SubtitleCue[], index: number, edge: 'start' | 'end', time: number, duration: number): SubtitleCue[] {
  const cue = cues[index];
  if (!cue || !Number.isFinite(time) || !Number.isFinite(duration) || validateCues(cues, duration)) return [...cues];
  const lo = edge === 'start' ? Math.ceil((cues[index - 1]?.endSec ?? 0) * 1000 - 1e-7) : Math.floor(cue.startSec * 1000 + 1e-7) + 1;
  const hi = edge === 'start' ? Math.ceil(cue.endSec * 1000 - 1e-7) - 1 : Math.floor(Math.min(cues[index + 1]?.startSec ?? duration, duration) * 1000 + 1e-7);
  if (hi < lo) return [...cues];
  const value = Math.min(hi, Math.max(lo, Math.round(time * 1000))) / 1000;
  const next = cues.map((c, i) => i !== index ? c : {...c, [edge === 'start' ? 'startSec' : 'endSec']:value, wordTimes: undefined});
  return validateCues(next, duration) ? [...cues] : next;
}
