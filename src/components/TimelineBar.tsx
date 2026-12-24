import { useState, useMemo } from 'react';
import { MobileSceneTimeline } from './MobileSceneTimeline';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  AudioWaveform,
  Captions,
  Copy,
  GripHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  SkipBack,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioTrack, BackgroundMusicConfig, Scene, VoiceoverTrackMeta } from '../types/studio';
import { formatTimecode, getTotalDuration } from '../utils/timeline';
import { getTransitionShortLabel } from '../utils/transitions';

interface TimelineBarProps {
  compactPreview?: boolean;
  scenes: Scene[];
  activeSceneIndex: number;
  focusedBridgeToIndex: number | null;
  currentTime: number;
  isPlaying: boolean;
  audioTrack: AudioTrack | null;
  backgroundMusic: BackgroundMusicConfig;
  liveMusicGain: number;
  voiceover?: VoiceoverTrackMeta | null;
  audioMuted: boolean;
  showCaptions: boolean;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onSelectScene: (index: number) => void;
  onSelectBridge: (toSceneIndex: number) => void;
  onAddScene: () => void;
  onDuplicateScene: (index: number) => void;
  onDeleteScene: (index: number) => void;
  onReorderScenes: (fromIndex: number, toIndex: number) => void;
  onToggleMute: () => void;
  onOpenPulseCut: () => void;
  onOpenVoxScore: () => void;
  onOpenCaptionStudio: () => void;
}

