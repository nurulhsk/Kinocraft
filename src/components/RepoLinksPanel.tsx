import { useEffect, useMemo, useState } from 'react';
import type { Scene } from '../types/studio';
import {
  AGENT_ROLES, CAMERA_PRESETS, OPTIONAL_GPU_ADAPTER, OPTIONAL_VIDEO_MODEL_ADAPTER,
  PRODUCTION_PIPELINE, REPO_LINK_CAPABILITIES, applyCameraTransitionPlan, cameraPresetFor, combinedProductionPlan, consistencyBible,
  cueTransitionPlan, diagramKindFor, fixQualityIssues, formatTemplate, hookScores, keywordAnchor,
  motionSpecMarkdown, qualityGateSummary, shortsPlan, storyboardShots, templateForTopic,
  translationMemory, variantPlan,
} from '../optional/repoLinks';

/**
 * Repo-link tools (owner 2026-12-23): the 16 repos Alisha sent,
 * wired one by one into this non-PulseCut panel. Plans read the
 * current scenes; Apply/Fix hand new scenes to the editor's normal
 * undoable update. PulseCut scene building is never touched.
 * Each tool is opt-in by toggle, and the owner's toggle choices
 * are remembered on this device between visits.
 */
const TOGGLE_KEY = 'kinocraft.repoTools.on.v1';
function loadToggles(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(TOGGLE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const known = new Set(REPO_LINK_CAPABILITIES.map(c => c.repo));
    return Object.fromEntries(
      Object.entries(parsed).filter(([repo, v]) => known.has(repo) && v === true),
    ) as Record<string, boolean>;
  } catch {
    return {};
  }
}
export function RepoLinksPanel({ scenes, onApplyScenes }: {
  scenes: Scene[];
  onApplyScenes?: (scenes: Scene[]) => void;
}) {
  const [on, setOn] = useState<Record<string, boolean>>(loadToggles);
  useEffect(() => {
    try { localStorage.setItem(TOGGLE_KEY, JSON.stringify(on)); } catch { /* storage unavailable */ }
  }, [on]);
  const [approved, setApproved] = useState(false);
  const [applied, setApplied] = useState(false);
  const [gate, setGate] = useState('');
  const captions = useMemo(() => scenes.map(s => s.caption), [scenes]);

  const output = (repo: string): string => {
    switch (repo) {
      case 'rediumvex/ai-video-generator-claude':
        return scenes.map((s, i) => `Scene ${i + 1}: camera ${cameraPresetFor(s.caption).id} (${cameraPresetFor(s.caption).when}), hold ${cameraPresetFor(s.caption).hold}s`).join('\n')
          + `\nPresets: ${CAMERA_PRESETS.map(p => p.id).join(', ')}\nFormat: ${formatTemplate(captions).id} — ${formatTemplate(captions).beats.join(' > ')}`;
      case 'digitalsamba/agent-video-toolkit':
        return cueTransitionPlan(scenes).map(p => `Scene ${p.scene}: cues ${p.cues.map(c => `${c.name}@f${c.frame}`).join(' ')}${p.transitionIn ? ` | in: ${p.transitionIn.id} ${p.transitionIn.duration}s` : ''}`).join('\n');
      case 'paperclipai/paperclip':
        return `Roles: ${AGENT_ROLES.join(' > ')}\nOwner approval gate: ${approved ? 'APPROVED by owner' : 'waiting for owner approval'}`;
      case 'tt-a1i/archify':
        return scenes.map((s, i) => `Scene ${i + 1}: diagram ${diagramKindFor(s.caption, i)}`).join('\n');
      case 'code-yeongyu/oh-my-openagent':
        return `Verify-and-retry (idea only): check preview muted; if a scene fails, retry that scene gentler, keep the rest.\nScenes to verify: ${scenes.length}`;
      case 'heygen-com/hyperframes':
        return `Deterministic frame timing at 60fps:\n` + cueTransitionPlan(scenes).map(p => `Scene ${p.scene}: ${p.cues.map(c => `${c.name}=frame ${c.frame}`).join(', ')}`).join('\n');
      case 'OpenMontageInc/OpenMontage':
        return PRODUCTION_PIPELINE.map(s => `${s.label} — gate: ${s.gate}`).join('\n');
      case 'hypit-ai/hypit':
        return scenes.map((s, i) => { const a = keywordAnchor(s.caption, s.duration); return `Scene ${i + 1}: visual lands on "${a.word}" at ${a.atSec}s (frame ${a.frame})`; }).join('\n')
          + `\nVariants: ${variantPlan(scenes).map(v => `${v.aspect} (${v.reframe})`).join(' | ')}`;
      case 'ATH-MaaS/Pixelle-Video': {
        const t = templateForTopic(captions);
        return `Topic template: ${t.kind}\nProvider slot: ${t.provider} (external provider required: ${t.externalProviderRequired ? 'yes' : 'no'})`;
      }
      case 'HBAI-Ltd/Toonflow-app': {
        const b = consistencyBible(scenes);
        return `Recurring subjects: ${b.recurringSubjects.join(', ') || 'none yet'}\nPalette lock: ${b.paletteLock.join(', ')}\nCards: ${b.cards.map(c => `#${c.scene} ${c.layers} layers`).join(' | ')}`;
      }
      case 'nexu-io/openmotion':
        return motionSpecMarkdown(scenes);
      case 'duixcom/Duix-Avatar':
        return `Talking-avatar adapter: ${OPTIONAL_GPU_ADAPTER.enabled ? 'on' : 'OFF'} — requires ${OPTIONAL_GPU_ADAPTER.requires}. Fallback: ${OPTIONAL_GPU_ADAPTER.fallback}.`;
      case 'krillinai/OpenCreator': {
        const m = translationMemory(scenes);
        return `Glossary (${m.glossary.length} terms): ${m.glossary.map(g => g.term).join(', ') || 'none yet'}\nDubbing: ${m.dubbingTemplate}`;
      }
      case 'HKUDS/ViMax':
        return storyboardShots(scenes).map(s => `Scene ${s.scene}: ${s.shot} shot, camera ${s.camera} — ${s.subject}`).join('\n');
      case 'zai-org/CogVideo':
        return `Text/image-to-video adapter: ${OPTIONAL_VIDEO_MODEL_ADAPTER.enabled ? 'on' : 'OFF'} — requires ${OPTIONAL_VIDEO_MODEL_ADAPTER.requires}. Fallback: ${OPTIONAL_VIDEO_MODEL_ADAPTER.fallback}.`;
      case 'mutonby/openshorts':
        return `Top hooks: ${hookScores(scenes).slice(0, 3).map(h => `scene ${h.scene} (score ${h.score})`).join(', ')}\n`
          + shortsPlan(scenes).map(p => `Scene ${p.scene}: clip ${p.clipSec}s, ${p.reframe}`).join('\n');
      default:
        return '';
    }
  };

  const download = (repo: string) => {
    const blob = new Blob([output(repo)], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${repo.split('/')[1]}-plan.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const selected = REPO_LINK_CAPABILITIES.filter(cap => on[cap.repo]);
  const setAll = (value: boolean) =>
    setOn(Object.fromEntries(REPO_LINK_CAPABILITIES.map(cap => [cap.repo, value])));
  const downloadCombined = () => {
    const text = combinedProductionPlan(
      selected.map(cap => ({ repo: cap.repo, capability: cap.capability, plan: output(cap.repo) })),
      scenes.length,
    );
    const blob = new Blob([text], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'kinocraft-combined-production-plan.md'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const btn = 'rounded-lg border border-white/20 px-2.5 py-1.5 text-xs disabled:opacity-40';
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-400">
        The 16 repo tools, wired one by one. They read your current scenes only —
        PulseCut scene building is not touched. Turn a tool on to see its plan.
      </p>
      {scenes.length > 0 && (
        <div aria-label="Storyboard" className="flex gap-2 overflow-x-auto pb-1">
          {storyboardShots(scenes).map((shot, i) => (
            <div key={scenes[i].id} className="w-36 shrink-0 rounded-xl border border-white/10 bg-black/20 p-2.5">
              <div className="flex items-center justify-between text-[11px] text-gray-400">
                <span className="font-semibold text-gray-200">Scene {shot.scene}</span>
                <span>{scenes[i].duration.toFixed(1)}s</span>
              </div>
              <p className="mt-1 line-clamp-2 min-h-8 text-xs text-gray-100">
                {scenes[i].caption || '(no caption)'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                {shot.shot} shot · {cameraPresetFor(scenes[i].caption).id}
                <br />
                {i === 0 ? 'opens the video' : `in: ${scenes[i].transition}`} · {scenes[i].elements.filter(e => !e.hidden).length} layers
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-gray-300">{selected.length} of 16 on</span>
        <button className={btn} onClick={() => setAll(true)}>Turn all on</button>
        <button className={btn} onClick={() => setAll(false)}>Turn all off</button>
        <button className={btn} disabled={!selected.length} onClick={downloadCombined}>
          Download combined plan
        </button>
        {onApplyScenes && (
          <button
            className={btn}
            disabled={!scenes.length}
            onClick={() => { onApplyScenes(applyCameraTransitionPlan(scenes)); setApplied(true); }}
          >
            Apply camera, transitions + layer timing
          </button>
        )}
        <button className={btn} onClick={() => setGate(qualityGateSummary(scenes))}>
          Check scenes (quality gate)
        </button>
        {onApplyScenes && (
          <button
            className={btn}
            disabled={!scenes.length}
            onClick={() => {
              const fixed = fixQualityIssues(scenes);
              onApplyScenes(fixed);
              setGate(qualityGateSummary(fixed));
            }}
          >
            Fix safe issues
          </button>
        )}
      </div>
      {gate && (
        <pre role="status" className={`whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-xs ${gate.includes('PASS') ? 'text-emerald-300' : 'text-amber-200'}`}>
          {gate}
        </pre>
      )}
      {applied && (
        <p role="status" className="text-xs text-emerald-300">
          Applied to {scenes.length} scenes — camera, transitions and layer timing updated. Undo in the editor brings the old ones back.
        </p>
      )}
      {REPO_LINK_CAPABILITIES.map(cap => (
        <div key={cap.repo} className="rounded-xl border border-white/10 bg-black/20 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={!!on[cap.repo]}
                onChange={e => setOn(prev => ({ ...prev, [cap.repo]: e.target.checked }))} />
              {cap.repo}
            </label>
            <span className="text-[11px] text-gray-400">{cap.licence}</span>
            {on[cap.repo] && <button className={btn} onClick={() => download(cap.repo)}>Download plan</button>}
            {cap.repo === 'paperclipai/paperclip' && on[cap.repo] && (
              <button className={btn} onClick={() => setApproved(v => !v)}>
                {approved ? 'Withdraw approval' : 'Owner approve'}
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-400">{cap.capability}</p>
          {on[cap.repo] && (
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-xs text-gray-100">
              {scenes.length ? output(cap.repo) : 'No scenes yet — build scenes first, then this tool reads them.'}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}
