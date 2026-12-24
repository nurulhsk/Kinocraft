import { useEffect, useMemo, useState } from 'react';
import type { Scene } from '../types/studio';
import {
  AGENT_ROLES, CAMERA_PRESETS,
  PRODUCTION_PIPELINE, REPO_LINK_CAPABILITIES, cameraPresetFor, combinedProductionPlan, consistencyBible,
  cueTransitionPlan, diagramKindFor, enhanceGeneratedScenes, fixQualityIssues, formatTemplate, hookScores, keywordAnchor,
  directAutoVideo, directorStepsText, DIRECTOR_BUILD, motionSpecMarkdown, qualityGateSummary, shortsPlan, storyboardShots, templateForTopic,
  translationMemory, variantPlan,
} from '../optional/repoLinks';

/**
 * Repo-link tools (owner 2026-12-23): the 14 working repos Alisha sent (Duix/CogVideo removed),
 * wired one by one into this non-PulseCut panel. Plans read the
 * current scenes; Apply/Fix hand new scenes to the editor's normal
 * undoable update. PulseCut scene building is never touched.
 * No ON/OFF (owner 2026-12-23): every tool is direct — its plan
 * is shown straight away, nothing to switch on first.
 */
export function RepoLinksPanel({ scenes, onApplyScenes }: {
  scenes: Scene[];
  onApplyScenes?: (scenes: Scene[], meta?: { aspectRatio: '16:9' | '9:16' | '1:1'; audioTrackId: string; title: string }) => void;
}) {
  const [approved, setApproved] = useState(false);
  const [applied, setApplied] = useState(false);
  const [gate, setGate] = useState('');
  const [autoTitle, setAutoTitle] = useState('সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলে কী হবে?');
  const [autoScript, setAutoScript] = useState(
    'সমুদ্রের নিচে এভারেস্ট ডুবিয়ে দিলেও তার চূড়া পানির প্রায় দুই কিলোমিটার নিচে থাকবে। আরও নিচে নামলে লাল আলো হারিয়ে যায়, চারদিকে শুধু গভীর অন্ধকার আর অদ্ভুত আলো। সেই অন্ধকারেই আছে টাইটানিকের ধ্বংসাবশেষ, আর চ্যালেঞ্জার ডিপের গভীরতম খাদ।',
  );
  const [autoAspect, setAutoAspect] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  // Seed must never reset to the same first result on reload
  // (owner 2026-12-24: refreshed and still "as it is"): random per
  // load + a stored run counter, previous world remembered.
  const [runSeed, setRunSeed] = useState(() => Math.floor(Math.random() * 100000) + 2);
  const [runCount, setRunCount] = useState(() => { try { return Number(localStorage.getItem('kinocraft-director-runs') || 0); } catch { return 0; } });
  const [lastWorld, setLastWorld] = useState<string | undefined>(() => { try { return localStorage.getItem('kinocraft-director-world') || undefined; } catch { return undefined; } });
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => { // stale-tab guard: if live index points to a newer bundle, say so loudly
    fetch('/', { cache: 'no-store' }).then(r => r.text()).then(html => {
      const live = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0];
      const mine = [...document.querySelectorAll('script[src]')].map(e => e.getAttribute('src') || '').find(x => /assets\/index-/.test(x));
      if (live && mine && !mine.includes(live)) setUpdateReady(true);
    }).catch(() => {});
  }, []);
  const directed = useMemo(() => directAutoVideo(autoTitle, autoScript, autoAspect, runSeed), [autoTitle, autoScript, autoAspect, runSeed]);
  const autoPlan = directed.plan;
  const [directedMsg, setDirectedMsg] = useState('');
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
      case 'krillinai/OpenCreator': {
        const m = translationMemory(scenes);
        return `Glossary (${m.glossary.length} terms): ${m.glossary.map(g => g.term).join(', ') || 'none yet'}\nDubbing: ${m.dubbingTemplate}`;
      }
      case 'HKUDS/ViMax':
        return storyboardShots(scenes).map(s => `Scene ${s.scene}: ${s.shot} shot, camera ${s.camera} — ${s.subject}`).join('\n');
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

  const selected = REPO_LINK_CAPABILITIES;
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
        The 14 repo tools, wired one by one and integrated with PulseCut and the
        other engines: when they build scenes, the tools fill only the gaps
        (camera, earned transition, layer timing) — PulseCut's own logic and
        choices are never changed. Every tool is direct — no ON/OFF.
      </p>
      <div aria-label="Auto-video pipeline" className="rounded-xl border border-emerald-400/30 bg-black/20 p-3">
        <p className="text-sm font-semibold">Kinocraft Director — title / script / SRT to finished video</p>
        <p className="mt-1 rounded-lg bg-emerald-500/20 px-2 py-1.5 text-sm font-bold text-emerald-200">{DIRECTOR_BUILD} · run #{runCount + 1} · world: {autoPlan.designWorld.name}</p>
        <p className="text-[11px] text-gray-500">Every Make press gives a visibly different first scene — different design world, layout side and objects, even for the same script.</p>
        {updateReady && <button className="mt-2 w-full rounded-lg bg-amber-400 px-3 py-2 text-sm font-bold text-black" onClick={() => location.reload()}>New Kinocraft version is live — tap to reload and get it</button>}
        <p className="mt-1 text-xs text-gray-400">
          Kinocraft itself directs: understands the whole script, chooses a
          design world for THIS script (editorial, chalkboard, Swiss,
          storybook, cinematic, sticker, blueprint, nature… — never one
          copied style for every video), designs each scene by meaning on
          one layout grid, decides word / phrase / line timing, plans BGM +
          SFX ducked under voice, then quality-checks every scene. Paste an
          SRT to keep its timings.
        </p>
        <div className="mt-2 flex gap-2" role="group" aria-label="Auto-video aspect">
          {(['16:9', '9:16', '1:1'] as const).map(a => (
            <button key={a} className={btn + (autoAspect === a ? ' bg-[#374151]' : '')} onClick={() => setAutoAspect(a)}>
              {a}{a === '16:9' ? ' horizontal' : a === '9:16' ? ' vertical' : ' square'}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-400">Aspect is your choice — each frame is composed natively for itself, never converted from another frame.</p>
        <input
          aria-label="Auto-video title"
          className="mt-2 w-full rounded-lg border border-white/20 bg-black/40 px-2.5 py-1.5 text-sm"
          value={autoTitle}
          onChange={e => { setAutoTitle(e.target.value); setDirectedMsg(''); }}
        />
        <textarea
          aria-label="Auto-video script"
          className="mt-2 w-full rounded-lg border border-white/20 bg-black/40 px-2.5 py-1.5 text-sm"
          rows={3}
          value={autoScript}
          onChange={e => { setAutoScript(e.target.value); setDirectedMsg(''); }}
        />
        <div className="mt-2 space-y-2">
          {autoPlan.scenes.map(s => (
            <div key={s.scene} className="rounded-lg bg-black/40 p-2.5 text-xs">
              <p className="font-semibold text-gray-100">
                Scene {s.scene} · {s.grammar} · {s.granularity} level · {s.startSec}s · {s.durationSec}s
              </p>
              <p className="mt-0.5 text-gray-200">{s.line}</p>
              <p className="mt-0.5 text-gray-400">Why: {s.grammarReason}. Timing: {s.granularityReason}. Background: {s.background}. {s.audioCues.join(' · ')}</p>
            </div>
          ))}
        </div>
        <pre aria-label="Director steps" className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-2.5 text-[11px] leading-relaxed text-emerald-200">{directorStepsText(directed)}</pre>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            className={btn + ' bg-emerald-700 font-semibold text-white'}
            disabled={!onApplyScenes}
            onClick={() => {
              if (!autoTitle.trim() || !autoScript.trim()) {
                setDirectedMsg('Write a title and a script first — then press Make video in Kinocraft.');
                return;
              }
              if (!directed.scenes.length) {
                setDirectedMsg('No scenes could be made from that script. Add a full sentence and try again.');
                return;
              }
              const freshSeed = Math.floor(Math.random() * 100000) + 2;
              const nextCount = runCount + 1;
              const fresh = directAutoVideo(autoTitle, autoScript, autoAspect, freshSeed, lastWorld);
              setRunSeed(freshSeed); setRunCount(nextCount); setLastWorld(fresh.plan.designWorld.id);
              try { localStorage.setItem('kinocraft-director-runs', String(nextCount)); localStorage.setItem('kinocraft-director-world', fresh.plan.designWorld.id); } catch {}
              setDirectedMsg(`Building ${fresh.scenes.length} new scenes (run #${nextCount}, ${fresh.plan.designWorld.name} — different from last time)… opening them in the editor. Press Make again for another different version.`);
              onApplyScenes?.(fresh.scenes, { aspectRatio: autoAspect, audioTrackId: fresh.plan.audio.trackId, title: autoTitle.trim() });
            }}
          >
            Make video in Kinocraft
          </button>
          <span className="text-xs text-gray-400">Total about {autoPlan.totalSec}s · BGM {autoPlan.audio.trackId}</span>
        </div>
        {directedMsg && <p role="status" className="mt-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-sm font-semibold text-amber-200">{directedMsg}</p>}
      </div>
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
        <button className={btn} onClick={downloadCombined}>
          Download combined plan
        </button>
        {onApplyScenes && (
          <button
            className={btn}
            disabled={!scenes.length}
            onClick={() => { onApplyScenes(enhanceGeneratedScenes(scenes).scenes); setApplied(true); }}
          >
            Make scenes different (colour, frame, camera, transition)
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
          Applied to {scenes.length} scenes — each scene now has its own colour, frame, camera and transition. Undo in the editor brings the old ones back.
        </p>
      )}
      {REPO_LINK_CAPABILITIES.map(cap => (
        <div key={cap.repo} className="rounded-xl border border-white/10 bg-black/20 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{cap.repo}</span>
            <span className="text-[11px] text-gray-400">{cap.licence}</span>
            <button className={btn} onClick={() => download(cap.repo)}>Download plan</button>
            {cap.repo === 'paperclipai/paperclip' && (
              <button className={btn} onClick={() => setApproved(v => !v)}>
                {approved ? 'Withdraw approval' : 'Owner approve'}
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-400">{cap.capability}</p>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-xs text-gray-100">
            {scenes.length ? output(cap.repo) : 'No scenes yet — build scenes first, then this tool reads them.'}
          </pre>
        </div>
      ))}
    </div>
  );
}
