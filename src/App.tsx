import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, PlusSquare, SlidersHorizontal, X } from 'lucide-react';
import { AssetDock } from './components/AssetDock';
import { CaptionStudioModal } from './components/CaptionStudioModal';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LibraryView } from './components/LibraryView';
import { ProjectsView } from './components/ProjectsView';
import { PulseCutModal } from './components/PulseCutModal';
import { StageCanvas } from './components/StageCanvas';
import { TemplatesView } from './components/TemplatesView';
import { TimelineBar } from './components/TimelineBar';
import { TopBar } from './components/TopBar';
import { VectorForgeDialog } from './components/VectorForgeDialog';
import { vectorDataUrl, type VectorGraphic } from './utils/vectorForge';
import { VoxScoreModal } from './components/VoxScoreModal';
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
  autoScoreSceneFoley,
  collectFoleyCuesInWindow,
  kinetiFoleyEngine,
} from './utils/kinetiFoley';
import {
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  reorderItems,
} from './utils/timeline';
import {
  getTransitionLabel,
  type CanonicalTransitionType,
} from './utils/transitions';
import { voiceoverPlayer } from './utils/voiceoverPlayer';
import {
  computeVoxScoreReactionAtTime,
  createDefaultBackgroundMusicConfig,
  extractVoiceEnvelopeCurve,
  voxScoreEngine,
} from './utils/voxScoreEngine';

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
  const [projects, setProjects] = useState<VideoProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => loadInitialProjects()[0].id);
  const [activeView, setActiveView] = useState<StudioView>('editor');
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [vectorForgeOpen, setVectorForgeOpen] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [focusedBridgeToIndex, setFocusedBridgeToIndex] = useState<number | null>(null);
  const [bridgeFocusTick, setBridgeFocusTick] = useState(0);
  const [favoriteList, setFavoriteList] = useState<string[]>(loadInitialFavorites);
  const [customAssets, setCustomAssets] = useState<LibraryAsset[]>([]);
  const [isImportingAssets, setIsImportingAssets] = useState(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewingAudioId, setPreviewingAudioId] = useState<string | null>(null);

  // History for Undo/Redo of active project
  const [pastHistory, setPastHistory] = useState<VideoProject[]>([]);
  const [futureHistory, setFutureHistory] = useState<VideoProject[]>([]);

  // Modals & Mobile bottom sheets
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isPulseCutOpen, setIsPulseCutOpen] = useState(false);
  const [isVoxScoreOpen, setIsVoxScoreOpen] = useState(false);
  const [isCaptionStudioOpen, setIsCaptionStudioOpen] = useState(false);
  const [liveMusicGain, setLiveMusicGain] = useState(0.66);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'assets' | 'inspector'>('none');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2400);
  }, []);

  // Persist projects and favorites to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteList));
    } catch {
      // Ignore storage errors
    }
  }, [favoriteList]);

  useEffect(() => {
    let active = true;
    void loadCustomAssetsFromDb().then((loaded) => {
      if (active && loaded.length > 0) {
        setCustomAssets(loaded);
      }
    });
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
    (assetId: string) => {
      setCustomAssets((prev) => prev.filter((a) => a.id !== assetId));
      setFavoriteList((prev) => prev.filter((id) => id !== assetId));
      void deleteCustomAssetFromDb(assetId);
      showToast('Removed imported asset from library');
    },
    [showToast]
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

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

  const totalDuration = useMemo(
    () => getTotalDuration(activeProject.scenes),
    [activeProject.scenes]
  );

  const voiceEnvelope = useMemo(
    () => extractVoiceEnvelopeCurve(activeProject.voiceover, activeProject.scenes, 96),
    [activeProject.voiceover, activeProject.scenes]
  );

  // Helper to update the active project cleanly with optional Undo history push
  const mutateActiveProject = useCallback(
    (updater: (proj: VideoProject) => VideoProject, recordHistory = true) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProject.id) return p;
          if (recordHistory) {
            setPastHistory((h) => [...h.slice(-24), p]);
            setFutureHistory([]);
          }
          const updated = updater(p);
          return { ...updated, updatedAt: 'Just now' };
        })
      );
    },
    [activeProject.id]
  );

  // Playback clock synced to active project scenes & audio
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (!previewingAudioId) audioSynth.stop();
      voxScoreEngine.stop();
      voiceoverPlayer.pause();
      return;
    }

    const startOffset = currentTime >= totalDuration ? 0 : currentTime;

    // 1. Start main Voiceover track if present
    if (activeProject.voiceover?.audioUrl) {
      voiceoverPlayer.play(
        activeProject.voiceover.audioUrl,
        startOffset,
        activeProject.audioVolume,
        activeProject.audioMuted
      );
    }

    // 2. Simultaneously start VoxScore™ Adaptive Background Music (reacts live to voiceover!)
    const initMusicReaction = computeVoxScoreReactionAtTime({
      config: activeBackgroundMusic,
      envelope: voiceEnvelope,
      timeSec: startOffset,
      totalDurationSec: totalDuration,
    });
    setLiveMusicGain(initMusicReaction.targetGain);

    if (activeBackgroundMusic.enabled && !activeProject.audioMuted) {
      if (activeBackgroundMusic.source === 'custom' && activeBackgroundMusic.customAudioUrl) {
        voxScoreEngine.startCustomAudio(
          activeBackgroundMusic.customAudioUrl,
          startOffset,
          initMusicReaction
        );
      } else if (activeAudioTrack) {
        voxScoreEngine.startLibraryTrack(activeAudioTrack, initMusicReaction);
      }
    }

    lastFrameRef.current = performance.now();
    let lastUiCommit = 0;
    let simTime = startOffset;
    const initSlice = getSceneAtTime(activeProject.scenes, simTime);
    let prevSceneIdx = initSlice ? initSlice.sceneIndex : 0;
    let prevLocalTime = initSlice ? Math.max(0, initSlice.localTime - 0.001) : 0;

    // Trigger any exact-zero cues at the playback start point
    if (initSlice && !activeProject.audioMuted && initSlice.localTime <= 0.02) {
      const startCues = collectFoleyCuesInWindow(initSlice.scene, -0.001, 0.001);
      startCues.forEach((cue) => kinetiFoleyEngine.triggerCue(cue, activeProject.audioVolume));
    }

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;
      simTime += dt;

      if (simTime >= totalDuration) {
        setCurrentTime(0);
        setActiveSceneIndex(0);
        setIsPlaying(false);
        audioSynth.stop();
        voxScoreEngine.stop();
        voiceoverPlayer.stop();
        return;
      }

      // Live frame-accurate VoxScore™ Voice-Reactive Music DSP update
      const liveReaction = computeVoxScoreReactionAtTime({
        config: activeBackgroundMusic,
        envelope: voiceEnvelope,
        timeSec: simTime,
        totalDurationSec: totalDuration,
      });
      if (activeBackgroundMusic.enabled && !activeProject.audioMuted) {
        voxScoreEngine.updateReaction(liveReaction);
      }

      // Trigger frame-accurate per-layer KinetiFoley spatial sound cues
      const liveSlice = getSceneAtTime(activeProject.scenes, simTime);
      if (liveSlice && !activeProject.audioMuted) {
        if (liveSlice.sceneIndex !== prevSceneIdx) {
          const entryCues = collectFoleyCuesInWindow(liveSlice.scene, -0.001, liveSlice.localTime);
          entryCues.forEach((cue) => kinetiFoleyEngine.triggerCue(cue, activeProject.audioVolume));
        } else if (liveSlice.localTime > prevLocalTime) {
          const cues = collectFoleyCuesInWindow(liveSlice.scene, prevLocalTime, liveSlice.localTime);
          cues.forEach((cue) => kinetiFoleyEngine.triggerCue(cue, activeProject.audioVolume));
        }
        prevSceneIdx = liveSlice.sceneIndex;
        prevLocalTime = liveSlice.localTime;
      }

      // Throttle React state updates cleanly to ~20fps during preview
      if (now - lastUiCommit >= 48) {
        lastUiCommit = now;
        setCurrentTime(simTime);
        setLiveMusicGain(liveReaction.targetGain);
        if (liveSlice) {
          setActiveSceneIndex(liveSlice.sceneIndex);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioSynth.stop();
      voxScoreEngine.stop();
      voiceoverPlayer.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isPlaying,
    activeProject.id,
    activeProject.audioMuted,
    activeProject.audioTrackId,
    activeProject.voiceover?.audioUrl,
    activeBackgroundMusic,
    voiceEnvelope,
    totalDuration,
  ]);

  // Compute local scene time for playback animations
  const sceneStartSec = getSceneStartTime(activeProject.scenes, safeSceneIndex);
  const sceneLocalTime = Math.max(0, currentTime - sceneStartSec);

  // Undo / Redo handlers
  const handleUndo = () => {
    if (pastHistory.length === 0) return;
    const previous = pastHistory[pastHistory.length - 1];
    setPastHistory((h) => h.slice(0, -1));
    setFutureHistory((f) => [activeProject, ...f.slice(0, 24)]);
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? previous : p)));
  };

  const handleRedo = () => {
    if (futureHistory.length === 0) return;
    const next = futureHistory[0];
    setFutureHistory((f) => f.slice(1));
    setPastHistory((h) => [...h.slice(-24), activeProject]);
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? next : p)));
  };

  // Add library asset to current scene (either tapped or dropped at x,y)
  const addLibraryAssetToScene = useCallback(
    (asset: LibraryAsset, customX?: number, customY?: number) => {
      const nextId = `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const maxZ = activeScene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const offset = (activeScene.elements.length % 4) * 3;
      const defaultX = Math.max(4, Math.min(92 - asset.elementTemplate.width, (100 - asset.elementTemplate.width) / 2 + offset));
      const defaultY = Math.max(8, Math.min(88 - asset.elementTemplate.height, (100 - asset.elementTemplate.height) / 2 + offset));

      const newElement: CanvasElement = {
        ...asset.elementTemplate,
        id: nextId,
        x: customX ?? Math.round(defaultX),
        y: customY ?? Math.round(defaultY),
        zIndex: maxZ + 1,
        chartValues: asset.elementTemplate.chartValues ? [...asset.elementTemplate.chartValues] : undefined,
        chartLabels: asset.elementTemplate.chartLabels ? [...asset.elementTemplate.chartLabels] : undefined,
        listItems: asset.elementTemplate.listItems ? [...asset.elementTemplate.listItems] : undefined,
      };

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
    [activeScene.elements, activeScene.title, mutateActiveProject, safeSceneIndex, showToast]
  );

  const handleImportAssets = useCallback(
    async (fileInput: FileList | File[], dropCoords?: { x: number; y: number }) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;
      setIsImportingAssets(true);
      try {
        const { assets, rejected } = await importImageFilesToLibraryAssets(files);
        if (assets.length > 0) {
          setCustomAssets((prev) => [...assets, ...prev]);
          void saveCustomAssetsToDb(assets);
          if (dropCoords) {
            const first = assets[0];
            const clampedX = Math.max(0, Math.min(100 - first.elementTemplate.width, dropCoords.x - first.elementTemplate.width / 2));
            const clampedY = Math.max(0, Math.min(100 - first.elementTemplate.height, dropCoords.y - first.elementTemplate.height / 2));
            addLibraryAssetToScene(first, Math.round(clampedX), Math.round(clampedY));
          } else {
            showToast(
              `Imported ${assets.length} asset${assets.length === 1 ? '' : 's'} into your library`
            );
          }
        }
        if (rejected.length > 0 && assets.length === 0) {
          showToast(`Could not import: ${rejected[0]}`);
        }
      } finally {
        setIsImportingAssets(false);
      }
    },
    [addLibraryAssetToScene, showToast]
  );

  const handleUpdateElement = useCallback(
    (elementId: string, patch: Partial<CanvasElement>, commitHistory = true) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          scenes: proj.scenes.map((scene, idx) =>
            idx === safeSceneIndex
              ? {
                  ...scene,
                  elements: scene.elements.map((el) =>
                    el.id === elementId ? { ...el, ...patch } : el
                  ),
                }
              : scene
          ),
        }),
        commitHistory
      );
    },
    [mutateActiveProject, safeSceneIndex]
  );

  const handleDeleteElement = useCallback(
    (elementId: string) => {
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) =>
          idx === safeSceneIndex
            ? { ...scene, elements: scene.elements.filter((el) => el.id !== elementId) }
            : scene
        ),
      }));
      if (selectedElementId === elementId) {
        setSelectedElementId(null);
      }
    },
    [mutateActiveProject, safeSceneIndex, selectedElementId]
  );

  const handleDuplicateElement = useCallback(
    (elementId: string) => {
      const target = activeScene.elements.find((e) => e.id === elementId);
      if (!target) return;
      const newId = `el-${Date.now().toString(36)}`;
      const maxZ = activeScene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const clone: CanvasElement = {
        ...target,
        id: newId,
        x: Math.min(92 - target.width, target.x + 4),
        y: Math.min(90 - target.height, target.y + 4),
        zIndex: maxZ + 1,
      };
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) =>
          idx === safeSceneIndex ? { ...scene, elements: [...scene.elements, clone] } : scene
        ),
      }));
      setSelectedElementId(newId);
    },
    [activeScene.elements, mutateActiveProject, safeSceneIndex]
  );

  const handleChangeLayerOrder = useCallback(
    (elementId: string, direction: 'up' | 'down') => {
      mutateActiveProject((proj) => ({
        ...proj,
        scenes: proj.scenes.map((scene, idx) => {
          if (idx !== safeSceneIndex) return scene;
          return {
            ...scene,
            elements: scene.elements.map((el) =>
              el.id === elementId
                ? { ...el, zIndex: Math.max(1, el.zIndex + (direction === 'up' ? 1 : -1)) }
                : el
            ),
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
        scenes: proj.scenes.map((s, idx) => (idx === safeSceneIndex ? { ...s, ...patch } : s)),
      }));
    },
    [mutateActiveProject, safeSceneIndex]
  );

  const handleAutoFoleyScene = useCallback(() => {
    const scoredElements = autoScoreSceneFoley(activeScene);
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s, idx) =>
        idx === safeSceneIndex ? { ...s, elements: scoredElements } : s
      ),
    }));
    const first = scoredElements[0];
    if (first) {
      kinetiFoleyEngine.playLayerElement(first, 'enter', activeProject.audioVolume);
    }
    showToast(`Auto-scored KinetiFoley SFX on ${scoredElements.length} layers`);
  }, [activeProject.audioVolume, activeScene, mutateActiveProject, safeSceneIndex, showToast]);

  const handleClearSceneFoley = useCallback(() => {
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s, idx) =>
        idx === safeSceneIndex
          ? { ...s, elements: s.elements.map((el) => ({ ...el, soundFx: undefined })) }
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
              }
        ),
      }));
      showToast(`Applied ${getTransitionLabel(transition)} to all scene bridges`);
    },
    [mutateActiveProject, showToast]
  );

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
  const handleSelectScene = (index: number) => {
    setIsPlaying(false);
    setActiveSceneIndex(index);
    setSelectedElementId(null);
    setFocusedBridgeToIndex(null);
    setCurrentTime(getSceneStartTime(activeProject.scenes, index));
  };

  const handleAddScene = () => {
    const num = activeProject.scenes.length + 1;
    const newScene: Scene = {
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
    const newIndex = activeProject.scenes.length;
    setActiveSceneIndex(newIndex);
    setSelectedElementId(null);
    setCurrentTime(totalDuration);
    showToast(`Added Scene ${num}`);
  };

  const handleDuplicateScene = (index: number) => {
    const source = activeProject.scenes[index];
    if (!source) return;
    const suffix = Date.now().toString(36);
    const clone: Scene = {
      ...source,
      id: `scene-${suffix}`,
      title: `${source.title} Copy`,
      elements: source.elements.map((el, eIdx) => ({
        ...el,
        id: `el-${suffix}-${eIdx}`,
      })),
    };
    mutateActiveProject((proj) => {
      const next = [...proj.scenes];
      next.splice(index + 1, 0, clone);
      return { ...proj, scenes: next };
    });
    setActiveSceneIndex(index + 1);
    setSelectedElementId(null);
  };

  const handleDeleteScene = (index: number) => {
    if (activeProject.scenes.length <= 1) return;
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.filter((_, idx) => idx !== index),
    }));
    const nextIdx = Math.max(0, Math.min(activeSceneIndex, activeProject.scenes.length - 2));
    setActiveSceneIndex(nextIdx);
    setSelectedElementId(null);
  };

  const handleReorderScenes = (fromIndex: number, toIndex: number) => {
    mutateActiveProject((proj) => ({
      ...proj,
      scenes: reorderItems(proj.scenes, fromIndex, toIndex),
    }));
    setActiveSceneIndex(toIndex);
  };

  // Audio handlers
  const handleToggleAudioPreview = (track: AudioTrack) => {
    if (previewingAudioId === track.id) {
      audioSynth.stop();
      setPreviewingAudioId(null);
    } else {
      setIsPlaying(false);
      audioSynth.start(track, activeProject.audioVolume);
      setPreviewingAudioId(track.id);
    }
  };

  const handleSelectAudioTrack = (track: AudioTrack) => {
    mutateActiveProject((proj) => ({
      ...proj,
      audioTrackId: track.id,
      audioMuted: false,
      backgroundMusic: {
        ...(proj.backgroundMusic ?? createDefaultBackgroundMusicConfig(track.id)),
        enabled: true,
        source: 'library',
        trackId: track.id,
      },
    }));
    showToast(`Soundtrack set to "${track.title}" (VoxScore Reactive ON)`);
  };

  const handleApplyBackgroundMusic = (nextConfig: BackgroundMusicConfig) => {
    mutateActiveProject((proj) => ({
      ...proj,
      audioTrackId: nextConfig.source === 'library' ? nextConfig.trackId : proj.audioTrackId,
      audioMuted: false,
      backgroundMusic: nextConfig,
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
    setPastHistory([]);
    setFutureHistory([]);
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
    setPastHistory([]);
    setFutureHistory([]);
    setActiveView('editor');
    showToast('Started a new blank video');
  };

  const handleOpenProject = (projectId: string) => {
    setActiveProjectId(projectId);
    setActiveSceneIndex(0);
    setSelectedElementId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setPastHistory([]);
    setFutureHistory([]);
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
        elements: s.elements.map((e, eIdx) => ({ ...e, id: `el-${suffix}-${sIdx}-${eIdx}` })),
      })),
    };
    setProjects((prev) => [copy, ...prev]);
    showToast(`Duplicated "${source.name}"`);
  };

  const handleDeleteProject = (projectId: string) => {
    if (projects.length <= 1) return;
    const remaining = projects.filter((p) => p.id !== projectId);
    setProjects(remaining);
    if (activeProjectId === projectId) {
      setActiveProjectId(remaining[0].id);
      setActiveSceneIndex(0);
      setSelectedElementId(null);
    }
    showToast('Project deleted');
  };

  const handleSeek = (timeSec: number) => {
    setCurrentTime(timeSec);
    if (activeProject.voiceover?.audioUrl) {
      voiceoverPlayer.seek(timeSec);
    }
    const slice = getSceneAtTime(activeProject.scenes, timeSec);
    if (slice) {
      setActiveSceneIndex(slice.sceneIndex);
    }
  };

  const handleApplyPulseCutScenes = ({
    scenes,
    voiceover,
    replaceExisting,
  }: {
    scenes: Scene[];
    voiceover: VoiceoverTrackMeta;
    replaceExisting: boolean;
  }) => {
    mutateActiveProject((proj) => ({
      ...proj,
      voiceover,
      audioMuted: false,
      showCaptions: true,
      scenes: replaceExisting ? scenes : [...proj.scenes, ...scenes],
    }));
    setIsPulseCutOpen(false);
    setActiveSceneIndex(replaceExisting ? 0 : activeProject.scenes.length);
    setSelectedElementId(null);
    setCurrentTime(replaceExisting ? 0 : totalDuration);
    setIsPlaying(false);
    showToast(`PulseCut built ${scenes.length} voiceover-synced scenes`);
  };

  // Pro studio keyboard shortcuts in Editor (Undo/Redo, Space play/pause, Duplicate, Arrow nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (vectorForgeOpen) return;
      if (activeView !== 'editor' || isExportOpen || isPulseCutOpen || isVoxScoreOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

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

      if (e.code === 'Space') {
        e.preventDefault();
        setPreviewingAudioId(null);
        setIsPlaying((prev) => !prev);
        return;
      }

      if (selectedElement && !selectedElement.locked) {
        const step = e.shiftKey ? 3 : 1;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleUpdateElement(selectedElement.id, { x: Math.max(0, selectedElement.x - step) }, true);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleUpdateElement(
            selectedElement.id,
            { x: Math.min(100 - selectedElement.width, selectedElement.x + step) },
            true
          );
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleUpdateElement(selectedElement.id, { y: Math.max(0, selectedElement.y - step) }, true);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleUpdateElement(
            selectedElement.id,
            { y: Math.min(100 - selectedElement.height, selectedElement.y + step) },
            true
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="min-h-screen h-screen w-full flex flex-col bg-[#0F1115] text-[#F4F6F8] overflow-hidden">
      <TopBar
        activeView={activeView}
        onSelectView={(view) => {
          setIsPlaying(false);
          setActiveView(view);
        }}
        onOpenVectorForge={activeView==='editor' ? () => { setIsPlaying(false); setVectorForgeOpen(true); } : undefined}
        onOpenExport={() => {
          setIsPlaying(false);
          setIsExportOpen(true);
        }}
      />

      {/* Main Studio Views */}
      {activeView === 'editor' && (
        <div className="flex-1 flex flex-col min-h-0 pb-14 md:pb-0">
          {/* Desktop 3-Column Studio Body + Responsive Mobile Stack */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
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
                onImportAssets={(files) => void handleImportAssets(files)}
                onDeleteCustomAsset={handleDeleteCustomAsset}
                onToggleFavoriteAsset={handleToggleFavoriteAsset}
                onAddAsset={(asset) => addLibraryAssetToScene(asset)}
                onSelectAudioTrack={handleSelectAudioTrack}
                onToggleAudioPreview={handleToggleAudioPreview}
                onOpenPulseCut={() => {
                  setIsPlaying(false);
                  setIsPulseCutOpen(true);
                }}
                onOpenVoxScore={() => {
                  setIsPlaying(false);
                  setIsVoxScoreOpen(true);
                }}
              />
            </div>

            {/* Center Stage */}
            <StageCanvas
              projectName={activeProject.name}
              aspectRatio={activeProject.aspectRatio}
              scene={activeScene}
              previousScene={previousScene}
              sceneLocalTime={sceneLocalTime}
              isPlaying={isPlaying}
              showCaptions={activeProject.showCaptions}
              captionStyle={activeCaptionStyle}
              selectedElementId={selectedElementId}
              canUndo={pastHistory.length > 0}
              canRedo={futureHistory.length > 0}
              customAssets={customAssets}
              onChangeProjectName={(name) =>
                mutateActiveProject((p) => ({ ...p, name }), false)
              }
              onChangeAspectRatio={(ratio: AspectRatio) =>
                mutateActiveProject((p) => ({ ...p, aspectRatio: ratio }))
              }
              onToggleCaptions={() =>
                mutateActiveProject((p) => ({ ...p, showCaptions: !p.showCaptions }))
              }
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSelectElement={setSelectedElementId}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
              onDropLibraryAsset={(asset, x, y) => addLibraryAssetToScene(asset, x, y)}
              onDropExternalFiles={(files, x, y) => void handleImportAssets(files, { x, y })}
            />

            {/* Right Inspector (Desktop) */}
            <div className="hidden lg:block w-[284px] shrink-0 h-full">
              <InspectorPanel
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
                onPreviewBridge={handlePreviewBridge}
                onAddScene={handleAddScene}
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
                  setIsPlaying(false);
                  setIsCaptionStudioOpen(true);
                }}
                onPreviewMotion={() => {
                  setPreviewingAudioId(null);
                  setCurrentTime(sceneStartSec);
                  setIsPlaying(true);
                }}
              />
            </div>
          </div>

          {/* Mobile/Tablet Quick Sheet Triggers (Thumb Zone above Timeline) */}
          <div className="lg:hidden flex items-center gap-2 px-3 py-2 bg-[#13161D] border-t border-[#252A36] shrink-0">
            <button
              type="button"
              onClick={() => setMobileSheet('assets')}
              className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-semibold text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PlusSquare className="w-4 h-4 text-[#FF5722]" aria-hidden="true" />
              <span>Add Assets</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileSheet('inspector')}
              className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-semibold text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {selectedElement ? (
                <>
                  <SlidersHorizontal className="w-4 h-4 text-[#FF5722]" aria-hidden="true" />
                  <span>Edit {selectedElement.label}</span>
                </>
              ) : (
                <>
                  <Layers className="w-4 h-4 text-[#9AA3B2]" aria-hidden="true" />
                  <span>Scene Style</span>
                </>
              )}
            </button>
          </div>

          {/* Multi-Scene Bottom Timeline */}
          <TimelineBar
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
            onTogglePlay={() => {
              setPreviewingAudioId(null);
              setIsPlaying((prev) => !prev);
            }}
            onSeek={handleSeek}
            onSelectScene={handleSelectScene}
            onSelectBridge={handleSelectBridge}
            onAddScene={handleAddScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onReorderScenes={handleReorderScenes}
            onToggleMute={() => {
              const nextMuted = !activeProject.audioMuted;
              voiceoverPlayer.setMuted(nextMuted);
              mutateActiveProject((p) => ({ ...p, audioMuted: nextMuted }));
            }}
            onOpenPulseCut={() => {
              setIsPlaying(false);
              setIsPulseCutOpen(true);
            }}
            onOpenVoxScore={() => {
              setIsPlaying(false);
              setIsVoxScoreOpen(true);
            }}
            onOpenCaptionStudio={() => {
              setIsPlaying(false);
              setIsCaptionStudioOpen(true);
            }}
          />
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
          onImportAssets={(files) => void handleImportAssets(files)}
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
            className="w-full h-[76vh] bg-[#151820] rounded-t-3xl border-t border-[#2A303E] flex flex-col overflow-hidden"
          >
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4 shrink-0">
              <div className="w-10" />
              <div className="w-10 h-1.5 rounded-full bg-[#3A4356]" aria-hidden="true" />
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
                  onImportAssets={(files) => void handleImportAssets(files)}
                  onDeleteCustomAsset={handleDeleteCustomAsset}
                  onToggleFavoriteAsset={handleToggleFavoriteAsset}
                  onAddAsset={(asset) => addLibraryAssetToScene(asset)}
                  onSelectAudioTrack={handleSelectAudioTrack}
                  onToggleAudioPreview={handleToggleAudioPreview}
                  onOpenPulseCut={() => {
                    setMobileSheet('none');
                    setIsPlaying(false);
                    setIsPulseCutOpen(true);
                  }}
                  onOpenVoxScore={() => {
                    setMobileSheet('none');
                    setIsPlaying(false);
                    setIsVoxScoreOpen(true);
                  }}
                />
              ) : (
                <InspectorPanel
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
                  onPreviewBridge={(toIdx) => {
                    setMobileSheet('none');
                    handlePreviewBridge(toIdx);
                  }}
                  onAddScene={handleAddScene}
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

      {vectorForgeOpen && <VectorForgeDialog
        initial={selectedElement?.locked ? undefined : selectedElement?.vectorGraphic}
        onClose={() => setVectorForgeOpen(false)}
        onApply={(graphic: VectorGraphic, replacing: boolean) => {
          const patch = { vectorGraphic: graphic, imageUrl: vectorDataUrl(graphic), label: graphic.title };
          if (replacing && selectedElement?.vectorGraphic && !selectedElement.locked) {
            handleUpdateElement(selectedElement.id, patch, true);
          } else {
            const id = crypto.randomUUID();
            const element: CanvasElement = { ...patch, id, type: 'image', diagram: true, x: 15, y: 12, width: 70, height: 76, color: '#ffffff', fontSize: 18, opacity: 1, animation: 'none', delay: 0, zIndex: 1 };
            mutateActiveProject(project => ({ ...project, scenes: project.scenes.map((scene, index) => index !== safeSceneIndex ? scene : {
              ...scene, elements: [...scene.elements, { ...element, zIndex: Math.max(0, ...scene.elements.map(e => e.zIndex)) + 1 }],
            }) }));
            setSelectedElementId(id);
            showToast('Vector added to ' + activeScene.title);
          }
          setVectorForgeOpen(false);
        }}
      />}

      {/* PulseCut Voiceover Auto-Scenes Studio Modal */}
      <PulseCutModal
        aspectRatio={activeProject.aspectRatio}
        isOpen={isPulseCutOpen}
        existingVoiceover={activeProject.voiceover}
        customLibraryAssets={customAssets}
        onClose={() => setIsPulseCutOpen(false)}
        onApplyGeneratedScenes={handleApplyPulseCutScenes}
      />

      {/* VoxScore Voice-Reactive Background Music Studio Modal */}
      <VoxScoreModal
        isOpen={isVoxScoreOpen}
        config={activeBackgroundMusic}
        scenes={activeProject.scenes}
        voiceover={activeProject.voiceover}
        onClose={() => setIsVoxScoreOpen(false)}
        onApplyConfig={handleApplyBackgroundMusic}
        onOpenPulseCut={() => setIsPulseCutOpen(true)}
      />

      {/* Voiceover Caption Studio Modal */}
      <CaptionStudioModal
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
              return {
                ...s,
                caption: upd.caption,
                captionHighlightedWords: upd.captionHighlightedWords,
              };
            }),
          }));
          setIsCaptionStudioOpen(false);
          showToast(
            nextShow
              ? `Caption Studio applied (${CAPTION_TEMPLATE_MAP[nextStyle.templateId].name})`
              : 'Captions hidden for this project'
          );
        }}
      />

      {/* Social Media Export Studio Modal */}
      <ExportModal
        isOpen={isExportOpen}
        project={activeProject}
        onClose={() => setIsExportOpen(false)}
        onApplyAspectRatio={(ratio) => {
          mutateActiveProject((p) => ({ ...p, aspectRatio: ratio }));
          showToast(`Stage updated to ${ratio}`);
        }}
      />

      {/* Quiet Action Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#1F2430] border border-[#343C4F] text-xs font-medium text-[#F4F6F8] shadow-xl pointer-events-none whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
