import {buildNarratedProcessScene,readProcessCues,type ProcessCue} from '../utils/editorialProcess';
import type {AspectRatio} from '../types/studio';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  CheckCircle2,
  FileAudio,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  LibraryAsset,
  Scene,
  VoiceoverCutMode,
  VoiceoverTrackMeta,
  VoiceoverVisualStyle,
} from '../types/studio';
import {
  buildSceneDirectionBatches,
  sliceMonoPcmIntoWavChunks,
  uint8ArrayToBase64,
} from '../utils/audioChunking';
import {
  compileSmartDirectedScenes,
  normalizeDirectorPlans,
  SMART_DIRECTOR_LAYOUT_LABELS,
  type SmartDirectedScenePlan,
  type UploadedMediaItem,
} from '../utils/smartDirectorEngine';
import { formatTimecode } from '../utils/timeline';
import {
  analyzeVoiceoverToBlueprints,
  ATTACHED_STUDIO_VOICEOVER,
  buildScenesFromBlueprints,
  decodeAudioSourceToMonoPcm,
  extractAcousticFeatures,
  type AcousticProfile,
} from '../utils/voiceoverEngine';
import { voiceoverPlayer } from '../utils/voiceoverPlayer';
import {
  loadVoiceoversFromDb,
  saveVoiceoverToDb,
  updateVoiceoverTranscriptInDb,
} from '../utils/voStorage';
import { LucideIconRenderer } from './ProceduralVisuals';

interface UploadedVoEntry {
  id: string;
  name: string;
  audioUrl: string;
  mimeType: string;
  blob?: Blob;
  profile?: AcousticProfile;
  transcript: string;
  durationSec: number;
}

// Session-scoped vaults so uploaded voiceovers and media persist across modal close/reopen
const sessionUploadedVoVault: UploadedVoEntry[] = [];
const sessionUploadedMediaVault: UploadedMediaItem[] = [];
let voDbHydrated = false;

interface PulseCutModalProps {
  aspectRatio?: AspectRatio;
  isOpen: boolean;
  existingVoiceover?: VoiceoverTrackMeta | null;
  customLibraryAssets?: LibraryAsset[];
  onClose: () => void;
  onApplyGeneratedScenes: (payload: {
    scenes: Scene[];
    voiceover: VoiceoverTrackMeta;
    replaceExisting: boolean;
  }) => void;
}

const CUT_MODES: Array<{ id: VoiceoverCutMode; label: string; hint: string }> = [
  { id: 'hybrid', label: 'Pause + Beat', hint: 'Cuts on breath pauses & major vocal emphasis' },
  { id: 'pauses', label: 'Breath Pauses', hint: 'Follows natural speech pauses cleanly' },
  { id: 'beats', label: 'Beat Kinetic', hint: 'High-energy cuts locked to rhythmic vocal beats' },
];

const VISUAL_STYLES: Array<{ id: VoiceoverVisualStyle; label: string }> = [
  { id: 'editorial', label: 'Editorial Contrast' },
  { id: 'kinetic', label: 'Kinetic Type' },
  { id: 'documentary', label: 'Documentary Eco' },
  { id: 'data', label: 'Data & Tech' },
];

async function prepareMediaFromImageUrl(
  previewUrl: string,
  name: string,
  idOverride?: string
): Promise<UploadedMediaItem> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to read image ${name}`));
    image.src = previewUrl;
  });

  // Compact 384px JPEG thumbnail (~15-25KB) keeps every API batch lightweight and avoids HTTP 413
  const maxDim = 384;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(32, Math.round((img.naturalWidth || 320) * scale));
  const h = Math.max(32, Math.round((img.naturalHeight || 320) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  const thumbnailBase64 = dataUrl.split(',')[1] || '';

  return {
    id: idOverride || `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    mimeType: 'image/jpeg',
    previewUrl,
    thumbnailBase64,
    width: img.naturalWidth || w,
    height: img.naturalHeight || h,
  };
}

async function prepareUploadedMediaItem(file: File): Promise<UploadedMediaItem> {
  const previewUrl = URL.createObjectURL(file);
  return prepareMediaFromImageUrl(previewUrl, file.name);
}

