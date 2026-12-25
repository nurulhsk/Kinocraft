/**
 * KinoAgent host glue (owner 2026-12-24: local agent inside
 * Kinocraft, "Qwen কে intelligent বানাও", result first).
 *
 * kinoAgent.ts is the pure brain shell (observe/decide/validate/
 * act/check, no imports). This file is its hands in the real app:
 *  - art fill: a layer the agent adds ("add a lighthouse") gets
 *    real transparent object art — PulseCut subject library first
 *    (instant, no model), VectorForge/Qwen only for beyond-library
 *    subjects, sequential (one small model on 8GB).
 *  - BGM apply: agent mood/volume/off onto BackgroundMusicConfig
 *    WITHOUT overwriting her manualChoice unless she commanded it
 *    herself (a typed command IS her choice; a model suggestion is
 *    not).
 *  - rebuild: the agent runs PulseCut itself (App direction +
 *    bridge over the whole timeline for continuity), then only
 *    the requested scene(s) are spliced back — she is never told
 *    to go press Build Scenes herself.
 * Manual layers are never touched here either: art fill only
 * fills brand-new agent layers that have no image yet.
 */
import type { BackgroundMusicConfig, CanvasElement, Scene } from '../types/studio';
import { subjectArtSvg, subjectsForCaption } from '../optional/repoLinks/subjectVisual';
import { isManualLayer, type AgentRunResult } from './kinoAgent';

const svgUrl = (svg: string) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

/** Object name the agent asked for, from its layer label. */
export const agentObjectName = (label: string): string =>
  label.replace(/^Director subject visual:\s*/i, '').trim();

/** A layer the agent just added and still needs art for. */
export const needsAgentArt = (el: CanvasElement): boolean =>
  el.type === 'image' && !el.imageUrl && !isManualLayer(el as never) &&
  /-agent-\d+$/.test(el.id);

/** Instant library art for an object name, or null beyond-library.
 * Frameless subjectArtSvg = transparent cut-out, no baked
 * background (owner rule: object separate, background separate). */
export function libraryArtFor(objectName: string, accent = '#E8A33D', soft = '#7FB3C8'): string | null {
  const hit = subjectsForCaption(objectName)[0];
  if (!hit) return null;
  return svgUrl(subjectArtSvg(hit.kind, accent, soft, { cue: hit.cue }));
}

export interface ArtFillResult { scenes: Scene[]; filled: string[]; unfilled: string[] }

/**
 * Fill art for agent-added layers. Library first (synchronous);
 * `drawVector` (VectorForge via local Qwen) only for the rest,
 * one at a time, failures leave the layer honestly unfilled
 * (label visible in Layers, never a fake picture).
 */
export async function fillAgentArt(
  scenes: Scene[],
  opts: {
    drawVector?: (objectName: string, signal?: AbortSignal) => Promise<string | null>;
    signal?: AbortSignal;
    onProgress?: (msg: string) => void;
  } = {},
): Promise<ArtFillResult> {
  const filled: string[] = [];
  const unfilled: string[] = [];
  let next = scenes;
  const patch = (sceneIdx: number, id: string, imageUrl: string) => {
    if (next === scenes) next = scenes.slice();
    next[sceneIdx] = {
      ...next[sceneIdx],
      elements: next[sceneIdx].elements.map(el =>
        el.id === id ? { ...el, imageUrl, diagram: true, fullBleed: false } : el),
    };
  };
  const pending: { scene: number; id: string; name: string }[] = [];
  scenes.forEach((scene, i) => {
    for (const el of scene.elements) {
      if (!needsAgentArt(el)) continue;
      const name = agentObjectName(el.label);
      const art = libraryArtFor(name, el.color && el.color !== '#FFFFFF' ? el.color : undefined);
      if (art) { patch(i, el.id, art); filled.push(name); }
      else pending.push({ scene: i, id: el.id, name });
    }
  });
  for (const p of pending) {
    if (opts.signal?.aborted || !opts.drawVector) { unfilled.push(p.name); continue; }
    opts.onProgress?.(`Drawing "${p.name}" with VectorForge (local Qwen)…`);
    try {
      const url = await opts.drawVector(p.name, opts.signal);
      if (url) { patch(p.scene, p.id, url); filled.push(p.name); }
      else unfilled.push(p.name);
    } catch { unfilled.push(p.name); }
  }
  return { scenes: next, filled, unfilled };
}

