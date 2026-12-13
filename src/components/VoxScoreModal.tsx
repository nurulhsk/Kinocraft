import { createManagedMediaUrl } from '../utils/projectStore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { AUDIO_TRACKS } from '../data/library';
import type {
  AudioTrack,
  BackgroundMusicConfig,
  Scene,
  VoiceoverTrackMeta,
  VoxScoreProfileId,
} from '../types/studio';
import { formatTimecode, getTotalDuration } from '../utils/timeline';
import { voiceoverPlayer } from '../utils/voiceoverPlayer';
import { UnifiedSync } from '../utils/unifiedSync';
import {
  applyVoxScoreProfile,
  computeVoxScoreReactionAtTime,
  computeVoxScoreTimelineCurve,
  createDefaultBackgroundMusicConfig,
  VOXSCORE_PROFILES,
  voxScoreEngine,
} from '../utils/voxScoreEngine';

interface VoxScoreModalProps {
  isOpen: boolean;
  config: BackgroundMusicConfig;
  scenes: Scene[];
  voiceover?: VoiceoverTrackMeta | null;
  onClose: () => void;
  onApplyConfig: (next: BackgroundMusicConfig) => void;
  onOpenPulseCut: () => void;
}

const PHASE_LABELS: Record<string, { text: string; colorClass: string }> = {
  'speech-duck': {
    text: 'Ducking for Voice',
    colorClass: 'bg-[#FF5722]/15 text-[#FF8A65] border-[#FF5722]/40',
  },
  'pause-bloom': {
    text: 'Pause Bloom Swell',
    colorClass: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/40',
  },
  'beat-accent': {
    text: 'Vocal Beat Accent',
    colorClass: 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/40',
  },
  fade: {
    text: 'Fade Envelope',
    colorClass: 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40',
  },
  steady: {
    text: 'Steady Bed',
    colorClass: 'bg-[#252B39] text-[#CBD5E1] border-[#363E52]',
  },
};

