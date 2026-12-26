import {applyPulseFinalPhysics} from './utils/offlineMotionEngine';
import {finishOfflineAudioDirection,type PlannedOfflineAudioMix} from './utils/pulseOfflineAudioPolicy';
import {applyPulseFilmStyle,filmStyleSourceStatus,normalizePulseFilmStyle,type PulseFilmStyle} from './utils/pulseFilmStyle';
import {applySemanticMotion,applyPulseGroupSourceMotion} from './utils/semanticObjectMotion';
import {applyPulseContextActionMotion} from './utils/pulseContextActionMotion';
import {applyPulseWheelRig} from './utils/pulseWheelRig';
import {applyPulseSequentialScriptShots,applyPulseSequentialVoiceoverShots,applyPulseSourceRoleReveals} from './utils/pulseSequentialShot';
import {applyPulseGroupComparisons} from './utils/pulseGroupComparison';
import {applyPulseApproachMotion} from './utils/pulseApproachMotion';
import {applyPulseHumanReachMotion} from './utils/pulseHumanReachMotion';
import {finalizeSemanticVoiceover,type SemanticTimingInput} from './utils/semanticVisualBeats';
import { layerShortcutAction, shouldIgnoreEditorShortcut } from './utils/editorShortcuts';
import {directOfflineEditorialScenes} from './utils/offlineIntelligence';
import {assertGeneratedScenes} from './utils/pulseGenerationSafety';
import {directPulseMusic} from './utils/pulseMusicDirection';
import {enforcePulseFoleyPolicy,finalizePulseFoley} from './utils/pulseFoleyPolicy';
import {applyOfflineNarratedFoley} from './utils/pulseOfflineNarratedFoley';
import {planPulseEmotion} from './utils/pulseEmotion';
import { recordPulseCorrection } from './utils/pulsePreferences';
import { createProjectHistory, projectHistoryReducer, undoTarget, redoTarget } from './utils/projectHistory';
import {handDeleteScene,prepareGeneratedTimelineCommit,prepareVoiceoverTimelineCommit,preserveManualEdits} from './utils/pulseUiCommit';
import {applyGeneratedProjectCommit,applyHandElementPatch,duplicateHandLayer,duplicateSceneLayers,markManualFields,pasteHandLayer,placeLibraryLayer} from './utils/manualEdit';
import {claimGenBuild,GenBuildAlreadyRunning,GenBuildCancelled,genProgressIsFinal,nextGenProgress,raceGenBuild,releaseGenBuild,yieldToPaint,type GenBuildToken,type GenProgress} from './utils/genProgress';
import {GenProgressBar} from './components/GenProgressBar';
import { KinoAgentWindow } from './components/KinoAgentBar';
import { AgentDecisionCache, createOllamaAgentModel, runAgentLoop, isSelectionScopedCommand, type AgentModel } from './utils/kinoAgent';
import { agentResultSummary, applyAgentBgm, applyAgentCaptions, fillAgentArt, spliceRebuiltScenes } from './utils/kinoAgentHost';
import {enhanceGeneratedScenes} from './optional/repoLinks/pulseBridge';
import {cachedModelArt,cachedQwenPlan,diagnoseQwen,illustrateMissingSubjects,modelSubjectIsKnown,qwenPlanCoverageMessage,resolveQwenPlan,type ModelArt,type ModelScenePlan} from './optional/repoLinks/qwenModel';
import {subjectForCaption} from './optional/repoLinks/subjectVisual';
import {generateVectorGraphic} from './utils/vectorForge';
type PulseDirectorMode='offline'|'legacy-qwen';
const qwenCoverageLabel=(plan:ModelScenePlan,total:number)=>plan.lines.length>=total?`Qwen3 4B directed all ${total} scenes`:`Qwen3 4B planned ${plan.lines.length}/${total} lines, brain directed the rest — build again to resume missing lines`;
// Shared Qwen3 4B direction for any generated scenes (PulseCut
// audio flow AND script flow): plan when the local model runs,
// VectorForge art from the same model for subjects the library
// cannot draw. Absent model = brain, seamlessly, no toggle.
const qwenDirect=async(scenes:Scene[],toast:(m:string,ms?:number)=>void,aspect='16:9',progress?:(m:string,done?:number,total?:number)=>void,signal?:AbortSignal):Promise<{modelPlan:ModelScenePlan|null;modelArt:Record<number,ModelArt>;coverage:string}>=>{
  // Cached plan applies even if Ollama is not running now; the
  // live model is only needed for fresh planning/illustration.
  // Owner verdict 2026-12-24: Build Scenes pressed, 5 minutes
  // no movement seen. The progress toast lived 2.4s while a CPU
  // line takes minutes, so the screen looked dead between ticks.
  // Planning toasts now stay up until the next tick replaces
  // them, and the first one appears before any waiting starts.
  // Cache hit = no thinking happens: saying "thinking… minutes"
  // then rebuilding identical scenes read as nothing happening.
  const cacheHit=!!cachedQwenPlan(scenes.map(s=>s.caption),scenes.map(s=>s.duration),aspect);
  const startMsg=cacheHit?`Cached Qwen plan found for this exact script — rebuilding ${scenes.length} scenes with the same Qwen direction, no new thinking`:`Qwen3 4B thinking… planning ${scenes.length} scenes on your CPU — first line can take minutes`;
  // Never report done=total at the START of a stage: a cached
  // plan showed "12/12 — do not press again" over the finished
  // editor while illustration still ran behind it (Alisha
  // 2026-12-24: "scene is already built but why it is there?").
  // Bar only, no duplicate toast with the same words at the
  // bottom: one progress surface, ticking elapsed + ETA.
  progress?.(startMsg,0,scenes.length);
  const {plan:modelPlan,model:qwen,cached}=await resolveQwenPlan(scenes.map(s=>s.caption),scenes.map(s=>s.duration),{aspect,signal,onProgress:(d,t)=>{progress?.(`Qwen3 4B planning… ${d}/${t} lines done — still thinking`,d,t);}});
  // No plan: tell her the exact missing step (Ollama off vs
  // origin not allowed vs model not pulled), not a generic list.
  if(!modelPlan){if(signal?.aborted)return{modelPlan:null,modelArt:{},coverage:'stopped'};const d=await diagnoseQwen();progress?.(`Brain directing — ${d.hint}`);toast(`Brain directing — ${d.hint}`,15000);return{modelPlan:null,modelArt:{},coverage:'brain directed'};}
  // Honest coverage: a partial plan says how many lines Qwen
  // actually planned and that the brain covers the rest —
  // never "plan ready, directing N" for a partial plan.
  const coverMsg=qwenPlanCoverageMessage(modelPlan,scenes.length,cached)+(qwen?'':' (Ollama not running)');
  // Coverage is a toast, not progress: putting it on the bar at
  // done=total left a finished-looking bar lingering over the
  // editor during the illustration stage. The bar moves
  // straight to the illustrating stage (or clears in the
  // caller's finally when no illustration is needed).
  if(!qwen){toast(coverMsg,15000);return{modelPlan,modelArt:cachedModelArt(modelPlan),coverage:qwenCoverageLabel(modelPlan,scenes.length)};}
  toast(coverMsg,15000);
  const modelArt=await illustrateMissingSubjects(modelPlan,{
    known:(subject)=>modelSubjectIsKnown(subject,subjectForCaption),
    draw:async (prompt,signal)=>{
      const graphic=await generateVectorGraphic(prompt,qwen,signal);
      return{imageUrl:vectorDataUrl(graphic),label:graphic.title||prompt.slice(0,60)};
    },
    signal,onProgress:(d,t)=>{progress?.(`Qwen3 4B illustrating beyond-library subjects… ${d}/${t} — still working`,d,t);},
  });
  return{modelPlan,modelArt,coverage:qwenCoverageLabel(modelPlan,scenes.length)};
};
// Voiceover truth for motion timing (waveform/beats/word times).
const voiceTimingOf=(v:VoiceoverTrackMeta|null|undefined)=>v?{waveform:v.waveform,durationSec:v.durationSec,beatTimes:v.beatTimes,pauseTimes:v.pauseTimes,cues:v.subtitleCues}:undefined;
import { PreviewPacer, parsePreviewProfile, type PreviewProfile } from './utils/previewPerformance';
import { DeferredStudio } from './components/DeferredStudio';
import { StudioLauncher } from './components/StudioLauncher';
import { cloneLinkedLayers } from './utils/layerLink';
import { masterGains, masterMusic } from './utils/audioMaster';
import { applyLayoutFixes, applyVisualStyle } from './utils/designSense';
import { directProject } from './utils/kinoDirector';
import { smartBridgeProject } from './utils/smartBridge';
import { LayerTimeline } from './components/LayerTimeline';
import { canPatchLayer } from './utils/stability';
import { staggerLayerInOut } from './utils/layerClips';
import { moveLayerOrder } from './utils/layerOrder';
import { loadProjects, recoverLegacyVoiceovers, saveProjects, releaseUnusedProjectUrls, createManagedMediaUrl } from './utils/projectStore';
import { createSaveTrigger, shouldWarnBeforeLeaving } from './utils/autosaveLifecycle';
import { lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Captions, Layers, Maximize2, Minimize2, Music, PlusSquare, SlidersHorizontal, X } from 'lucide-react';
import { AssetDock } from './components/AssetDock';
import { InspectorPanel } from './components/InspectorPanel';
import { LibraryView } from './components/LibraryView';
import { ProjectsView } from './components/ProjectsView';
import { StageCanvas } from './components/StageCanvas';
import { TemplatesView } from './components/TemplatesView';
import { TimelineBar } from './components/TimelineBar';
import { TopBar } from './components/TopBar';
import { vectorDataUrl, type VectorGraphic } from './utils/vectorForge';
import { AUDIO_TRACKS } from './data/library';
import {
  cloneTemplateToProject,
  createBlankProject,
  createStarterProjects,
} from './data/templates';
import type {
  AspectRatio,
  AudioTrack,
  BackgroundMusicConfig,
  CanvasElement,
  CaptionStyleConfig,
  CaptionTemplateId,
  LibraryAsset,
  Scene,
  StudioView,
  TemplateItem,
  VideoProject,
  VoiceoverTrackMeta,
} from './types/studio';
import { audioSynth } from './utils/audioSynth';
import {
  applyCaptionTemplate,
  CAPTION_TEMPLATE_MAP,
  createDefaultCaptionStyle,
} from './utils/captionEngine';
import {
  deleteCustomAssetFromDb,
  importImageFilesToLibraryAssets,
  loadCustomAssetsFromDb,
  saveCustomAssetsToDb,
} from './utils/customAssetStore';
import {
  autoScoreSceneFoley, legacyScoreSceneFoley,
  createRecentFoleyIndex,
  kinetiFoleyEngine, KinetiFoleyAudioEngine,
} from './utils/kinetiFoley';
import {
  addedElementPosition,
  aspectRatioValue,
  createTimelineIndex,
  droppedElementPosition,
  duplicateElementPosition,
  getSceneStartTime,
  nudgeElementPosition,
  reorderItems,
} from './utils/timeline';
import {
  getTransitionLabel,
  type CanonicalTransitionType,
} from './utils/transitions';
import { VoiceoverAudioPlayer } from './utils/voiceoverPlayer';
import { PulseAmbienceEngine } from './utils/pulseAmbienceRender';
import { UnifiedSync } from './utils/unifiedSync';
import {
  computeVoxScoreReactionAtTime,
  createDefaultBackgroundMusicConfig,
  extractVoiceEnvelopeCurve,
  VoxScoreAudioEngine,
} from './utils/voxScoreEngine';

const ChromaCraftModal = lazy(() => import('./components/ChromaCraftModal').then(module => ({ default: module.ChromaCraftModal })));
const EditorialStudioModal = lazy(() => import('./components/EditorialStudioModal').then(module => ({ default: module.EditorialStudioModal })));
const AssetVaultModal = lazy(() => import('./components/AssetVaultModal').then(module => ({ default: module.AssetVaultModal })));
const VectorForgeModal = lazy(() => import('./components/VectorForgeModal').then(module => ({ default: module.VectorForgeModal })));
const VectorForgeDialog = lazy(() => import('./components/VectorForgeDialog').then(module => ({ default: module.VectorForgeDialog })));
const AudioMasterModal = lazy(() => import('./components/AudioMasterModal').then(module => ({ default: module.AudioMasterModal })));
const DesignSenseModal = lazy(() => import('./components/DesignSenseModal').then(module => ({ default: module.DesignSenseModal })));
const KinoDirectorModal = lazy(() => import('./components/KinoDirectorModal').then(module => ({ default: module.KinoDirectorModal })));
const PulseCutModal = lazy(() => import('./components/PulseCutModal').then(module => ({ default: module.PulseCutModal })));
const VoxScoreModal = lazy(() => import('./components/VoxScoreModal').then(module => ({ default: module.VoxScoreModal })));
const CaptionStudioModal = lazy(() => import('./components/CaptionStudioModal').then(module => ({ default: module.CaptionStudioModal })));
const ExportModal = lazy(() => import('./components/ExportModal').then(module => ({ default: module.ExportModal })));

const voiceoverPlayer = new VoiceoverAudioPlayer();
const voxScoreEngine = new VoxScoreAudioEngine();
const playbackFoley = new KinetiFoleyAudioEngine();
const playbackAmbience = new PulseAmbienceEngine();

const STORAGE_KEY = 'kinocraft_projects_v1';
const FAVORITES_STORAGE_KEY = 'kinocraft_favorites_v1';

function loadInitialFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as string[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function loadInitialProjects(): VideoProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VideoProject[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].scenes?.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to deterministic starter projects
  }
  return createStarterProjects();
}