export function PulseCutModal({
  isOpen,
  existingVoiceover,
  customLibraryAssets = [],
  aspectRatio = '16:9',
  onClose,
  onApplyGeneratedScenes,
}: PulseCutModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const waveformSvgRef = useRef<SVGSVGElement | null>(null);

  const [uploadedVOs, setUploadedVOs] = useState<UploadedVoEntry[]>(() => [
    ...sessionUploadedVoVault,
  ]);
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaItem[]>(() => [
    ...sessionUploadedMediaVault,
  ]);

  const [audioName, setAudioName] = useState<string>(existingVoiceover?.name ?? '');
  const [audioUrl, setAudioUrl] = useState<string>(existingVoiceover?.audioUrl ?? '');
  const [audioMimeType, setAudioMimeType] = useState<string>('audio/mp3');
  const [activeAudioBlob, setActiveAudioBlob] = useState<Blob | undefined>(undefined);
  const [voNotice, setVoNotice] = useState<string | null>(null);
  const [profile, setProfile] = useState<AcousticProfile | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processTimings,setProcessTimings] = useState<{audio:string;cues:ProcessCue[]}|null>(null);
  const [processNotice,setProcessNotice] = useState('');
  useEffect(()=>{setProcessTimings(null);setProcessNotice('');},[audioUrl]);
  const activeProcess=processTimings?.audio===audioUrl?processTimings:null;
  const importProcessTimings=async(file:File)=>{
    setProcessTimings(null);
    try{
      if(file.size>128_000)throw Error('Word timing JSON must be smaller than 128 KB.');
      const parsed=readProcessCues(JSON.parse(await file.text()));
      if(!profile||!buildNarratedProcessScene(parsed,profile.durationSec,aspectRatio,'timing-check'))
        throw Error('Use exact timed captions for one explicit 3–4-step water process covering this recording. Other narration still uses ordinary PulseCut.');
      setProcessTimings({audio:audioUrl,cues:parsed});setProcessNotice('Word timings loaded. Build to create the editable process diagram offline.');
    }catch(error){setProcessNotice(error instanceof Error?error.message:'Could not read word timing JSON.');}
  };

  // Smart AI Director state
  const [isSmartDirecting, setIsSmartDirecting] = useState(false);
  const [smartStatusStep, setSmartStatusStep] = useState<string>('');
  const [smartPlans, setSmartPlans] = useState<SmartDirectedScenePlan[] | null>(null);
  const [creativeSummary, setCreativeSummary] = useState<string | null>(null);
  const [mediaSummaryMap, setMediaSummaryMap] = useState<Record<string, string>>({});
  const [enableAutoFoley, setEnableAutoFoley] = useState(true);

  // Acoustic DNA controls
  const [cutMode, setCutMode] = useState<VoiceoverCutMode>(existingVoiceover?.cutMode ?? 'hybrid');
  const [minPauseMs, setMinPauseMs] = useState(240);
  const [beatSensitivity, setBeatSensitivity] = useState(0.65);
  const [visualStyle, setVisualStyle] = useState<VoiceoverVisualStyle>(
    existingVoiceover?.visualStyle ?? 'documentary'
  );
  const [transcript, setTranscript] = useState(existingVoiceover?.transcript ?? '');
  const [variationSeed, setVariationSeed] = useState(0);
  const [showScriptBox, setShowScriptBox] = useState(false);
  const [replaceExisting, setReplaceExisting] = useState(true);

  // Interactive waveform controls
  const [waveformTool, setWaveformTool] = useState<'audition' | 'slice'>('slice');
  const [manualCutsSec, setManualCutsSec] = useState<number[]>([]);
  const [removedCutsSec, setRemovedCutsSec] = useState<number[]>([]);
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [auditionTime, setAuditionTime] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      voiceoverPlayer.pause();
      setIsAuditioning(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isAuditioning || !profile || !audioUrl) return;
    let raf = 0;
    const tick = () => {
      const t = voiceoverPlayer.getCurrentTime();
      if (t >= profile.durationSec - 0.04) {
        voiceoverPlayer.stop();
        setIsAuditioning(false);
        setAuditionTime(0);
        return;
      }
      setAuditionTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isAuditioning, profile, audioUrl]);

  const clearSmartDirection = () => {
    setSmartPlans(null);
    setCreativeSummary(null);
  };

  const activateVaultEntry = async (entry: UploadedVoEntry) => {
    voiceoverPlayer.stop();
    setIsAuditioning(false);
    setAuditionTime(0);
    setErrorMsg(null);
    setVoNotice(null);
    setManualCutsSec([]);
    setRemovedCutsSec([]);
    setVariationSeed(0);
    clearSmartDirection();

    if (entry.profile) {
      setProfile(entry.profile);
      setAudioName(entry.name);
      setAudioUrl(entry.audioUrl);
      setAudioMimeType(entry.mimeType);
      setActiveAudioBlob(entry.blob);
      setTranscript(entry.transcript);
      setVoNotice(`Loaded your voiceover "${entry.name}" (${formatTimecode(entry.durationSec)}).`);
      return;
    }

    if (entry.blob) {
      setIsDecoding(true);
      try {
        const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(entry.blob);
        const decodedProfile = extractAcousticFeatures(samples, sampleRate);
        entry.profile = decodedProfile;
        entry.durationSec = decodedProfile.durationSec;
        setProfile(decodedProfile);
        setAudioName(entry.name);
        setAudioUrl(entry.audioUrl);
        setAudioMimeType(entry.mimeType);
        setActiveAudioBlob(entry.blob);
        setTranscript(entry.transcript);
        setUploadedVOs([...sessionUploadedVoVault]);
        setVoNotice(`Loaded your voiceover "${entry.name}" (${formatTimecode(decodedProfile.durationSec)}).`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to decode saved voiceover. Please re-upload it.'
        );
      } finally {
        setIsDecoding(false);
      }
    }
  };

  const loadAudioSource = async (
    source: File | Blob | string,
    displayName: string,
    prefillTranscript?: string,
    saveToUserVault = false,
    mimeHint = 'audio/mp3'
  ) => {
    voiceoverPlayer.stop();
    setIsAuditioning(false);
    setAuditionTime(0);
    setErrorMsg(null);
    setVoNotice(null);
    setIsDecoding(true);
    setManualCutsSec([]);
    setRemovedCutsSec([]);
    setVariationSeed(0);
    clearSmartDirection();

    try {
      const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(source);
      const decodedProfile = extractAcousticFeatures(samples, sampleRate);
      const nextUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
      const nextTranscript = prefillTranscript !== undefined ? prefillTranscript : '';
      const nextMime =
        typeof source === 'string' ? mimeHint : source.type || mimeHint || 'audio/mp3';
      const nextBlob = typeof source === 'string' ? undefined : source;

      setProfile(decodedProfile);
      setAudioName(displayName);
      setAudioUrl(nextUrl);
      setAudioMimeType(nextMime);
      setActiveAudioBlob(nextBlob);
      setTranscript(nextTranscript);

      if (saveToUserVault && nextBlob) {
        const entryId = `vo-up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const entry: UploadedVoEntry = {
          id: entryId,
          name: displayName,
          audioUrl: nextUrl,
          mimeType: nextMime,
          blob: nextBlob,
          profile: decodedProfile,
          transcript: nextTranscript,
          durationSec: decodedProfile.durationSec,
        };
        sessionUploadedVoVault.unshift(entry);
        if (sessionUploadedVoVault.length > 8) {
          sessionUploadedVoVault.length = 8;
        }
        setUploadedVOs([...sessionUploadedVoVault]);
        void saveVoiceoverToDb({
          id: entryId,
          name: displayName,
          mimeType: nextMime,
          blob: nextBlob,
          durationSec: decodedProfile.durationSec,
          transcript: nextTranscript,
          uploadedAt: Date.now(),
        });
        setVoNotice(`Loaded your voiceover "${displayName}" (${formatTimecode(decodedProfile.durationSec)}).`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to decode this audio file. Try MP3 or WAV.';
      if (typeof source === 'string' && source.startsWith('blob:')) {
        setErrorMsg(
          'Your previous browser-session audio link expired after reload. Click Choose File to reload your voiceover.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsDecoding(false);
    }
  };

  const handleTranscriptChange = (nextVal: string) => {
    setTranscript(nextVal);
    const match = sessionUploadedVoVault.find((v) => v.audioUrl === audioUrl);
    if (match) {
      match.transcript = nextVal;
      setUploadedVOs([...sessionUploadedVoVault]);
      void updateVoiceoverTranscriptInDb(match.id, nextVal);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const hydrateAndSync = async () => {
      if (!voDbHydrated) {
        voDbHydrated = true;
        const stored = await loadVoiceoversFromDb();
        if (cancelled) return;
        for (const rec of stored) {
          if (!sessionUploadedVoVault.some((v) => v.id === rec.id)) {
            sessionUploadedVoVault.push({
              id: rec.id,
              name: rec.name,
              audioUrl: URL.createObjectURL(rec.blob),
              mimeType: rec.mimeType,
              blob: rec.blob,
              transcript: rec.transcript,
              durationSec: rec.durationSec,
            });
          }
        }
      }

      if (cancelled) return;
      setUploadedVOs([...sessionUploadedVoVault]);
      setUploadedMedia([...sessionUploadedMediaVault]);

      const shouldLoadExisting =
        (existingVoiceover?.audioUrl && existingVoiceover.audioUrl !== audioUrl) ||
        (!profile && existingVoiceover?.audioUrl);

      if (shouldLoadExisting && existingVoiceover?.audioUrl) {
        const cachedByUrl = sessionUploadedVoVault.find(
          (v) => v.audioUrl === existingVoiceover.audioUrl
        );
        const cachedByName =
          !cachedByUrl && existingVoiceover.audioUrl.startsWith('blob:')
            ? sessionUploadedVoVault.find((v) => v.name === existingVoiceover.name)
            : undefined;
        const matched = cachedByUrl ?? cachedByName;

        if (matched) {
          await activateVaultEntry(matched);
        } else if (!existingVoiceover.audioUrl.startsWith('blob:')) {
          await loadAudioSource(
            existingVoiceover.audioUrl,
            existingVoiceover.name,
            existingVoiceover.transcript ?? '',
            false
          );
        }
      }
    };

    void hydrateAndSync();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, existingVoiceover?.audioUrl]);

  const analysis = useMemo(() => {
    if (!profile) return null;
    return analyzeVoiceoverToBlueprints(profile, {
      cutMode,
      minPauseMs,
      beatSensitivity,
      visualStyle,
      transcript,
      audioName,
      variationSeed,
      manualCutsSec,
      removedCutsSec,
    });
  }, [
    profile,
    cutMode,
    minPauseMs,
    beatSensitivity,
    visualStyle,
    transcript,
    audioName,
    variationSeed,
    manualCutsSec,
    removedCutsSec,
  ]);

  // Clear outdated smart plans if the scene count changes due to cut adjustments
  useEffect(() => {
    if (smartPlans && analysis && smartPlans.length !== analysis.segments.length) {
      setSmartPlans(null);
    }
  }, [analysis, smartPlans]);

  if (!isOpen) return null;

  const latestUploadedVo = uploadedVOs[0] ?? null;
  const projectCustomVo =
    existingVoiceover && existingVoiceover.audioUrl !== ATTACHED_STUDIO_VOICEOVER.audioUrl
      ? existingVoiceover
      : null;
  const hasCustomUserVo = Boolean(latestUploadedVo || projectCustomVo);

  const handleFileSelected = (file: File | null | undefined) => {
    if (!file) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    void loadAudioSource(file, cleanName, '', true);
  };

  const handleMediaFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setErrorMsg('Please upload image files (PNG, JPG, WebP, or GIF) for scene visuals.');
      return;
    }

    const availableSlots = Math.max(0, 12 - sessionUploadedMediaVault.length);
    const toProcess = files.slice(0, availableSlots);
    if (toProcess.length === 0) {
      setErrorMsg('Maximum 12 media visuals reached. Remove an item to upload more.');
      return;
    }

    try {
      const prepared = await Promise.all(toProcess.map((f) => prepareUploadedMediaItem(f)));
      sessionUploadedMediaVault.push(...prepared);
      setUploadedMedia([...sessionUploadedMediaVault]);
      clearSmartDirection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process uploaded image.');
    }
  };

  const handleRemoveMedia = (mediaId: string) => {
    const idx = sessionUploadedMediaVault.findIndex((m) => m.id === mediaId);
    if (idx !== -1) {
      sessionUploadedMediaVault.splice(idx, 1);
      setUploadedMedia([...sessionUploadedMediaVault]);
      clearSmartDirection();
    }
  };

  const handleUpdateMediaNote = (mediaId: string, note: string) => {
    const item = sessionUploadedMediaVault.find((m) => m.id === mediaId);
    if (item) {
      item.userNote = note;
      setUploadedMedia([...sessionUploadedMediaVault]);
    }
  };

  const handleImportFromLibrary = async () => {
    setErrorMsg(null);
    const availableSlots = Math.max(0, 12 - sessionUploadedMediaVault.length);
    if (availableSlots === 0) {
      setErrorMsg('Maximum 12 media visuals reached. Remove an item to add more.');
      return;
    }
    const existingNames = new Set(sessionUploadedMediaVault.map((m) => m.name));
    const candidates = customLibraryAssets
      .filter((a) => a.thumbnailUrl && !existingNames.has(a.name))
      .slice(0, availableSlots);

    if (candidates.length === 0) return;

    try {
      const prepared = await Promise.all(
        candidates.map((asset) => prepareMediaFromImageUrl(asset.thumbnailUrl!, asset.name))
      );
      sessionUploadedMediaVault.push(...prepared);
      setUploadedMedia([...sessionUploadedMediaVault]);
      clearSmartDirection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load imported library assets.');
    }
  };

  const handleLoadUserLatestVo = async () => {
    setErrorMsg(null);
    if (latestUploadedVo) {
      // If user's latest uploaded VO is already active, open file picker so clicking always does something useful
      if (audioUrl === latestUploadedVo.audioUrl && profile) {
        fileInputRef.current?.click();
        return;
      }
      await activateVaultEntry(latestUploadedVo);
      return;
    }
    if (projectCustomVo) {
      if (projectCustomVo.audioUrl.startsWith('blob:')) {
        // Blob URL from a prior session is expired — prompt user cleanly to pick their file
        setVoNotice('Select your voiceover file to restore it for this session.');
        fileInputRef.current?.click();
        return;
      }
      await loadAudioSource(
        projectCustomVo.audioUrl,
        projectCustomVo.name,
        projectCustomVo.transcript ?? '',
        false
      );
      return;
    }
    fileInputRef.current?.click();
  };

  const handleLoadDemoSample = () => {
    void loadAudioSource(
      ATTACHED_STUDIO_VOICEOVER.audioUrl,
      ATTACHED_STUDIO_VOICEOVER.name,
      ATTACHED_STUDIO_VOICEOVER.transcript,
      false
    );
  };

  const handleToggleAudition = () => {
    if (!audioUrl || !profile) return;
    if (isAuditioning) {
      voiceoverPlayer.pause();
      setIsAuditioning(false);
    } else {
      const startAt = auditionTime >= profile.durationSec - 0.1 ? 0 : auditionTime;
      voiceoverPlayer.play(audioUrl, startAt, 1, false);
      setIsAuditioning(true);
    }
  };

  const handleWaveformClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!profile || !waveformSvgRef.current) return;
    const rect = waveformSvgRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const clickedSec = Number((pct * profile.durationSec).toFixed(2));

    if (waveformTool === 'audition') {
      setAuditionTime(clickedSec);
      voiceoverPlayer.play(audioUrl, clickedSec, 1, false);
      setIsAuditioning(true);
      return;
    }

    const nearCut = analysis?.cutTimesSec.find((c) => Math.abs(c - clickedSec) < 0.35);
    if (nearCut !== undefined) {
      const isManual = manualCutsSec.some((m) => Math.abs(m - nearCut) < 0.25);
      if (isManual) {
        setManualCutsSec((prev) => prev.filter((m) => Math.abs(m - nearCut) >= 0.25));
      } else {
        setRemovedCutsSec((prev) => [...prev, nearCut]);
      }
    } else if (clickedSec > 0.5 && clickedSec < profile.durationSec - 0.5) {
      setRemovedCutsSec((prev) => prev.filter((r) => Math.abs(r - clickedSec) >= 0.35));
      setManualCutsSec((prev) => [...prev, clickedSec]);
    }
  };

  const handleRunSmartAutoDirect = async () => {
    if (!analysis || !profile || !audioUrl) return;
    setErrorMsg(null);
    setVoNotice(null);
    setIsSmartDirecting(true);

    try {
      // Stage 1: Chunked, Downsampled Speech Transcription (works for ANY video length, zero HTTP 413!)
      let resolvedTranscript = transcript.trim();

      if (!resolvedTranscript) {
        setSmartStatusStep('Preparing lightweight speech chunks for transcription…');
        const audioSource: Blob | string = activeAudioBlob ?? audioUrl;
        const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(audioSource);
        const chunks = sliceMonoPcmIntoWavChunks(samples, sampleRate, 55, 12000);

        if (chunks.length === 0) {
          throw new Error('Could not read audio waveform for transcription.');
        }

        const transcriptParts: string[] = [];
        for (const chunk of chunks) {
          setSmartStatusStep(
            chunks.length === 1
              ? 'Listening to voiceover audio to transcribe every spoken word…'
              : `Transcribing audio part ${chunk.index + 1} of ${chunks.length} (${formatTimecode(
                  chunk.startSec
                )}–${formatTimecode(chunk.endSec)})…`
          );

          const chunkBase64 = uint8ArrayToBase64(chunk.wavBytes);
          const trResp = await fetch('/api/pulsecut/transcribe-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: chunkBase64,
              audioMimeType: 'audio/wav',
              chunkIndex: chunk.index,
              totalChunks: chunk.totalChunks,
            }),
          });

          const trPayload = (await trResp.json().catch(() => ({}))) as {
            error?: string;
            transcript?: string;
          };

          if (!trResp.ok) {
            throw new Error(
              trPayload.error || `Audio transcription failed on part ${chunk.index + 1} (HTTP ${trResp.status}).`
            );
          }

          if (trPayload.transcript && trPayload.transcript.trim()) {
            transcriptParts.push(trPayload.transcript.trim());
          }
        }

        resolvedTranscript = transcriptParts.join(' ').replace(/\s+/g, ' ').trim();
        if (!resolvedTranscript) {
          throw new Error(
            'Could not extract spoken words from this audio. Ensure the voiceover contains clear speech or paste a script.'
          );
        }
        handleTranscriptChange(resolvedTranscript);
      }

      // Stage 2: Batched Multimodal Scene Direction (supports 10, 50, or 300+ scenes seamlessly!)
      const batches = buildSceneDirectionBatches(
        analysis.segments,
        resolvedTranscript,
        profile.durationSec,
        16
      );

      const allRawScenePlans: Array<Record<string, unknown>> = [];
      let combinedSummary: string | null = null;
      const nextMediaMap: Record<string, string> = {};
      let previousLayoutId = '';
      let previousTransition = '';

      const compactMediaPayload = uploadedMedia.map((m) => ({
        id: m.id,
        name: m.name,
        mimeType: m.mimeType,
        thumbnailBase64: m.thumbnailBase64,
        userNote: m.userNote,
      }));

      for (const batch of batches) {
        const rangeStart = batch.startIndex + 1;
        const rangeEnd = batch.startIndex + batch.segments.length;
        setSmartStatusStep(
          batches.length === 1
            ? uploadedMedia.length > 0
              ? `Matching ${uploadedMedia.length} uploaded visual${
                  uploadedMedia.length === 1 ? '' : 's'
                } & composing semantic built-in graphics…`
              : 'Composing caption-driven scenes, graphics, icons & animations…'
            : `Directing scenes ${rangeStart}–${rangeEnd} of ${analysis.segments.length} (batch ${
                batch.batchIndex + 1
              }/${batch.totalBatches})…`
        );

        const resp = await fetch('/api/pulsecut/direct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioName: audioName || 'Uploaded Voiceover',
            durationSec: Math.max(
              1,
              batch.segments[batch.segments.length - 1].endSec - batch.segments[0].startSec
            ),
            visualStyle,
            existingTranscript: batch.transcriptSlice || resolvedTranscript,
            batchIndex: batch.batchIndex,
            totalBatches: batch.totalBatches,
            previousLayoutId: previousLayoutId || undefined,
            previousTransition: previousTransition || undefined,
            segments: batch.segments.map((s, localIdx) => ({
              index: localIdx,
              startSec: s.startSec,
              endSec: s.endSec,
              durationSec: s.durationSec,
              cutReason: s.cutReason,
              avgEnergy: s.avgEnergy,
              peakEnergy: s.peakEnergy,
              beatCount: s.beatOffsetsSec.length,
            })),
            uploadedMedia: compactMediaPayload,
          }),
        });

        const payload = (await resp.json().catch(() => ({}))) as {
          error?: string;
          creativeSummary?: string;
          mediaSummaries?: Array<{ mediaId: string; visualSummary: string }>;
          scenes?: Array<Record<string, unknown>>;
        };

        if (!resp.ok) {
          throw new Error(payload.error || `Smart Auto-Director failed (HTTP ${resp.status}).`);
        }

        if (!combinedSummary && payload.creativeSummary) {
          combinedSummary = payload.creativeSummary;
        }
        if (Array.isArray(payload.mediaSummaries)) {
          for (const item of payload.mediaSummaries) {
            if (item.mediaId && item.visualSummary && !nextMediaMap[item.mediaId]) {
              nextMediaMap[item.mediaId] = item.visualSummary;
            }
          }
        }

        const batchScenes = Array.isArray(payload.scenes) ? payload.scenes : [];
        for (let localIdx = 0; localIdx < batch.segments.length; localIdx++) {
          const matchedRaw =
            batchScenes.find((s) => Number(s.sceneIndex) === localIdx) ?? batchScenes[localIdx] ?? {};
          allRawScenePlans.push({
            ...matchedRaw,
            sceneIndex: batch.startIndex + localIdx,
          });
        }

        const lastRaw = batchScenes[batchScenes.length - 1];
        if (lastRaw) {
          if (typeof lastRaw.layoutId === 'string') previousLayoutId = lastRaw.layoutId;
          if (typeof lastRaw.transition === 'string') previousTransition = lastRaw.transition;
        }
      }

      const validIds = new Set(uploadedMedia.map((m) => m.id));
      const normalized = normalizeDirectorPlans(allRawScenePlans, analysis.segments, validIds);
      setSmartPlans(normalized);
      setCreativeSummary(combinedSummary);
      setMediaSummaryMap(nextMediaMap);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Smart Auto-Director could not complete. Check your connection or API settings.'
      );
    } finally {
      setIsSmartDirecting(false);
      setSmartStatusStep('');
    }
  };

  const handleGenerate = () => {
    if (!analysis || !profile || !audioUrl) return;
    const processScene=activeProcess?buildNarratedProcessScene(activeProcess.cues,profile.durationSec,aspectRatio,`process-${crypto.randomUUID()}`):undefined;
    if(activeProcess&&(!processScene||!replaceExisting)){
      setProcessNotice(replaceExisting?'The word timings no longer match this audio.':'Use Replace timeline for this audio-aligned build, or clear the optional word timing file.');
      return;
    }
    voiceoverPlayer.stop();
    setIsAuditioning(false);

    const scenes = processScene ? [processScene] :
      smartPlans && smartPlans.length === analysis.segments.length
        ? compileSmartDirectedScenes({
            blueprints: analysis.segments,
            plans: smartPlans,
            uploadedMedia,
            visualStyle,
            enableAutoFoley,
          })
        : buildScenesFromBlueprints(analysis.segments, visualStyle, variationSeed);

    const voiceoverMeta: VoiceoverTrackMeta = {
      name: audioName || 'Uploaded Voiceover',
      audioUrl,
      durationSec: profile.durationSec,
      waveform: profile.waveform,
      beatTimes: analysis.beats.map((b) => b.timeSec),
      pauseTimes: analysis.pauses.map((p) => p.midSec),
      cutMode,
      visualStyle,
      transcript: processScene?.caption ?? (transcript.trim() || undefined),
    };

    onApplyGeneratedScenes({
      scenes,
      voiceover: voiceoverMeta,
      replaceExisting,
    });
  };

  const isDemoActive = audioUrl === ATTACHED_STUDIO_VOICEOVER.audioUrl;
  const mediaById = new Map(uploadedMedia.map((m) => [m.id, m]));
  const matchedMediaCount = smartPlans
    ? smartPlans.filter((p) => p.visualSource === 'uploaded-media' && p.matchedMediaId).length
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pulsecut-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-[#13161E] border border-[#2A3142] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#242A38] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/40 flex items-center justify-center shrink-0">
              <AudioWaveform className="w-5 h-5 text-[#FF5722]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="pulsecut-title"
                className="font-display text-base md:text-lg font-bold text-[#F4F6F8] truncate"
              >
                PulseCut™ Smart Auto-Director
              </h2>
              <p className="text-xs text-[#9AA3B2] truncate">
                Understands spoken audio, matches your uploaded photos to scenes, and builds custom motion graphics where needed.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PulseCut Studio"
            className="w-9 h-9 rounded-lg hover:bg-[#232938] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          {/* Step 1: Voiceover Audio Source Row */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Upload Custom Voiceover */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className="p-3.5 rounded-xl bg-[#0F1117] border border-dashed border-[#343C50] hover:border-[#FF5722]/70 transition-colors flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#1A1F2B] border border-[#2B3244] flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-[#CBD5E1]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                      1. Upload Voiceover Audio
                    </p>
                    <p className="text-[11px] text-[#9AA3B2] truncate">
                      Drop MP3, WAV, M4A, or OGG narration
                    </p>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  aria-label="Upload voiceover audio file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleFileSelected(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isDecoding || isSmartDirecting}
                  className="px-3 py-2 rounded-lg bg-[#222836] hover:bg-[#2D3548] text-xs font-medium text-[#F4F6F8] whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  Choose File
                </button>
              </div>

              {/* Dynamic Card: User's Latest Uploaded VO OR Built-In Demo Sample */}
              <div className="p-3.5 rounded-xl bg-[#181B25] border border-[#2C3346] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#FF5722]/15 border border-[#FF5722]/40 flex items-center justify-center shrink-0">
                    <FileAudio className="w-4 h-4 text-[#FF5722]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p
                      data-testid="pulsecut-quickload-title"
                      className="text-xs font-semibold text-[#F4F6F8] truncate"
                    >
                      {hasCustomUserVo
                        ? latestUploadedVo?.name ?? projectCustomVo?.name
                        : `Demo Sample · ${ATTACHED_STUDIO_VOICEOVER.name}`}
                    </p>
                    <p className="text-[11px] text-[#9AA3B2] truncate">
                      {hasCustomUserVo
                        ? `${
                            latestUploadedVo && audioUrl === latestUploadedVo.audioUrl && profile
                              ? 'Active VO'
                              : 'Your saved VO'
                          } · ${formatTimecode(
                            latestUploadedVo?.durationSec ?? projectCustomVo?.durationSec ?? 0
                          )}`
                        : 'Built-in studio narrator MP3 · instant prosody test'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hasCustomUserVo ? (
                    <button
                      type="button"
                      disabled={isDecoding || isSmartDirecting}
                      onClick={() => void handleLoadUserLatestVo()}
                      data-testid="pulsecut-load-your-vo"
                      className="px-3.5 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-xs font-semibold text-white whitespace-nowrap cursor-pointer transition-colors shrink-0"
                    >
                      {latestUploadedVo && audioUrl === latestUploadedVo.audioUrl && profile
                        ? 'Change VO'
                        : 'Load Your VO'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isDecoding || isSmartDirecting}
                      onClick={handleLoadDemoSample}
                      data-testid="pulsecut-load-demo-vo"
                      className="px-3.5 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-xs font-semibold text-white whitespace-nowrap cursor-pointer transition-colors shrink-0"
                    >
                      Load Demo VO
                    </button>
                  )}
                </div>
              </div>
            </div>

            {voNotice && (
              <div
                role="status"
                data-testid="pulsecut-vo-notice"
                className="px-3 py-2 rounded-lg bg-[#10B981]/12 border border-[#10B981]/35 text-[11px] text-[#6EE7B7] flex items-center justify-between gap-2"
              >
                <span className="truncate">{voNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoNotice(null)}
                  className="text-[#A7F3D0] hover:text-white text-[10px] shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Session & Persisted Uploaded VOs Switcher */}
            {uploadedVOs.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px]">
                <span className="text-[#7D879A] shrink-0">Your uploads:</span>
                {uploadedVOs.map((entry) => {
                  const active = audioUrl === entry.audioUrl && Boolean(profile);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => void activateVaultEntry(entry)}
                      className={`px-2.5 py-1 rounded-md border whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                        active
                          ? 'bg-[#211A18] border-[#FF5722] text-[#F4F6F8] font-medium'
                          : 'bg-[#12151D] border-[#252B3A] text-[#9AA3B2] hover:text-[#F4F6F8]'
                      }`}
                    >
                      {entry.name} · <span className="font-mono">{formatTimecode(entry.durationSec)}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleLoadDemoSample}
                  className={`px-2.5 py-1 rounded-md border whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                    isDemoActive
                      ? 'bg-[#211A18] border-[#FF5722] text-[#F4F6F8] font-medium'
                      : 'bg-[#12151D] border-[#252B3A] text-[#7D879A] hover:text-[#CBD5E1]'
                  }`}
                >
                  Demo Sample
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Smart Media Bin (Photos, Screenshots, B-Roll) */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleMediaFilesSelected(e.dataTransfer.files);
            }}
            className="p-3.5 rounded-xl bg-[#0F1117] border border-[#252C3D] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#1A202E] border border-[#2C3549] flex items-center justify-center shrink-0">
                  <ImagePlus className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F4F6F8]">
                    2. Your Media Bin (Optional — Checked First for Every Scene)
                  </p>
                  <p className="text-[11px] text-[#9AA3B2]">
                    Upload product shots, photos, or screenshots. Smart Director inspects each image and places it on the exact spoken scene where it fits, using built-in motion graphics for all other scenes.
                  </p>
                </div>
              </div>
              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                aria-label="Upload visual media images for auto-matching"
                onChange={(e) => {
                  const files = e.target.files;
                  void handleMediaFilesSelected(files);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {customLibraryAssets.length > 0 && uploadedMedia.length < 12 && (
                  <button
                    type="button"
                    disabled={isSmartDirecting}
                    onClick={() => void handleImportFromLibrary()}
                    data-testid="pulsecut-sync-library-media"
                    className="px-2.5 py-1.5 rounded-lg bg-[#16212C] hover:bg-[#1E2E3E] border border-[#2C475E] text-xs font-medium text-[#7DD3FC] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Use Library Imports ({customLibraryAssets.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSmartDirecting}
                  onClick={() => mediaInputRef.current?.click()}
                  data-testid="pulsecut-add-media-btn"
                  className="px-3 py-1.5 rounded-lg bg-[#1C2332] hover:bg-[#273147] border border-[#2E3950] text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Add Photos / Media ({uploadedMedia.length}/12)</span>
                </button>
              </div>
            </div>

            {uploadedMedia.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {uploadedMedia.map((media) => {
                  const matchedScenes = smartPlans
                    ? smartPlans
                        .filter((p) => p.matchedMediaId === media.id)
                        .map((p) => `#${p.sceneIndex + 1}`)
                    : [];
                  const aiSummary = mediaSummaryMap[media.id];
                  return (
                    <div
                      key={media.id}
                      data-testid="pulsecut-media-card"
                      className="rounded-lg bg-[#151923] border border-[#262E40] overflow-hidden flex flex-col"
                    >
                      <div className="relative h-20 bg-[#0B0D12]">
                        <img
                          src={media.previewUrl}
                          alt={media.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(media.id)}
                          aria-label={`Remove ${media.name}`}
                          className="absolute top-1 right-1 w-6 h-6 rounded-md bg-black/70 hover:bg-[#DC2626] text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                        {matchedScenes.length > 0 && (
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#10B981]/90 text-[10px] font-semibold text-[#052014] font-mono">
                            Used in {matchedScenes.join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="p-2 space-y-1">
                        <p className="text-[11px] font-medium text-[#F4F6F8] truncate">
                          {media.name}
                        </p>
                        {aiSummary ? (
                          <p className="text-[10px] text-[#9AA3B2] line-clamp-2">{aiSummary}</p>
                        ) : (
                          <input
                            type="text"
                            value={media.userNote ?? ''}
                            onChange={(e) => handleUpdateMediaNote(media.id, e.target.value)}
                            placeholder="Optional tag (e.g. App home)"
                            className="w-full px-1.5 py-0.5 rounded bg-[#0E1118] border border-[#242B3B] text-[10px] text-[#CBD5E1] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="pulsecut-error-banner"
              className="px-3.5 py-2.5 rounded-xl bg-[#2A1719] border border-[#7F1D1D] text-xs text-[#FCA5A5]"
            >
              {errorMsg}
            </div>
          )}

          {isDecoding && (
            <div className="py-10 rounded-xl bg-[#0F1117] border border-[#242A38] flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 text-[#FF5722] animate-spin" />
              <p className="text-xs text-[#CBD5E1]">
                Decoding PCM waveform & mapping vocal pauses and emphasis beats…
              </p>
            </div>
          )}

          {!isDecoding && !analysis && (
            <div className="py-10 px-6 rounded-xl bg-[#0F1117] border border-[#242A38] text-center space-y-2">
              <AudioWaveform className="w-8 h-8 text-[#4B5568] mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#F4F6F8]">
                Upload a voiceover or load the demo sample to launch Smart Auto-Director
              </p>
              <p className="text-xs text-[#9AA3B2] max-w-lg mx-auto">
                PulseCut detects every vocal pause & beat, understands what is being said in your audio, places your uploaded photos on matching scenes, and builds custom motion graphics for everything else.
              </p>
            </div>
          )}

          {!isDecoding && analysis && profile && (
            <>
              {/* Step 3: Smart Auto-Direct Hero Banner */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-[#1A1624] via-[#171B28] to-[#131C24] border border-[#343C54] flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Wand2 className="w-4 h-4 text-[#FF7A50] shrink-0" aria-hidden="true" />
                    <p className="text-xs font-semibold text-[#F4F6F8]">
                      3. Understand Spoken Audio & Auto-Direct Every Scene
                    </p>
                    {smartPlans && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#10B981]">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Directed
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9AA3B2]">
                    {isSmartDirecting
                      ? smartStatusStep
                      : creativeSummary
                      ? `${creativeSummary}${
                          uploadedMedia.length > 0
                            ? ` · Matched ${matchedMediaCount}/${analysis.segments.length} scenes to your media.`
                            : ''
                        }`
                      : 'Transcribes your audio, aligns captions per scene, matches uploaded media visually, and designs custom layers, icons, charts & motion.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSmartDirecting || isDecoding}
                  onClick={() => void handleRunSmartAutoDirect()}
                  data-testid="pulsecut-smart-direct-btn"
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  {isSmartDirecting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Directing Scenes…</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {smartPlans
                          ? 'Re-Analyze Audio & Media'
                          : 'Auto-Direct from Audio & Media'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Acoustic Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="px-3.5 py-2.5 rounded-xl bg-[#0F1117] border border-[#232937]">
                  <p className="text-[11px] text-[#9AA3B2]">Voiceover Length</p>
                  <p className="font-mono text-sm font-semibold text-[#F4F6F8] tabular-nums mt-0.5">
                    {formatTimecode(profile.durationSec)}
                  </p>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-[#0F1117] border border-[#232937]">
                  <p className="text-[11px] text-[#9AA3B2]">Breath Pauses</p>
                  <p className="font-mono text-sm font-semibold text-[#10B981] tabular-nums mt-0.5">
                    {analysis.pauses.length} valleys
                  </p>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-[#0F1117] border border-[#232937]">
                  <p className="text-[11px] text-[#9AA3B2]">Vocal Emphasis Beats</p>
                  <p className="font-mono text-sm font-semibold text-[#F59E0B] tabular-nums mt-0.5">
                    {analysis.beats.length} peaks
                  </p>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-[#201815] border border-[#FF5722]/50">
                  <p className="text-[11px] text-[#FDA488]">Auto-Generated Scenes</p>
                  <p
                    data-testid="pulsecut-scene-count"
                    className="font-mono text-sm font-bold text-[#FF5722] tabular-nums mt-0.5"
                  >
                    {analysis.segments.length} scenes
                  </p>
                </div>
              </div>

              {/* Interactive Prosody Waveform & Cut Editor */}
              <div className="rounded-xl bg-[#0D1016] border border-[#262C3B] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={handleToggleAudition}
                      className="min-h-[32px] px-3 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                    >
                      {isAuditioning ? (
                        <>
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pause VO</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Audition VO</span>
                        </>
                      )}
                    </button>
                    <span className="font-mono text-xs text-[#CBD5E1] tabular-nums shrink-0">
                      {formatTimecode(auditionTime)} / {formatTimecode(profile.durationSec)}
                    </span>
                    <span
                      data-testid="pulsecut-active-audio-name"
                      className="hidden sm:inline text-[11px] text-[#9AA3B2] truncate max-w-[240px]"
                    >
                      · {audioName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex p-0.5 rounded-lg bg-[#161B26] border border-[#283042]">
                      <button
                        type="button"
                        onClick={() => setWaveformTool('slice')}
                        aria-pressed={waveformTool === 'slice'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          waveformTool === 'slice'
                            ? 'bg-[#2A3245] text-[#F4F6F8]'
                            : 'text-[#9AA3B2] hover:text-white'
                        }`}
                      >
                        <Scissors className="w-3 h-3" aria-hidden="true" />
                        <span>Click to Slice</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setWaveformTool('audition')}
                        aria-pressed={waveformTool === 'audition'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                          waveformTool === 'audition'
                            ? 'bg-[#2A3245] text-[#F4F6F8]'
                            : 'text-[#9AA3B2] hover:text-white'
                        }`}
                      >
                        Click to Scrub
                      </button>
                    </div>

                    {(manualCutsSec.length > 0 || removedCutsSec.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualCutsSec([]);
                          setRemovedCutsSec([]);
                        }}
                        className="px-2 py-1 rounded-lg bg-[#1B202C] hover:bg-[#262E3F] text-[11px] text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset Cuts</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* SVG Multi-Layer Prosody Waveform */}
                <div className="relative rounded-lg bg-[#090B10] border border-[#1E2432] overflow-hidden">
                  <svg
                    ref={waveformSvgRef}
                    viewBox="0 0 1000 148"
                    preserveAspectRatio="none"
                    onClick={handleWaveformClick}
                    role="img"
                    aria-label={`Prosody waveform with ${analysis.pauses.length} pauses, ${analysis.beats.length} beats, and ${analysis.segments.length} auto-detected scenes.`}
                    className="w-full h-[126px] block cursor-crosshair select-none"
                  >
                    {analysis.segments.map((seg, idx) => {
                      const x1 = (seg.startSec / profile.durationSec) * 1000;
                      const x2 = (seg.endSec / profile.durationSec) * 1000;
                      const w = Math.max(2, x2 - x1);
                      const isCurrent =
                        auditionTime >= seg.startSec && auditionTime < seg.endSec;
                      return (
                        <g key={`seg-${idx}`}>
                          <rect
                            x={x1}
                            y={0}
                            width={w}
                            height={22}
                            fill={
                              isCurrent
                                ? 'rgba(255, 87, 34, 0.28)'
                                : idx % 2 === 0
                                ? 'rgba(30, 36, 50, 0.7)'
                                : 'rgba(22, 27, 38, 0.7)'
                            }
                          />
                          {w > 24 && (
                            <text
                              x={x1 + 6}
                              y={14}
                              fill={isCurrent ? '#FF8A65' : '#9AA3B2'}
                              fontSize="10"
                              fontFamily="monospace"
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {analysis.pauses.map((p, idx) => {
                      const x = (p.startSec / profile.durationSec) * 1000;
                      const w = Math.max(2, ((p.endSec - p.startSec) / profile.durationSec) * 1000);
                      return (
                        <rect
                          key={`pause-${idx}`}
                          x={x}
                          y={22}
                          width={w}
                          height={106}
                          fill="rgba(16, 185, 129, 0.14)"
                        />
                      );
                    })}

                    {profile.waveform.map((amp, i) => {
                      const barW = 1000 / profile.waveform.length;
                      const x = i * barW + 1.2;
                      const barH = Math.max(4, amp * 86);
                      const y = 76 - barH / 2;
                      const fill =
                        amp > 0.74 ? '#FF5722' : amp > 0.44 ? '#F59E0B' : '#4E5B74';
                      return (
                        <rect
                          key={`bar-${i}`}
                          x={x}
                          y={y}
                          width={Math.max(2, barW - 2.4)}
                          height={barH}
                          rx={1.5}
                          fill={fill}
                          opacity={0.92}
                        />
                      );
                    })}

                    {analysis.beats.map((b, idx) => {
                      const x = (b.timeSec / profile.durationSec) * 1000;
                      const h = b.isPrimary ? 14 : 8;
                      return (
                        <line
                          key={`beat-${idx}`}
                          x1={x}
                          y1={146}
                          x2={x}
                          y2={146 - h}
                          stroke={b.isPrimary ? '#F59E0B' : '#64748B'}
                          strokeWidth={b.isPrimary ? 2.2 : 1.4}
                        />
                      );
                    })}

                    {analysis.cutTimesSec.map((cutSec, idx) => {
                      const x = (cutSec / profile.durationSec) * 1000;
                      const isManual = manualCutsSec.some((m) => Math.abs(m - cutSec) < 0.25);
                      return (
                        <g key={`cut-${idx}`}>
                          <line
                            x1={x}
                            y1={0}
                            x2={x}
                            y2={148}
                            stroke={isManual ? '#38BDF8' : '#FF5722'}
                            strokeWidth="2"
                            strokeDasharray={isManual ? undefined : '4 3'}
                          />
                          <circle
                            cx={x}
                            cy={22}
                            r={4.5}
                            fill={isManual ? '#38BDF8' : '#FF5722'}
                            stroke="#090B10"
                            strokeWidth="1.5"
                          />
                        </g>
                      );
                    })}

                    {auditionTime > 0 && (
                      <line
                        x1={(auditionTime / profile.durationSec) * 1000}
                        y1={0}
                        x2={(auditionTime / profile.durationSec) * 1000}
                        y2={148}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    )}
                  </svg>

                  <div className="px-3 py-1.5 bg-[#0C0F15] border-t border-[#1C212E] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#9AA3B2]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]/40 border border-[#10B981]" />
                        Pause Valley
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                        Vocal Beat
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-0.5 bg-[#FF5722]" />
                        Auto Scene Cut
                      </span>
                    </div>
                    <span>
                      {waveformTool === 'slice'
                        ? 'Click waveform to add or remove a scene cut'
                        : 'Click waveform to scrub audition playback'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Acoustic DNA Controls */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232937] space-y-2.5">
                  <span className="block text-xs font-semibold text-[#F4F6F8]">
                    Acoustic Cut Engine
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#161A24] border border-[#252C3C]">
                    {CUT_MODES.map((m) => {
                      const active = cutMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCutMode(m.id)}
                          className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#FF5722] text-white'
                              : 'text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#9AA3B2]">
                    {CUT_MODES.find((m) => m.id === cutMode)?.hint}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232937] space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="pulsecut-pause-ms" className="text-[#CBD5E1] font-medium">
                        Min Breath Pause
                      </label>
                      <span className="font-mono text-[#10B981] tabular-nums">{minPauseMs}ms</span>
                    </div>
                    <input
                      id="pulsecut-pause-ms"
                      type="range"
                      min={120}
                      max={600}
                      step={20}
                      value={minPauseMs}
                      onChange={(e) => setMinPauseMs(Number(e.target.value))}
                      className="w-full accent-[#FF5722] cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="pulsecut-beat-sens" className="text-[#CBD5E1] font-medium">
                        Beat Sensitivity
                      </label>
                      <span className="font-mono text-[#F59E0B] tabular-nums">
                        {Math.round(beatSensitivity * 100)}%
                      </span>
                    </div>
                    <input
                      id="pulsecut-beat-sens"
                      type="range"
                      min={0.25}
                      max={0.95}
                      step={0.05}
                      value={beatSensitivity}
                      onChange={(e) => setBeatSensitivity(Number(e.target.value))}
                      className="w-full accent-[#FF5722] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232937] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F6F8]">Visual Direction</span>
                    <button
                      type="button"
                      onClick={() => setShowScriptBox((prev) => !prev)}
                      className="text-[11px] font-medium text-[#FF7A50] hover:text-[#FF9573] cursor-pointer"
                    >
                      {showScriptBox ? 'Hide Transcript' : transcript ? 'View Transcript' : '+ Paste Script'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VISUAL_STYLES.map((st) => {
                      const active = visualStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setVisualStyle(st.id)}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#211A18] border-[#FF5722] text-[#F4F6F8]'
                              : 'bg-[#151923] border-[#262C3C] text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Transcript Box */}
              {showScriptBox && (
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232937] space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="pulsecut-script-input"
                      className="text-xs font-semibold text-[#F4F6F8]"
                    >
                      Spoken Voiceover Transcript (Auto-filled by Smart Director or paste your own)
                    </label>
                    {transcript && (
                      <button
                        type="button"
                        onClick={() => handleTranscriptChange('')}
                        className="text-[11px] text-[#9AA3B2] hover:text-white cursor-pointer"
                      >
                        Clear Script
                      </button>
                    )}
                  </div>
                  <textarea
                    id="pulsecut-script-input"
                    rows={3}
                    value={transcript}
                    onChange={(e) => handleTranscriptChange(e.target.value)}
                    placeholder="Auto-transcribed from your voiceover when you click Auto-Direct, or paste your script here..."
                    className="w-full px-3 py-2 rounded-lg bg-[#141822] border border-[#2A3142] text-xs text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722] resize-none"
                  />
                </div>
              )}

              {profile && <div className="space-y-1 text-xs text-[#9AA3B2]">
                <label>Optional: word-timed process JSON
                  <input type="file" accept=".json,application/json" aria-label="Word-timed process JSON"
                    onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void importProcessTimings(file);}} />
                </label>
                {activeProcess&&<button type="button" onClick={()=>{setProcessTimings(null);setProcessNotice('');}}>Clear word timings</button>}
                {processNotice&&<div role="status">{processNotice}</div>}
                <p>Caption rows must include text, startSec, endSec, and matching wordTimes. No upload or online transcription.</p>
              </div>}
              {/* Live Auto-Generated Scene Blueprint Grid */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9AA3B2]">
                    {smartPlans
                      ? `Smart Directed Storyboard (${analysis.segments.length} Caption-Matched Scenes)`
                      : `Auto-Generated Scene Blueprint (${analysis.segments.length} Varied Layouts)`}
                  </h3>
                  <div className="flex items-center gap-3">
                    {!smartPlans && (
                      <button
                        type="button"
                        onClick={() => setVariationSeed((s) => s + 1)}
                        data-testid="pulsecut-remix-layouts"
                        className="px-2.5 py-1 rounded-lg bg-[#1C2230] hover:bg-[#273044] border border-[#2D364A] text-[11px] font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Shuffle className="w-3 h-3 text-[#FF7A50]" aria-hidden="true" />
                        <span>Remix Layouts</span>
                      </button>
                    )}
                    <span className="hidden sm:inline text-[11px] text-[#7D879A]">
                      100% editable in Studio Editor
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {analysis.segments.map((seg) => {
                    const plan = smartPlans?.[seg.index];
                    const matchedMedia =
                      plan?.visualSource === 'uploaded-media' && plan.matchedMediaId
                        ? mediaById.get(plan.matchedMediaId)
                        : undefined;
                    const displayLayoutLabel = plan
                      ? SMART_DIRECTOR_LAYOUT_LABELS[plan.layoutId]
                      : seg.layoutLabel;
                    const displayIcon = plan ? plan.lucideIconName : seg.matchedIcon;
                    const displayHeadline = plan ? plan.headline : seg.headline;
                    const displayCaption = plan ? plan.caption : seg.caption;
                    const displayEasing = plan ? plan.easing : seg.easing;
                    const displayAccent = plan ? plan.accentColor : '#FF5722';

                    return (
                      <div
                        key={seg.index}
                        data-testid="pulsecut-blueprint-card"
                        className="p-3 rounded-xl bg-[#161A24] border border-[#262D3D] space-y-2 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {matchedMedia ? (
                                <img
                                  src={matchedMedia.previewUrl}
                                  alt={matchedMedia.name}
                                  className="w-8 h-8 rounded-lg object-cover border border-[#10B981]/60 shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-lg bg-[#0F1117] border border-[#2A3142] flex items-center justify-center shrink-0">
                                  <LucideIconRenderer
                                    name={displayIcon}
                                    color={displayAccent}
                                    className="w-3.5 h-3.5"
                                  />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                                  {String(seg.index + 1).padStart(2, '0')} · {displayLayoutLabel}
                                </p>
                                <p className="font-mono text-[10px] text-[#9AA3B2] tabular-nums">
                                  {formatTimecode(seg.startSec)}–{formatTimecode(seg.endSec)} ({seg.durationSec.toFixed(1)}s)
                                </p>
                              </div>
                            </div>

                            <span className="font-mono text-[10px] text-[#CBD5E1] capitalize shrink-0">
                              {displayEasing}
                            </span>
                          </div>

                          <p className="text-xs font-semibold text-[#F4F6F8] line-clamp-1">
                            {displayHeadline}
                          </p>

                          {plan && (
                            <p className="text-[11px] text-[#CBD5E1] line-clamp-2 leading-snug">
                              “{displayCaption}”
                            </p>
                          )}
                        </div>

                        <div className="pt-1.5 border-t border-[#222836] space-y-1">
                          {plan && (
                            <p className="text-[10px] truncate">
                              <span
                                className={
                                  matchedMedia
                                    ? 'text-[#10B981] font-semibold'
                                    : 'text-[#38BDF8] font-medium'
                                }
                              >
                                {matchedMedia ? 'Uploaded Media' : 'Built-In Graphics'}
                              </span>
                              <span className="text-[#8E98AA]"> · {plan.mediaMatchReason}</span>
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[10px] text-[#8E98AA]">
                            <span className="truncate">
                              {plan ? plan.transition : seg.archetypeLabel} ·{' '}
                              <strong className="text-[#CBD5E1] font-medium capitalize">
                                {seg.cutReason === 'pause' && seg.precededByPauseMs > 0
                                  ? `${seg.precededByPauseMs}ms pause`
                                  : seg.cutReason}
                              </strong>
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {seg.beatOffsetsSec.length} beat{seg.beatOffsetsSec.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-5 py-3.5 border-t border-[#242A38] bg-[#10131A] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="accent-[#FF5722] rounded cursor-pointer"
              />
              <span>Replace timeline scenes</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={enableAutoFoley}
                onChange={(e) => setEnableAutoFoley(e.target.checked)}
                className="accent-[#FF5722] rounded cursor-pointer"
              />
              <span>Auto-score layer SFX</span>
            </label>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 rounded-lg bg-[#1C212D] hover:bg-[#272E3E] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!analysis || isDecoding || isSmartDirecting}
              onClick={handleGenerate}
              data-testid="pulsecut-build-scenes-btn"
              className="min-h-[38px] px-5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>
                {activeProcess ? 'Build Offline Process Diagram' : analysis
                  ? smartPlans
                    ? `Build ${analysis.segments.length} Smart Directed Scenes`
                    : `Build ${analysis.segments.length} Synced Scenes`
                  : 'Load Voiceover First'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
