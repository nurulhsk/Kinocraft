import { CaptionFontLibrary } from './CaptionFontLibrary';
import { SongLyricsPanel, type SongBuild } from './SongLyricsPanel';
import { LyricMotionPanel } from './LyricMotionPanel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Captions,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  CaptionFontFamily,
  CaptionPositionPreset,
  CaptionShadowStyle,
  CaptionStyleConfig,
  CaptionTemplateId,
  CaptionTextCase,
  CaptionWordAnimation,
  Scene,
} from '../types/studio';
import {
  applyCaptionTemplate,
  buildTimedCaptionWords,
  CAPTION_TEMPLATE_MAP,
  CAPTION_TEMPLATES,
  exportProjectSubtitles,
  getCaptionFontCss,
} from '../utils/captionEngine';
import { formatTimecode, getSceneStartTime } from '../utils/timeline';
import { sceneCaptionTiming, sceneDurationSec, parseSrt, validateCues } from '../utils/subtitles';
import { parseLyricLrc } from '../utils/lyricMotion';
import { captionAdvancedStyle, editCaptionWindow, replaceCaptionText, type CaptionWindow } from '../utils/captionStudioControls';
import { CaptionRenderer } from './CaptionRenderer';

interface CaptionStudioModalProps {
  isOpen: boolean;
  projectName: string;
  aspectRatio: AspectRatio;
  scenes: Scene[];
  activeSceneIndex: number;
  showCaptions: boolean;
  captionStyle: CaptionStyleConfig;
  lyricAudioUrl?: string;
  onBuildSong: (result: SongBuild) => void;
  onClose: () => void;
  onApply: (payload: {
    showCaptions: boolean;
    captionStyle: CaptionStyleConfig;
    sceneCaptionUpdates: Array<{
      sceneId: string;
      caption: string;
      captionHighlightedWords: number[];
      captionWindow?: CaptionWindow | null;
    }>;
  }) => void;
}

type ModalTab = 'templates' | 'style' | 'script' | 'advanced' | 'lyrics';

const WORD_ANIMATIONS: Array<{ id: CaptionWordAnimation; label: string; hint: string }> = [
  { id: 'pop-scale', label: 'Pop Scale', hint: 'Active word punches outward' },
  { id: 'karaoke-pill', label: 'Karaoke Pill', hint: 'Color pill tracks each word' },
  { id: 'bounce-lift', label: 'Bounce Lift', hint: 'Upward spring hop per beat' },
  { id: 'glow-pulse', label: 'Glow Pulse', hint: 'Luminous halo on active word' },
  { id: 'type-reveal', label: 'Type Reveal', hint: 'Progressive word-by-word cursor' },
  { id: 'fade-smooth', label: 'Smooth Fade', hint: 'Editorial cinema cadence' },
];

const FONT_FAMILIES: Array<{ id: CaptionFontFamily; label: string; sample: string }> = [
  { id: 'display', label: 'Display', sample: 'Jakarta' },
  { id: 'sans', label: 'Clean Sans', sample: 'DM Sans' },
  { id: 'serif', label: 'Editorial', sample: 'Serif' },
  { id: 'mono', label: 'Monospace', sample: 'JetBrains' },
];

const TEXT_CASES: Array<{ id: CaptionTextCase; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'uppercase', label: 'UPPER' },
  { id: 'title', label: 'Title' },
];

const SHADOW_STYLES: Array<{ id: CaptionShadowStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'soft', label: 'Soft' },
  { id: 'deep-3d', label: 'Deep 3D' },
  { id: 'neon', label: 'Neon' },
];

const POSITION_PRESETS: Array<{ id: CaptionPositionPreset; label: string; offsetPct: number }> = [
  { id: 'top', label: 'Top', offsetPct: 16 },
  { id: 'middle', label: 'Middle', offsetPct: 50 },
  { id: 'bottom', label: 'Bottom', offsetPct: 84 },
];

const QUICK_COLOR_SWATCHES = [
  '#FFFFFF',
  '#FFB703',
  '#FF5722',
  '#38BDF8',
  '#D9F99D',
  '#34D399',
  '#C084FC',
  '#F5EFE6',
  '#0F1115',
];

function triggerTextDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CaptionStudioModal({
  isOpen,
  projectName,
  aspectRatio,
  scenes,
  activeSceneIndex,
  showCaptions,
  captionStyle,
  lyricAudioUrl,
  onBuildSong,
  onClose,
  onApply,
}: CaptionStudioModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('templates');
  const [draftStyle, setDraftStyle] = useState<CaptionStyleConfig>(captionStyle);
  const [draftShow, setDraftShow] = useState<boolean>(showCaptions);
  const [draftCaptions, setDraftCaptions] = useState<
    Record<string, { caption: string; highlightedWords: number[] }>
  >({});
  const [draftWindows, setDraftWindows] = useState<Record<string, CaptionWindow | null>>({});
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [bulkMessage, setBulkMessage] = useState('');
  const [lyricImportMessage,setLyricImportMessage]=useState('');
  const lyricAudioRef=useRef<HTMLAudioElement>(null);
  const [previewSceneIdx, setPreviewSceneIdx] = useState<number>(activeSceneIndex);
  const [previewTime, setPreviewTime] = useState<number>(0.8);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
  const [copiedTranscript, setCopiedTranscript] = useState<boolean>(false);
  const [exportedFormat, setExportedFormat] = useState<'srt' | 'vtt' | null>(null);

  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const [previewWidthPx, setPreviewWidthPx] = useState<number>(420);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);

  // Sync draft state when modal opens
  useEffect(() => {
    if (!isOpen) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setIsPreviewPlaying(false);
      return;
    }

    setDraftStyle(captionStyle);
    setDraftShow(showCaptions);
    const map: Record<string, { caption: string; highlightedWords: number[] }> = {};
    for (const s of scenes) {
      map[s.id] = {
        caption: s.caption,
        highlightedWords: [...(s.captionHighlightedWords ?? [])],
      };
    }
    setDraftCaptions(map);
    setDraftWindows({});
    setBulkMessage('');
    setLyricImportMessage('');
    const safeIdx = Math.min(activeSceneIndex, Math.max(0, scenes.length - 1));
    setPreviewSceneIdx(safeIdx);
    const dur = scenes[safeIdx]?.duration ?? 4;
    setPreviewTime(Math.min(dur * 0.35, 1.1));
    setIsPreviewPlaying(false);
  }, [isOpen, captionStyle, showCaptions, scenes, activeSceneIndex]);

  // Measure live preview stage width for exact caption scale parity
  useEffect(() => {
    if (!isOpen) return;
    const node = previewStageRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0) setPreviewWidthPx(rect.width);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [isOpen, aspectRatio]);

  const safePreviewIdx = Math.min(previewSceneIdx, Math.max(0, scenes.length - 1));
  const previewScene = scenes[safePreviewIdx] ?? scenes[0];
  const previewSceneDraft = previewScene
    ? draftCaptions[previewScene.id] ?? {
        caption: previewScene.caption,
        highlightedWords: previewScene.captionHighlightedWords ?? [],
      }
    : { caption: '', highlightedWords: [] };

  const timedPreviewScene = previewScene && Object.prototype.hasOwnProperty.call(draftWindows, previewScene.id)
    ? { ...previewScene, captionWindow: draftWindows[previewScene.id] ?? undefined }
    : previewScene;
  const previewSceneDuration = timedPreviewScene ? sceneDurationSec(timedPreviewScene) : 4;
  const previewTiming = timedPreviewScene ? sceneCaptionTiming(timedPreviewScene) : {start: 0, end: 4, duration: 4};
  const advancedStyle = captionAdvancedStyle(draftStyle);
  const canEditCaptionTiming = Boolean(previewScene && (previewScene.captionWindow || previewScene.duration >= 0.5));

  // Live animated preview playback loop
  useEffect(() => {
    if (!isOpen || !isPreviewPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastFrameRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;
      setPreviewTime((prev) => {
        const next = prev + dt;
        return next >= previewSceneDuration ? 0 : next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen, isPreviewPlaying, previewSceneDuration]);

  const previewWords = useMemo(
    () =>
      buildTimedCaptionWords(previewSceneDraft.caption, previewTiming.duration, {
        textCase: draftStyle.textCase,
        autoEmphasizeKeywords: draftStyle.autoEmphasizeKeywords,
        manualHighlights: previewSceneDraft.highlightedWords,
      }),
    [
      previewSceneDraft.caption,
      previewSceneDraft.highlightedWords,
      previewTiming.duration,
      draftStyle.textCase,
      draftStyle.autoEmphasizeKeywords,
    ]
  );

  // Build virtual scenes array reflecting current draft captions for subtitle export
  const draftScenes = useMemo<Scene[]>(
    () =>
      scenes.map((s) => {
        const entry = draftCaptions[s.id];
        if (!entry) return s;
        return {
          ...s,
          caption: entry.caption,
          captionHighlightedWords: entry.highlightedWords,
          ...(Object.prototype.hasOwnProperty.call(draftWindows, s.id) ? { captionWindow: draftWindows[s.id] ?? undefined } : {}),
        };
      }),
    [scenes, draftCaptions, draftWindows]
  );

  if (!isOpen || !previewScene) return null;

  const updateStyle = (patch: Partial<CaptionStyleConfig>) => {
    setDraftStyle((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectTemplate = (templateId: CaptionTemplateId) => {
    setDraftStyle((prev) => applyCaptionTemplate(prev, templateId));
    setDraftShow(true);
  };

  const handleToggleWordHighlight = (sceneId: string, wordIdx: number) => {
    setDraftCaptions((prev) => {
      const current = prev[sceneId] ?? { caption: '', highlightedWords: [] };
      const exists = current.highlightedWords.includes(wordIdx);
      const nextHighlights = exists
        ? current.highlightedWords.filter((i) => i !== wordIdx)
        : [...current.highlightedWords, wordIdx].sort((a, b) => a - b);
      return {
        ...prev,
        [sceneId]: { ...current, highlightedWords: nextHighlights },
      };
    });
  };

  const handleUpdateSceneCaptionText = (sceneId: string, caption: string) => {
    setDraftCaptions((prev) => {
      const current = prev[sceneId] ?? { caption: '', highlightedWords: [] };
      const wordCount = caption.trim() ? caption.trim().split(/\s+/).length : 0;
      const prunedHighlights = current.highlightedWords.filter((idx) => idx < wordCount);
      return {
        ...prev,
        [sceneId]: { caption, highlightedWords: prunedHighlights },
      };
    });
  };

  const handleAutoPolishCaptions = () => {
    setDraftCaptions((prev) => {
      const next = { ...prev };
      for (const s of scenes) {
        const current = next[s.id] ?? {
          caption: s.caption,
          highlightedWords: s.captionHighlightedWords ?? [],
        };
        const normalized = current.caption
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^[a-z]/, (c) => c.toUpperCase());
        const withPunctuation =
          normalized.length > 0 && !/[.!?]$/.test(normalized) ? `${normalized}.` : normalized;
        next[s.id] = { ...current, caption: withPunctuation };
      }
      return next;
    });
  };

  const handleExportSubtitles = (format: 'srt' | 'vtt') => {
    const output = exportProjectSubtitles(draftScenes, format, draftStyle.wordsPerChunk);
    const safeSlug = projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    triggerTextDownload(
      `${safeSlug || 'kinocraft-captions'}.${format}`,
      output,
      format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8'
    );
    setExportedFormat(format);
    setTimeout(() => setExportedFormat(null), 2000);
  };

  const handleCopyTranscript = async () => {
    const fullText = draftScenes
      .map((s, idx) => `Scene ${idx + 1} (${s.title}): ${s.caption}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      // Clipboard fallback ignored in restricted contexts
    }
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 1800);
  };

  const handleCommitApply = () => {
    const sceneCaptionUpdates = scenes.filter(s=>!Array.isArray(s.captionCues)).map((s) => {
      const entry = draftCaptions[s.id];
      return {
        sceneId: s.id,
        caption: entry ? entry.caption : s.caption,
        captionHighlightedWords: entry ? entry.highlightedWords : (s.captionHighlightedWords ?? []),
        ...(Object.prototype.hasOwnProperty.call(draftWindows, s.id) ? {captionWindow: draftWindows[s.id]} : {}),
      };
    });
    onApply({
      showCaptions: draftShow,
      captionStyle: draftStyle,
      sceneCaptionUpdates,
    });
  };

  const activeTemplateMeta = CAPTION_TEMPLATE_MAP[draftStyle.templateId];

  const previewAspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[340px]'
      : aspectRatio === '1:1'
        ? 'aspect-square max-h-[300px]'
        : aspectRatio === '4:5'
          ? 'aspect-[4/5] max-h-[320px]'
          : 'aspect-video w-full';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Voiceover Caption Studio"
      data-testid="caption-studio-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1140px] max-h-[90vh] bg-[#12151C] border border-[#252A36] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <header className="px-5 py-3.5 border-b border-[#232834] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/40 text-[#FF6B3D] flex items-center justify-center shrink-0">
              <Captions className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#F4F6F8] truncate">
                Voiceover Caption Studio
              </h2>
              <p className="text-xs text-[#9AA3B2] truncate">
                {activeTemplateMeta.name} · {draftStyle.wordsPerChunk >= 12 ? 'Full sentence' : `${draftStyle.wordsPerChunk} words / chunk`} · {scenes.length} scenes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDraftShow((prev) => !prev)}
              aria-pressed={draftShow}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                draftShow
                  ? 'border-[#10B981]/50 bg-[#10B981]/12 text-[#34D399]'
                  : 'border-[#2E3545] bg-[#181C24] text-[#9AA3B2] hover:text-white'
              }`}
            >
              {draftShow ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{draftShow ? 'Captions Visible' : 'Captions Hidden'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Caption Studio"
              className="min-w-[36px] min-h-[36px] rounded-lg bg-[#1A1E28] hover:bg-[#242A38] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Modal Body: Left Live Preview + Right Studio Controls */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Column: Live Kinetic Preview Stage + Interactive Word Emphasis */}
          <div className="lg:w-[44%] border-b lg:border-b-0 lg:border-r border-[#232834] bg-[#0D1016] p-4 md:p-5 flex flex-col gap-3.5 overflow-y-auto studio-scroll shrink-0">
            {/* Scene Switcher Row */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#9AA3B2]">Live Preview Scene</span>
              <div className="flex items-center gap-1 overflow-x-auto max-w-[260px]">
                {scenes.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setPreviewSceneIdx(idx);
                      setPreviewTime(Math.min(s.duration * 0.3, 0.8));
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      idx === safePreviewIdx
                        ? 'bg-[#FF5722] text-white font-semibold'
                        : 'bg-[#171B24] text-[#9AA3B2] hover:text-white'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect-Matched Preview Stage */}
            <div className="w-full min-h-[220px] rounded-xl bg-[#090B10] border border-[#222836] flex items-center justify-center p-3 overflow-hidden">
              <div
                ref={previewStageRef}
                data-testid="caption-studio-preview"
                style={{
                  backgroundColor: previewScene.backgroundColor || '#14171F',
                  backgroundImage:
                    previewScene.backgroundType === 'image' && previewScene.backgroundImage
                      ? `linear-gradient(180deg, rgba(15,17,21,0.35), rgba(15,17,21,0.72)), url(${previewScene.backgroundImage})`
                      : previewScene.backgroundGradient,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
                className={`relative rounded-lg overflow-hidden border border-white/10 shadow-xl flex items-center justify-center ${previewAspectClass}`}
              >
                {/* Subtle stage context indicator */}
                <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between text-[10px] text-white/60 font-mono tabular-nums pointer-events-none">
                  <span className="truncate">{previewScene.title}</span>
                  <span>{aspectRatio}</span>
                </div>

                {draftShow && previewTime >= previewTiming.start && previewTime < previewTiming.end ? (
                  <CaptionRenderer
                    caption={previewSceneDraft.caption}
                    sceneId={previewScene.id}
                    sceneDuration={previewTiming.duration}
                    localTime={previewTime - previewTiming.start}
                    styleConfig={draftStyle}
                    manualHighlights={previewSceneDraft.highlightedWords}
                    stageWidthPx={previewWidthPx}
                    isPlaying={isPreviewPlaying}
                  />
                ) : (
                  <span className="text-xs text-white/55 bg-black/50 px-3 py-1.5 rounded-lg">
                    {draftShow ? 'Outside caption timing window' : 'Captions hidden for this project'}
                  </span>
                )}
              </div>
            </div>

            {/* Playback & Scrubber Bar */}
            <div className="flex items-center gap-2.5 bg-[#141821] border border-[#232834] rounded-xl px-3 py-2">
              <button
                type="button"
                onClick={() => {lyricAudioRef.current?.pause();setIsPreviewPlaying((p) => !p)}}
                aria-label={isPreviewPlaying ? 'Pause caption preview' : 'Play caption preview'}
                className="min-w-[32px] min-h-[32px] rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                {isPreviewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <input
                type="range"
                aria-label="Caption preview time scrubber"
                min={0}
                max={previewSceneDuration}
                step={0.05}
                value={Math.min(previewTime, previewSceneDuration)}
                onChange={(e) => {
                  setIsPreviewPlaying(false);
                  setPreviewTime(Number(e.target.value));
                }}
                className="flex-1 accent-[#FF5722] cursor-pointer"
              />
              <span className="font-mono text-[11px] text-[#CBD5E1] tabular-nums whitespace-nowrap shrink-0">
                {formatTimecode(previewTime)} / {formatTimecode(previewSceneDuration)}
              </span>
            </div>

            {/* Interactive Word Emphasis Picker */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#CBD5E1]">
                  Click words to highlight or scrub
                </span>
                <span className="text-[11px] text-[#9AA3B2] font-mono tabular-nums">
                  {previewWords.length} words
                </span>
              </div>
              <div
                data-testid="caption-word-chips"
                className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-[#141821] border border-[#232834] min-h-[54px]"
              >
                {previewWords.length === 0 ? (
                  <span className="text-xs text-[#6B7486]">
                    Add narration text in Script & Timing to style individual words.
                  </span>
                ) : (
                  previewWords.map((w) => {
                    const isManuallyLit = previewSceneDraft.highlightedWords.includes(w.index);
                    const isCurrentlyActive =
                      previewTime - previewTiming.start >= w.startSec && previewTime - previewTiming.start <= w.endSec + 0.05;
                    return (
                      <button
                        key={`${w.index}-${w.rawText}`}
                        type="button"
                        onClick={() => {
                          handleToggleWordHighlight(previewScene.id, w.index);
                          setPreviewTime(Math.min(previewTiming.end - 0.0001, previewTiming.start + w.startSec + 0.02));
                        }}
                        aria-pressed={isManuallyLit}
                        title={`Toggle accent highlight on "${w.displayText}" (${w.startSec.toFixed(2)}s)`}
                        className={`px-2 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                          isManuallyLit
                            ? 'bg-[#FF5722]/20 border-[#FF5722] text-[#FF8A65]'
                            : isCurrentlyActive
                              ? 'bg-[#252D3D] border-[#64748B] text-white'
                              : w.isKeyword
                                ? 'bg-[#1D2432] border-[#38BDF8]/40 text-[#7DD3FC]'
                                : 'bg-[#191E29] border-[#293040] text-[#CBD5E1] hover:border-[#49536A]'
                        }`}
                      >
                        {w.displayText}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Tabs + Controls */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#12151C]">
            {/* Segmented Tab Bar */}
            <div
              role="tablist"
              aria-label="Caption Studio sections"
              className="grid grid-cols-2 sm:grid-cols-5 border-b border-[#232834] px-4 pt-3 shrink-0 gap-1"
            >
              {(
                [
                  { id: 'templates', label: 'Templates (10)', icon: Sparkles },
                  { id: 'style', label: 'Style & Motion', icon: SlidersHorizontal },
                  { id: 'script', label: 'Script & Export', icon: FileText },
                  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
                  { id: 'lyrics', label: 'LyricMotion', icon: Type },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-2.5 px-2 text-[11px] font-semibold border-b-2 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'border-[#FF5722] text-[#F4F6F8]'
                        : 'border-transparent text-[#9AA3B2] hover:text-[#F4F6F8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content Area */}
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 md:p-5">
              {scenes.some(s=>Array.isArray(s.captionCues))&&<p className="mb-3 text-xs text-[#CBD5E1]">PulseCut narration captions use a separate track. Change cue text or timing in PulseCut → Subtitle Studio → Apply subtitles only. Caption styles and SRT/VTT export are available here.</p>}
              {activeTab === 'lyrics' && <div className="space-y-4"><SongLyricsPanel style={draftStyle} onBuild={onBuildSong}/><LyricMotionPanel key={previewScene.id} style={draftStyle} update={updateStyle} onEnable={()=>setDraftShow(true)} sceneId={previewScene.id} caption={previewSceneDraft.caption}/>
                {draftStyle.lyricMotion&&<div className="rounded-lg border border-[#343b49] p-3 space-y-2 text-xs text-[#CBD5E1]"><h3 className="font-semibold text-white">Listen and mark lyric timing</h3>{lyricAudioUrl?<><audio ref={lyricAudioRef} src={lyricAudioUrl} controls preload="metadata" className="w-full" onPlay={()=>setIsPreviewPlaying(false)} onTimeUpdate={e=>{if(e.currentTarget.paused)return;const time=e.currentTarget.currentTime;const idx=scenes.findIndex((scene,i)=>time>=getSceneStartTime(scenes,i)&&time<getSceneStartTime(scenes,i)+sceneDurationSec(scene));if(idx>=0){setPreviewSceneIdx(idx);setPreviewTime(time-getSceneStartTime(scenes,idx));}}}/><div className="flex flex-wrap gap-2"><button type="button" className="rounded bg-[#262e3b] p-2" onClick={()=>{if(lyricAudioRef.current)lyricAudioRef.current.currentTime=getSceneStartTime(scenes,safePreviewIdx);}}>Seek selected scene</button>{(['start','end'] as const).map(edge=><button key={edge} type="button" disabled={!canEditCaptionTiming} className="rounded bg-[#262e3b] p-2" onClick={()=>{if(!lyricAudioRef.current||!timedPreviewScene)return;const time=lyricAudioRef.current.currentTime-getSceneStartTime(scenes,safePreviewIdx);if(time<0||time>previewSceneDuration){setLyricImportMessage('Audio is outside the selected scene. Seek the selected scene first.');return;}setDraftWindows(prev=>({...prev,[previewScene.id]:editCaptionWindow(timedPreviewScene,edge,time)}));setLyricImportMessage(`Marked caption ${edge} at ${time.toFixed(3)}s.`);}}>Mark {edge}</button>)}</div></>:<p>Import your song as project voiceover in PulseCut to listen and mark timing here.</p>}</div>}
                <div className="rounded-lg border border-[#343b49] p-3 space-y-2 text-xs text-[#CBD5E1]"><h3 className="font-semibold text-white">Import timed lyrics</h3><p>Import SRT or plain LRC into existing scenes. Each lyric must fit within one scene, and only one lyric per scene is supported. For other files, first build synchronized scenes in PulseCut.</p><input type="file" accept=".srt,.lrc" className="w-full" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{const source=await file.text();const total=scenes.reduce((a,s)=>a+sceneDurationSec(s),0);const cues=file.name.toLowerCase().endsWith('.lrc')?parseLyricLrc(source,total):parseSrt(source);const error=validateCues(cues,total);if(error)throw new Error(error);const captions:typeof draftCaptions={},windows:typeof draftWindows={};const used=new Set<string>();for(const scene of scenes){captions[scene.id]={caption:'',highlightedWords:[]};windows[scene.id]=null;}for(const cue of cues){const idx=scenes.findIndex((scene,i)=>{const start=getSceneStartTime(scenes,i);return cue.startSec>=start-.0001&&cue.startSec<start+sceneDurationSec(scene)&&cue.endSec<=start+sceneDurationSec(scene)+.0001;});if(idx<0||used.has(scenes[idx].id))throw new Error('Lyrics do not fit the current scene boundaries. Build synchronized scenes in PulseCut first.');const scene=scenes[idx],start=getSceneStartTime(scenes,idx);if(!scene.captionWindow&&scene.duration<.5)throw new Error('A legacy short scene cannot safely accept explicit lyric timing.');used.add(scene.id);captions[scene.id]={caption:cue.text,highlightedWords:[]};windows[scene.id]={startSec:Math.max(0,cue.startSec-start),endSec:Math.min(sceneDurationSec(scene),cue.endSec-start)};}if(!window.confirm('Replace the draft captions in all existing scenes with these timed lyrics?'))return;setDraftCaptions(captions);setDraftWindows(windows);setDraftShow(true);setLyricImportMessage(`Imported ${cues.length} lyrics. Apply to save.`);}catch(err){setLyricImportMessage(err instanceof Error?err.message:String(err));}}}/>{lyricImportMessage&&<p role="status">{lyricImportMessage}</p>}</div></div>}
              {/* TAB 1: VISUAL TEMPLATES GALLERY */}
              {activeTab === 'templates' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-[#9AA3B2]">
                      Choose a curated kinetic caption system, then fine-tune any typography or motion property.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftStyle(applyCaptionTemplate(draftStyle, draftStyle.templateId))
                      }
                      className="text-xs font-medium text-[#9AA3B2] hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset preset</span>
                    </button>
                  </div>

                  <div
                    data-testid="caption-template-grid"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    {CAPTION_TEMPLATES.map((tpl) => {
                      const isSelected = draftStyle.templateId === tpl.id;
                      const s = tpl.style;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          data-testid={`caption-template-card-${tpl.id}`}
                          aria-pressed={isSelected}
                          onClick={() => handleSelectTemplate(tpl.id)}
                          className={`group text-left rounded-xl border p-3 transition-all cursor-pointer flex flex-col gap-2.5 ${
                            isSelected
                              ? 'bg-[#1A1F2B] border-[#FF5722] ring-1 ring-[#FF5722]/60'
                              : 'bg-[#161A23] border-[#252B39] hover:border-[#3E475D]'
                          }`}
                        >
                          {/* Miniature Styled Specimen Canvas */}
                          <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#0D1017] via-[#151A25] to-[#111520] border border-white/5 flex items-center justify-center px-2.5 overflow-hidden">
                            <div
                              style={{
                                backgroundColor:
                                  s.bgOpacity > 0.05 ? s.bgColor : 'transparent',
                                borderRadius: `${Math.min(12, s.borderRadiusPx)}px`,
                                padding: s.bgOpacity > 0.05 ? '4px 10px' : '2px 4px',
                                fontFamily: getCaptionFontCss(s.fontFamily),
                                fontWeight: s.fontWeight,
                                letterSpacing: `${s.letterSpacing}em`,
                              }}
                              className="inline-flex items-center gap-1.5 text-sm leading-tight"
                            >
                              {s.showSpeakingDot && (
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: s.activeWordColor }}
                                />
                              )}
                              <span style={{ color: s.textColor }}>{tpl.sampleWords[0]}</span>
                              <span
                                style={{
                                  color: s.activeWordColor,
                                  backgroundColor:
                                    s.activePillColor !== 'transparent'
                                      ? s.activePillColor
                                      : 'transparent',
                                  padding:
                                    s.activePillColor !== 'transparent' ? '1px 6px' : undefined,
                                  borderRadius:
                                    s.activePillColor !== 'transparent' ? '5px' : undefined,
                                  textShadow:
                                    s.shadowStyle === 'neon'
                                      ? `0 0 10px ${s.activeWordColor}`
                                      : s.shadowStyle === 'deep-3d'
                                        ? '0 2px 0 rgba(0,0,0,0.9)'
                                        : undefined,
                                }}
                              >
                                {tpl.sampleWords[1]}
                              </span>
                              <span
                                style={{
                                  color: s.autoEmphasizeKeywords ? s.keywordColor : s.textColor,
                                }}
                              >
                                {tpl.sampleWords[2]}
                              </span>
                            </div>
                          </div>

                          {/* Card Metadata (Zero-Pill discipline) */}
                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#F4F6F8] truncate">
                                {tpl.name}
                              </span>
                              <span className="text-[11px] text-[#9AA3B2] whitespace-nowrap shrink-0">
                                {tpl.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8A94A6] line-clamp-2 leading-relaxed">
                              {tpl.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 2: ADVANCED STYLE & MOTION CONTROLS */}
              {activeTab === 'style' && (
                <div className="space-y-5">
                  {/* Word Kinetic Animation */}
                  <section className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                      <span>Word Kinetic Animation</span>
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {WORD_ANIMATIONS.map((anim) => {
                        const active = draftStyle.wordAnimation === anim.id;
                        return (
                          <button
                            key={anim.id}
                            type="button"
                            onClick={() => updateStyle({ wordAnimation: anim.id })}
                            aria-pressed={active}
                            className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#FF5722]/15 border-[#FF5722] text-[#F4F6F8]'
                                : 'bg-[#161A23] border-[#252B39] text-[#CBD5E1] hover:border-[#3D465A]'
                            }`}
                          >
                            <div className="text-xs font-semibold">{anim.label}</div>
                            <div className="text-[10px] text-[#9AA3B2] mt-0.5 leading-snug">
                              {anim.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Typography Section */}
                  <section className="space-y-3 pt-4 border-t border-[#232834]">
                    <h3 className="text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                      <span>Typography</span>
                    </h3>

                    <div className="grid grid-cols-4 gap-1.5">
                      {FONT_FAMILIES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateStyle({ fontFamily: f.id })}
                          aria-pressed={draftStyle.fontFamily === f.id}
                          className={`py-2 px-2 rounded-lg border text-center cursor-pointer transition-colors ${
                            draftStyle.fontFamily === f.id
                              ? 'bg-[#FF5722]/15 border-[#FF5722] text-white'
                              : 'bg-[#161A23] border-[#252B39] text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          <div
                            style={{ fontFamily: getCaptionFontCss(f.id) }}
                            className="text-xs font-semibold truncate"
                          >
                            {f.sample}
                          </div>
                          <div className="text-[10px] opacity-75">{f.label}</div>
                        </button>
                      ))}
                    </div>

                    <CaptionFontLibrary selected={draftStyle.fontFamily} onSelect={fontFamily=>updateStyle({fontFamily})} sample={previewSceneDraft?.caption ?? ''} />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-font-size" className="text-[#9AA3B2]">
                            Font Size
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.fontSize}px
                          </span>
                        </div>
                        <input
                          id="cap-font-size"
                          type="range"
                          min={16}
                          max={46}
                          step={1}
                          value={draftStyle.fontSize}
                          onChange={(e) => updateStyle({ fontSize: Number(e.target.value) })}
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-letter-spacing" className="text-[#9AA3B2]">
                            Letter Tracking
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.letterSpacing.toFixed(2)}em
                          </span>
                        </div>
                        <input
                          id="cap-letter-spacing"
                          type="range"
                          min={-0.02}
                          max={0.12}
                          step={0.01}
                          value={draftStyle.letterSpacing}
                          onChange={(e) => updateStyle({ letterSpacing: Number(e.target.value) })}
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="block text-xs text-[#9AA3B2] mb-1.5">Weight</span>
                        <div className="grid grid-cols-3 gap-1 bg-[#161A23] p-1 rounded-lg border border-[#252B39]">
                          {([500, 700, 900] as const).map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => updateStyle({ fontWeight: w })}
                              className={`py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                                draftStyle.fontWeight === w
                                  ? 'bg-[#FF5722] text-white'
                                  : 'text-[#9AA3B2] hover:text-white'
                              }`}
                            >
                              {w === 500 ? 'Med' : w === 700 ? 'Bold' : 'Black'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs text-[#9AA3B2] mb-1.5">Text Case</span>
                        <div className="grid grid-cols-3 gap-1 bg-[#161A23] p-1 rounded-lg border border-[#252B39]">
                          {TEXT_CASES.map((tc) => (
                            <button
                              key={tc.id}
                              type="button"
                              onClick={() => updateStyle({ textCase: tc.id })}
                              className={`py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                                draftStyle.textCase === tc.id
                                  ? 'bg-[#FF5722] text-white'
                                  : 'text-[#9AA3B2] hover:text-white'
                              }`}
                            >
                              {tc.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Colors & Highlight Palette */}
                  <section className="space-y-3 pt-4 border-t border-[#232834]">
                    <h3 className="text-xs font-semibold text-[#CBD5E1]">Colors & Highlighting</h3>
                    <div className="grid grid-cols-2 gap-3">
                      {(
                        [
                          { key: 'textColor', label: 'Base Text' },
                          { key: 'activeWordColor', label: 'Active Word' },
                          { key: 'keywordColor', label: 'Keyword Accent' },
                          { key: 'bgColor', label: 'Backdrop Fill' },
                        ] as const
                      ).map(({ key, label }) => (
                        <div key={key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#9AA3B2]">{label}</span>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <span className="font-mono text-[10px] text-[#8A94A6] uppercase">
                                {draftStyle[key]}
                              </span>
                              <input
                                type="color"
                                aria-label={label}
                                value={
                                  draftStyle[key].startsWith('#') ? draftStyle[key] : '#FFFFFF'
                                }
                                onChange={(e) => updateStyle({ [key]: e.target.value })}
                                className="w-5 h-5 rounded border border-[#343C4E] bg-transparent cursor-pointer"
                              />
                            </label>
                          </div>
                          <div className="flex items-center gap-1 flex-wrap">
                            {QUICK_COLOR_SWATCHES.slice(0, 7).map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Set ${label} to ${hex}`}
                                onClick={() => updateStyle({ [key]: hex })}
                                style={{ backgroundColor: hex }}
                                className={`w-4 h-4 rounded-sm border cursor-pointer ${
                                  draftStyle[key].toLowerCase() === hex.toLowerCase()
                                    ? 'border-[#FF5722] scale-110'
                                    : 'border-white/20'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Active Highlight Pill Color */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-[#9AA3B2]">Active Word Pill Fill</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateStyle({ activePillColor: 'transparent' })}
                          className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                            draftStyle.activePillColor === 'transparent'
                              ? 'border-[#FF5722] bg-[#FF5722]/15 text-white'
                              : 'border-[#293040] bg-[#161A23] text-[#9AA3B2]'
                          }`}
                        >
                          None
                        </button>
                        {['#FF5722', '#FBBF24', '#D9F99D', '#38BDF8', '#10B981'].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Set active pill color to ${hex}`}
                            onClick={() => updateStyle({ activePillColor: hex })}
                            style={{ backgroundColor: hex }}
                            className={`w-5 h-5 rounded-md border cursor-pointer ${
                              draftStyle.activePillColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-white ring-1 ring-[#FF5722]'
                                : 'border-white/20'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* Backdrop, Stroke & Shadow */}
                  <section className="space-y-3 pt-4 border-t border-[#232834]">
                    <h3 className="text-xs font-semibold text-[#CBD5E1]">Backdrop, Stroke & Shadow</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-bg-opacity" className="text-[#9AA3B2]">
                            Backdrop Opacity
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {Math.round(draftStyle.bgOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          id="cap-bg-opacity"
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={draftStyle.bgOpacity}
                          onChange={(e) => updateStyle({ bgOpacity: Number(e.target.value) })}
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-radius" className="text-[#9AA3B2]">
                            Corner Radius
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.borderRadiusPx}px
                          </span>
                        </div>
                        <input
                          id="cap-radius"
                          type="range"
                          min={0}
                          max={28}
                          step={2}
                          value={draftStyle.borderRadiusPx}
                          onChange={(e) =>
                            updateStyle({ borderRadiusPx: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-stroke" className="text-[#9AA3B2]">
                            Text Stroke
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.strokeWidthPx.toFixed(1)}px
                          </span>
                        </div>
                        <input
                          id="cap-stroke"
                          type="range"
                          min={0}
                          max={4}
                          step={0.5}
                          value={draftStyle.strokeWidthPx}
                          onChange={(e) =>
                            updateStyle({ strokeWidthPx: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-[#9AA3B2] mb-1.5">Shadow Style</span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {SHADOW_STYLES.map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => updateStyle({ shadowStyle: sh.id })}
                            className={`py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                              draftStyle.shadowStyle === sh.id
                                ? 'bg-[#FF5722]/15 border-[#FF5722] text-white'
                                : 'bg-[#161A23] border-[#252B39] text-[#9AA3B2] hover:text-white'
                            }`}
                          >
                            {sh.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* Layout & Rhythm Pacing */}
                  <section className="space-y-3 pt-4 border-t border-[#232834]">
                    <h3 className="text-xs font-semibold text-[#CBD5E1]">Layout & Reading Pacing</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="block text-xs text-[#9AA3B2] mb-1.5">Position Preset</span>
                        <div className="grid grid-cols-3 gap-1 bg-[#161A23] p-1 rounded-lg border border-[#252B39]">
                          {POSITION_PRESETS.map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() =>
                                updateStyle({ position: pos.id, verticalOffsetPct: pos.offsetPct })
                              }
                              className={`py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                                draftStyle.position === pos.id
                                  ? 'bg-[#FF5722] text-white'
                                  : 'text-[#9AA3B2] hover:text-white'
                              }`}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs text-[#9AA3B2] mb-1.5">Alignment</span>
                        <div className="grid grid-cols-3 gap-1 bg-[#161A23] p-1 rounded-lg border border-[#252B39]">
                          {(
                            [
                              { id: 'left', icon: AlignLeft, label: 'Align left' },
                              { id: 'center', icon: AlignCenter, label: 'Align center' },
                              { id: 'right', icon: AlignRight, label: 'Align right' },
                            ] as const
                          ).map((al) => {
                            const Icon = al.icon;
                            return (
                              <button
                                key={al.id}
                                type="button"
                                aria-label={al.label}
                                onClick={() => updateStyle({ align: al.id })}
                                className={`py-1 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                                  draftStyle.align === al.id
                                    ? 'bg-[#FF5722] text-white'
                                    : 'text-[#9AA3B2] hover:text-white'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-vertical-offset" className="text-[#9AA3B2]">
                            Vertical Position
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.verticalOffsetPct}%
                          </span>
                        </div>
                        <input
                          id="cap-vertical-offset"
                          type="range"
                          min={8}
                          max={92}
                          step={1}
                          value={draftStyle.verticalOffsetPct}
                          onChange={(e) =>
                            updateStyle({ verticalOffsetPct: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-max-width" className="text-[#9AA3B2]">
                            Max Width
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.maxWidthPct}%
                          </span>
                        </div>
                        <input
                          id="cap-max-width"
                          type="range"
                          min={50}
                          max={96}
                          step={2}
                          value={draftStyle.maxWidthPct}
                          onChange={(e) => updateStyle({ maxWidthPct: Number(e.target.value) })}
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <label htmlFor="cap-words-chunk" className="text-[#9AA3B2]">
                            Words / Chunk
                          </label>
                          <span className="font-mono text-[#F4F6F8] tabular-nums">
                            {draftStyle.wordsPerChunk >= 12 ? 'Full' : draftStyle.wordsPerChunk}
                          </span>
                        </div>
                        <input
                          id="cap-words-chunk"
                          type="range"
                          min={2}
                          max={12}
                          step={1}
                          value={draftStyle.wordsPerChunk}
                          onChange={(e) => updateStyle({ wordsPerChunk: Number(e.target.value) })}
                          className="w-full accent-[#FF5722] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftStyle.autoEmphasizeKeywords}
                          onChange={(e) =>
                            updateStyle({ autoEmphasizeKeywords: e.target.checked })
                          }
                          className="accent-[#FF5722] rounded cursor-pointer"
                        />
                        <span>Auto-emphasize numbers & power keywords</span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftStyle.showSpeakingDot}
                          onChange={(e) => updateStyle({ showSpeakingDot: e.target.checked })}
                          className="accent-[#FF5722] rounded cursor-pointer"
                        />
                        <span>Podcast speaking indicator</span>
                      </label>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'advanced' && (
                <div className="space-y-3 text-xs text-[#CBD5E1]">
                  <details open className="rounded-xl border border-[#293040] p-3 space-y-3">
                    <summary className="cursor-pointer font-semibold text-white">Placement & appearance · all scenes</summary>
                    <p className="text-[#9AA3B2] mt-2">Fine-tune the existing caption style. These settings also affect burned-in export.</p>
                    {([
                      ['Horizontal offset (%)', advancedStyle.xOffsetPct, -40, 40, 1, 'horizontalOffsetPct'],
                      ['Height scale', advancedStyle.heightScale, 0.5, 2, 0.05, 'captionHeightScale'],
                      ['Overall opacity', advancedStyle.opacity, 0, 1, 0.05, 'captionOpacity'],
                      ['Vertical position (%)', draftStyle.verticalOffsetPct, 6, 92, 1, 'verticalOffsetPct'],
                      ['Maximum width (%)', draftStyle.maxWidthPct, 48, 96, 1, 'maxWidthPct'],
                      ['Line spacing', draftStyle.lineHeight, 1.05, 1.55, 0.05, 'lineHeight'],
                    ] as const).map(([label, value, min, max, step, key]) => (
                      <label key={key} className="block mt-3"><span className="flex justify-between">{label}<span className="font-mono">{Number(value.toFixed(2))}</span></span>
                        <input type="range" min={min} max={max} step={step} value={value} onChange={e => updateStyle({[key]: Number(e.target.value)})} className="w-full accent-[#FF5722]" />
                      </label>
                    ))}
                    <label className="flex items-center justify-between mt-3">Outline color <input type="color" value={draftStyle.strokeColor} onChange={e => updateStyle({strokeColor:e.target.value})} /></label>
                    <label className="flex items-center justify-between mt-3">Custom active word pill <input type="color" value={draftStyle.activePillColor === 'transparent' ? '#000000' : draftStyle.activePillColor} onChange={e => updateStyle({activePillColor:e.target.value})} /></label>
                    <button type="button" className="mt-3 text-[#FF8A65] underline" onClick={() => updateStyle({horizontalOffsetPct:0,captionHeightScale:1,captionOpacity:1})}>Reset new transform controls</button>
                  </details>
                  <details className="rounded-xl border border-[#293040] p-3 space-y-3">
                    <summary className="cursor-pointer font-semibold text-white">Caption timing · selected scene</summary>
                    <p className="mt-2 text-[#9AA3B2]">Adjust when the caption appears within Scene {safePreviewIdx+1}. Scene duration and voiceover stay unchanged. Explicit windows export as a single subtitle cue.</p>
                    {!canEditCaptionTiming && <p className="text-[#F59E0B]">Timing editing is unavailable for legacy scenes shorter than half a second, to preserve project duration.</p>}
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      {(['start','end'] as const).map(edge => <label key={edge}>{edge === 'start' ? 'Start (seconds)' : 'End (seconds)'}
                        <input aria-label={`Caption ${edge} seconds`} type="number" disabled={!canEditCaptionTiming} min={0} max={previewSceneDuration} step={0.001} value={Number(previewTiming[edge].toFixed(3))} onChange={e => {
                          if (!canEditCaptionTiming || !timedPreviewScene || e.target.value === '') return;
                          const next = editCaptionWindow(timedPreviewScene, edge, Number(e.target.value));
                          setDraftWindows(prev => ({...prev,[previewScene.id]:next}));
                        }} className="block w-full mt-1 p-2 rounded bg-[#0E1117] border border-[#282F3F]" />
                      </label>)}
                    </div>
                    <div className="relative h-3 bg-[#293040] rounded overflow-hidden mt-2"><div className="absolute h-full bg-[#FF5722]" style={{left:`${100*previewTiming.start/previewSceneDuration}%`,width:`${100*previewTiming.duration/previewSceneDuration}%`}} /></div>
                    <div className="flex flex-wrap gap-3 mt-3">
                      <button type="button" className="text-[#FF8A65] underline" onClick={() => {setIsPreviewPlaying(false);setPreviewTime(previewTiming.start)}}>Preview start</button>
                      <button type="button" className="text-[#FF8A65] underline" disabled={!canEditCaptionTiming} onClick={() => setDraftWindows(prev => ({...prev,[previewScene.id]:previewScene.captionWindow ? {startSec:0,endSec:sceneDurationSec(previewScene)} : null}))}>Use full scene</button>
                      <button type="button" className="text-[#FF8A65] underline" onClick={() => setDraftWindows(prev => {const next={...prev};delete next[previewScene.id];return next})}>Restore original timing</button>
                    </div>
                  </details>
                  <details className="rounded-xl border border-[#293040] p-3 space-y-3">
                    <summary className="cursor-pointer font-semibold text-white">Batch transcript tools</summary>
                    <p className="mt-2 text-[#9AA3B2]">Literal, case-sensitive replacement across all scenes. Changed captions have their manual word highlights cleared to avoid incorrect emphasis.</p>
                    <label className="block mt-2">Find<input className="block w-full p-2 mt-1 bg-[#0E1117] border border-[#282F3F] rounded" value={findText} onChange={e=>{setFindText(e.target.value);setBulkMessage('')}} /></label>
                    <label className="block mt-2">Replace with<input className="block w-full p-2 mt-1 bg-[#0E1117] border border-[#282F3F] rounded" value={replaceText} onChange={e=>setReplaceText(e.target.value)} /></label>
                    <button type="button" disabled={!findText} className="mt-2 rounded bg-[#252B39] px-3 py-2 disabled:opacity-40" onClick={() => {
                      const next = {...draftCaptions}; let count = 0;
                      for (const s of scenes) {const entry = next[s.id] ?? {caption:s.caption, highlightedWords:s.captionHighlightedWords ?? []}; const caption=replaceCaptionText(entry.caption,findText,replaceText); if(caption!==entry.caption){next[s.id]={caption,highlightedWords:[]};count++;}}
                      setDraftCaptions(next);setBulkMessage(`${count} scene(s) updated. Apply Caption Studio to commit.`);
                    }}>Replace in all scenes</button>
                    <button type="button" className="ml-2 mt-2 rounded bg-[#252B39] px-3 py-2" onClick={() => {setDraftCaptions(prev=>Object.fromEntries(Object.entries(prev).map(([id,entry])=>[id,{...entry,highlightedWords:[]}])));setBulkMessage('Manual highlights cleared in draft.')}}>Clear manual highlights</button>
                    <p role="status" className="text-[#9AA3B2]">{bulkMessage}</p>
                  </details>
                  <details className="rounded-xl border border-[#293040] p-3">
                    <summary className="cursor-pointer font-semibold text-white">Caption quality check</summary>
                    <p className="mt-2 text-[#9AA3B2]">Review empty captions and fast reading speeds (over 20 characters per second). These are advisory, not transcription errors.</p>
                    <div className="mt-2 space-y-1">{draftScenes.filter(s=>!s.caption.trim() || s.caption.trim().length / Math.max(0.001,sceneCaptionTiming(s).duration)>20).map(s=><button key={s.id} type="button" className="block text-left text-[#FF8A65] underline" onClick={()=>{setPreviewSceneIdx(scenes.findIndex(v=>v.id===s.id));setPreviewTime(sceneCaptionTiming(s).start);setActiveTab('script')}}>{s.title}: {s.caption.trim() ? 'Fast reading speed' : 'Empty caption'}</button>)}
                    {draftScenes.every(s=>s.caption.trim() && s.caption.trim().length / Math.max(0.001,sceneCaptionTiming(s).duration)<=20) && <p>No flagged scenes.</p>}</div>
                  </details>
                </div>
              )}

              {/* TAB 3: MULTI-SCENE SCRIPT EDITOR & SUBTITLE EXPORT */}
              {activeTab === 'script' && (
                <div className="space-y-4">
                  {/* Top Action Bar: Polish + SRT / VTT Export */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#232834]">
                    <button
                      type="button"
                      onClick={handleAutoPolishCaptions}
                      className="min-h-[34px] px-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] border border-[#2E3648] text-xs font-medium text-[#F4F6F8] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                      <span>Auto-Polish Punctuation</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="export-srt-btn"
                        onClick={() => handleExportSubtitles('srt')}
                        className="min-h-[34px] px-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] border border-[#2E3648] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {exportedFormat === 'srt' ? (
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{exportedFormat === 'srt' ? 'SRT Saved' : 'Export .SRT'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="export-vtt-btn"
                        onClick={() => handleExportSubtitles('vtt')}
                        className="min-h-[34px] px-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] border border-[#2E3648] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {exportedFormat === 'vtt' ? (
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{exportedFormat === 'vtt' ? 'VTT Saved' : 'Export .VTT'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyTranscript}
                        className="min-h-[34px] px-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] border border-[#2E3648] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {copiedTranscript ? (
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedTranscript ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Per-Scene Narration Blocks */}
                  <div className="space-y-3">
                    {scenes.map((s, idx) => {
                      const entry = draftCaptions[s.id] ?? {
                        caption: s.caption,
                        highlightedWords: s.captionHighlightedWords ?? [],
                      };
                      const startSec = getSceneStartTime(scenes, idx);
                      const endSec = startSec + s.duration;
                      const words = entry.caption.trim() ? entry.caption.trim().split(/\s+/) : [];
                      const wpm = Math.round((words.length / Math.max(0.5, s.duration)) * 60);
                      const isFocused = idx === safePreviewIdx;

                      return (
                        <div
                          key={s.id}
                          className={`rounded-xl border p-3 space-y-2 transition-colors ${
                            isFocused
                              ? 'bg-[#171C27] border-[#FF5722]/60'
                              : 'bg-[#151922] border-[#232937]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewSceneIdx(idx);
                                setPreviewTime(Math.min(s.duration * 0.35, 0.9));
                              }}
                              className="font-semibold text-[#F4F6F8] hover:text-[#FF8A65] truncate cursor-pointer"
                            >
                              {String(idx + 1).padStart(2, '0')}. {s.title}
                            </button>
                            <div className="flex items-center gap-2 text-[11px] font-mono text-[#9AA3B2] tabular-nums whitespace-nowrap shrink-0">
                              <span>
                                {formatTimecode(startSec)} – {formatTimecode(endSec)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={wpm > 190 ? 'text-[#F59E0B]' : 'text-[#9AA3B2]'}>
                                {wpm} WPM
                              </span>
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            aria-label={`Caption for Scene ${idx + 1} ${s.title}`}
                            value={entry.caption}
                            onFocus={() => setPreviewSceneIdx(idx)}
                            onChange={(e) => handleUpdateSceneCaptionText(s.id, e.target.value)}
                            placeholder="Write voiceover caption for this scene..."
                            className="w-full px-3 py-2 rounded-lg bg-[#0E1117] border border-[#282F3F] text-sm text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722] resize-none"
                          />

                          {words.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {words.map((tok, wIdx) => {
                                const lit = entry.highlightedWords.includes(wIdx);
                                return (
                                  <button
                                    key={`${s.id}-w-${wIdx}`}
                                    type="button"
                                    onClick={() => {
                                      setPreviewSceneIdx(idx);
                                      handleToggleWordHighlight(s.id, wIdx);
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                                      lit
                                        ? 'bg-[#FF5722]/25 text-[#FF8A65] border border-[#FF5722]/70'
                                        : 'bg-[#1D2330] text-[#9AA3B2] hover:text-white border border-transparent'
                                    }`}
                                  >
                                    {tok}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <footer className="px-5 py-3.5 border-t border-[#232834] bg-[#10131A] flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[#9AA3B2] truncate">
            Active template:{' '}
            <span className="text-[#F4F6F8] font-medium">{activeTemplateMeta.name}</span>
            <span className="mx-1.5 text-[#475569]">·</span>
            <span>Synced to stage & WebM video export</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 rounded-lg border border-[#2B3242] bg-[#171B24] hover:bg-[#1F2532] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="caption-studio-apply-btn"
              onClick={handleCommitApply}
              className="min-h-[38px] px-5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-xs font-semibold text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              Apply Caption Studio
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
