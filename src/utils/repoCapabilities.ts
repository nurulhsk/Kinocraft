import type { Scene } from '../types/studio';
/**
 * Capabilities chosen from every repo Alisha sent (2026-12-23),
 * reimplemented as original Kinocraft code. Licence handling:
 * MIT/Apache ideas with notices in NOTICE; AGPL (OpenMontage),
 * Sustainable Use (oh-my-openagent) and custom licences (Hypit,
 * Duix) are ideas only — no code copied, bundled or embedded.
 */
export interface ProductionStage { id: string; label: string; gate: string }
/** OpenMontage idea: explicit production pipeline with quality gates. */
export const PRODUCTION_PIPELINE: ProductionStage[] = [
  { id: 'research', label: 'Understand whole script', gate: 'arc + continuity known' },
  { id: 'storyboard', label: 'Storyboard scenes', gate: 'one idea per scene, muted-readable' },
  { id: 'assets', label: 'Prepare layers/assets', gate: 'matched to scene, nothing invented' },
  { id: 'edit', label: 'Cue-timed edit', gate: 'transitions earned, layers staggered' },
  { id: 'verify', label: 'Verify preview', gate: 'quality gate pass or retry gentler' },
  { id: 'publish', label: 'Export/publish', gate: 'owner approval' },
];
/** Toonflow idea (MIT post-v1.1.8): storyboard + character/world
 *  consistency bible + canvas cards, so recurring subjects stay same. */
export function consistencyBible(scenes: Scene[]) {
  const words = new Map<string, number>();
  for (const s of scenes) for (const w of s.caption.toLowerCase().match(/[a-z]{4,}/g) ?? [])
    words.set(w, (words.get(w) ?? 0) + 1);
  const recurring = [...words].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
  const palette = [...new Set(scenes.map(s => s.backgroundColor))];
  return { recurringSubjects: recurring, paletteLock: palette,
    cards: scenes.map((s, i) => ({ scene: i + 1, caption: s.caption, transition: s.transition,
      layers: s.elements.filter(e => !e.hidden).length })) };
}
/** Hypit idea (custom licence, ideas only): word-anchored timing —
 *  a visual cue lands when its anchor word is spoken. */
export function wordAnchor(caption: string, duration: number, anchor?: RegExp) {
  const words = caption.split(/\s+/).filter(Boolean);
  const idx = anchor ? words.findIndex(w => anchor.test(w)) : words.findIndex(w => /\d/.test(w));
  const at = idx < 0 ? 0.35 : Math.min(duration - 0.5, Math.max(0.15, duration * (idx + 0.5) / Math.max(words.length, 1)));
  return { word: idx < 0 ? null : words[idx], atSec: +at.toFixed(3), frame: Math.round(at * 60) };
}
/** Pixelle idea (Apache-2.0): topic -> script/provider template choice.
 *  Provider is a slot, never a hard dependency; local rules default. */
export function templateForTopic(captions: readonly string[]) {
  const text = captions.join(' ').toLowerCase();
  const kind = /meter|depth|ocean|space|planet|science/.test(text) ? 'journey-explainer'
    : /money|price|market|business|growth/.test(text) ? 'data-story'
    : /village|home|mother|story|once/.test(text) ? 'narrative-world' : 'typographic-explainer';
  return { kind, provider: 'local-qwen-or-rules', externalProviderRequired: false };
}
/** OpenMotion idea (Apache-2.0): a Motion.md-style spec that can
 *  remake the same motion deterministically from text. */
export function motionSpecMarkdown(scenes: Scene[]): string {
  const lines = ['# Motion spec (Kinocraft, deterministic remake)', 'fps: 60', ''];
  scenes.forEach((s, i) => {
    lines.push(`## Scene ${i + 1} — ${s.duration.toFixed(2)}s`,
      `caption: ${s.caption}`,
      `transition-in: ${i === 0 ? 'none' : `${s.transition} ${s.transitionDuration ?? 0.55}s (${s.transitionReason ?? 'smart'})`}`,
      `layers: ${s.elements.filter(e => !e.hidden).map(e => `${e.label}@${(e.delay || 0).toFixed(2)}s`).join(' | ')}`, '');
  });
  return lines.join('\n');
}
/** Duix idea (custom licence, heavy GPU): optional adapter slot only.
 *  Disabled by default; Kinocraft never requires it. */
export const OPTIONAL_GPU_ADAPTER = { id: 'optional-heavy-gpu-avatar', enabled: false,
  requires: 'owner opt-in + suitable GPU', fallback: 'local engines carry the scene' } as const;
/** OpenCreator idea (Apache-2.0): translation/dubbing templates with
 *  memory — a glossary that keeps names/terms consistent across scenes.
 *  Template/memory only; no external dubbing service is required. */
export function translationMemory(scenes: Scene[], targetLang = 'owner-choice') {
  const bible = consistencyBible(scenes);
  return { targetLang, glossary: bible.recurringSubjects.map(term => ({ term, keep: 'same spelling/pronunciation every scene' })),
    dubbingTemplate: 'caption-timed lines, word anchors preserved, owner voice choice' };
}
/** ViMax idea (MIT): storyboard shot list before generation —
 *  shot size, camera and subject per scene, checked before render. */
export function storyboardShots(scenes: Scene[]) {
  return scenes.map((s, i) => ({ scene: i + 1,
    shot: /mars|planet|everest|mountain/.test(s.caption.toLowerCase()) ? 'wide' : i % 3 === 2 ? 'close' : 'medium',
    camera: s.cameraMotion ? 'directed' : 'locked-with-layer-motion',
    subject: s.caption.split(/\s+/).slice(0, 6).join(' ') }));
}
/** CogVideo 2B (Apache-2.0, heavy GPU): optional adapter slot only,
 *  disabled by default, never required on Vega 8. */
export const OPTIONAL_VIDEO_MODEL_ADAPTER = { id: 'optional-cogvideo-2b', enabled: false,
  requires: 'owner opt-in + heavy GPU', fallback: 'local engines' } as const;
/** OpenShorts idea (MIT, core only; cloud excluded): clip, reframe
 *  and caption plan for short-form cuts from a long scene list. */
export function shortsPlan(scenes: Scene[]) {
  return scenes.map((s, i) => ({ scene: i + 1, clipSec: +Math.min(s.duration, 12).toFixed(2),
    reframe: '9:16 safe centre, headline + subject kept in frame', captions: 'word-anchored, caption design untouched' }));
}
/** Paperclip idea (MIT): roles + approval gate around autonomous work. */
export const AGENT_ROLES = ['director-qwen', 'editor-engines', 'qa-gate', 'publisher-owner-approval'] as const;
export function repoCapabilitySummary(scenes: Scene[]): string {
  const bible = consistencyBible(scenes);
  const tpl = templateForTopic(scenes.map(s => s.caption));
  return `pipeline ${PRODUCTION_PIPELINE.map(s => s.id).join('>')}; template ${tpl.kind} (${tpl.provider}); ` +
    `consistency recurring=[${bible.recurringSubjects.join(',')}] palette=${bible.paletteLock.length}; ` +
    `translation-memory ${translationMemory(scenes).glossary.length} terms; roles ${AGENT_ROLES.join('/')}; gpu-adapter off-optional; video-model off-optional; storyboard ${storyboardShots(scenes).length} shots; shorts-plan ${shortsPlan(scenes).length} clips (cloud excluded)`;
}