/** Apply agent BGM intent. Her manualChoice is only overridden
 * when `commanded` — she typed the command herself. */
export function applyAgentBgm(
  current: BackgroundMusicConfig,
  bgm: AgentRunResult['bgm'],
  commanded: boolean,
): BackgroundMusicConfig {
  if (!bgm || (bgm.enabled === undefined && bgm.volume === undefined && !bgm.mood)) return current;
  if (current.manualChoice && !commanded) return current;
  return {
    ...current,
    enabled: bgm.enabled ?? current.enabled,
    baseVolume: bgm.volume !== undefined
      ? Math.max(0, Math.min(1, bgm.volume)) : current.baseVolume,
    // A typed command is her choice: regeneration must not undo it.
    manualChoice: commanded ? true : current.manualChoice,
  };
}

/** Apply agent caption-pill intent onto her showCaptions
 * toggle. Undefined intent leaves it exactly as she set it;
 * autonomous/repair rounds never produce one (kinoAgent). */
export function applyAgentCaptions(
  current: boolean,
  captions: AgentRunResult['captions'],
): boolean {
  return captions ?? current;
}

export interface RebuildSpliceResult { scenes: Scene[]; rebuilt: number[] }

/**
 * Splice PulseCut-rebuilt scenes back into the timeline: ONLY
 * the requested scene indices change (matched by scene id, so
 * manual-preservation length changes cannot shift the target);
 * every other scene stays the exact same object — a rebuild of
 * scene 3 must never silently re-direct scenes she did not ask
 * about. Returns which requested indices were actually replaced.
 */
export function spliceRebuiltScenes(
  current: Scene[],
  rebuiltAll: Scene[],
  requested: number[],
): RebuildSpliceResult {
  const byId = new Map(rebuiltAll.map(s => [s.id, s]));
  const rebuilt: number[] = [];
  const wanted = new Set(requested);
  const scenes = current.map((scene, i) => {
    if (!wanted.has(i) || scene.manualAdded) return scene;
    const next = byId.get(scene.id);
    if (!next || next === scene) return scene;
    rebuilt.push(i);
    return next;
  });
  return { scenes: rebuilt.length ? scenes : current, rebuilt };
}

/** One honest line for the agent bar / toast: what changed, what
 * was refused and why, what still needs her eye. No "complete".
 * `rebuilt` = scene indices PulseCut actually rebuilt for her;
 * when present the summary says so in past tense instead of
 * telling her to press Build Scenes. */
export function agentResultSummary(
  result: AgentRunResult,
  art?: ArtFillResult,
  rebuilt?: number[],
): string {
  const parts: string[] = [];
  if (result.log.length) parts.push(result.log.join(' · '));
  if (art?.filled.length) parts.push(`art: ${art.filled.join(', ')}`);
  if (art?.unfilled.length)
    parts.push(`no art yet for ${art.unfilled.join(', ')} (library cannot draw it; VectorForge needs Ollama running)`);
  if (rebuilt?.length)
    parts.push(`PulseCut rebuilt scene ${rebuilt.map(i => i + 1).join(', ')} — play it and judge`);
  else if (result.rebuildRequests.length)
    parts.push(`rebuild of scene ${result.rebuildRequests.map(r => r.scene + 1).join(', ')} did not run`);
  for (const r of result.rejected.slice(0, 2)) parts.push(`refused: ${r.reason}`);
  if (result.issues.length)
    parts.push(`${result.issues.length} check issue(s) remain — first: ${result.issues[0].message}`);
  if (result.fromCache) parts.push('(cached decision, no model wait)');
  else if (result.modelCalls) parts.push(`(local Qwen, ${result.modelCalls} call(s), unloaded after)`);
  return parts.join(' — ') || 'Nothing changed.';
}