export function TimelineBar({
  compactPreview=false,
  scenes,
  activeSceneIndex,
  focusedBridgeToIndex,
  currentTime,
  isPlaying,
  audioTrack,
  backgroundMusic,
  liveMusicGain,
  voiceover,
  audioMuted,
  showCaptions,
  onTogglePlay,
  onSeek,
  onSelectScene,
  onSelectBridge,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onReorderScenes,
  onToggleMute,
  onOpenPulseCut,
  onOpenVoxScore,
  onOpenCaptionStudio,
}: TimelineBarProps) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const totalDuration = useMemo(() => getTotalDuration(scenes), [scenes]);

  // Waveform bars are built once per voiceover, not rebuilt on
  // every 60fps playback commit: the passed portion is one
  // clipped overlay whose width is the only per-frame change.
  const waveformBars = useMemo(() => {
    const bars = (passed: boolean) => (voiceover?.waveform ?? []).slice(0, 96).map((amp, idx) => (
      <span
        key={idx}
        className={`flex-1 rounded-xs ${passed ? 'bg-[#FF5722]' : amp > 0.7 ? 'bg-[#F59E0B]/70' : 'bg-[#394256]'}`}
        style={{ height: `${Math.max(18, Math.round(amp * 100))}%` }}
      />
    ));
    return { base: bars(false), passed: bars(true) };
  }, [voiceover?.waveform]);

  const filmstrip = useMemo(() => (
      <div
        data-testid="scene-strip"
        data-scene-count={scenes.length}
        className="flex items-stretch gap-2.5 overflow-x-auto overscroll-x-contain studio-scroll pb-1"
      >
        {scenes.map((scene, idx) => {
          const isActive = idx === activeSceneIndex;
          const isDropTarget = dropTargetIdx === idx && draggedIdx !== null && draggedIdx !== idx;
          const nextScene = idx < scenes.length - 1 ? scenes[idx + 1] : null;
          const isBridgeFocused = nextScene !== null && focusedBridgeToIndex === idx + 1;
          return (
            <div key={scene.id} className="flex items-stretch gap-1.5 shrink-0">
              <div
                draggable
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTargetIdx(idx);
                }}
                onDragLeave={() => setDropTargetIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    onReorderScenes(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                  setDropTargetIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDropTargetIdx(null);
                }}
                className={`group relative w-36 lg:w-44 shrink-0 rounded-xl border transition-all flex flex-col justify-between p-2.5 ${
                  isActive
                    ? 'bg-[#1F2430] border-[#FF5722]'
                    : isDropTarget
                    ? 'bg-[#1D222D] border-[#FF6B3D] border-dashed'
                    : 'bg-[#191D26] border-[#272D3B] hover:border-[#3E475B]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectScene(idx)}
                  className="text-left w-full focus-visible:outline-none cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] text-[#9AA3B2]">
                    <span className="font-mono tabular-nums">
                      {String(idx + 1).padStart(2, '0')} · {scene.duration.toFixed(1)}s
                    </span>
                    <GripHorizontal className="w-3.5 h-3.5 text-[#6B7486]" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-semibold text-[#F4F6F8] truncate mt-1">
                    {scene.title}
                  </p>
                  <p className="text-[11px] text-[#9AA3B2] truncate mt-0.5">
                    {scene.elements.length} layers · {getTransitionShortLabel(scene.transition)}
                  </p>
                </button>

                {/* Quick Scene Actions */}
                <div className="flex items-center justify-between gap-1 mt-2 pt-1.5 border-t border-[#252A36]">
                  <button type="button" disabled={idx===0} onClick={()=>onReorderScenes(idx,idx-1)} aria-label={`Move scene ${scene.title} earlier`} title="Move scene earlier" className="min-w-[32px] min-h-[40px] lg:min-w-[28px] lg:min-h-[32px] flex items-center justify-center rounded text-[#CBD5E1] hover:bg-[#2A3142] disabled:opacity-30"><ChevronLeft className="w-4 h-4" aria-hidden="true"/></button>
                  <button type="button" disabled={idx===scenes.length-1} onClick={()=>onReorderScenes(idx,idx+1)} aria-label={`Move scene ${scene.title} later`} title="Move scene later" className="min-w-[32px] min-h-[40px] lg:min-w-[28px] lg:min-h-[32px] flex items-center justify-center rounded text-[#CBD5E1] hover:bg-[#2A3142] disabled:opacity-30"><ChevronRight className="w-4 h-4" aria-hidden="true"/></button>
                  <button
                    type="button"
                    onClick={() => onDuplicateScene(idx)}
                    aria-label={`Duplicate scene ${scene.title}`}
                    className="min-w-[32px] min-h-[40px] lg:min-w-0 lg:min-h-0 flex items-center justify-center p-1 rounded hover:bg-[#2A3142] text-[#9AA3B2] hover:text-[#F4F6F8] cursor-pointer transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteScene(idx)}
                    disabled={scenes.length <= 1}
                    aria-label={`Delete scene ${scene.title}`}
                    className="min-w-[32px] min-h-[40px] lg:min-w-0 lg:min-h-0 flex items-center justify-center p-1 rounded hover:bg-[#2A191B] disabled:opacity-30 disabled:cursor-not-allowed text-[#9AA3B2] hover:text-[#FCA5A5] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Clickable Scene-to-Scene Transition Bridge */}
              {nextScene && (
                <div className="flex items-center shrink-0">
                  <button
                    type="button"
                    data-testid={`timeline-bridge-${idx + 1}`}
                    onClick={() => onSelectBridge(idx + 1)}
                    aria-label={`Edit transition bridge from ${scene.title} to ${nextScene.title}: ${getTransitionShortLabel(nextScene.transition)}`}
                    aria-pressed={isBridgeFocused}
                    title={`Bridge ${String(idx + 1).padStart(2, '0')}→${String(idx + 2).padStart(2, '0')}: ${getTransitionShortLabel(nextScene.transition)}`}
                    className={`w-12 min-h-[54px] px-1 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                      isBridgeFocused
                        ? 'bg-[#261A17] border-[#FF5722] text-[#FF8A65] shadow-sm shadow-[#FF5722]/20'
                        : 'bg-[#141720] border-[#283042] text-[#9AA3B2] hover:border-[#FF5722]/70 hover:text-[#F4F6F8]'
                    }`}
                  >
                    <ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="text-[9px] font-mono font-medium leading-none truncate max-w-full">
                      {getTransitionShortLabel(nextScene.transition)}
                    </span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Add Scene Card */}
        <button
          type="button"
          onClick={onAddScene}
          className="w-28 shrink-0 rounded-xl border border-dashed border-[#343C4F] hover:border-[#FF5722] bg-[#13161D] hover:bg-[#1B1F29] text-[#9AA3B2] hover:text-[#F4F6F8] flex flex-col items-center justify-center gap-1.5 min-h-[82px] cursor-pointer transition-colors"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span className="text-xs font-medium whitespace-nowrap">Add Scene</span>
        </button>
      </div>
  ), [scenes, activeSceneIndex, focusedBridgeToIndex, draggedIdx, dropTargetIdx, onSelectScene, onSelectBridge, onAddScene, onDuplicateScene, onDeleteScene, onReorderScenes]);

  return (<>
    <MobileSceneTimeline scenes={scenes} activeSceneIndex={activeSceneIndex} currentTime={currentTime} isPlaying={isPlaying} compactPreview={compactPreview} voiceover={voiceover} audioMuted={audioMuted} onTogglePlay={onTogglePlay} onSeek={onSeek} onSelectScene={onSelectScene} onSelectBridge={onSelectBridge} onAddScene={onAddScene} onDuplicateScene={onDuplicateScene} onDeleteScene={onDeleteScene} onReorderScenes={onReorderScenes} onToggleMute={onToggleMute} onOpenPulseCut={onOpenPulseCut}/>
    <section
      aria-label="Scene Timeline"
      className="hidden lg:block bg-[#151820] border-t border-[#252A36] px-2 lg:px-5 py-1.5 lg:py-2.5 space-y-1.5 lg:space-y-2.5 shrink-0 min-w-0"
    >
      {/* Top Playback & Scrubber Bar */}
      <div className="flex items-center gap-2 lg:gap-3 flex-wrap lg:flex-nowrap">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Restart from beginning"
            className="min-w-[36px] min-h-[44px] lg:min-h-[36px] rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="min-w-[38px] min-h-[44px] lg:min-h-[36px] px-3 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Play</span>
              </>
            )}
          </button>
        </div>

        {/* Tabular Timecode */}
        <div
          data-testid="timeline-timecode"
          className="font-mono text-xs text-[#F4F6F8] tabular-nums whitespace-nowrap shrink-0"
        >
          {formatTimecode(currentTime)}{' '}
          <span className="text-[#6B7486]">/ {formatTimecode(totalDuration)}</span>
        </div>

        {/* Scrubber Range Input */}
        <div className="order-last w-full lg:order-none lg:w-auto lg:flex-1 min-w-[80px] flex items-center">
          <label htmlFor="timeline-scrubber" className="sr-only">
            Timeline scrubber
          </label>
          <input
            id="timeline-scrubber"
            type="range"
            min={0}
            max={Math.max(0.001, totalDuration)}
            step={1 / 30}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full h-7 accent-[#FF5722] cursor-pointer"
          />
        </div>

        {/* PulseCut Voiceover Auto-Scenes Trigger */}
        <button
          type="button"
          onClick={onOpenPulseCut}
          className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            voiceover
              ? 'bg-[#211815] border-[#FF5722]/70 text-[#FF8A65] hover:bg-[#2A1D19]'
              : 'bg-[#1A1F2B] border-[#2E3648] text-[#F4F6F8] hover:border-[#FF5722]'
          }`}
        >
          <AudioWaveform className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
          <span className="lg:hidden">PulseCut</span><span className="hidden lg:inline">{voiceover ? 'PulseCut VO' : 'Voiceover Auto-Scenes'}</span>
        </button>

        {/* Voiceover Caption Studio Trigger */}
        <button
          type="button"
          data-testid="timeline-captions-btn"
          onClick={onOpenCaptionStudio}
          className={`hidden lg:inline-flex min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            showCaptions
              ? 'bg-[#1A1F2B] border-[#FF5722]/55 text-[#F4F6F8] hover:border-[#FF5722]'
              : 'bg-[#171B24] border-[#282F3E] text-[#9AA3B2] hover:text-white'
          }`}
        >
          <Captions className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
          <span>Captions</span>
        </button>

        {/* VoxScore Reactive Background Music Trigger + Mute */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0 pl-2 border-l border-[#252A36]">
          <button
            type="button"
            data-testid="timeline-voxscore-btn"
            onClick={onOpenVoxScore}
            className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
              backgroundMusic.enabled && backgroundMusic.reactiveEnabled
                ? 'bg-[#121D1A] border-[#10B981]/55 text-[#E2F8F0] hover:border-[#34D399]'
                : 'bg-[#1A1F2B] border-[#2E3648] text-[#CBD5E1] hover:border-[#FF5722]'
            }`}
          >
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${
                backgroundMusic.enabled && backgroundMusic.reactiveEnabled
                  ? 'text-[#34D399]'
                  : 'text-[#9AA3B2]'
              }`}
              aria-hidden="true"
            />
            <span className="max-w-[118px] truncate">
              {!backgroundMusic.enabled
                ? 'Music Off'
                : backgroundMusic.source === 'custom' && backgroundMusic.customName
                ? backgroundMusic.customName
                : audioTrack
                ? audioTrack.title
                : 'Add Music'}
            </span>
            {backgroundMusic.enabled && backgroundMusic.reactiveEnabled && (
              <span
                data-testid="timeline-music-reactive-bar"
                title={`VoxScore auto-react gain: ${Math.round(liveMusicGain * 100)}%`}
                className="w-8 h-1.5 rounded-full bg-[#1C2A26] overflow-hidden shrink-0"
              >
                <span
                  className="block h-full rounded-full bg-[#10B981] transition-all duration-75"
                  style={{ width: `${Math.max(12, Math.round(liveMusicGain * 100))}%` }}
                />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={audioMuted ? 'Unmute audio' : 'Mute audio'}
            aria-pressed={audioMuted}
            className="min-w-[32px] min-h-[32px] rounded-md bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer transition-colors"
          >
            {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Synced Voiceover Waveform Strip (visible when PulseCut voiceover is attached) */}
      {voiceover && voiceover.waveform.length > 0 && (
        <div
          data-testid="timeline-voiceover-strip"
          className={`${compactPreview?'hidden lg:flex':'flex'} h-7 rounded-lg bg-[#0E1117] border border-[#242B3A] px-2.5 items-center gap-2.5 overflow-hidden`}
        >
          <span className="text-[10px] font-mono text-[#FF8A65] whitespace-nowrap shrink-0">
            VO · {voiceover.beatTimes.length} beats
          </span>
          <div className="relative flex-1 h-4" style={{ containerType: 'inline-size' }} aria-hidden="true">
            <div className="absolute inset-0 flex items-center gap-[1.5px]">{waveformBars.base}</div>
            <div
              className="absolute inset-y-0 left-0 overflow-hidden"
              style={{ width: `${totalDuration > 0 ? Math.min(100, Math.max(0, currentTime / totalDuration * 100)) : 0}%` }}
            >
              <div className="absolute inset-y-0 left-0 flex items-center gap-[1.5px]" style={{ width: '100cqw' }}>{waveformBars.passed}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPulseCut}
            className="text-[10px] font-medium text-[#CBD5E1] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Re-Cut
          </button>
        </div>
      )}

      <div className={compactPreview?'hidden lg:block':'block'}>{filmstrip}</div>
    </section>
  </>);
}