export default function App() {
  const [projectState, dispatchProject] = useReducer(projectHistoryReducer, undefined, () => createProjectHistory(loadInitialProjects()));
  const {projects, past:pastHistory, future:futureHistory} = projectState;
  const setProjects = useCallback((update: VideoProject[] | ((previous:VideoProject[])=>VideoProject[])) => dispatchProject({type:'replace',update}), []);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => loadInitialProjects()[0].id);
  const [activeView, setActiveView] = useState<StudioView>('editor');
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  // Ctrl+C layer clipboard: a deep copy plus how many times it
  // has been pasted, so repeated Ctrl+V cascades instead of
  // stacking every copy on the exact same spot.
  const layerClipboardRef = useRef<{ element: CanvasElement; pastes: number } | null>(null);
  const [focusedBridgeToIndex, setFocusedBridgeToIndex] = useState<number | null>(null);
  const [bridgeFocusTick, setBridgeFocusTick] = useState(0);
  const [favoriteList, setFavoriteList] = useState<string[]>(loadInitialFavorites);
  const [customAssets, setCustomAssets] = useState<LibraryAsset[]>([]);
  const [isImportingAssets, setIsImportingAssets] = useState(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewProfile, setPreviewProfile] = useState<PreviewProfile>(() => {
    try { return parsePreviewProfile(localStorage.getItem('kinocraft.previewProfile')); } catch { return 'original'; }
  });
  const previewProfileRef = useRef(previewProfile);
  previewProfileRef.current = previewProfile;
  const changePreviewProfile = useCallback((profile: PreviewProfile) => {
    setPreviewProfile(profile);
    try { localStorage.setItem('kinocraft.previewProfile', profile); } catch { /* preference only */ }
  }, []);
  const [previewingAudioId, setPreviewingAudioId] = useState<string | null>(null);

  // History for Undo/Redo of active project


  // Modals & Mobile bottom sheets
  const agentDialogRef=useRef<HTMLDialogElement>(null);
  const openAgent=useCallback(()=>{const dialog=agentDialogRef.current;if(dialog&&!dialog.open)dialog.show();dialog?.querySelector('textarea')?.focus();},[]);
  const closeAgent=useCallback(()=>{agentDialogRef.current?.close();},[]);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isPulseCutOpen, setIsPulseCutOpen] = useState(false);
  const [pulseDirectorMode,setPulseDirectorMode]=useState<PulseDirectorMode>('offline');
  const [isVoxScoreOpen, setIsVoxScoreOpen] = useState(false);
  const [isCaptionStudioOpen, setIsCaptionStudioOpen] = useState(false);
  const [isAssetVaultOpen,setIsAssetVaultOpen]=useState(false);
  const [isEditorialOpen,setIsEditorialOpen]=useState(false);
  const [isChromaOpen,setIsChromaOpen]=useState(false);
  const [isAudioMasterOpen,setIsAudioMasterOpen]=useState(false);
  const [vectorForgeMode,setVectorForgeMode]=useState<'new'|'edit'|null>(null);
  const [vectorForgeOpen, setVectorForgeOpen] = useState(false);
  const [isDesignSenseOpen, setIsDesignSenseOpen] = useState(false);
  const [isKinoDirectorOpen, setIsKinoDirectorOpen] = useState(false);
  const [liveMusicGain, setLiveMusicGain] = useState(0.66);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'assets' | 'inspector'>('none');
  const [mobileLayers, setMobileLayers] = useState(false);
  const [mobileFocus, setMobileFocus] = useState(false);
  const mobileLayerRef = useRef<HTMLDivElement>(null);
  useEffect(()=>{if(mobileSheet==='none')return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobileSheet('none');};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[mobileSheet]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Owner 2026-12-24: progress toast (z-50) sat BEHIND the PulseCut
  // overlay (z-[100]), so she saw nothing at all. Generation progress
  // is now a big persistent bar above every panel (z-[300]).
  const [genProgress,setGenProgress]=useState<GenProgress|null>(null);
  const reportGenProgress=useCallback((msg:string,done?:number,total?:number)=>setGenProgress(cur=>nextGenProgress(cur,msg,done,total,Date.now())),[]);
  // Stop button on the progress bar: the running build's token.
  const genBuildRef=useRef<GenBuildToken|null>(null);
  // Ticking clock lives inside GenProgressBar: between CPU
  // line ticks (minutes apart) the bar must visibly move, but
  // a one-second App state re-rendered the whole editor every
  // tick for the entire build on her low-end machine.
  // A bar at done=total is finished work: if no next stage
  // replaces it promptly, clear it instead of lingering over
  // the editor. Stages still running report done<total and
  // are untouched; a new stage update resets this timer.
  useEffect(()=>{
    if(!genProgress||!genProgressIsFinal(genProgress))return;
    const shown=genProgress;
    const t=window.setTimeout(()=>setGenProgress(cur=>cur===shown?null:cur),2000);
    return()=>window.clearTimeout(t);
  },[genProgress]);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string, ms = 2400) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), ms);
  }, []);

  // Qwen direction with a way out: Stop on the progress bar
  // cancels this build — scenes never land, timeline stays
  // as it was, and the stopped build's late ticks/toasts are
  // ignored so the bar cannot resurrect over the editor.
  const runQwenDirection=async(scenes:Scene[],aspect:string)=>{
    const claim=claimGenBuild(genBuildRef.current);if(!claim.started)throw new GenBuildAlreadyRunning();const token=claim.token;genBuildRef.current=token;
    const live=()=>!token.cancelled&&genBuildRef.current===token;
    try{
      // Paint the "Building…" bar before any synchronous
      // cache/direction work can freeze the screen over it.
      await yieldToPaint();
      return await raceGenBuild(qwenDirect(scenes,(m,ms)=>{if(live())showToast(m,ms);},aspect,(m,d,t)=>{if(live())reportGenProgress(m,d,t);},token.signal),token);
    }catch(error){
      if(error instanceof GenBuildCancelled){setGenProgress(null);showToast('Build stopped — timeline unchanged and the model call was cancelled, so your CPU is free. Finished lines are saved; build again to resume.',15000);}
      throw error;
    }
    // No release here: the claim covers composing/landing too,
    // or a second Build press starts a rival mid-compose and
    // this build lands over its bar. Handler finally releases.
  };

  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Loading projects…');
  const [previewAtTime, setPreviewAtTime] = useState(false);
  const [layerTimingPreview, setLayerTimingPreview] = useState(0);
  const [generatedPreviewEpoch,setGeneratedPreviewEpoch]=useState(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [recoverBackup, setRecoverBackup] = useState(false);
  const [allowMissingMedia, setAllowMissingMedia] = useState(false);
  const mediaInUse = isExportOpen || isPulseCutOpen || isVoxScoreOpen || isCaptionStudioOpen || isAssetVaultOpen || isEditorialOpen || isChromaOpen || isAudioMasterOpen || Boolean(vectorForgeMode) || vectorForgeOpen || isDesignSenseOpen || isKinoDirectorOpen || isPlaying || Boolean(previewingAudioId);
  const lastSavedMedia = useRef<{projects:VideoProject[]; past:VideoProject[]; future:VideoProject[]} | null>(null);
  useEffect(() => {
    let live = true;
    setSaveStatus('Loading projects…');
    loadProjects(recoverBackup, allowMissingMedia).then(async restored => {
      const recoveredRaw = await recoverLegacyVoiceovers(restored ?? loadInitialProjects());
      // Project loading is not an instruction to rebuild a timeline or
      // generate audio. Preserve legacy and new offline scenes as recovered.
      const recovered = recoveredRaw;
      if (!live) return;
      setProjects(recovered); setActiveProjectId(recovered[0].id);
      setStorageReady(true);
    }).catch(error => { if (live) setSaveStatus(`Storage unavailable: ${String(error)}`); });
    return () => { live = false; };
  }, [loadAttempt, recoverBackup, allowMissingMedia]);
  useEffect(() => {
    if (!storageReady) return;
    setSaveStatus('Saving…');
    let live = true;
    const trigger = createSaveTrigger(() => {
      const job = saveQueue.current.catch(() => {}).then(() => saveProjects(projects, [...pastHistory, ...futureHistory]));
      saveQueue.current = job;
      job.then(result => { if (live) { lastSavedMedia.current = result.missingMedia ? null : {projects, past:pastHistory, future:futureHistory}; setSaveStatus(result.missingMedia ? `Project data saved; ${result.missingMedia} missing media file(s). Reattach expired imports.` : 'Saved locally'); } }, error => { if (live) setSaveStatus(`NOT SAVED: ${String(error)}`); });
    });
    const timer = window.setTimeout(trigger.flush, 250);
    const onVisibility = () => { if (document.visibilityState === 'hidden') trigger.flush(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', trigger.flush);
    if (document.visibilityState === 'hidden') trigger.flush();
    return () => {
      live = false;
      trigger.cancel();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', trigger.flush);
    };
  }, [projects, storageReady, saveAttempt, pastHistory, futureHistory]);

  useEffect(() => {
    const saved=lastSavedMedia.current;
    if (!mediaInUse && saveStatus==='Saved locally' && saved?.projects===projects && saved.past===pastHistory && saved.future===futureHistory) releaseUnusedProjectUrls(projects,[...pastHistory,...futureHistory]);
  },[mediaInUse,saveStatus,projects,pastHistory,futureHistory]);

  useEffect(() => {
    if (!shouldWarnBeforeLeaving(saveStatus)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteList));
    } catch {
      // Ignore storage errors
    }
  }, [favoriteList]);

  useEffect(() => {
    let active = true;
    void (async()=>{
      // Library data is never cleared automatically on startup.
      const loaded=await loadCustomAssetsFromDb();
      if(active)setCustomAssets(old=>[...old,...loaded.filter(a=>!old.some(b=>b.id===a.id))]);
    })().catch(error=>{if(active)showToast('Could not load asset library: '+String(error));});
    return () => {
      active = false;
    };
  }, []);

  const favoriteAssetIds = useMemo(() => new Set(favoriteList), [favoriteList]);

  const handleToggleFavoriteAsset = useCallback((assetId: string) => {
    setFavoriteList((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId]
    );
  }, []);

  const handleDeleteCustomAsset = useCallback(
    async (assetId: string) => {
      if(!window.confirm('Remove this asset from the library? Existing scene copies remain.'))return;
      try {
        await deleteCustomAssetFromDb(assetId);
        setCustomAssets((prev) => prev.filter((a) => a.id !== assetId));
        setFavoriteList((prev) => prev.filter((id) => id !== assetId));
        showToast('Removed imported asset from library');
      } catch(error) {showToast('Asset not removed: '+String(error));}
    },
    [showToast]
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeProjectLatest=useRef(activeProject);activeProjectLatest.current=activeProject;
  const safeSceneIndex = Math.min(activeSceneIndex, Math.max(0, activeProject.scenes.length - 1));
  const activeScene = activeProject.scenes[safeSceneIndex];
  const previousScene = safeSceneIndex > 0 ? activeProject.scenes[safeSceneIndex - 1] : null;

  const selectedElement = useMemo(
    () => activeScene.elements.find((e) => e.id === selectedElementId) || null,
    [activeScene.elements, selectedElementId]
  );

  const activeCaptionStyle = useMemo<CaptionStyleConfig>(
    () => activeProject.captionStyle ?? createDefaultCaptionStyle('karaoke-pill'),
    [activeProject.captionStyle]
  );

  const activeBackgroundMusic = useMemo<BackgroundMusicConfig>(() => {
    if (activeProject.backgroundMusic) return activeProject.backgroundMusic;
    return createDefaultBackgroundMusicConfig(activeProject.audioTrackId);
  }, [activeProject.backgroundMusic, activeProject.audioTrackId]);

  const activeAudioTrack = useMemo(
    () => AUDIO_TRACKS.find((t) => t.id === (activeBackgroundMusic.trackId ?? activeProject.audioTrackId)) || null,
    [activeBackgroundMusic.trackId, activeProject.audioTrackId]
  );

  const timelineIndex = useMemo(() => createTimelineIndex(activeProject.scenes), [activeProject.scenes]);
  const totalDuration = timelineIndex.total;

  const voiceEnvelope = useMemo(
    () => extractVoiceEnvelopeCurve(activeProject.voiceover, activeProject.scenes, 96),
    [activeProject.voiceover, activeProject.scenes]
  );

  // Helper to update the active project cleanly with optional Undo history push
  const mutateActiveProject = useCallback(
    (updater: (proj: VideoProject) => VideoProject, recordHistory = true) => {
      dispatchProject({type:'edit', id:activeProject.id, update:updater, record:recordHistory});
    },
    [activeProject.id]
  );

  // Local editing agent (owner 2026-12-24: build it, Qwen
  // intelligent, result first). Deterministic commands edit
  // instantly with no model; open-ended ones ask local Qwen3 4B
  // via Ollama (keep_alive 0 — unloads after planning, RAM back
  // to the editor on 8GB) with a decision cache so a repeat
  // never re-pays inference. One undoable history step per
  // command; manual layers are never touched (kinoAgent
  // validator + checker); new object art fills from the PulseCut
  // subject library, VectorForge/Qwen only beyond-library.
  const agentModelRef = useRef<AgentModel | null>(null);
  const agentCacheRef = useRef(new AgentDecisionCache());
  const runAgent = useCallback(async (command: string, onProgress: (msg: string) => void): Promise<string> => {
    const scenes = activeProject.scenes;
    const scopedSelection = isSelectionScopedCommand(command);
    const legacy=pulseDirectorMode==='legacy-qwen';
    if (legacy&&!agentModelRef.current) agentModelRef.current = createOllamaAgentModel();
    let result;
    try {
      result = await runAgentLoop(scenes as never, {
        command, model: legacy?agentModelRef.current??undefined:undefined, cache: legacy?agentCacheRef.current:undefined,
        currentScene: safeSceneIndex, selectedLayerId: selectedElementId, onProgress,
        aspect: aspectRatioValue(activeProject.aspectRatio),
        showCaptions: activeProject.showCaptions,
      });
    } catch (error) {
      // Model absent/slow is not a dead end: deterministic parse
      // already ran inside the loop before any model call, so a
      // throw here means the command needed the model. Say the
      // exact missing step, change nothing.
      return legacy? `That command needs local Qwen3 4B — ${error instanceof Error ? error.message : String(error)}. Nothing was changed.` : 'That command is unavailable in offline editing mode. Try a direct editing command or explicitly select legacy Qwen in PulseCut. Nothing was changed.';
    }
    if (!result.actions.length) return agentResultSummary(result as never);
    const art = scopedSelection ? {scenes: result.scenes as Scene[], filled: [], unfilled: []} : await fillAgentArt(result.scenes as Scene[], {
      onProgress,
      ...(legacy?{drawVector: async (name:string) => {
        const ctl = new AbortController();
        const graphic = await generateVectorGraphic(name, 'qwen3:4b', ctl.signal);
        return vectorDataUrl(graphic);
      }}:{}),
    });
    // "rebuild scene N" runs PulseCut itself — she is never
    // sent to press Build Scenes. Direction + bridge run over
    // the whole timeline (world/continuity/subject inheritance
    // are whole-script decisions; a cached Qwen plan means no
    // new inference), manual edits are preserved, then ONLY
    // the requested scene(s) splice back — every other scene
    // stays byte-identical. Same gen-build claim/progress bar/
    // Stop as Build Scenes, so a rival build cannot collide.
    let finalScenes = art.scenes;
    let rebuilt: number[] = [];
    let rebuildNote = '';
    if (result.rebuildRequests.length) {
      const wanted = [...new Set(result.rebuildRequests.map(r => r.scene))];
      onProgress(`PulseCut rebuilding scene ${wanted.map(i => i + 1).join(', ')}…`);
      reportGenProgress(`PulseCut rebuilding scene ${wanted.map(i => i + 1).join(', ')}…`);
      let directed;
      try {
        if (legacy) directed = await runQwenDirection(finalScenes, activeProject.aspectRatio);
        else {
          const claim=claimGenBuild(genBuildRef.current);
          if(!claim.started)throw new GenBuildAlreadyRunning();
          const token=claim.token;
          genBuildRef.current=token;
          try{
            await yieldToPaint();
            if(token.cancelled||activeProjectLatest.current!==activeProject)throw new GenBuildCancelled();
            const local=directOfflineEditorialScenes(finalScenes,activeProject.aspectRatio);
            if(!local.quality.ok)throw Error(local.quality.issues.join('; '));
            if(token.cancelled||activeProjectLatest.current!==activeProject)throw new GenBuildCancelled();
            const spliced=spliceRebuiltScenes(finalScenes,local.scenes,wanted);
            finalScenes=spliced.scenes;rebuilt=spliced.rebuilt;
          }finally{
            if(genBuildRef.current===token){
              genBuildRef.current=releaseGenBuild(genBuildRef.current,token);
              setGenProgress(null);
            }
          }
        }
      }
      catch (error) {
        if(!(error instanceof GenBuildAlreadyRunning)){genBuildRef.current=null;setGenProgress(null);}
        rebuildNote = error instanceof GenBuildAlreadyRunning
          ? 'a build is already running — rebuild after it finishes'
          : error instanceof GenBuildCancelled
            ? 'rebuild stopped — timeline unchanged for that scene'
            : `rebuild failed: ${error instanceof Error ? error.message : String(error)}`;
      }
      if (directed) {
        const buildToken = genBuildRef.current;
        try {
          await yieldToPaint();
          if (buildToken?.cancelled||activeProjectLatest.current!==activeProject) {
            rebuildNote = 'project changed during rebuild — timeline preserved';
          } else {
            const bridged = enhanceGeneratedScenes(finalScenes, activeProject.aspectRatio,
              { voice: voiceTimingOf(activeProject.voiceover), modelPlan: directed.modelPlan, modelArt: directed.modelArt });
            const rebuiltAll = preserveManualEdits(finalScenes, finalizePulseFoley(bridged.scenes,false));
            const spliced = spliceRebuiltScenes(finalScenes, rebuiltAll, wanted);
            finalScenes = spliced.scenes; rebuilt = spliced.rebuilt;
            if (!rebuilt.length) rebuildNote = 'PulseCut returned the same scene — nothing to replace';
            else if (rebuilt.length < wanted.length)
              rebuildNote = `scene ${wanted.filter(i => !rebuilt.includes(i)).map(i => i + 1).join(', ')} unchanged`; 
          }
        } finally {
          genBuildRef.current = releaseGenBuild(genBuildRef.current, buildToken);
          setGenProgress(null);
        }
      }
    }
    if(activeProjectLatest.current!==activeProject)return 'Project changed during the command — existing timeline was preserved.';
    setIsPlaying(false);
    mutateActiveProject(proj => proj!==activeProject?proj:scopedSelection?{...proj, scenes: finalScenes}:({
      ...proj,
      scenes: finalScenes,
      backgroundMusic: applyAgentBgm(
        proj.backgroundMusic ?? createDefaultBackgroundMusicConfig(proj.audioTrackId),
        result.bgm, true),
      showCaptions: applyAgentCaptions(proj.showCaptions, result.captions),
    }));
    const summary = agentResultSummary(result as never, art, rebuilt);
    return rebuildNote ? `${summary} — ${rebuildNote}` : summary;
  }, [activeProject.scenes, activeProject.id, activeProject.aspectRatio, activeProject.voiceover, activeProject.showCaptions, safeSceneIndex, selectedElementId, mutateActiveProject, reportGenProgress, pulseDirectorMode]);

  // Repo-tools apply step: camera + transition plan applied to the
  // editor's own scenes through the normal undoable project update.
  const applyRepoPlanScenes = useCallback((scenes: Scene[], meta?: { aspectRatio: '16:9' | '9:16' | '1:1'; audioTrackId: string; title: string }) => {
    mutateActiveProject(proj => meta ? {
      ...proj, scenes, aspectRatio: meta.aspectRatio, name: meta.title || proj.name,
      audioTrackId: meta.audioTrackId, audioMuted: false, showCaptions: true,
      backgroundMusic: { ...createDefaultBackgroundMusicConfig(meta.audioTrackId), enabled: true, source: 'library' as const, trackId: meta.audioTrackId, baseVolume: 0.32, duckDepth: 0.65 },
    // Non-meta apply re-directs her own scenes ("Make scenes
    // different" / "Fix safe issues"): it must walk through the
    // same preservation door as Build Scenes, or her moved layers,
    // deletions and hand-added scenes vanish in one click.
    } : {...proj, scenes: preserveManualEdits(proj.scenes, scenes)});
    if (meta) {
      // Land the user on the new video: first scene, from the start, playing.
      // Without this the modal hid the editor and the old scene index stayed,
      // so a second Director run looked like nothing had changed.
      setActiveSceneIndex(0);
      setCurrentTime(0);
      setPreviewAtTime(true);
      setIsPlaying(true);
      showToast(`New video ready: ${scenes.length} scenes — playing now. Export when you like it.`, 6000);
    } else {
      showToast('Scenes made different — colour, frame, camera, transition');
    }
  }, [mutateActiveProject, showToast]);

  const recentFoley = useMemo(() => createRecentFoleyIndex(activeProject.scenes), [activeProject.scenes]);
  const playbackLatest = useRef({recentFoley, scenes: activeProject.scenes, envelope: voiceEnvelope, timelineIndex});
  playbackLatest.current = {recentFoley, scenes: activeProject.scenes, envelope: voiceEnvelope, timelineIndex};

  // Playback clock synced to active project scenes & audio
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (!previewingAudioId) audioSynth.stop();
      voxScoreEngine.stop();
      voiceoverPlayer.pause();
      playbackFoley.stopLive(); playbackAmbience.stop();
      return;
    }

    if(document.visibilityState==='hidden'){setIsPlaying(false);return;}
    const startOffset = currentTime >= totalDuration ? 0 : currentTime;
    setPreviewAtTime(true);

    let live = true;
    let voiceFailed = false;
    let voicePending = Boolean(activeProject.voiceover?.audioUrl && startOffset < activeProject.voiceover.durationSec);
    const voiceUrl = startOffset < (activeProject.voiceover?.durationSec ?? 0) ? activeProject.voiceover?.audioUrl : undefined;
    const sync = new UnifiedSync(startOffset, performance.now(), Boolean(voiceUrl));
    if (voiceUrl) {
      voiceoverPlayer.play(voiceUrl, startOffset, masterGains(activeProject,startOffset).voice, activeProject.audioMuted, true,activeProject)
        .then(() => { if (live) voicePending = false; }, error => { if (live) { voicePending = false; voiceFailed = true; showToast(`Voiceover playback failed: ${String(error)}`); } });
    }

    // 2. Simultaneously start VoxScore™ Adaptive Background Music (reacts live to voiceover!)
    const initMusicReaction = masterMusic(activeProject,computeVoxScoreReactionAtTime({
      config: activeBackgroundMusic,
      envelope: voiceEnvelope,
      timeSec: startOffset,
      totalDurationSec: totalDuration,
    }));
    setLiveMusicGain(initMusicReaction.targetGain);

    const startMusic = (time: number) => { if (activeBackgroundMusic.enabled && !activeProject.audioMuted && (!activeProject.audioMaster?.enabled || (activeProject.audioMaster.music>0 && activeProject.audioMaster.headroom>0))) {
      const reaction = masterMusic({...activeProject,scenes:playbackLatest.current.scenes},computeVoxScoreReactionAtTime({config:activeBackgroundMusic,envelope:playbackLatest.current.envelope,timeSec:time,totalDurationSec:totalDuration}));
      if (activeBackgroundMusic.source === 'custom' && activeBackgroundMusic.customAudioUrl) {
        voxScoreEngine.startCustomAudio(activeBackgroundMusic.customAudioUrl, time, reaction);
      } else if (activeAudioTrack) {
        voxScoreEngine.startLibraryTrack(activeAudioTrack, reaction, time, undefined, true);
      }
    } };
    let audioStarted = false;

    const previewPacer = new PreviewPacer();
    let lastCommittedScene: number | undefined;
    let simTime = startOffset;
    let previousFoleyTime = startOffset - .001;

    const tick = (now: number) => {
      if (!live) return;
      const sample = sync.sample(now, voiceUrl ? (voiceFailed ? {state:'failed',time:simTime} : voicePending ? {state:'buffering',time:simTime} : voiceoverPlayer.syncState(voiceUrl)) : undefined);
      if (sample.state === 'failed') {
        showToast('Voiceover playback unavailable. Check audio and resume.');
        voiceoverPlayer.pause(); voxScoreEngine.stop(); playbackFoley.stopLive(); playbackAmbience.stop();
        setIsPlaying(false); return;
      }
      if (sample.state === 'buffering') {
        if (audioStarted) { voxScoreEngine.stop(); playbackFoley.stopLive(); playbackAmbience.stop(); audioStarted = false; }
        rafRef.current = requestAnimationFrame(tick); return;
      }
      simTime = sample.time;
      const liveProject={...activeProject,scenes:playbackLatest.current.scenes};
      voiceoverPlayer.updateMix(liveProject,simTime);
      if (audioStarted && !activeProject.audioMuted) playbackAmbience.update(liveProject, simTime);
      if (!audioStarted) { audioStarted = true; startMusic(simTime); if (!activeProject.audioMuted) playbackAmbience.start(liveProject, simTime); }

      if (simTime >= totalDuration) {
        setCurrentTime(totalDuration);
        setActiveSceneIndex(playbackLatest.current.scenes.length - 1);
        setIsPlaying(false);
        audioSynth.stop();
        voxScoreEngine.stop();
        voiceoverPlayer.stop();
        playbackFoley.stopLive(); playbackAmbience.stop();
        return;
      }

      // Live frame-accurate VoxScore™ Voice-Reactive Music DSP update
      const liveReaction = masterMusic(liveProject,computeVoxScoreReactionAtTime({
        config: activeBackgroundMusic,
        envelope: playbackLatest.current.envelope,
        timeSec: simTime,
        totalDurationSec: totalDuration,
      }));
      if (activeBackgroundMusic.enabled && !activeProject.audioMuted) {
        voxScoreEngine.updateReaction(liveReaction);
        voxScoreEngine.syncProjectTime(simTime);
      }

      // Trigger frame-accurate per-layer KinetiFoley spatial sound cues
      const liveSlice = playbackLatest.current.timelineIndex.at(simTime);
      if (!activeProject.audioMuted) {
        for (const cue of playbackLatest.current.recentFoley(previousFoleyTime, simTime)) playbackFoley.triggerCue(cue, masterGains(liveProject,cue.cueTimeSec).foley);
      }
      previousFoleyTime = Math.max(previousFoleyTime, simTime);

      // Sample the original stage at a reduced cadence only during playback.
      // Scene boundaries bypass the cadence; audio and Foley still run on every tick.
      if (previewPacer.shouldCommit(now, previewProfileRef.current, liveSlice?.sceneIndex !== lastCommittedScene)) {
        lastCommittedScene = liveSlice?.sceneIndex;
        setCurrentTime(simTime);
        setLiveMusicGain(prev => Math.abs(prev-liveReaction.targetGain)>0.01 ? liveReaction.targetGain : prev);
        if (liveSlice) {
          setActiveSceneIndex(liveSlice.sceneIndex);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    // Mobile browsers may suspend RAF while audio continues. Pause synchronously
    // on backgrounding, preserving the last synchronized project position.
    const pauseForBackground=()=>{
      if(!live)return;
      live=false;
      if(rafRef.current!==null)cancelAnimationFrame(rafRef.current);
      rafRef.current=null;
      voiceoverPlayer.pause();audioSynth.stop();voxScoreEngine.stop();playbackFoley.stopLive(); playbackAmbience.stop();
      const time=Math.max(0,Math.min(totalDuration,simTime));
      setCurrentTime(time);
      const slice=playbackLatest.current.timelineIndex.at(time);
      if(slice)setActiveSceneIndex(slice.sceneIndex);
      setIsPlaying(false);
    };
    const onVisibility=()=>{if(document.visibilityState==='hidden')pauseForBackground();};
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('pagehide',pauseForBackground);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('pagehide',pauseForBackground);
      live = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioSynth.stop();
      voxScoreEngine.stop();
      voiceoverPlayer.pause();
      playbackFoley.stopLive(); playbackAmbience.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isPlaying,
    activeProject.id,
    activeProject.audioMuted,
    activeProject.audioVolume,
    activeProject.audioMaster,
    activeProject.audioTrackId,
    activeProject.voiceover?.audioUrl,
    activeProject.voiceover?.durationSec,
    activeBackgroundMusic,
    totalDuration,
  ]);

  // Compute local scene time for playback animations
  const sceneStartSec = timelineIndex.start(safeSceneIndex);
  const sceneLocalTime = Math.max(0, currentTime - sceneStartSec);

  // Undo / Redo handlers
  const focusScene = useCallback((scenes:Scene[],index:number) => {
    setIsPlaying(false);setPreviewingAudioId(null);setLayerTimingPreview(0);setPreviewAtTime(false);
    setActiveSceneIndex(index);setSelectedElementId(null);setFocusedBridgeToIndex(null);
    setCurrentTime(getSceneStartTime(scenes,index));
  },[]);
  const applyHistory = useCallback((type:'undo'|'redo') => {
    const target=(type==='undo'?undoTarget:redoTarget)(projectState,activeProject.id);
    if(!target||!target.scenes.length)return;
    const sameScene=target.scenes.findIndex(s=>s.id===activeScene.id);
    dispatchProject({type,id:activeProject.id});
    focusScene(target.scenes,sameScene>=0?sameScene:Math.min(safeSceneIndex,target.scenes.length-1));
  }, [projectState, activeProject.id, activeScene.id, safeSceneIndex, focusScene]);
  const handleUndo=useCallback(()=>applyHistory('undo'),[applyHistory]);
  const handleRedo=useCallback(()=>applyHistory('redo'),[applyHistory]);

  // Add library asset to current scene (either tapped or dropped at x,y)
  const addLibraryAssetToScene = useCallback(
    (asset: LibraryAsset, customX?: number, customY?: number) => {
      const nextId = `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const maxZ = activeScene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const offset = (activeScene.elements.length % 4) * 3;
      const placed = addedElementPosition(
        asset.elementTemplate.width, asset.elementTemplate.height, offset,
        asset.elementTemplate.rotation ?? 0, aspectRatioValue(activeProject.aspectRatio)
      );

      // placeLibraryLayer: a vault copy belongs where she placed
      // it — a rescued layer's stamp in an old template must not
      // send the copy home to its lost line on the next build.
      const newElement: CanvasElement = placeLibraryLayer(asset.elementTemplate, {
        id: nextId,
        x: customX ?? placed.x,
        y: customY ?? placed.y,
        zIndex: maxZ + 1,
        chartValues: asset.elementTemplate.chartValues ? [...asset.elementTemplate.chartValues] : undefined,
        chartLabels: asset.elementTemplate.chartLabels ? [...asset.elementTemplate.chartLabels] : undefined,
        listItems: asset.elementTemplate.listItems ? [...asset.elementTemplate.listItems] : undefined,
      });

      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) =>
          idx === safeSceneIndex
            ? { ...scene, elements: [...scene.elements, newElement] }
            : scene
        ),
      }));

      setSelectedElementId(nextId);
      setMobileSheet('none');
      showToast(`Added "${asset.name}" to ${activeScene.title}`);
    },
    [activeScene.elements, activeScene.title, activeProject.aspectRatio, mutateActiveProject, safeSceneIndex, showToast]
  );

  const handleImportAssets = useCallback(
    async (fileInput: FileList | File[], dropCoords?: { x: number; y: number }) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;
      setIsImportingAssets(true);
      try {
        const { assets, rejected } = await importImageFilesToLibraryAssets(files);
        if (assets.length > 0) {
          await saveCustomAssetsToDb(assets);
          setCustomAssets((prev) => [...assets, ...prev]);
          if (dropCoords) {
            const first = assets[0];
            const dropped = droppedElementPosition(
              first.elementTemplate.width, first.elementTemplate.height,
              dropCoords.x, dropCoords.y,
              first.elementTemplate.rotation ?? 0, aspectRatioValue(activeProject.aspectRatio)
            );
            addLibraryAssetToScene(first, dropped.x, dropped.y);
          } else {
            showToast(
              `Imported ${assets.length} asset${assets.length === 1 ? '' : 's'} into your library`
            );
          }
        }
        if (rejected.length > 0) {
          showToast(assets.length ? `Imported ${assets.length}; skipped ${rejected.length}: ${rejected[0]}` : `Could not import: ${rejected[0]}`);
        }
      } catch(error) {
        showToast('Import not saved: '+String(error));
      } finally {
        setIsImportingAssets(false);
      }
    },
    [addLibraryAssetToScene, activeProject.aspectRatio, showToast]
  );

  const handleUpdateElement = useCallback(
    (elementId: string, patch: Partial<CanvasElement>, commitHistory = true) => {
      const target = activeScene.elements.find(el => el.id === elementId);
      if (!target || !canPatchLayer(target, patch)) return;
      if(commitHistory && patch.animation !== undefined) recordPulseCorrection(target,patch);
      mutateActiveProject(
        (proj) => ({
          ...proj,
          scenes: proj.scenes.map((scene, idx) =>
            idx === safeSceneIndex
              ? {
                  ...scene,
                  elements: scene.elements.map((el) =>
                    // Her hand on this layer: a content patch is carried
                    // over whole by Build Scenes regeneration (2026-12-24),
                    // but lock/hide/sound/timing/motion settings alone are
                    // field-level choices — they must not freeze the
                    // stale layer whole.
                    el.id === elementId && canPatchLayer(el, patch) ? applyHandElementPatch(el, patch) : el
                  ),
                }
              : scene
          ),
        }),
        commitHistory
      );
    },
    [mutateActiveProject, safeSceneIndex, activeScene.elements]
  );

  const handleDeleteElement = useCallback(
    (elementId: string) => {
      const target = activeScene.elements.find(el => el.id === elementId);
      if (!target || target.locked) return;
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) =>
          idx === safeSceneIndex
            ? { ...scene,
                // Tombstone: regeneration must not resurrect a
                // generated layer she deleted by hand.
                manualDeleted: target.manualAdded ? scene.manualDeleted : [...(scene.manualDeleted ?? []), target.manualOrigin ?? `${target.type}|${target.label}`],
                elements: scene.elements.filter((el) => el.id !== elementId || el.locked) }
            : scene
        ),
      }));
      if (selectedElementId === elementId) {
        setSelectedElementId(null);
      }
    },
    [mutateActiveProject, safeSceneIndex, selectedElementId, activeScene.elements]
  );

  const handleDuplicateElement = useCallback(
    (elementId: string) => {
      const target = activeScene.elements.find((e) => e.id === elementId);
      if (!target || target.locked) return;
      const newId = `el-${Date.now().toString(36)}`;
      const maxZ = activeScene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      // duplicateHandLayer: a copy of a rescued layer parked
      // here belongs to this scene — copying its rescue stamp
      // sent the copy home with the original when the lost
      // line returned, leaving this scene without her copy.
      const clone: CanvasElement = duplicateHandLayer(target, {
        id: newId,
        ...duplicateElementPosition(target, aspectRatioValue(activeProject.aspectRatio)),
        zIndex: maxZ + 1,
      });
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) =>
          idx === safeSceneIndex ? { ...scene, elements: [...scene.elements, clone] } : scene
        ),
      }));
      setSelectedElementId(newId);
    },
    [activeScene.elements, activeProject.aspectRatio, mutateActiveProject, safeSceneIndex]
  );

  const handleChangeLayerOrder = useCallback(
    (elementId: string, direction: 'up' | 'down') => {
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) => {
          if (idx !== safeSceneIndex) return scene;
          return {
            ...scene,
            // Bring-forward/send-back steps exactly one place in
            // paint order (zIndex, ties by array order) — the old
            // zIndex ±1 floored at 1 raised negative-z backdrop/
            // setting layers instead of lowering them and jumped
            // equal-z type layers two steps. Field-level zIndex
            // choice, so Build Scenes still lands the regenerated
            // layers underneath her order.
            elements: moveLayerOrder(scene.elements, elementId, direction),
          };
        }),
      }));
    },
    [mutateActiveProject, safeSceneIndex]
  );

  const handleUpdateScene = useCallback(
    (patch: Partial<Scene>) => {
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((s, idx) => (idx === safeSceneIndex
          ? { ...s, ...patch, manualFields: [...new Set([...(s.manualFields ?? []), ...Object.keys(patch)])],
              // A field she now sets by hand is no longer merely
              // agent-set: the agent must not revise it later.
              agentFields: (s.agentFields ?? []).filter(f => !Object.keys(patch).includes(f)),
              // First hand edit of the caption: remember the generated
              // caption so Build Scenes still matches this scene.
              ...(patch.caption !== undefined && patch.caption !== s.caption && !s.manualCaptionOrigin
                ? { manualCaptionOrigin: s.caption.trim().toLowerCase().replace(/\s+/g, ' ') } : {}) }
          : s)),
      }));
    },
    [mutateActiveProject, safeSceneIndex]
  );

  const handleAutoFoleyScene = useCallback((mode: 'smart' | 'classic' | 'replace' = 'smart') => {
    if(mode==='replace'&&!window.confirm('Re-score all unlocked, enabled sound effects in this scene? Manually assigned effects may be replaced. Muted and locked effects are retained.'))return;
    // Her explicit Foley choice is a manual edit: mark the soundFx
    // field on changed layers so Build Scenes regeneration does not
    // silently re-score them — field-level, so the regenerated
    // layer still lands underneath her sound.
    const scoredElements = (mode==='classic'?legacyScoreSceneFoley(activeScene):autoScoreSceneFoley(activeScene,mode==='replace')).map((el, index) => activeScene.elements[index].locked ? activeScene.elements[index]
      : el.soundFx!==activeScene.elements[index].soundFx
        ? markManualFields(activeScene.elements[index], { soundFx: el.soundFx })
        : el);
    const changed=scoredElements.filter((el,i)=>el.soundFx!==activeScene.elements[i].soundFx);
    if(!changed.length){showToast('No new SFX needed; existing assignments preserved.');return;}
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s, idx) =>
        idx === safeSceneIndex ? { ...s, elements: scoredElements } : s
      ),
    }));
    const first = changed.find(e=>e.soundFx?.enabled);
    if (first) kinetiFoleyEngine.playLayerElement(first, 'enter', activeProject.audioVolume);
    showToast(`${mode==='classic'?'Classic':'Smart'} Foley: ${scoredElements.filter(e=>e.soundFx?.enabled&&!e.hidden).length} active layer effects`);
  }, [activeProject.audioVolume, activeScene, mutateActiveProject, safeSceneIndex, showToast]);

  const handleClearSceneFoley = useCallback(() => {
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s, idx) =>
        idx === safeSceneIndex
          // Clearing SFX by hand must survive regeneration too —
          // otherwise Build Scenes brings back sounds she removed.
          // Field-level: only the cleared sound is hers, the
          // regenerated layer underneath still lands.
          ? { ...s, elements: s.elements.map((el) => el.locked || !el.soundFx ? el : markManualFields(el, { soundFx: undefined })) }
          : s
      ),
    }));
    showToast(`Cleared layer SFX in ${activeScene.title}`);
  }, [activeScene.title, mutateActiveProject, safeSceneIndex, showToast]);

  const handleSelectBridge = useCallback(
    (toSceneIndex: number) => {
      if (toSceneIndex < 1 || toSceneIndex >= activeProject.scenes.length) return;
      setIsPlaying(false);
      setSelectedElementId(null);
      setFocusedBridgeToIndex(toSceneIndex);
      setBridgeFocusTick((t) => t + 1);
      setActiveSceneIndex(toSceneIndex);
      setCurrentTime(getSceneStartTime(activeProject.scenes, toSceneIndex));
    },
    [activeProject.scenes]
  );

  const handleApplyBridgeTransition = useCallback(
    (toSceneIndex: number, transition: CanonicalTransitionType, duration?: number) => {
      if (toSceneIndex < 1 || toSceneIndex >= activeProject.scenes.length) return;
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((s, idx) =>
          idx === toSceneIndex
            ? {
                ...s,
                transition,
                transitionDuration: duration !== undefined ? duration : s.transitionDuration,
                transitionSource: 'manual', transitionReason: undefined,
                agentFields: (s.agentFields ?? []).filter(f => f !== 'transition'),
              }
            : s
        ),
      }));
      setFocusedBridgeToIndex(toSceneIndex);
      const fromTitle = activeProject.scenes[toSceneIndex - 1]?.title ?? `Scene ${toSceneIndex}`;
      const toTitle = activeProject.scenes[toSceneIndex]?.title ?? `Scene ${toSceneIndex + 1}`;
      showToast(`Applied ${getTransitionLabel(transition)} (${fromTitle} → ${toTitle})`);
    },
    [activeProject.scenes, mutateActiveProject, showToast]
  );

  const handleApplyTransitionAll = useCallback(
    (transition: CanonicalTransitionType, duration: number) => {
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((s, idx) =>
          idx === 0
            ? s
            : {
                ...s,
                transition,
                transitionDuration: duration,
                transitionSource: 'manual', transitionReason: undefined,
                agentFields: (s.agentFields ?? []).filter(f => f !== 'transition'),
              }
        ),
      }));
      showToast(`Applied ${getTransitionLabel(transition)} to all scene bridges`);
    },
    [mutateActiveProject, showToast]
  );

  const handleSmartBridges = useCallback((target?: number) => {
    if (activeProject.scenes.length < 2) return;
    if (target === undefined && !window.confirm('Smart-score all bridges? Existing manual bridges marked in this version are protected. Older unmarked transitions may be replaced. You can undo the operation.')) return;
    if (target !== undefined && activeProject.scenes[target]?.transitionSource === 'manual' && !window.confirm('Replace this manually selected transition with a smart recommendation?')) return;
    if (target !== undefined && (target < 1 || target >= activeProject.scenes.length)) return;
    mutateActiveProject(proj => ({...proj, scenes: smartBridgeProject(proj.scenes, target)}));
    showToast(target === undefined ? 'Smart Bridge: project scored; manual bridges preserved' : 'Smart Bridge recommendation applied');
  }, [activeProject.scenes, mutateActiveProject, showToast]);

  const handlePreviewBridge = useCallback(
    (toSceneIndex: number) => {
      if (toSceneIndex < 1 || toSceneIndex >= activeProject.scenes.length) return;
      const seamSec = getSceneStartTime(activeProject.scenes, toSceneIndex);
      const leadInSec = Math.max(0, seamSec - 0.65);
      setPreviewingAudioId(null);
      setSelectedElementId(null);
      setFocusedBridgeToIndex(toSceneIndex);
      setActiveSceneIndex(Math.max(0, toSceneIndex - 1));
      setCurrentTime(leadInSec);
      setIsPlaying(true);
    },
    [activeProject.scenes]
  );

  // Scene timeline actions
  const handleSelectScene = useCallback((index: number) => {
    setLayerTimingPreview(0);
    setPreviewAtTime(false);
    setIsPlaying(false);
    setActiveSceneIndex(index);
    setSelectedElementId(null);
    setFocusedBridgeToIndex(null);
    setCurrentTime(getSceneStartTime(activeProject.scenes, index));
  }, [activeProject.scenes]);

  const handleAddScene = useCallback(() => {
    const num = activeProject.scenes.length + 1;
    const newScene: Scene = {
      manualAdded: true,
      id: `scene-${Date.now().toString(36)}`,
      title: `Scene ${num}`,
      duration: 3.5,
      backgroundType: 'gradient',
      backgroundColor: '#12151C',
      backgroundGradient: 'linear-gradient(135deg, #12151C 0%, #1F2533 100%)',
      transition: 'fade',
      caption: 'Add your voiceover caption for this scene.',
      elements: [
        {
          id: `el-${Date.now().toString(36)}`,
          type: 'heading',
          label: 'Scene Heading',
          x: 10,
          y: 36,
          width: 80,
          height: 18,
          text: `Key Takeaway #${num}`,
          color: '#F4F6F8',
          fontSize: 38,
          opacity: 1,
          animation: 'slide-up',
          delay: 0.15,
          zIndex: 1,
        },
      ],
    };

    mutateActiveProject((proj) => ({
      ...proj,
      scenes: [...proj.scenes, newScene],
    }));
    focusScene([...activeProject.scenes,newScene],activeProject.scenes.length);
    showToast(`Added Scene ${num}`);
  }, [activeProject.scenes, mutateActiveProject, focusScene, showToast]);

  const handleDuplicateScene = useCallback((index: number) => {
    const source = activeProject.scenes[index];
    if (!source) return;
    const suffix = Date.now().toString(36);
    const clone: Scene = {
      ...source,
      manualAdded: true,
      // Timeline-level records are not scene content: inheriting the
      // deleted-scene tombstones would delete an extra regenerated
      // scene, inheriting manualOrder duplicates her position, and
      // inheriting orphan records (a lost line's deletions/choices
      // riding this carrier) strands a second copy on a hand scene
      // where it never applies if the original is then deleted.
      // A rescued layer's stamp is the same class: the duplicate
      // is her scene whole, so its copy stays in it instead of
      // travelling home with the original (duplicateSceneLayers).
      manualDeletedScenes: undefined,
      manualOrphanDeleted: undefined,
      manualOrphanChoices: undefined,
      manualOrder: undefined,
      id: `scene-${suffix}`,
      title: `${source.title} Copy`,
      elements: duplicateSceneLayers(cloneLinkedLayers(source.elements, eIdx => `el-${suffix}-${eIdx}`)),
    };
    mutateActiveProject((proj) => {
      const next = [...proj.scenes];
      next.splice(index + 1, 0, clone);
      return { ...proj, scenes: next };
    });
    const next=[...activeProject.scenes];next.splice(index+1,0,clone);
    focusScene(next,index+1);
  }, [activeProject.scenes, mutateActiveProject, focusScene]);

  const handleDeleteScene = useCallback((index: number) => {
    if(activeProject.scenes.length<=1||!Number.isInteger(index)||index<0||index>=activeProject.scenes.length)return;
    // handDeleteScene: tombstone so regeneration cannot resurrect
    // the deleted generated scene, carried tombstones move along,
    // and a duplicate she made before deleting is marked so it
    // does not cancel the deletion as a "re-add".
    const next=handDeleteScene(activeProject.scenes,index);
    const sameScene=next.findIndex(s=>s.id===activeScene.id);
    mutateActiveProject(proj=>({...proj,scenes:handDeleteScene(proj.scenes,index)}));
    focusScene(next,sameScene>=0?sameScene:Math.min(index,next.length-1));
  }, [activeProject.scenes, activeScene.id, mutateActiveProject, focusScene]);

  const handleReorderScenes = useCallback((fromIndex: number, toIndex: number) => {
    const scenes = activeProject.scenes;
    if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= scenes.length || toIndex >= scenes.length || fromIndex === toIndex) return;
    // manualOrder: her order survives Build Scenes regeneration
    // instead of snapping back to script order.
    const reordered = reorderItems(scenes, fromIndex, toIndex).map((s,idx)=>({...s,manualOrder:idx}));
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: reorderItems(proj.scenes, fromIndex, toIndex).map((s,idx)=>({...s,manualOrder:idx})),
    }));
    setIsPlaying(false);
    setLayerTimingPreview(0);
    setPreviewAtTime(false);
    setActiveSceneIndex(toIndex);
    setSelectedElementId(null);
    setFocusedBridgeToIndex(null);
    setCurrentTime(getSceneStartTime(reordered, toIndex));
  }, [mutateActiveProject, activeProject.scenes]);

  // Audio handlers
  const handleToggleAudioPreview = useCallback((track: AudioTrack) => {
    if (previewingAudioId === track.id) {
      audioSynth.stop();
      setPreviewingAudioId(null);
    } else {
      setIsPlaying(false);
      audioSynth.start(track, activeProject.audioVolume);
      setPreviewingAudioId(track.id);
    }
  }, [previewingAudioId, activeProject.audioVolume]);

  const handleSelectAudioTrack = useCallback((track: AudioTrack) => {
    mutateActiveProject((proj) => ({
      ...proj,
      audioTrackId: track.id,
      audioMuted: false,
      backgroundMusic: {
        ...(proj.backgroundMusic ?? createDefaultBackgroundMusicConfig(track.id)),
        enabled: true,
        source: 'library',
        narrativeContinuity: false,
        // Her explicit pick: regeneration must not replace it with
        // an auto bed; stale royalty/custom fields cleared so the
        // track she chose is the one that plays.
        manualChoice: true,
        trackId: track.id,
        customName: undefined, customAudioUrl: undefined, customWaveform: undefined,
        bgmCredits: undefined, sectionBeds: undefined,
      },
    }));
    showToast(`Soundtrack set to "${track.title}" (VoxScore Reactive ON)`);
  }, [mutateActiveProject, showToast]);

  const handleApplyBackgroundMusic = (nextConfig: BackgroundMusicConfig) => {
    mutateActiveProject((proj) => ({
      ...proj,
      audioTrackId: nextConfig.source === 'library' ? nextConfig.trackId : proj.audioTrackId,
      audioMuted: false,
      backgroundMusic: {...nextConfig,narrativeContinuity:false,manualChoice:true},
    }));
    setLiveMusicGain(nextConfig.baseVolume);
    showToast(
      nextConfig.enabled
        ? nextConfig.reactiveEnabled
          ? 'VoxScore™ voice-reactive music applied'
          : 'Background music updated'
        : 'Background music muted'
    );
  };

  // Template & Project switching
  const handleUseTemplate = (template: TemplateItem) => {
    const created = cloneTemplateToProject(template);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActiveSceneIndex(0);
    setSelectedElementId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setActiveView('editor');
    showToast(`Loaded "${template.name}" into Editor`);
  };

  const handleCreateBlankProject = () => {
    const blank = createBlankProject(`Explainer Draft ${projects.length + 1}`);
    setProjects((prev) => [blank, ...prev]);
    setActiveProjectId(blank.id);
    setActiveSceneIndex(0);
    setSelectedElementId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setActiveView('editor');
    showToast('Started a new blank video');
  };

  const handleOpenProject = (projectId: string) => {
    setActiveProjectId(projectId);
    setActiveSceneIndex(0);
    setSelectedElementId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setActiveView('editor');
  };

  const handleDuplicateProject = (projectId: string) => {
    const source = projects.find((p) => p.id === projectId);
    if (!source) return;
    const suffix = Date.now().toString(36);
    const copy: VideoProject = {
      ...source,
      id: `proj-${suffix}`,
      name: `${source.name} Copy`,
      updatedAt: 'Just now',
      scenes: source.scenes.map((s, sIdx) => ({
        ...s,
        id: `scene-${suffix}-${sIdx}`,
        elements: cloneLinkedLayers(s.elements, eIdx => `el-${suffix}-${sIdx}-${eIdx}`),
      })),
    };
    setProjects((prev) => [copy, ...prev]);
    showToast(`Duplicated "${source.name}"`);
  };

  const handleDeleteProject = (projectId: string) => {
    if (projects.length <= 1) return;
    const target = projects.find(p=>p.id===projectId);
    if (!target || !window.confirm(`Delete "${target.name}"? Download a project backup first if you want to keep a portable copy.`)) return;
    const remaining = projects.filter((p) => p.id !== projectId);
    setProjects(remaining);
    if (activeProjectId === projectId) {
      setActiveProjectId(remaining[0].id);
        setIsPlaying(false);
      setCurrentTime(0);
      setActiveSceneIndex(0);
      setSelectedElementId(null);
    }
    showToast('Project deleted');
  };

  const handleSeek = useCallback((timeSec: number) => {
    setPreviewAtTime(true);
    // Scrubbing pauses transport to avoid racing the pointer and audio.
    setIsPlaying(false);
    timeSec = Math.max(0, Math.min(totalDuration, timeSec));
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    voiceoverPlayer.pause();
    voxScoreEngine.stop();
    playbackFoley.stopLive(); playbackAmbience.stop();
    setCurrentTime(timeSec);
    if (activeProject.voiceover?.audioUrl) {
      voiceoverPlayer.seek(timeSec);
    }
    const slice = timelineIndex.at(timeSec);
    if (slice) {
      setActiveSceneIndex(slice.sceneIndex);
    }
  }, [totalDuration, activeProject.voiceover?.audioUrl, timelineIndex]);

  // Stop transport before replacing the timeline; a previously timed preview
  // at t=0 hides entrance-animated artwork. Start new work in editable layout.
  const focusGeneratedTimeline=(scenes:Scene[],index:number)=>{
    if(rafRef.current!==null){cancelAnimationFrame(rafRef.current);rafRef.current=null;}
    voiceoverPlayer.stop();audioSynth.stop();voxScoreEngine.stop();playbackFoley.stopLive(); playbackAmbience.stop();
    focusScene(scenes,index);setGeneratedPreviewEpoch(n=>n+1);
    setIsPulseCutOpen(false);
  };
  // The two automatic flows use one cancellable transaction. Offline uses the
  // actual already-assembled engine scenes and never consults Qwen/its cache.
  // Only an explicitly selected legacy mode takes the old bridge path.
  async function applyPulseDirection(
    scenes:Scene[],replace:boolean,options:{
      mode:PulseDirectorMode;signal?:AbortSignal;voiceover?:VoiceoverTrackMeta;filmStyle?:PulseFilmStyle;
      autoMusic?:boolean;enableAutoFoley?:boolean;processScene?:boolean;semanticTiming?:SemanticTimingInput;plannedAudioMix?:PlannedOfflineAudioMix[];
    }
  ) {
    const current=activeProjectLatest.current;
    if(current!==activeProject||(!options.voiceover&&current.voiceover?.audioUrl))
      throw Error('Project changed or contains recorded narration; existing timeline was preserved.');
    options.signal?.throwIfAborted();
    const claim=claimGenBuild(genBuildRef.current);
    if(!claim.started)throw new GenBuildAlreadyRunning();
    const token=claim.token;
    genBuildRef.current=token;
    const abort=()=>token.cancel();
    options.signal?.addEventListener('abort',abort,{once:true});
    const check=()=>{
      options.signal?.throwIfAborted();
      if(token.cancelled||genBuildRef.current!==token)throw new GenBuildCancelled();
      if(activeProjectLatest.current!==current)throw Error('Project changed during generation; existing timeline was preserved.');
    };
    const expectedDuration=options.voiceover?.durationSec??scenes.reduce((sum,s)=>sum+s.duration,0);
    const cues=options.processScene?[]:options.voiceover?.subtitleCues??[];
    try{
      reportGenProgress(options.mode==='legacy-qwen'?'Building with explicitly selected legacy Qwen…':'Ranking actual editable scenes offline…',0,scenes.length);
      await yieldToPaint();check();
      let directedScenes:Scene[];let summary:string;
      let music:ReturnType<typeof directPulseMusic>|undefined;
      if(options.mode==='legacy-qwen'){
        const directed=await raceGenBuild(qwenDirect(scenes,(m,ms)=>{if(!token.cancelled&&genBuildRef.current===token)showToast(m,ms);},current.aspectRatio,(m,d,t)=>{if(!token.cancelled&&genBuildRef.current===token)reportGenProgress(m,d,t);},token.signal),token);
        check();
        reportGenProgress('Composing legacy scenes…',0,scenes.length);
        await yieldToPaint();check();
        const bridged=enhanceGeneratedScenes(scenes,current.aspectRatio,{voice:voiceTimingOf(options.voiceover),modelPlan:directed.modelPlan,modelArt:directed.modelArt});
        directedScenes=finalizePulseFoley(bridged.scenes,options.enableAutoFoley===true);
        if(options.autoMusic){
          try{music=directPulseMusic(directedScenes,planPulseEmotion(directedScenes),true,current.backgroundMusic,current.audioTrackId,bridged.bgmPlan);}
          catch(error){console.warn('Optional legacy music retained previous settings',error);}
        }
        summary=bridged.modelUsed?directed.coverage:'Legacy brain without model';
      }else{
        const local=directOfflineEditorialScenes(scenes,current.aspectRatio);
        if(!local.quality.ok)throw Error('Offline direction needs review: '+local.quality.issues.slice(0,4).join('; ')+'. Existing timeline was preserved.');
        directedScenes=local.scenes;summary=local.summary;
      }
      // Offline direction has no automatic Foley opt-in. Legacy direction has
      // already been gated above, including explicit silence/non-event lines.
      if(options.mode==='offline')directedScenes=enforcePulseFoleyPolicy(directedScenes,false);
      // The local Audio Engine must be callable without Qwen. User-selected
      // music only; use existing local procedural tracks, no external retrieval.
      if(options.mode==='offline'&&options.autoMusic&&!options.processScene){
        music=directPulseMusic(directedScenes,planPulseEmotion(directedScenes),true,current.backgroundMusic,current.audioTrackId,null,{localOnly:true});
        if(music)summary+=' · local music';
      }
      if(options.mode==='offline' && (directedScenes.length!==scenes.length||
        directedScenes.some((scene,i)=>scene.id!==scenes[i].id||scene.caption!==scenes[i].caption||
          scene.duration!==scenes[i].duration||
          JSON.stringify(scene.captionWindow)!==JSON.stringify(scenes[i].captionWindow)))){
        throw Error('Offline direction changed scene identity or authored timing. Existing timeline was preserved.');
      }
      // Final timing uses the actual engine layers, not the discarded preliminary artwork.
      if(options.mode==='offline'&&options.voiceover&&!options.processScene&&replace){
        directedScenes=finalizeSemanticVoiceover(directedScenes,cues,options.semanticTiming);
      }
      // Existing MotionForge tracks on independently supported actors, with
      // final source clock established first (also applies to script-only).
      if(options.mode==='offline'&&!options.processScene){
        const physical=applyPulseFinalPhysics(directedScenes);
        directedScenes=physical.scenes;
        if(physical.animated)summary+=' · '+physical.animated+' source-bound physical actions';
        const contextMotion=applyPulseContextActionMotion(directedScenes);
        directedScenes=contextMotion.scenes;
        const wheelRig=applyPulseWheelRig(directedScenes,current.aspectRatio);
        directedScenes=wheelRig.scenes;
        if(wheelRig.articulatedWheels)summary+=' · '+wheelRig.articulatedWheels+' linked rolling wheels';
        if(contextMotion.animatedActors)summary+=' · '+contextMotion.animatedActors+' source-bound actors animated';
        if(options.voiceover&&replace)directedScenes=applySemanticMotion(directedScenes,options.semanticTiming);
        if(!options.voiceover||replace){
          const ordered=options.voiceover?applyPulseSequentialVoiceoverShots(directedScenes,options.semanticTiming):applyPulseSequentialScriptShots(directedScenes);
          directedScenes=ordered.scenes;
          if(ordered.reveals)summary+=' · '+ordered.reveals+' source-timed editorial reveals';
          const comparison=applyPulseGroupComparisons(directedScenes);
          directedScenes=comparison.scenes;
          if(comparison.comparisons)summary+=' · '+comparison.comparisons+' paired group comparisons';
          const approach=applyPulseApproachMotion(directedScenes);
          directedScenes=approach.scenes;
          if(approach.approaches)summary+=' · '+approach.approaches+' source-bound approach motions';
          if(approach.departures)summary+=' · '+approach.departures+' source-bound departure motions';
          const reach=applyPulseHumanReachMotion(directedScenes,current.aspectRatio);
          directedScenes=reach.scenes;
          if(reach.reaches)summary+=' · '+reach.reaches+' articulated reach motions';
          const groupAction=applyPulseGroupSourceMotion(directedScenes,options.voiceover?options.semanticTiming:undefined);
          directedScenes=groupAction.scenes;
          if(groupAction.animated)summary+=' · '+groupAction.animated+' source-owned whole-object actions';
          const arrivals=applyPulseSourceRoleReveals(directedScenes,options.voiceover?options.semanticTiming:undefined);
          directedScenes=arrivals.scenes;
          if(arrivals.reveals)summary+=' · '+arrivals.reveals+' source-role arrivals on narration clock';
        }
      }
      // Optional film styling happens AFTER source-grounded direction and
      // timing. Original PulseCut and all other engines remain unchanged.
      if(!options.processScene){
        const requestedFilm=normalizePulseFilmStyle(options.voiceover?.filmStyle??options.filmStyle??'auto');
        const film=applyPulseFilmStyle(directedScenes,requestedFilm);
        directedScenes=film.scenes;
        if(requestedFilm==='auto'){
          const appliedLooks=new Set(directedScenes.filter(s=>!!s.filmStyle).map(s=>s.filmStyle));
          summary+=' · '+film.decision.reason+' ('+film.styledLayers+' editable layers'+(appliedLooks.size>1?', '+appliedLooks.size+' scene treatments':'')+')';
        }else if(film.styledLayers)summary+=' · '+film.decision.look+' ('+film.styledLayers+' editable layers)';
        const source=filmStyleSourceStatus(directedScenes,film.decision.look);
        if(!source.ready)summary+=' · native treatment only; '+source.reason;
      }
      // Finish the existing audio plan independently of the earlier Foley
      // mutation guard. Explicit sound/music opt-outs, source silence and
      // user-selected music remain distinct; narration stays unprocessed.
      if(options.mode==='offline'&&options.voiceover&&!options.processScene){
        const audio=finishOfflineAudioDirection(directedScenes,options.plannedAudioMix,current,options.autoMusic===true,options.enableAutoFoley===true,music);
        directedScenes=audio.scenes;music=audio.music;
      }
      if(options.mode==='offline'&&options.voiceover&&!options.processScene&&options.enableAutoFoley===true){
        const foley=applyOfflineNarratedFoley(directedScenes,true);
        directedScenes=foley.scenes;
        if(foley.cues)summary+=' · '+foley.cues+' local narrated sound cues';
      }
      // Explicit voiceover Build Scenes replaces the timeline and narration atomically.
      // Script-only generation keeps its existing manual-edit preservation policy.
      assertGeneratedScenes(directedScenes,expectedDuration,cues);
      const next=options.voiceover
        ?prepareVoiceoverTimelineCommit(current.scenes,directedScenes,replace,expectedDuration,cues)
        :prepareGeneratedTimelineCommit(current.scenes,directedScenes,replace);
      await yieldToPaint();check();
      mutateActiveProject(proj=>proj!==current?proj:applyGeneratedProjectCommit(proj,{scenes:next.scenes,...(options.voiceover?{voiceover:options.voiceover}:{}),...(music?{backgroundMusic:music,audioTrackId:music.trackId}:{})}));
      focusGeneratedTimeline(next.scenes,next.sceneIndex);
      showToast(`Built ${directedScenes.length} scenes · ${summary}`,15000);
    }catch(error){
      if(token.cancelled||options.signal?.aborted||error instanceof GenBuildCancelled){
        showToast('Build stopped — existing timeline was preserved.',8500);
        return;
      }
      throw error;
    }finally{
      options.signal?.removeEventListener('abort',abort);
      if(genBuildRef.current===token){
        genBuildRef.current=releaseGenBuild(genBuildRef.current,token);
        setGenProgress(null);
      }
    }
  }
  const handleApplyPulseCutScenes=async({scenes,voiceover,replaceExisting,autoMusic,enableAutoFoley,mode='offline',signal,processScene,semanticTiming,plannedAudioMix}:{
    scenes:Scene[];voiceover:VoiceoverTrackMeta;replaceExisting:boolean;autoMusic?:boolean;
    enableAutoFoley?:boolean;mode?:PulseDirectorMode;signal?:AbortSignal;processScene?:boolean;semanticTiming?:SemanticTimingInput;plannedAudioMix?:PlannedOfflineAudioMix[];
  })=>applyPulseDirection(scenes,replaceExisting,{mode,signal,voiceover,autoMusic,enableAutoFoley,processScene,semanticTiming,plannedAudioMix});
  const handleApplyScriptScenes=async(scenes:Scene[],replace:boolean,options:{mode?:PulseDirectorMode;signal?:AbortSignal;filmStyle?:PulseFilmStyle}={})=>
    applyPulseDirection(scenes,replace,{mode:options.mode??'offline',signal:options.signal,filmStyle:options.filmStyle});

  // Pro studio keyboard shortcuts in Editor (Undo/Redo, Space play/pause, Duplicate, Arrow nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[data-studio-launcher][open]') || activeView !== 'editor' || isExportOpen || isPulseCutOpen || isVoxScoreOpen || isCaptionStudioOpen || isKinoDirectorOpen || isDesignSenseOpen || isAudioMasterOpen || vectorForgeMode || vectorForgeOpen || isAssetVaultOpen || isEditorialOpen || isChromaOpen) return;
      if (mobileSheet !== 'none' || shouldIgnoreEditorShortcut(e)) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && selectedElement) {
        e.preventDefault();
        handleDuplicateElement(selectedElement.id);
        return;
      }

      // Copy/paste a layer across scenes: Ctrl+C copies the
      // selected layer (native text copy wins when she has text
      // selected; inputs/dialogs are already guarded above),
      // Ctrl+V pastes it into the current scene — hers there,
      // unlocked/visible, timing pulled inside this scene, dead
      // parent links dropped (pasteHandLayer). Repeated pastes
      // cascade by the duplicate step instead of stacking.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selectedElement
        && !window.getSelection()?.toString()) {
        e.preventDefault();
        layerClipboardRef.current = {
          element: JSON.parse(JSON.stringify(selectedElement)) as CanvasElement,
          pastes: 0,
        };
        showToast(`Copied layer “${selectedElement.label}” — Ctrl+V pastes it in any scene`, 3000);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && layerClipboardRef.current && !e.repeat) {
        e.preventDefault();
        const clipboard = layerClipboardRef.current;
        clipboard.pastes += 1;
        const aspect = aspectRatioValue(activeProject.aspectRatio);
        let spot = { x: clipboard.element.x, y: clipboard.element.y };
        for (let i = 0; i < clipboard.pastes; i++) {
          spot = duplicateElementPosition({ ...clipboard.element, ...spot }, aspect);
        }
        const newId = `el-${Date.now().toString(36)}-${clipboard.pastes}`;
        const maxZ = activeScene.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
        const pasted = pasteHandLayer(clipboard.element, activeScene.elements, activeScene.duration, {
          id: newId, ...spot, zIndex: maxZ + 1,
        });
        mutateActiveProject((proj) => ({
          ...proj,
          scenes: proj.scenes.map((scene, idx) =>
            idx === safeSceneIndex ? { ...scene, elements: [...scene.elements, pasted] } : scene
          ),
        }));
        setSelectedElementId(newId);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setPreviewingAudioId(null);
        setIsPlaying((prev) => !prev);
        return;
      }

      // Selected-layer keys: Delete/Backspace removes (tombstone
      // path, locked layers guarded inside), ]/[ step one place
      // in paint order, Escape deselects, arrows nudge — Alt for
      // a fine 0.1% step, Shift for 3%.
      if (selectedElement) {
        const action = layerShortcutAction(e);
        if (action) {
          e.preventDefault();
          if (action.kind === 'deselect') setSelectedElementId(null);
          else if (!selectedElement.locked) {
            if (action.kind === 'delete') handleDeleteElement(selectedElement.id);
            else if (action.kind === 'bring-forward') handleChangeLayerOrder(selectedElement.id, 'up');
            else if (action.kind === 'send-back') handleChangeLayerOrder(selectedElement.id, 'down');
            else {
              const next = nudgeElementPosition(selectedElement, action.dx, action.dy, aspectRatioValue(activeProject.aspectRatio));
              handleUpdateElement(
                selectedElement.id,
                action.dx !== 0 ? { x: next.x } : { y: next.y },
                true
              );
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Stable callbacks keep memoized non-transport UI out of playback renders.
  const selectView = useCallback((view: StudioView) => { setIsPlaying(false); setMobileSheet('none'); setMobileFocus(false); setMobileLayers(false); setActiveView(view); }, []);
  const openExport = useCallback(() => { setIsPlaying(false); setIsExportOpen(true); }, []);
  const retrySave = useCallback(() => setSaveAttempt(n => n + 1), []);
  const editVector = useCallback(() => { setIsPlaying(false); setPreviewingAudioId(null); setVectorForgeMode('edit'); }, []);
  const openPulseCut = useCallback(() => { setMobileSheet('none'); setIsPlaying(false); setIsPulseCutOpen(true); }, []);
  const openVoxScore = useCallback(() => { setMobileSheet('none'); setIsPlaying(false); setIsVoxScoreOpen(true); }, []);
  const importDockAssets = useCallback((files: FileList | File[]) => { void handleImportAssets(files); }, [handleImportAssets]);
  const addDockAsset = useCallback((asset: LibraryAsset) => addLibraryAssetToScene(asset), [addLibraryAssetToScene]);
  const launchStudio = useCallback((id: import('./utils/studioLauncher').StudioToolId) => {
            setIsPlaying(false);setPreviewingAudioId(null);
            switch(id){
              case 'director':setIsKinoDirectorOpen(true);break;
              case 'design':setIsDesignSenseOpen(true);break;
              case 'audio':setIsAudioMasterOpen(true);break;
              case 'vector':setVectorForgeMode('new');break;
              case 'assets':setIsAssetVaultOpen(true);break;
              case 'editorial':setIsEditorialOpen(true);break;
              case 'chroma':setIsChromaOpen(true);break;
              case 'pulse':setIsPulseCutOpen(true);break;
              case 'vox':setIsVoxScoreOpen(true);break;
              case 'caption':setIsCaptionStudioOpen(true);break;
            }
  }, []);
  // Inline arrows here defeated TopBar/StudioLauncher memo on every
  // playback frame (measured 2026-12-23: whole editor re-rendered
  // per rAF commit). Every callback handed to a memoized panel is
  // stable across frames; identity changes only with its real deps.
  const openVectorForge = useCallback(() => { setIsPlaying(false); setVectorForgeOpen(true); }, []);
  const backToProjects = useCallback(() => selectView('projects'), [selectView]);
  const renameProject = useCallback((name: string) =>
    dispatchProject({ type: 'rename', id: activeProject.id, name }), [activeProject.id]);
  const changeAspectRatio = useCallback((ratio: AspectRatio) =>
    mutateActiveProject((p) => ({ ...p, aspectRatio: ratio })), [mutateActiveProject]);
  const toggleCaptions = useCallback(() =>
    mutateActiveProject((p) => ({ ...p, showCaptions: !p.showCaptions })), [mutateActiveProject]);
  const updateCaptionStyle = useCallback((patch: Partial<CaptionStyleConfig>) =>
    mutateActiveProject((p) => ({
      ...p,
      showCaptions: true,
      captionStyle: { ...(p.captionStyle ?? createDefaultCaptionStyle('karaoke-pill')), ...patch },
    })), [mutateActiveProject]);
  const applyCaptionTemplateById = useCallback((templateId: CaptionTemplateId) => {
    mutateActiveProject((p) => ({
      ...p,
      showCaptions: true,
      captionStyle: applyCaptionTemplate(
        p.captionStyle ?? createDefaultCaptionStyle('karaoke-pill'), templateId),
    }));
    showToast(`Applied "${CAPTION_TEMPLATE_MAP[templateId].name}" captions`);
  }, [mutateActiveProject, showToast]);
  const openCaptionStudio = useCallback(() => { setIsPlaying(false); setIsCaptionStudioOpen(true); }, []);
  const previewMotion = useCallback(() => {
    setPreviewingAudioId(null);
    setCurrentTime(sceneStartSec);
    setIsPlaying(true);
  }, [sceneStartSec]);
  const seekSceneTime = useCallback((time: number) =>
    handleSeek(sceneStartSec + Math.min(time, Math.max(0, activeScene.duration - 0.000001))),
  [handleSeek, sceneStartSec, activeScene.duration]);
  const togglePlay = useCallback(() => {
    setPreviewingAudioId(null);
    setIsPlaying((prev) => !prev);
  }, []);
  const toggleMute = useCallback(() => {
    const nextMuted = !activeProject.audioMuted;
    voiceoverPlayer.setMuted(nextMuted);
    mutateActiveProject((p) => ({ ...p, audioMuted: nextMuted }));
  }, [activeProject.audioMuted, mutateActiveProject]);
  const selectBridgeFromTimeline = useCallback((index: number) => {
    handleSelectBridge(index);
    if (window.matchMedia("(max-width: 1023px)").matches) setMobileSheet("inspector");
  }, [handleSelectBridge]);
  const dropLibraryAsset = useCallback((asset: LibraryAsset, x: number, y: number) =>
    addLibraryAssetToScene(asset, x, y), [addLibraryAssetToScene]);
  const dropExternalFiles = useCallback((files: FileList | File[], x: number, y: number) =>
    void handleImportAssets(files, { x, y }), [handleImportAssets]);
  const addMobileAsset = useCallback((asset: LibraryAsset) => {
    addDockAsset(asset); setMobileSheet('none');
  }, [addDockAsset]);
  // Inspector only needs coarse time (Motion Composer playhead);
  // 2 Hz while playing, exact when paused/scrubbing. The stage and
  // timeline keep the exact per-frame clock — smoothness there is
  // never traded away.
  const inspectorSceneTime = isPlaying ? Math.floor(sceneLocalTime * 2) / 2 : sceneLocalTime;
  // Objects come/go layer by layer: one history entry staggering
  // every visible unlocked layer's in/out window (back-to-front in,
  // front-to-back out). Nothing removed; chosen animations kept.
  const staggerLayers = useCallback(() => {
    const patches = staggerLayerInOut(activeScene.elements, activeScene.duration);
    if (!patches.size) {
      showToast('Stagger needs at least 2 visible unlocked layers in a scene over 1.2s');
      return;
    }
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((scene, idx) => idx === safeSceneIndex
        // Her stagger timing is a field-level choice (clip window +
        // in/out animation): regeneration keeps her timing but the
        // layer content underneath still refreshes.
        ? { ...scene, elements: scene.elements.map(e => patches.has(e.id) ? markManualFields(e, patches.get(e.id)!) : e) }
        : scene),
    }));
    showToast(`Staggered ${patches.size} layers in/out layer by layer`);
  }, [activeScene, safeSceneIndex, mutateActiveProject, showToast]);

  // Retained studios stay mounted after first use (draft state), but
  // their element identity must survive playback frames or React
  // re-executes e.g. the whole PulseCut modal body every rAF commit
  // even while closed. Deps are exactly the values each studio
  // reads; a project/scene edit recreates the element as before.
  const pulseCutStudio = useMemo(() => (
    <DeferredStudio retain open={isPulseCutOpen} onClose={() => setIsPulseCutOpen(false)}>
      <PulseCutModal
        key={activeProject.id}
        isOpen={isPulseCutOpen}
        existingVoiceover={activeProject.voiceover}
        manualAudioMaster={activeProject.audioMaster?.enabled === true}
        customLibraryAssets={customAssets}
        onVaultAssetSaved={a => setCustomAssets(old => [a, ...old.filter(x => x.id !== a.id)])}
        onClose={() => setIsPulseCutOpen(false)}
        ratio={activeProject.aspectRatio}
        directorMode={pulseDirectorMode}
        onDirectorModeChange={setPulseDirectorMode}
        onApplyScriptScenes={handleApplyScriptScenes}
        onApplyGeneratedScenes={handleApplyPulseCutScenes}
      />
    </DeferredStudio>
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [isPulseCutOpen, activeProject, pulseDirectorMode, customAssets]);
  const voxScoreStudio = useMemo(() => (
    <DeferredStudio retain open={isVoxScoreOpen} onClose={() => setIsVoxScoreOpen(false)}>
      <VoxScoreModal
        isOpen={isVoxScoreOpen}
        config={activeBackgroundMusic}
        scenes={activeProject.scenes}
        voiceover={activeProject.voiceover}
        onClose={() => setIsVoxScoreOpen(false)}
        onApplyConfig={handleApplyBackgroundMusic}
        onOpenPulseCut={() => setIsPulseCutOpen(true)}
      />
    </DeferredStudio>
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [isVoxScoreOpen, activeProject.id, activeBackgroundMusic,
      activeProject.scenes, activeProject.voiceover, mutateActiveProject, showToast]);
  const captionStudio = useMemo(() => (
    <DeferredStudio retain open={isCaptionStudioOpen} onClose={() => setIsCaptionStudioOpen(false)}>
      <CaptionStudioModal
        onBuildSong={({ scenes: builtScenes, voiceover, captionStyle }) => {
          setIsPlaying(false);
          const bridged=enhanceGeneratedScenes(builtScenes,activeProject.aspectRatio,{song:true,lyricBase:captionStyle.lyricMotion,voice:voiceTimingOf(voiceover)});
          const scenes=bridged.scenes;
          mutateActiveProject(p => ({ ...p, scenes, voiceover, captionStyle, showCaptions: true, audioTrackId: null, backgroundMusic: { ...createDefaultBackgroundMusicConfig(null), enabled: false }, audioMuted: false, audioVolume: 1 }));
          setActiveSceneIndex(0); setSelectedElementId(null); setCurrentTime(0); setIsCaptionStudioOpen(false); showToast(`Built ${scenes.length} synchronized lyric scenes · repo tools filled gaps in ${bridged.enhanced}`);
        }}
        lyricAudioUrl={activeProject.voiceover?.audioUrl}
        isOpen={isCaptionStudioOpen}
        projectName={activeProject.name}
        aspectRatio={activeProject.aspectRatio}
        scenes={activeProject.scenes}
        activeSceneIndex={safeSceneIndex}
        showCaptions={activeProject.showCaptions}
        captionStyle={activeCaptionStyle}
        onClose={() => setIsCaptionStudioOpen(false)}
        onApply={({ showCaptions: nextShow, captionStyle: nextStyle, sceneCaptionUpdates }) => {
          const updateMap = new Map(sceneCaptionUpdates.map((u) => [u.sceneId, u]));
          mutateActiveProject((p) => ({
            ...p,
            showCaptions: nextShow,
            captionStyle: nextStyle,
            scenes: p.scenes.map((s) => {
              const upd = updateMap.get(s.id);
              if (!upd) return s;
              const changedFields=[
                ...(upd.caption!==s.caption?['caption']:[]),
                ...(JSON.stringify(upd.captionHighlightedWords)!==JSON.stringify(s.captionHighlightedWords??[])?['captionHighlightedWords']:[]),
                ...(Object.prototype.hasOwnProperty.call(upd,'captionWindow')&&JSON.stringify(upd.captionWindow??undefined)!==JSON.stringify(s.captionWindow)?['captionWindow']:[]),
              ];
              return {
                ...s,
                caption: upd.caption,
                captionHighlightedWords: upd.captionHighlightedWords,
                ...(Object.prototype.hasOwnProperty.call(upd, 'captionWindow') ? { captionWindow: upd.captionWindow ?? undefined } : {}),
                // Her caption edits are manual: Build Scenes must keep
                // them and still match this scene by its old caption.
                // Fields she sets here are no longer agent-revisable.
                ...(changedFields.length?{manualFields:[...new Set([...(s.manualFields??[]),...changedFields])],agentFields:(s.agentFields??[]).filter(f=>!changedFields.includes(f))}:{}),
                ...(upd.caption!==s.caption&&!s.manualCaptionOrigin?{manualCaptionOrigin:s.caption.trim().toLowerCase().replace(/\s+/g,' ')}:{}),
              };
            }),
          }));
          setIsCaptionStudioOpen(false);
          showToast(
            nextShow
              ? `Caption Studio applied (${nextStyle.lyricMotion ? 'LyricMotion' : CAPTION_TEMPLATE_MAP[nextStyle.templateId].name})`
              : 'Captions hidden for this project'
          );
        }}
      />
    </DeferredStudio>
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // safeSceneIndex deliberately not a dep: it changes at every
    // scene boundary during playback, and opening the studio
    // (isCaptionStudioOpen dep) recreates the element with the
    // then-current index. Caption design/props are untouched.
  ), [isCaptionStudioOpen, activeProject.id, activeProject.voiceover?.audioUrl,
      activeProject.name, activeProject.aspectRatio, activeProject.scenes,
      activeProject.showCaptions, activeCaptionStyle,
      mutateActiveProject, showToast]);
  const exportStudio = useMemo(() => (
    <DeferredStudio retain open={isExportOpen} onClose={() => setIsExportOpen(false)}>
      <ExportModal
        isOpen={isExportOpen}
        project={activeProject}
        onClose={() => setIsExportOpen(false)}
        onApplyAspectRatio={(ratio) => {
          mutateActiveProject((p) => ({ ...p, aspectRatio: ratio }));
          showToast(`Stage updated to ${ratio}`);
        }}
      />
    </DeferredStudio>
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [isExportOpen, activeProject, mutateActiveProject, showToast]);

  if (!storageReady) return <div role="status" className="p-8 bg-[#0F1115] text-white min-h-screen">{saveStatus}{saveStatus.startsWith('Storage unavailable') && <div className="mt-4"><p>Existing project data has not been overwritten. Close other Kinocraft tabs or check browser storage, then retry.</p><button type="button" className="mt-3 underline" onClick={() => { setRecoverBackup(false); setAllowMissingMedia(false); setLoadAttempt(n => n + 1); }}>Retry loading</button><button type="button" className="mt-3 ml-4 underline" onClick={() => { if (window.confirm('Restore the previous saved snapshot? More recent changes may be lost.')) { setRecoverBackup(true); setAllowMissingMedia(false); setLoadAttempt(n => n + 1); } }}>Restore previous snapshot</button>{saveStatus.includes('referenced media file(s) missing') && <button type="button" className="mt-3 ml-4 underline" onClick={() => { if (window.confirm('Open the incomplete current projects to reattach missing media? The existing recovery backup will be preserved.')) { setRecoverBackup(false); setAllowMissingMedia(true); setLoadAttempt(n => n + 1); } }}>Open incomplete projects</button>}</div>}</div>;

  return (
    <div className="h-dvh w-full min-w-0 flex flex-col bg-[#0F1115] text-[#F4F6F8] overflow-hidden">
      <TopBar
        activeView={activeView}
        onSelectView={selectView}
        onOpenVectorForge={activeView==='editor' ? openVectorForge : undefined}
        onOpenAgent={activeView==='editor' ? openAgent : undefined}
        onOpenExport={openExport}
      />

      <KinoAgentWindow dialogRef={agentDialogRef} onClose={closeAgent} onCommand={runAgent} canUndo={Boolean(undoTarget(projectState,activeProject.id))} onUndo={handleUndo} directionMode={pulseDirectorMode} onOpenDirectionSettings={()=>{closeAgent();setIsPulseCutOpen(true);}} />

      {activeView !== 'editor' && <div role="status" className="shrink-0 px-4 py-2 text-xs bg-[#191D26] border-b border-[#252A36] flex flex-wrap items-center gap-3"><span className={shouldWarnBeforeLeaving(saveStatus)?'text-amber-300':'text-[#CBD5E1]'}>{saveStatus}</span>{saveStatus.startsWith('NOT SAVED') && <button type="button" className="underline text-[#FF946E]" onClick={retrySave}>Retry save</button>}</div>}

      {/* Main Studio Views */}
      {activeView === 'editor' && (
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-y-auto overscroll-contain lg:overflow-hidden">
          <StudioLauncher
            projectName={activeProject.name}
            onBackToProjects={backToProjects}
            onOpenAgent={openAgent}
            onRenameProject={renameProject}
            onExport={openExport}
            previewProfile={previewProfile}
            onPreviewProfileChange={changePreviewProfile}
            saveStatus={saveStatus} scenes={activeProject.scenes} onApplyScenes={applyRepoPlanScenes}
            onRetrySave={saveStatus.startsWith('NOT SAVED') ? retrySave : undefined}
            onLaunch={launchStudio} onEditVector={selectedElement?.vectorForge&&!selectedElement.locked?editVector:undefined}
          />
          {/* Desktop 3-Column Studio Body + Responsive Mobile Stack */}
          <div className="flex-1 flex min-h-[220px] min-w-0 lg:min-h-0 overflow-hidden">
            {/* Left Dock (Desktop) */}
            <div className="hidden lg:block w-[276px] shrink-0 h-full">
              <AssetDock
                activeAudioTrackId={activeBackgroundMusic.trackId ?? activeProject.audioTrackId}
                backgroundMusic={activeBackgroundMusic}
                voiceover={activeProject.voiceover}
                previewingAudioId={previewingAudioId}
                favoriteAssetIds={favoriteAssetIds}
                customAssets={customAssets}
                isImportingAssets={isImportingAssets}
                onImportAssets={importDockAssets}
                onDeleteCustomAsset={handleDeleteCustomAsset}
                onToggleFavoriteAsset={handleToggleFavoriteAsset}
                onAddAsset={addDockAsset}
                onSelectAudioTrack={handleSelectAudioTrack}
                onToggleAudioPreview={handleToggleAudioPreview}
                onOpenPulseCut={openPulseCut}
                onOpenVoxScore={openVoxScore}
              />
            </div>

            {/* Center Stage */}
            <StageCanvas
              project={activeProject}
              projectTime={currentTime}
              previewAtTime={previewAtTime}
              previewResetEpoch={generatedPreviewEpoch}
              strictTimingPreview={layerTimingPreview}
              projectName={activeProject.name}
              aspectRatio={activeProject.aspectRatio}
              scene={activeScene}
              previousScene={previousScene}
              sceneLocalTime={sceneLocalTime}
              isPlaying={isPlaying}
              showCaptions={activeProject.showCaptions}
              captionStyle={activeCaptionStyle}
              selectedElementId={selectedElementId}
              canUndo={Boolean(undoTarget(projectState,activeProject.id))}
              canRedo={Boolean(redoTarget(projectState,activeProject.id))}
              customAssets={customAssets}
              onChangeProjectName={renameProject}
              onChangeAspectRatio={changeAspectRatio}
              onToggleCaptions={toggleCaptions}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSelectElement={setSelectedElementId}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
              onDropLibraryAsset={dropLibraryAsset}
              onDropExternalFiles={dropExternalFiles}
            />

            {/* Right Inspector (Desktop) */}
            <div className="hidden lg:block w-[284px] shrink-0 h-full">
              <InspectorPanel
                aspectRatio={activeProject.aspectRatio}
                sceneLocalTime={inspectorSceneTime}
                onSeekSceneTime={seekSceneTime}
                scenes={activeProject.scenes}
                activeSceneIndex={safeSceneIndex}
                scene={activeScene}
                selectedElement={selectedElement}
                focusedBridgeToIndex={focusedBridgeToIndex}
                bridgeFocusTick={bridgeFocusTick}
                onSelectBridge={handleSelectBridge}
                onSelectElement={setSelectedElementId}
                onUpdateElement={handleUpdateElement}
                onDuplicateElement={handleDuplicateElement}
                onDeleteElement={handleDeleteElement}
                onChangeLayerOrder={handleChangeLayerOrder}
                onUpdateScene={handleUpdateScene}
                onApplyBridgeTransition={handleApplyBridgeTransition}
                onApplyTransitionAll={handleApplyTransitionAll}
                onSmartBridges={handleSmartBridges}
                onPreviewBridge={handlePreviewBridge}
                onAddScene={handleAddScene}
                onStaggerLayers={staggerLayers}
                onAutoFoleyScene={handleAutoFoleyScene}
                onClearSceneFoley={handleClearSceneFoley}
                showCaptions={activeProject.showCaptions}
                captionStyle={activeCaptionStyle}
                onToggleCaptions={toggleCaptions}
                onUpdateCaptionStyle={updateCaptionStyle}
                onApplyCaptionTemplate={applyCaptionTemplateById}
                onOpenCaptionStudio={openCaptionStudio}
                onPreviewMotion={previewMotion}
              />
            </div>
          </div>

          <div ref={mobileLayerRef} className={mobileFocus?'hidden lg:block':'block'}>
          <LayerTimeline open={mobileLayers} onOpenChange={setMobileLayers} scene={activeScene} time={inspectorSceneTime} selected={selectedElementId}
            onSeek={(t)=>{setLayerTimingPreview(n => n + 1);handleSeek(sceneStartSec+Math.min(t,Math.max(0,activeScene.duration-0.000001)));}} onSelect={setSelectedElementId}
            onUpdate={(id,patch)=>{setIsPlaying(false);setLayerTimingPreview(n => n + 1);setPreviewAtTime(true);handleUpdateElement(id,patch);}}
            onDuplicate={handleDuplicateElement} onDelete={handleDeleteElement}/>
          </div>
          {/* Multi-Scene Bottom Timeline */}
          <TimelineBar
            compactPreview={mobileFocus}
            scenes={activeProject.scenes}
            activeSceneIndex={safeSceneIndex}
            focusedBridgeToIndex={focusedBridgeToIndex}
            currentTime={currentTime}
            isPlaying={isPlaying}
            audioTrack={activeAudioTrack}
            backgroundMusic={activeBackgroundMusic}
            liveMusicGain={liveMusicGain}
            voiceover={activeProject.voiceover}
            audioMuted={activeProject.audioMuted}
            showCaptions={activeProject.showCaptions}
            onTogglePlay={togglePlay}
            onSeek={handleSeek}
            onSelectScene={handleSelectScene}
            onSelectBridge={selectBridgeFromTimeline}
            onAddScene={handleAddScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onReorderScenes={handleReorderScenes}
            onToggleMute={toggleMute}
            onOpenPulseCut={openPulseCut}
            onOpenVoxScore={openVoxScore}
            onOpenCaptionStudio={openCaptionStudio}
          />
          </div>
          <nav aria-label="Mobile editing tools" className="lg:hidden shrink-0 grid grid-cols-6 gap-1 px-1 pt-1 pb-[max(6px,env(safe-area-inset-bottom))] border-t border-[#303746] bg-[#161A23]">
            {[
              {label:'Media',Icon:PlusSquare,action:()=>{setIsPlaying(false);setMobileSheet('assets');},active:mobileSheet==='assets'},
              {label:'Edit',Icon:SlidersHorizontal,action:()=>{setIsPlaying(false);setMobileSheet('inspector');},active:mobileSheet==='inspector'},
              {label:'Text',Icon:Captions,action:()=>{setIsPlaying(false);setIsCaptionStudioOpen(true);},active:false},
              {label:'Audio',Icon:Music,action:openVoxScore,active:false},
              {label:'Layers',Icon:Layers,action:()=>{setMobileFocus(false);setMobileLayers(!mobileLayers);if(!mobileLayers)requestAnimationFrame(()=>mobileLayerRef.current?.scrollIntoView({block:'nearest'}));},active:mobileLayers&&!mobileFocus},
              {label:mobileFocus?'Timeline':'Focus',Icon:mobileFocus?Minimize2:Maximize2,action:()=>setMobileFocus(v=>!v),active:mobileFocus}
            ].map(({label,Icon,action,active})=><button key={label} type="button" aria-pressed={active} onClick={action} className={`min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-semibold ${active?'bg-[#34241F] text-[#FF946E]':'text-[#CBD5E1] active:bg-[#272E3D]'}`}><Icon className="w-5 h-5" aria-hidden="true"/><span>{label}</span></button>)}
          </nav>
        </div>
      )}

      {activeView === 'templates' && (
        <TemplatesView
          onUseTemplate={handleUseTemplate}
          onCreateBlank={handleCreateBlankProject}
        />
      )}

      {activeView === 'library' && (
        <LibraryView
          activeSceneTitle={activeScene.title}
          activeAudioTrackId={activeProject.audioTrackId}
          previewingAudioId={previewingAudioId}
          favoriteAssetIds={favoriteAssetIds}
          customAssets={customAssets}
          isImportingAssets={isImportingAssets}
          onImportAssets={importDockAssets}
          onDeleteCustomAsset={handleDeleteCustomAsset}
          onToggleFavoriteAsset={handleToggleFavoriteAsset}
          onAddAssetAndOpenEditor={(asset) => {
            addLibraryAssetToScene(asset);
            setActiveView('editor');
          }}
          onSelectAudioTrack={handleSelectAudioTrack}
          onToggleAudioPreview={handleToggleAudioPreview}
        />
      )}

      {activeView === 'projects' && (
        <ProjectsView
          projects={projects}
          activeProjectId={activeProject.id}
          onOpenProject={handleOpenProject}
          onCreateBlank={handleCreateBlankProject}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onRestoreProject={project=>setProjects(prev=>[project,...prev])}
        />
      )}

      {/* Mobile Android Bottom Sheet for Assets / Inspector */}
      {mobileSheet !== 'none' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={mobileSheet === 'assets' ? 'Asset Library Sheet' : 'Properties Sheet'}
          className="lg:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end"
          onClick={() => setMobileSheet('none')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[min(82dvh,720px)] pb-[env(safe-area-inset-bottom)] bg-[#151820] rounded-t-2xl border-t border-[#2A303E] flex flex-col overflow-hidden"
          >
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4 shrink-0">
              <h2 className="text-sm font-semibold">{mobileSheet==='assets'?'Add media':selectedElement?'Layer properties':'Scene properties'}</h2>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                aria-label="Close drawer"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#9AA3B2] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              {mobileSheet === 'assets' ? (
                <AssetDock
                  activeAudioTrackId={activeBackgroundMusic.trackId ?? activeProject.audioTrackId}
                  backgroundMusic={activeBackgroundMusic}
                  voiceover={activeProject.voiceover}
                  previewingAudioId={previewingAudioId}
                  favoriteAssetIds={favoriteAssetIds}
                  customAssets={customAssets}
                  isImportingAssets={isImportingAssets}
                  onImportAssets={importDockAssets}
                  onDeleteCustomAsset={handleDeleteCustomAsset}
                  onToggleFavoriteAsset={handleToggleFavoriteAsset}
                  onAddAsset={addMobileAsset}
                  onSelectAudioTrack={handleSelectAudioTrack}
                  onToggleAudioPreview={handleToggleAudioPreview}
                  onOpenPulseCut={openPulseCut}
                  onOpenVoxScore={openVoxScore}
                />
              ) : (
                <InspectorPanel
                  aspectRatio={activeProject.aspectRatio}
                  sceneLocalTime={inspectorSceneTime}
                onSeekSceneTime={seekSceneTime}
                scenes={activeProject.scenes}
                  activeSceneIndex={safeSceneIndex}
                  scene={activeScene}
                  selectedElement={selectedElement}
                  focusedBridgeToIndex={focusedBridgeToIndex}
                  bridgeFocusTick={bridgeFocusTick}
                  onSelectBridge={handleSelectBridge}
                  onSelectElement={setSelectedElementId}
                  onUpdateElement={handleUpdateElement}
                  onDuplicateElement={handleDuplicateElement}
                  onDeleteElement={handleDeleteElement}
                  onChangeLayerOrder={handleChangeLayerOrder}
                  onUpdateScene={handleUpdateScene}
                  onApplyBridgeTransition={handleApplyBridgeTransition}
                  onApplyTransitionAll={handleApplyTransitionAll}
                onSmartBridges={handleSmartBridges}
                  onPreviewBridge={(toIdx) => {
                    setMobileSheet('none');
                    handlePreviewBridge(toIdx);
                  }}
                  onAddScene={handleAddScene}
                  onStaggerLayers={staggerLayers}
                  onAutoFoleyScene={handleAutoFoleyScene}
                  onClearSceneFoley={handleClearSceneFoley}
                  showCaptions={activeProject.showCaptions}
                  captionStyle={activeCaptionStyle}
                  onToggleCaptions={() =>
                    mutateActiveProject((p) => ({ ...p, showCaptions: !p.showCaptions }))
                  }
                  onUpdateCaptionStyle={(patch) =>
                    mutateActiveProject((p) => ({
                      ...p,
                      showCaptions: true,
                      captionStyle: {
                        ...(p.captionStyle ?? createDefaultCaptionStyle('karaoke-pill')),
                        ...patch,
                      },
                    }))
                  }
                  onApplyCaptionTemplate={(templateId: CaptionTemplateId) => {
                    mutateActiveProject((p) => ({
                      ...p,
                      showCaptions: true,
                      captionStyle: applyCaptionTemplate(
                        p.captionStyle ?? createDefaultCaptionStyle('karaoke-pill'),
                        templateId
                      ),
                    }));
                    showToast(`Applied "${CAPTION_TEMPLATE_MAP[templateId].name}" captions`);
                  }}
                  onOpenCaptionStudio={() => {
                    setMobileSheet('none');
                    setIsPlaying(false);
                    setIsCaptionStudioOpen(true);
                  }}
                  onPreviewMotion={() => {
                    setMobileSheet('none');
                    setPreviewingAudioId(null);
                    setCurrentTime(sceneStartSec);
                    setIsPlaying(true);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {isChromaOpen && <DeferredStudio open={isChromaOpen} onClose={()=>setIsChromaOpen(false)}><ChromaCraftModal onApplyStyle={(style,options)=>{mutateActiveProject(p=>applyVisualStyle(p,style,options));setIsChromaOpen(false);showToast("Visual system applied");}} project={activeProject} sceneId={activeScene.id} onClose={()=>setIsChromaOpen(false)} onApply={draft=>{mutateActiveProject(p=>({...p,colorGrade:draft.colorGrade,chromaPalette:draft.chromaPalette,scenes:p.scenes.map(s=>{const grade=draft.scenes.find(d=>d.id===s.id)?.colorGrade;return{...s,colorGrade:grade,...(JSON.stringify(grade)!==JSON.stringify(s.colorGrade)?{manualFields:[...new Set([...(s.manualFields??[]),'colorGrade'])],agentFields:(s.agentFields??[]).filter(f=>f!=='colorGrade')}:{})};})}));setIsChromaOpen(false);showToast("ChromaCraft settings applied");}}/></DeferredStudio>}
      {isEditorialOpen && <DeferredStudio open={isEditorialOpen} onClose={()=>setIsEditorialOpen(false)}><EditorialStudioModal onClose={()=>setIsEditorialOpen(false)} onAdd={a=>{addLibraryAssetToScene(a);setIsEditorialOpen(false);}}/></DeferredStudio>}
      {isAssetVaultOpen && <DeferredStudio open={isAssetVaultOpen} onClose={()=>setIsAssetVaultOpen(false)}><AssetVaultModal assets={customAssets} selected={selectedElement} favorites={favoriteAssetIds} onFavorite={handleToggleFavoriteAsset} onSave={a=>setCustomAssets(old=>[a,...old.filter(x=>x.id!==a.id)])} onRemove={id=>{setCustomAssets(old=>old.filter(x=>x.id!==id));setFavoriteList(old=>old.filter(x=>x!==id));}} onAdd={a=>{addLibraryAssetToScene(a);setIsAssetVaultOpen(false);}} onBackground={url=>{mutateActiveProject(p=>({...p,scenes:p.scenes.map((s,i)=>i===safeSceneIndex?{...s,backgroundType:'image',backgroundImage:url,manualFields:[...new Set([...(s.manualFields??[]),'backgroundType','backgroundImage'])],agentFields:(s.agentFields??[]).filter(f=>f!=='backgroundType'&&f!=='backgroundImage')}:s)}));setIsAssetVaultOpen(false);showToast('Background applied');}} onMusic={a=>{const url=createManagedMediaUrl(a.blob);mutateActiveProject(p=>({...p,audioTrackId:null,audioMuted:false,backgroundMusic:{...(p.backgroundMusic??createDefaultBackgroundMusicConfig(null)),enabled:true,source:'custom',narrativeContinuity:false,manualChoice:true,trackId:null,customName:a.name,customAudioUrl:url,customWaveform:undefined}}));setIsAssetVaultOpen(false);showToast('Custom soundtrack applied');}} onClose={()=>setIsAssetVaultOpen(false)}/></DeferredStudio>}
      {vectorForgeMode && <DeferredStudio open={Boolean(vectorForgeMode)} onClose={()=>setVectorForgeMode(null)}><VectorForgeModal initial={vectorForgeMode==='edit'?selectedElement?.vectorForge:undefined} onClose={()=>setVectorForgeMode(null)} onApply={doc=>{if(vectorForgeMode==='edit'){if(selectedElement?.vectorForge&&!selectedElement.locked)handleUpdateElement(selectedElement.id,{vectorForge:doc},true);}else addLibraryAssetToScene({id:'vectorforge-'+Date.now(),name:'Custom vector',category:'Graphics',industry:'General',tags:['vector'],description:'Editable vector illustration',elementTemplate:{type:'image',label:'Custom vector',width:40,height:50,color:'#72B8AE',fontSize:24,opacity:1,animation:'none',delay:0,vectorForge:doc}});setVectorForgeMode(null);}}/></DeferredStudio>}
      {vectorForgeOpen && <DeferredStudio open={vectorForgeOpen} onClose={() => setVectorForgeOpen(false)}><VectorForgeDialog
        initial={selectedElement?.locked ? undefined : selectedElement?.vectorGraphic}
        onClose={() => setVectorForgeOpen(false)}
        onApply={(graphic: VectorGraphic, replacing: boolean) => {
          const patch = { vectorGraphic: graphic, imageUrl: vectorDataUrl(graphic), label: graphic.title };
          if (replacing && selectedElement?.vectorGraphic && !selectedElement.locked) {
            handleUpdateElement(selectedElement.id, patch, true);
          } else {
            const id = crypto.randomUUID();
            const element: CanvasElement = { ...patch, id, type: 'image', diagram: true, manualEdit: true, manualAdded: true, x: 15, y: 12, width: 70, height: 76, color: '#ffffff', fontSize: 18, opacity: 1, animation: 'none', delay: 0, zIndex: 1 };
            mutateActiveProject(project => ({ ...project, scenes: project.scenes.map((scene, index) => index !== safeSceneIndex ? scene : {
              ...scene, elements: [...scene.elements, { ...element, zIndex: Math.max(0, ...scene.elements.map(e => e.zIndex)) + 1 }],
            }) }));
            setSelectedElementId(id);
            showToast('Vector added to ' + activeScene.title);
          }
          setVectorForgeOpen(false);
        }}
      /></DeferredStudio>}
      {isAudioMasterOpen && <DeferredStudio open={isAudioMasterOpen} onClose={()=>setIsAudioMasterOpen(false)}><AudioMasterModal project={activeProject} onClose={()=>setIsAudioMasterOpen(false)} onApply={audioMaster=>{mutateActiveProject(p=>({...p,audioMaster}));setIsAudioMasterOpen(false);showToast("AudioMaster settings applied");}}/></DeferredStudio>}
      {isDesignSenseOpen && <DeferredStudio open={isDesignSenseOpen} onClose={()=>setIsDesignSenseOpen(false)}><DesignSenseModal onApplyStyle={(style,options)=>{mutateActiveProject(p=>applyVisualStyle(p,style,options));setIsDesignSenseOpen(false);showToast("Visual system applied");}} project={activeProject} onClose={()=>setIsDesignSenseOpen(false)} onApply={ids=>{mutateActiveProject(p=>applyLayoutFixes(p,ids));setIsDesignSenseOpen(false);showToast('DesignSense: selected fixes applied');}}/></DeferredStudio>}
      {isKinoDirectorOpen && <DeferredStudio open={isKinoDirectorOpen} onClose={()=>setIsKinoDirectorOpen(false)}><KinoDirectorModal project={activeProject} onClose={()=>setIsKinoDirectorOpen(false)} onApply={options=>{mutateActiveProject(p=>directProject(p,options).project);setIsKinoDirectorOpen(false);showToast('KinoDirector: selected changes applied');}}/></DeferredStudio>}
      {/* Retained studios: memoized elements (see above) so closed
          studios do not re-render on every playback frame. */}
      {pulseCutStudio}
      {voxScoreStudio}
      {captionStudio}
      {exportStudio}

      {genProgress && <GenProgressBar progress={genProgress} onStop={()=>genBuildRef.current?.cancel()} />}
      {/* Quiet Action Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[300] max-w-[92vw] px-4 py-2 rounded-lg bg-[#1F2430] border border-[#343C4F] text-xs font-medium text-[#F4F6F8] shadow-xl pointer-events-none text-center"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
