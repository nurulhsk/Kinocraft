/**
 * Optional Qwen2.5-0.5B local director (owner-approved check,
 * 2026-12-22; removable if it does not work).
 *
 * OFF by default. Nothing downloads until the user enables it in
 * PulseCut; then the quantized model (~483 MB q4f16) is fetched once
 * and runs entirely on-device in a worker (qwenDirector.worker.ts,
 * same CDN Transformers.js pattern as inbuilt Whisper — no bundle
 * cost, no external AI API, script never leaves the device).
 * Toggle off = worker terminated, model cache entries deleted,
 * rule-based direction exactly as before. Any failure, timeout or
 * invalid JSON falls back to rules; generation never blocks on Qwen.
 *
 * This module is pure: prompt building, strict validation of the
 * model's JSON, and mapping direction onto camera/illustration hints.
 */

export type QwenCamera = 'locked' | 'zoom-in' | 'zoom-out' | 'slide-down' | 'slide-up' | 'slide-side';

export interface QwenSceneDirection {
  index: number;
  /** What the sentence actually means, in context of the whole script. */
  meaning: string;
  emotion: string;
  intention: string;
  /** Concrete visual subject to draw. */
  subject: string;
  setting: string;
  style: string;
  camera: QwenCamera;
}

export const QWEN_MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';
export const QWEN_MODEL_SIZE_MB = 483;
export const QWEN_ENABLED_KEY = 'kinocraft.qwenDirector.enabled';

const CAMERAS = new Set<QwenCamera>(['locked', 'zoom-in', 'zoom-out', 'slide-down', 'slide-up', 'slide-side']);
const clean = (v: unknown, max = 160): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Whole script in once; one compact JSON object per scene out. */
export function buildQwenPrompt(captions: readonly string[]): { system: string; user: string } {
  const lines = captions.map((c, i) => `${i + 1}. ${c.trim()}`).join('\n');
  return {
    system:
      'You are a film director for flat vector explainer videos. Read the WHOLE script first: ' +
      'story arc, continuity of place and subject, what each sentence means in context — not word by word. ' +
      'Reply with ONLY a JSON array, no markdown, no explanation. One object per numbered sentence, in order, ' +
      'with exactly these keys: "meaning" (what it means in the story), "emotion", "intention" ' +
      '(statement/question/warning/reveal/contrast/cause/conclusion/negation/metaphor), ' +
      '"subject" (one concrete thing to draw), "setting" (where), "style" (visual style fitting this script), ' +
      '"camera" (locked/zoom-in/zoom-out/slide-down/slide-up/slide-side). ' +
      'Camera moves only where meaning earns it; most scenes are "locked". Never invent facts, numbers or names not in the script. ' +
      'Example for 2 sentences: [{"meaning":"A farmer starts work at dawn","emotion":"calm","intention":"statement","subject":"farmer with plough","setting":"green field at sunrise","style":"warm earthy flat vector","camera":"locked"},' +
      '{"meaning":"Rain threatens the crop","emotion":"worry","intention":"warning","subject":"dark storm cloud","setting":"field under grey sky","style":"stark flat vector","camera":"zoom-in"}]',
    user: `Script (${captions.length} sentences):\n${lines}\n\nJSON array of ${captions.length} objects:`,
  };
}

/**
 * Strict validation. Returns null on anything unusable — caller then
 * uses rule-based direction. Accepts a bare array or {"scenes":[...]}.
 * Scene count must match exactly; every field must be present text;
 * camera must be a known enum (unknown -> locked, not failure).
 */
export function parseQwenDirection(raw: unknown, expected: number): QwenSceneDirection[] | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start < 0 || end <= start) return null;
    try { data = JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    data = (data as Record<string, unknown>).scenes;
  }
  if (!Array.isArray(data) || data.length !== expected || expected === 0) return null;
  const out: QwenSceneDirection[] = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i] as Record<string, unknown> | null;
    if (!row || typeof row !== 'object') return null;
    const meaning = clean(row.meaning);
    const subject = clean(row.subject, 80);
    const setting = clean(row.setting, 80);
    if (!meaning || !subject || !setting) return null;
    const cameraRaw = clean(row.camera, 20).toLowerCase().replace(/[\s_]+/g, '-') as QwenCamera;
    out.push({
      index: i,
      meaning,
      emotion: clean(row.emotion, 40) || 'neutral',
      intention: clean(row.intention, 40).toLowerCase() || 'statement',
      subject,
      setting,
      style: clean(row.style, 80) || 'flat vector illustration',
      camera: CAMERAS.has(cameraRaw) ? cameraRaw : 'locked',
    });
  }
  return out;
}

/** Illustration hint fed to the hero matcher (subject + setting + style). */
export function qwenVisualHint(d: QwenSceneDirection): string {
  return `${d.subject} in ${d.setting}, ${d.style}`;
}

export interface QwenCameraMotion {
  enabled: true;
  easing: 'smooth';
  start: number;
  end: number;
  from: { x: number; y: number; zoom: number };
  to: { x: number; y: number; zoom: number };
}

/** Camera enum -> whole-frame move. Locked = undefined (no camera). */
export function qwenCameraMotion(camera: QwenCamera): QwenCameraMotion | undefined {
  const base = { enabled: true as const, easing: 'smooth' as const, start: 0, end: 100 };
  switch (camera) {
    case 'zoom-in': return { ...base, from: { x: 50, y: 50, zoom: 1.02 }, to: { x: 50, y: 49, zoom: 1.13 } };
    case 'zoom-out': return { ...base, from: { x: 50, y: 49, zoom: 1.13 }, to: { x: 50, y: 50, zoom: 1.03 } };
    case 'slide-down': return { ...base, from: { x: 50, y: 45, zoom: 1.10 }, to: { x: 50, y: 55, zoom: 1.17 } };
    case 'slide-up': return { ...base, from: { x: 50, y: 55, zoom: 1.17 }, to: { x: 50, y: 45, zoom: 1.10 } };
    case 'slide-side': return { ...base, from: { x: 45, y: 50, zoom: 1.14 }, to: { x: 55, y: 50, zoom: 1.17 } };
    default: return undefined;
  }
}
