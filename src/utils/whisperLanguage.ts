/**
 * Whisper language handling (owner report 2026-12-22: English very
 * good, Bengali/Hindi make mistakes).
 *
 * Root cause found in audit: the UI sends ISO codes ('bn', 'hi'),
 * but Transformers.js Whisper generation expects the full language
 * name ('bengali', 'hindi') for its language token. Passing the code
 * risks the selection being ignored, so decoding falls back to
 * auto-detect, which on the small base model often mis-detects
 * Bengali/Hindi (or biases to English). English looked fine because
 * auto-detect defaults toward it.
 *
 * Fix, deterministic and additive (nothing inbuilt removed):
 *  - map codes to full language names, never force English;
 *  - task is always 'transcribe' (never 'translate'), so Bengali /
 *    Hindi script is preserved;
 *  - script-aware post-processing that only normalises spacing /
 *    punctuation and collapses hallucination repetition loops; it
 *    never invents or substitutes words.
 */
export const WHISPER_LANGUAGE_NAMES: Record<string, string> = {
  en: 'english', bn: 'bengali', hi: 'hindi', es: 'spanish',
  fr: 'french', de: 'german', ur: 'urdu', ar: 'arabic',
};
export function whisperLanguageName(code: string): string | undefined {
  if (!code || code === 'auto') return undefined;
  return WHISPER_LANGUAGE_NAMES[code.toLowerCase()] ?? code.toLowerCase();
}
export interface WhisperRunOptions {
  chunk_length_s: number; stride_length_s: number;
  return_timestamps: true; task: 'transcribe'; language?: string;
}
export function whisperRunOptions(code: string): WhisperRunOptions {
  const language = whisperLanguageName(code);
  return {
    chunk_length_s: 30, stride_length_s: 5,
    return_timestamps: true, task: 'transcribe',
    ...(language ? { language } : {}),
  };
}
/** Normalise one cue's text without inventing words. */
export function cleanWhisperText(text: string, code = 'auto'): string {
  let out = text.normalize('NFC').replace(/\s+/gu, ' ').trim();
  // No space before sentence punctuation incl. Bengali/Hindi danda.
  out = out.replace(/\s+([।॥.!?,;:؟،؛])/gu, '$1');
  // Collapse immediate hallucination loops: same phrase 3+ times -> once.
  out = out.replace(/(\b[^।.!?]{2,40}?)(?:\s+\1){2,}/giu, '$1');
  // When bn/hi was explicitly selected, drop a leading English
  // filler the base model sometimes prepends; never touch content.
  if (code === 'bn' || code === 'hi' || code === 'ar') {
    out = out.replace(/^(?:um+|uh+|okay|so)[,\s]+(?=[\u0980-\u09FF\u0900-\u097F\u0600-\u06FF])/iu, '');
  }
  return out;
}
export function cleanWhisperCues<T extends { text: string }>(cues: readonly T[], code = 'auto'): T[] {
  const seen: string[] = [];
  const out: T[] = [];
  for (const cue of cues) {
    const text = cleanWhisperText(cue.text, code);
    if (!text) continue;
    // Drop exact consecutive duplicates (chunk-boundary repeats).
    if (seen[seen.length - 1] === text) continue;
    seen.push(text);
    out.push({ ...cue, text });
  }
  return out;
}

/** Split long segment cues on sentence boundaries for correct SRT:
 * timing stays inside the original segment (audio sync untouched),
 * split proportionally to text length, no sentence dropped/merged. */
export function splitWhisperCuesForSrt<T extends { startSec: number; endSec: number; text: string }>(
  cues: readonly T[], maxChars = 84,
): T[] {
  const out: T[] = [];
  for (const cue of cues) {
    const sentences = cue.text.split(/(?<=[।॥.!?؟])\s+/u).map(x => x.trim()).filter(Boolean);
    const parts: string[] = [];
    for (const sentence of sentences.length ? sentences : [cue.text]) {
      if (sentence.length <= maxChars) { parts.push(sentence); continue; }
      const words = sentence.split(/\s+/u); let line = '';
      for (const w of words) {
        if (line && (line + ' ' + w).length > maxChars) { parts.push(line); line = w; }
        else line = line ? line + ' ' + w : w;
      }
      if (line) parts.push(line);
    }
    if (parts.length <= 1) { out.push(cue); continue; }
    const total = parts.reduce((n, x) => n + x.length, 0) || 1;
    let cursor = cue.startSec;
    parts.forEach((text, i) => {
      const end = i === parts.length - 1 ? cue.endSec
        : Number((cursor + (cue.endSec - cue.startSec) * text.length / total).toFixed(3));
      out.push({ ...cue, startSec: Number(cursor.toFixed(3)), endSec: end, text });
      cursor = end;
    });
  }
  return out;
}