export function VoxScoreModal({
  isOpen,
  config,
  scenes,
  voiceover,
  onClose,
  onApplyConfig,
  onOpenPulseCut,
}: VoxScoreModalProps) {
  const [draft, setDraft] = useState<BackgroundMusicConfig>(config);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [previewNotice,setPreviewNotice]=useState('');

  // Sync draft when modal opens
  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setIsPreviewPlaying(false);
      setPreviewTime(Math.min(2.0, getTotalDuration(scenes) * 0.25));
      setPreviewNotice('');
    } else {
      setIsPreviewPlaying(false);
    }
  }, [isOpen, config, scenes]);

  const totalDuration = useMemo(() => Math.max(1, getTotalDuration(scenes)), [scenes]);

  const { envelope, points } = useMemo(
    () => computeVoxScoreTimelineCurve(draft, voiceover, scenes, 68),
    [draft, voiceover, scenes]
  );

  const liveReaction = useMemo(
    () =>
      computeVoxScoreReactionAtTime({
        config: draft,
        envelope,
        timeSec: previewTime,
        totalDurationSec: totalDuration,
      }),
    [draft, envelope, previewTime, totalDuration]
  );

  const selectedLibraryTrack: AudioTrack | null = useMemo(
    () => AUDIO_TRACKS.find((t) => t.id === draft.trackId) ?? AUDIO_TRACKS[0] ?? null,
    [draft.trackId]
  );

  // Keep refs fresh so RAF preview loop reflects slider changes live while playing!
  const draftRef = useRef(draft);
  const envelopeRef = useRef(envelope);
  draftRef.current = draft;
  envelopeRef.current = envelope;

  // Live simultaneous Voiceover + Reactive Background Music preview engine
  useEffect(() => {
    if (!isOpen || !isPreviewPlaying) return;
    if(document.visibilityState==='hidden'){setIsPreviewPlaying(false);return;}
    const startAt = previewTime >= totalDuration - 0.1 ? 0 : previewTime;
    const voiceUrl = voiceover?.audioUrl && startAt < voiceover.durationSec ? voiceover.audioUrl : undefined;
    const sync = new UnifiedSync(startAt, performance.now(), Boolean(voiceUrl));
    let live=true, pending=Boolean(voiceUrl), failed=false, musicStarted=false, lastCommit=0;
    let simTime=startAt;
    setPreviewNotice('');
    const reactionAt=(timeSec:number)=>computeVoxScoreReactionAtTime({
      config:draftRef.current,envelope:envelopeRef.current,timeSec,totalDurationSec:totalDuration,
    });
    const startMusic=(time:number)=>{
      if(!draftRef.current.enabled)return;
      const reaction=reactionAt(time);
      if(draftRef.current.source==='custom'){
        if(draftRef.current.customAudioUrl)voxScoreEngine.startCustomAudio(draftRef.current.customAudioUrl,time,reaction);
      }else if(selectedLibraryTrack)voxScoreEngine.startLibraryTrack(selectedLibraryTrack,reaction,time,undefined,true);
    };
    if(voiceUrl)voiceoverPlayer.play(voiceUrl,startAt,1,false,true).then(()=>{if(live)pending=false;},()=>{if(live){pending=false;failed=true;}});
    const tick=(now:number)=>{
      if(!live)return;
      const sample=sync.sample(now,voiceUrl?(failed?{state:'failed',time:simTime}:pending?{state:'buffering',time:simTime}:voiceoverPlayer.syncState(voiceUrl)):undefined);
      if(sample.state==='failed'){
        setPreviewNotice('Narration playback failed or timed out. Check the audio and try again.');
        setIsPreviewPlaying(false);voxScoreEngine.stop();voiceoverPlayer.pause();return;
      }
      if(sample.state==='buffering'){
        if(musicStarted){voxScoreEngine.stop();musicStarted=false;}
        setPreviewNotice('Waiting for narration audio…');
        rafRef.current=requestAnimationFrame(tick);return;
      }
      simTime=sample.time;
      if(simTime>=totalDuration){
        setPreviewTime(0);setIsPreviewPlaying(false);voxScoreEngine.stop();voiceoverPlayer.stop();return;
      }
      if(!musicStarted){
        try{startMusic(simTime);musicStarted=true;setPreviewNotice('');}
        catch(error){setPreviewNotice('Music preview failed: '+String(error));setIsPreviewPlaying(false);return;}
      }
      voxScoreEngine.updateReaction(reactionAt(simTime));
      voxScoreEngine.syncProjectTime(simTime);
      if(now-lastCommit>=45){lastCommit=now;setPreviewTime(simTime);}
      rafRef.current=requestAnimationFrame(tick);
    };
    const pauseForBackground=()=>{
      if(!live)return;
      live=false;
      if(rafRef.current!==null)cancelAnimationFrame(rafRef.current);
      rafRef.current=null;
      voxScoreEngine.stop();voiceoverPlayer.pause();
      setPreviewTime(Math.max(0,Math.min(totalDuration,simTime)));
      setIsPreviewPlaying(false);
    };
    const onVisibility=()=>{if(document.visibilityState==='hidden')pauseForBackground();};
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('pagehide',pauseForBackground);
    rafRef.current=requestAnimationFrame(tick);
    return ()=>{
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('pagehide',pauseForBackground);
      live=false;
      if(rafRef.current!==null)cancelAnimationFrame(rafRef.current);
      rafRef.current=null;voxScoreEngine.stop();voiceoverPlayer.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    isPreviewPlaying,
    draft.source,
    draft.trackId,
    draft.customAudioUrl,
    draft.enabled,
    totalDuration,
    voiceover?.audioUrl,
    voiceover?.durationSec,
  ]);

  if (!isOpen) return null;

  const handleUploadCustomMusic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value='';
    if (!file) return;
    if(!file.size){setPreviewNotice('Audio file is empty.');return;}
    const blobUrl = createManagedMediaUrl(file);
    setDraft((prev) => ({
      ...prev,
      enabled: true,
      source: 'custom',
      customName: file.name,
      customAudioUrl: blobUrl,
    }));
  };

  const handleSelectProfile = (profileId: VoxScoreProfileId) => {
    setDraft((prev) => applyVoxScoreProfile({ ...prev, enabled: true, reactiveEnabled: true }, profileId));
  };

  // Build SVG path for the reactive music automation curve
  const svgW = 680;
  const svgH = 104;
  const musicCurvePath = points
    .map((pt, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * svgW;
      const y = svgH - 6 - Math.max(0, Math.min(1, pt.musicGain)) * (svgH - 14);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  const musicAreaPath = `${musicCurvePath} L ${svgW} ${svgH} L 0 ${svgH} Z`;
  const playheadPct = Math.max(0, Math.min(100, (previewTime / totalDuration) * 100));
  const phaseBadge = PHASE_LABELS[liveReaction.phase] ?? PHASE_LABELS.steady;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="VoxScore Voice-Reactive Background Music Studio"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[#151820] border border-[#2B3142] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#252A36] flex items-center justify-between gap-3 shrink-0 bg-[#12151C]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/45 text-[#FF6B3D] flex items-center justify-center shrink-0">
              <Music className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-[#F4F6F8] truncate">
                  VoxScore™ Adaptive Background Music
                </h2>
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                    envelope.source === 'voiceover'
                      ? 'bg-[#10B981]/12 text-[#34D399] border-[#10B981]/35'
                      : 'bg-[#F59E0B]/12 text-[#FCD34D] border-[#F59E0B]/35'
                  }`}
                >
                  <Activity className="w-3 h-3" aria-hidden="true" />
                  {envelope.source === 'voiceover'
                    ? `Live VO: ${voiceover?.name}`
                    : 'Caption Cadence Mode'}
                </span>
              </div>
              <p className="text-xs text-[#9AA3B2] truncate">
                Predictive voiceover ducking, 2.2 kHz vocal-pocket EQ carving, pause blooms &amp; 4-stem adaptive arrangement.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {envelope.source !== 'voiceover' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPulseCut();
                }}
                className="hidden md:inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[#1E2330] hover:bg-[#293042] border border-[#31394D] text-xs font-medium text-[#F4F6F8] cursor-pointer transition-colors"
              >
                <AudioWaveform className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                <span>Attach Voiceover</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close VoxScore Studio"
              className="w-9 h-9 rounded-lg hover:bg-[#232938] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Studio Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 md:p-5 space-y-4">
          {/* TOP HERO: Live Voice-vs-Music Reactive Automation Visualizer */}
          <div
            data-testid="voxscore-reactive-graph"
            className="rounded-xl bg-[#0D1016] border border-[#242B3A] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPreviewPlaying((p) => !p)}
                  aria-label={isPreviewPlaying ? 'Pause reactive mix preview' : 'Preview voice and reactive music mix'}
                  className="min-h-[34px] px-3.5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isPreviewPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause Mix</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preview Reactive Mix</span>
                    </>
                  )}
                </button>
                <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                  {formatTimecode(previewTime)}{' '}
                  <span className="text-[#6B7486]">/ {formatTimecode(totalDuration)}</span>
                </span>
              </div>

              {/* Legend + Live Director Phase Pill */}
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#FDBA74]">
                  <span className="w-2.5 h-2 rounded-xs bg-[#FF5722]/70" />
                  Voiceover
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                  <span className="w-2.5 h-0.5 bg-[#10B981]" />
                  Auto-Music Gain
                </span>
                <span
                  data-testid="voxscore-live-phase"
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${phaseBadge.colorClass}`}
                >
                  {phaseBadge.text}
                </span>
              </div>
            </div>

            {previewNotice&&<p role="status" className="text-xs text-amber-300">{previewNotice}</p>}
            {/* Interactive Scrubbable Automation Graph */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Scrub reactive music automation timeline"
              aria-valuemin={0}
              aria-valuemax={Number(totalDuration.toFixed(1))}
              aria-valuenow={Number(previewTime.toFixed(1))}
              onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();setIsPreviewPlaying(false);setPreviewTime(t=>e.key==='Home'?0:e.key==='End'?totalDuration:Math.max(0,Math.min(totalDuration,t+(e.key==='ArrowLeft'?-1:1))));}}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                const nextSec = pct * totalDuration;
                setIsPreviewPlaying(false);
                setPreviewTime(nextSec);
              }}
              className="relative h-28 rounded-lg bg-[#090B10] border border-[#1E2432] overflow-hidden cursor-pointer select-none"
            >
              {/* Subtle Horizontal Gain Reference Lines */}
              <div className="absolute inset-x-0 top-1/4 border-t border-dashed border-white/[0.06]" />
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.06]" />
              <div className="absolute inset-x-0 top-3/4 border-t border-dashed border-white/[0.06]" />

              {/* Voiceover Speech Energy Bars */}
              <div className="absolute inset-0 px-1 flex items-end gap-[2px] pointer-events-none">
                {points.map((pt, idx) => (
                  <span
                    key={idx}
                    className={`flex-1 rounded-t-xs transition-colors ${
                      pt.phase === 'pause-bloom'
                        ? 'bg-[#10B981]/20'
                        : 'bg-[#FF5722]/35'
                    }`}
                    style={{ height: `${Math.max(4, Math.round(pt.voiceEnergy * 88))}%` }}
                  />
                ))}
              </div>

              {/* Reactive Music Gain Curve Overlay */}
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="voxMusicFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d={musicAreaPath} fill="url(#voxMusicFill)" />
                <path
                  d={musicCurvePath}
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
              </svg>

              {/* Live Playhead */}
              <div
                aria-hidden="true"
                style={{ left: `${playheadPct}%` }}
                className="absolute inset-y-0 w-[2px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)] pointer-events-none"
              />
            </div>

            {/* Real-Time DSP Telemetry Readout Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-[#131720] border border-[#222836]">
                <div className="flex items-center justify-between text-[10px] text-[#9AA3B2]">
                  <span>Reactive Gain</span>
                  <span className="font-mono text-[#34D399] tabular-nums">
                    {Math.round(liveReaction.targetGain * 100)}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-[#1F2533] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#10B981] transition-all duration-75"
                    style={{ width: `${Math.round(liveReaction.targetGain * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-[10px] font-mono text-[#6B7486] tabular-nums">
                  {liveReaction.duckReductionDb >= 0
                    ? `+${liveReaction.duckReductionDb.toFixed(1)} dB swell`
                    : `${liveReaction.duckReductionDb.toFixed(1)} dB duck`}
                </p>
              </div>

              <div className="p-2.5 rounded-lg bg-[#131720] border border-[#222836]">
                <div className="flex items-center justify-between text-[10px] text-[#9AA3B2]">
                  <span>Vocal Pocket EQ</span>
                  <span
                    data-testid="voxscore-vocal-pocket-readout"
                    className="font-mono text-[#38BDF8] tabular-nums"
                  >
                    {liveReaction.vocalPocketCutDb.toFixed(1)} dB
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-[#1F2533] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#38BDF8] transition-all duration-75"
                    style={{
                      width: `${Math.min(100, Math.round((Math.abs(liveReaction.vocalPocketCutDb) / 12) * 100))}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[10px] font-mono text-[#6B7486] tabular-nums">
                  2.2 kHz carve · LPF {(liveReaction.lowpassHz / 1000).toFixed(1)}kHz
                </p>
              </div>

              <div className="p-2.5 rounded-lg bg-[#131720] border border-[#222836] col-span-2">
                <div className="flex items-center justify-between text-[10px] text-[#9AA3B2] mb-1.5">
                  <span>4-Stem Live Adaptive Mix</span>
                  <span className="font-mono text-[#CBD5E1]">
                    {draft.stemShedding ? 'Auto-Shed Lead ON' : 'Full Ensemble'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ['Bass', liveReaction.stems.bass, 'bg-[#FF5722]'],
                      ['Pad', liveReaction.stems.pad, 'bg-[#8B5CF6]'],
                      ['Lead', liveReaction.stems.melody, 'bg-[#10B981]'],
                      ['Beat', liveReaction.stems.percussion, 'bg-[#38BDF8]'],
                    ] as const
                  ).map(([label, val, barColor]) => (
                    <div key={label} className="space-y-1">
                      <div className="flex items-center justify-between text-[9px] font-mono text-[#9AA3B2]">
                        <span>{label}</span>
                        <span>{Math.round(val * 100)}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1F2533] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-75 ${barColor}`}
                          style={{ width: `${Math.round(val * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* MAIN 2-COLUMN CONTROLS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* LEFT: Soundtrack Selector + Custom Music Upload */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F4F6F8]">
                  Background Music Source
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-[#1E2432] hover:bg-[#2A3246] border border-[#313A4F] text-[11px] font-medium text-[#F4F6F8] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload className="w-3 h-3 text-[#FF5722]" aria-hidden="true" />
                  <span>Upload MP3 / WAV</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadCustomMusic}
                  className="hidden"
                />
              </div>

              {draft.source === 'custom' && draft.customName && (
                <div className="p-2.5 rounded-xl bg-[#1F1A17] border border-[#FF5722]/60 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                      {draft.customName}
                    </p>
                    <p className="text-[10px] text-[#FFAB91]">
                      Custom track routed through VoxScore™ Reactive EQ &amp; Ducking
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        source: 'library',
                        trackId: prev.trackId || AUDIO_TRACKS[0].id,
                      }))
                    }
                    className="text-[10px] px-2 py-1 rounded bg-[#2A2220] text-[#CBD5E1] hover:text-white cursor-pointer shrink-0"
                  >
                    Use Library
                  </button>
                </div>
              )}

              <div
                role="group"
                aria-label="Multi-stem background music tracks"
                className="space-y-1.5 max-h-[290px] overflow-y-auto studio-scroll pr-1"
              >
                {AUDIO_TRACKS.map((track) => {
                  const active = draft.source === 'library' && draft.trackId === track.id && draft.enabled;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          enabled: true,
                          source: 'library',
                          trackId: track.id,
                        }))
                      }
                      className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#221A17] border-[#FF5722]'
                          : 'bg-[#12161E] border-[#252B39] hover:border-[#3D465A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                            {track.title}
                          </p>
                          <p className="text-[10px] text-[#9AA3B2] tabular-nums">
                            {track.mood} · {track.bpm} BPM · 4 Stems
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                            active
                              ? 'bg-[#FF5722] text-white'
                              : 'bg-[#1D222D] text-[#9AA3B2]'
                          }`}
                        >
                          {active ? 'Selected' : 'Select'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Voice-Reactive Director Engine Controls */}
            <div className="lg:col-span-7 space-y-3.5">
              {/* Master Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="p-2.5 rounded-xl bg-[#11141C] border border-[#252B39] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-medium text-[#F4F6F8]">
                    <Volume2 className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                    <span>Background Music</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="accent-[#FF5722] w-4 h-4 cursor-pointer"
                  />
                </label>

                <label className="p-2.5 rounded-xl bg-[#11141C] border border-[#252B39] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-medium text-[#F4F6F8]">
                    <Sparkles className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                    <span>Auto-React to Voiceover</span>
                  </span>
                  <input
                    type="checkbox"
                    data-testid="voxscore-reactive-toggle"
                    checked={draft.reactiveEnabled}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, reactiveEnabled: e.target.checked }))
                    }
                    className="accent-[#10B981] w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>

              {/* 5 Instant Voice-Reaction Profiles */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
                  <span>Voice-Reaction Profile</span>
                </span>
                <div
                  role="group"
                  aria-label="Voice-reactive music profiles"
                  className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
                >
                  {VOXSCORE_PROFILES.map((profile) => {
                    const isSelected = draft.profile === profile.id && draft.reactiveEnabled;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        data-profile-id={profile.id}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectProfile(profile.id)}
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#1D2421] border-[#10B981] text-white'
                            : 'bg-[#12161E] border-[#252B39] text-[#CBD5E1] hover:border-[#3D465A]'
                        }`}
                      >
                        <p className="text-[11px] font-semibold truncate">{profile.label}</p>
                        <p className="text-[9.5px] text-[#9AA3B2] line-clamp-1 mt-0.5">
                          {profile.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Precision Studio DSP Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#10131A] border border-[#232938]">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-base-vol" className="text-[#9AA3B2]">
                      Base Music Volume
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {Math.round(draft.baseVolume * 100)}%
                    </span>
                  </div>
                  <input
                    id="vs-base-vol"
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={draft.baseVolume}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, baseVolume: Number(e.target.value) }))
                    }
                    className="w-full accent-[#FF5722] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-duck-depth" className="text-[#9AA3B2]">
                      Voice Duck Depth
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {Math.round(draft.duckDepth * 100)}%
                    </span>
                  </div>
                  <input
                    id="vs-duck-depth"
                    type="range"
                    min={0}
                    max={0.9}
                    step={0.02}
                    disabled={!draft.reactiveEnabled}
                    value={draft.duckDepth}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, duckDepth: Number(e.target.value) }))
                    }
                    className="w-full accent-[#10B981] cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-vocal-pocket" className="text-[#9AA3B2]">
                      Vocal-Pocket EQ (2.2 kHz)
                    </label>
                    <span className="font-mono text-[#38BDF8] tabular-nums">
                      {draft.vocalPocketDb.toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    id="vs-vocal-pocket"
                    type="range"
                    min={-12}
                    max={0}
                    step={0.5}
                    disabled={!draft.reactiveEnabled}
                    value={draft.vocalPocketDb}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, vocalPocketDb: Number(e.target.value) }))
                    }
                    className="w-full accent-[#38BDF8] cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-pause-bloom" className="text-[#9AA3B2]">
                      Pause Bloom Swell
                    </label>
                    <span className="font-mono text-[#34D399] tabular-nums">
                      +{Math.round(draft.pauseBloom * 100)}%
                    </span>
                  </div>
                  <input
                    id="vs-pause-bloom"
                    type="range"
                    min={0}
                    max={0.45}
                    step={0.02}
                    disabled={!draft.reactiveEnabled}
                    value={draft.pauseBloom}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, pauseBloom: Number(e.target.value) }))
                    }
                    className="w-full accent-[#10B981] cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-lookahead" className="text-[#9AA3B2]">
                      Predictive Lookahead
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {draft.lookaheadMs}ms
                    </span>
                  </div>
                  <input
                    id="vs-lookahead"
                    type="range"
                    min={0}
                    max={350}
                    step={10}
                    disabled={!draft.reactiveEnabled}
                    value={draft.lookaheadMs}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, lookaheadMs: Number(e.target.value) }))
                    }
                    className="w-full accent-[#FF5722] cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="vs-fade-out" className="text-[#9AA3B2]">
                      Fade In / Out
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {draft.fadeInSec.toFixed(1)}s / {draft.fadeOutSec.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    id="vs-fade-out"
                    type="range"
                    min={0}
                    max={3.5}
                    step={0.1}
                    value={draft.fadeOutSec}
                    onChange={(e) => {
                      const out = Number(e.target.value);
                      setDraft((prev) => ({
                        ...prev,
                        fadeOutSec: out,
                        fadeInSec: Number(Math.min(2, out * 0.6).toFixed(1)),
                      }));
                    }}
                    className="w-full accent-[#FF5722] cursor-pointer"
                  />
                </div>
              </div>

              {/* Adaptive Stem & Beat Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="px-3 py-2 rounded-lg bg-[#11141C] border border-[#252B39] flex items-center justify-between gap-2 text-[11px] text-[#CBD5E1] cursor-pointer">
                  <span>Auto-Shed Lead Melody under Voice</span>
                  <input
                    type="checkbox"
                    disabled={!draft.reactiveEnabled}
                    checked={draft.stemShedding}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, stemShedding: e.target.checked }))
                    }
                    className="accent-[#10B981] cursor-pointer"
                  />
                </label>

                <label className="px-3 py-2 rounded-lg bg-[#11141C] border border-[#252B39] flex items-center justify-between gap-2 text-[11px] text-[#CBD5E1] cursor-pointer">
                  <span>Beat-Sync Vocal Emphasis Accents</span>
                  <input
                    type="checkbox"
                    disabled={!draft.reactiveEnabled}
                    checked={draft.beatSyncAccents}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, beatSyncAccents: e.target.checked }))
                    }
                    className="accent-[#38BDF8] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-[#252A36] bg-[#12151C] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setDraft(createDefaultBackgroundMusicConfig(draft.trackId || AUDIO_TRACKS[0].id))}
            className="min-h-[36px] px-3 rounded-lg bg-[#1C212D] hover:bg-[#272E3E] text-xs font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-4 rounded-lg bg-[#1C212D] hover:bg-[#272E3E] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPreviewPlaying(false);
                voxScoreEngine.stop();
                voiceoverPlayer.pause();
                onApplyConfig(draft);
                onClose();
              }}
              className="min-h-[36px] px-5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Apply Reactive Music</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
