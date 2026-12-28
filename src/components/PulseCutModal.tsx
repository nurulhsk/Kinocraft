import type {PlannedOfflineAudioMix} from '../utils/pulseOfflineAudioPolicy';
import { normalizePulseFilmStyle, type PulseFilmStyle } from '../utils/pulseFilmStyle';
import {PulseFilmStyleSelect} from './PulseFilmStyleSelect';
import {buildNarratedProcessScene,readProcessCues,type ProcessCue} from '../utils/editorialProcess';
import { assertGeneratedScenes } from '../utils/pulseGenerationSafety';
import { readPulsePreferences, enablePulsePreferences, resetPulsePreferences } from '../utils/pulsePreferences';
import { ScriptToSceneModal } from './ScriptToSceneModal';
import type { AspectRatio } from '../types/studio';
import { createManagedMediaUrl, protectDraftMedia, discardUnpublishedMediaUrl } from '../utils/projectStore';
import {generatePythonMotionScenes,type PythonVideoStyle} from '../utils/pythonMotionComposer';
import {inspectDocumentaryAsset,type DocumentaryLocalAsset} from '../utils/documentaryMediaInput';
import {directPulseScript} from '../utils/pulseSceneDirector';
import {decideSegmentMix} from '../utils/audioEngineIntelligence';
import { PulseCutSubtitles } from './PulseCutSubtitles';
import { cueSceneSpans, validateCues, type SubtitleCue } from '../utils/subtitles';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  FileAudio,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  LibraryAsset,
  Scene,
  VoiceoverCutMode,
  VoiceoverTrackMeta,
  VoiceoverVisualStyle,
} from '../types/studio';
import type { UploadedMediaItem } from '../utils/smartDirectorEngine';
import { formatTimecode } from '../utils/timeline';
import {
  analyzeVoiceoverToBlueprints,
  ATTACHED_STUDIO_VOICEOVER,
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
const sessionDocumentaryVault: DocumentaryLocalAsset[]=[];
let voDbHydrated = false;

type PulseDirectorMode='offline'|'legacy-qwen';
interface PulseCutModalProps {
  isOpen: boolean;
  ratio: AspectRatio;
  directorMode?: PulseDirectorMode;
  onDirectorModeChange?: (mode:PulseDirectorMode)=>void;
  agentSettingsOnly?: boolean;
  onApplyScriptScenes: (scenes: Scene[], replace: boolean, options?:{mode:PulseDirectorMode;signal:AbortSignal;filmStyle?:PulseFilmStyle}) => Promise<void>;
  existingVoiceover?: VoiceoverTrackMeta | null;
  customLibraryAssets?: LibraryAsset[];
  manualAudioMaster?: boolean;
  onVaultAssetSaved?: (asset: LibraryAsset) => void;
  onClose: () => void;
  onApplyGeneratedScenes: (payload: {
    scenes: Scene[];
    voiceover: VoiceoverTrackMeta;
    replaceExisting: boolean;
    autoMusic?: boolean;
    enableAutoFoley?:boolean;
    mode?:PulseDirectorMode;
    signal?:AbortSignal;
    processScene?:boolean;
    semanticTiming?:import('../utils/semanticVisualBeats').SemanticTimingInput;
    plannedAudioMix?: PlannedOfflineAudioMix[];
  }) => Promise<void>;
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

const pendingUploadedMedia=new Set<string>();
async function prepareUploadedMediaItem(file: File): Promise<UploadedMediaItem> {
  const previewUrl = createManagedMediaUrl(file);
  pendingUploadedMedia.add(previewUrl);
  try {return await prepareMediaFromImageUrl(previewUrl, file.name);}
  catch(error){pendingUploadedMedia.delete(previewUrl);discardUnpublishedMediaUrl(previewUrl);throw error;}
}

export function PulseCutModal({
  isOpen,
  ratio,
  onApplyScriptScenes,
  directorMode='offline',
  onDirectorModeChange,
  agentSettingsOnly=false,
  existingVoiceover,
  customLibraryAssets = [],
  onClose,
  onApplyGeneratedScenes,
}: PulseCutModalProps) {
  const [scriptMode, setScriptMode] = useState(false);
  const [videoStyle,setVideoStyle]=useState<PythonVideoStyle>('explainer');
  useEffect(() => { if (!isOpen) {setScriptMode(false);setVideoStyle('explainer');} }, [isOpen]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveformSvgRef = useRef<SVGSVGElement | null>(null);

  const [uploadedVOs, setUploadedVOs] = useState<UploadedVoEntry[]>(() => [
    ...sessionUploadedVoVault,
  ]);
  const [documentaryAssets,setDocumentaryAssets]=useState<readonly DocumentaryLocalAsset[]>(()=>[...sessionDocumentaryVault]);
  const [documentaryLoading,setDocumentaryLoading]=useState(false);
  const documentaryLoadJob=useRef<AbortController|null>(null);
  useEffect(()=>{if(!isOpen)documentaryLoadJob.current?.abort();return ()=>documentaryLoadJob.current?.abort();},[isOpen]);
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaItem[]>(() => [
    ...sessionUploadedMediaVault,
  ]);

  const [audioName, setAudioName] = useState<string>(existingVoiceover?.name ?? '');
  const [audioUrl, setAudioUrl] = useState<string>(existingVoiceover?.audioUrl ?? '');
  const retainedAudio = useRef(audioUrl); retainedAudio.current=audioUrl;
  useEffect(()=>protectDraftMedia(()=>[retainedAudio.current,...pendingUploadedMedia,...sessionUploadedVoVault.map(v=>v.audioUrl),...sessionUploadedMediaVault.map(m=>m.previewUrl),...sessionDocumentaryVault.map(m=>m.url)]),[]);
  const [audioMimeType, setAudioMimeType] = useState<string>('audio/mp3');
  const [activeAudioBlob, setActiveAudioBlob] = useState<Blob | undefined>(undefined);
  const [voNotice, setVoNotice] = useState<string | null>(null);
  const [profile, setProfile] = useState<AcousticProfile | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  // Audio, acoustic profile, transcript and SRT are one draft transaction.
  // A superseded decoder must never repopulate a newer or failed selection.
  const audioLoadEpoch = useRef(0);
  const audioLoadPending = useRef(false);
  const explicitAudioSelection = useRef(false);
  const previousCommittedAudio = useRef(existingVoiceover?.audioUrl);
  useEffect(() => {
    if (!isOpen) {
      audioLoadEpoch.current++;
      audioLoadPending.current = false;
      setIsDecoding(false);
    }
    return () => { audioLoadEpoch.current++; audioLoadPending.current = false; };
  }, [isOpen]);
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
      if(!profile||!buildNarratedProcessScene(parsed,profile.durationSec,ratio,'timing-check'))
        throw Error('Use exact timed captions for one explicit 3–4-step water process covering this recording. Other narration still uses ordinary PulseCut.');
      setProcessTimings({audio:audioUrl,cues:parsed});setProcessNotice('Word timings loaded. Build to create the editable process diagram offline.');
    }catch(error){setProcessNotice(error instanceof Error?error.message:'Could not read word timing JSON.');}
  };

  const [adaptive, setAdaptive] = useState(()=>readPulsePreferences().enabled);
  const [enableAutoFoley, setEnableAutoFoley] = useState(false);
  const [autoMusic,setAutoMusic]=useState(true);
  const [generating,setGenerating]=useState(false);
  const generationJob=useRef<AbortController|null>(null);
  useEffect(()=>{if(!isOpen){generationJob.current?.abort();generationJob.current=null;setGenerating(false);}return()=>{generationJob.current?.abort();generationJob.current=null;};},[isOpen]);
  const closeStudio=()=>{generationJob.current?.abort();onClose();};

  // Acoustic DNA controls
  const [cutMode] = useState<VoiceoverCutMode>(existingVoiceover?.cutMode ?? 'hybrid');
  const [minPauseMs] = useState(240);
  const [beatSensitivity] = useState(0.65);
  const [visualStyle, setVisualStyle] = useState<VoiceoverVisualStyle>(
    existingVoiceover?.visualStyle ?? 'documentary'
  );
  const [filmStyle,setFilmStyle]=useState<PulseFilmStyle>(()=>existingVoiceover?.filmStyle?normalizePulseFilmStyle(existingVoiceover.filmStyle):'auto');
  const [transcript, setTranscript] = useState(existingVoiceover?.transcript ?? '');
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>(existingVoiceover?.subtitleCues ?? []);
  const [localTranscribing, setLocalTranscribing] = useState(false);
  const [variationSeed, setVariationSeed] = useState(0);
  const [showScriptBox, setShowScriptBox] = useState(true);
  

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

  const clearSmartDirection = () => { setErrorMsg(null); };

  const beginAudioLoad = (explicit: boolean) => {
    if (explicit) explicitAudioSelection.current = true;
    const token = ++audioLoadEpoch.current;
    audioLoadPending.current = true;
    // Invalidate only the modal draft. The committed timeline stays unchanged
    // until an entirely decoded source is explicitly built.
    setSubtitleCues([]);
    setTranscript('');
    setProfile(null);
    setAudioName('');
    setAudioUrl('');
    setActiveAudioBlob(undefined);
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
    return token;
  };

  const finishAudioLoad = (token: number) => {
    if (token !== audioLoadEpoch.current) return;
    audioLoadPending.current = false;
    setIsDecoding(false);
  };

  const activateVaultEntry = async (entry: UploadedVoEntry) => {
    if (localTranscribing || generationJob.current) return;
    const savedCues = existingVoiceover?.audioUrl === entry.audioUrl ? existingVoiceover.subtitleCues ?? [] : [];
    const token = beginAudioLoad(true);
    try {
      if (!entry.profile) {
        const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(entry.blob ?? entry.audioUrl);
        if (token !== audioLoadEpoch.current) return;
        const decoded = extractAcousticFeatures(samples, sampleRate);
        entry.profile = decoded;
        entry.durationSec = decoded.durationSec;
      }
      if (token !== audioLoadEpoch.current) return;
      setProfile(entry.profile);
      setAudioName(entry.name);
      setAudioUrl(entry.audioUrl);
      setAudioMimeType(entry.mimeType);
      setActiveAudioBlob(entry.blob);
      setTranscript(entry.transcript);
      setSubtitleCues(savedCues);
      setUploadedVOs([...sessionUploadedVoVault]);
      setVoNotice(`Loaded your voiceover "${entry.name}" (${formatTimecode(entry.durationSec)}).`);
    } catch (err) {
      if (token === audioLoadEpoch.current) setErrorMsg(
        (err instanceof Error ? err.message : 'Unable to decode saved voiceover.') + ' Existing timeline is unchanged. Choose a valid voiceover before building.'
      );
    } finally {
      finishAudioLoad(token);
    }
  };

  const loadAudioSource = async (
    source: File | Blob | string,
    displayName: string,
    prefillTranscript?: string,
    saveToUserVault = false,
    mimeHint = 'audio/mp3',
    explicit = true
  ) => {
    const savedCues = typeof source === 'string' && source === existingVoiceover?.audioUrl ? existingVoiceover.subtitleCues ?? [] : [];
    const token = beginAudioLoad(explicit);

    try {
      const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(source);
      if (token !== audioLoadEpoch.current) return;
      const decodedProfile = extractAcousticFeatures(samples, sampleRate);
      const nextUrl = typeof source === 'string' ? source : createManagedMediaUrl(source);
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
      setSubtitleCues(savedCues);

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
        setVoNotice(`Loaded your voiceover "${displayName}" (${formatTimecode(decodedProfile.durationSec)}). Saving to your library…`);
        void saveVoiceoverToDb({
          id: entryId,
          name: displayName,
          mimeType: nextMime,
          blob: nextBlob,
          durationSec: decodedProfile.durationSec,
          transcript: nextTranscript,
          uploadedAt: Date.now(),
        }).then(()=>{if(retainedAudio.current===nextUrl)setVoNotice(`Loaded your voiceover "${displayName}" (${formatTimecode(decodedProfile.durationSec)}). Saved to your library.`);},error=>{if(retainedAudio.current===nextUrl)setVoNotice('Voiceover available for this session, but library save failed: '+String(error));});
      }
    } catch (err) {
      if (token !== audioLoadEpoch.current) return;
      const msg =
        err instanceof Error ? err.message : 'Unable to decode this audio file. Try MP3 or WAV.';
      if (typeof source === 'string' && source.startsWith('blob:')) {
        setErrorMsg(
          'Your previous browser-session audio link expired after reload. Click Choose file to reload your voiceover.'
        );
      } else {
        setErrorMsg(msg + ' Existing timeline is unchanged. Choose a valid voiceover before building.');
      }
    } finally {
      finishAudioLoad(token);
    }
  };

  const handleTranscriptChange = (nextVal: string) => {
    setTranscript(nextVal);
    setSubtitleCues([]);
    clearSmartDirection();
    const match = sessionUploadedVoVault.find((v) => v.audioUrl === audioUrl);
    if (match) {
      match.transcript = nextVal;
      setUploadedVOs([...sessionUploadedVoVault]);
      void updateVoiceoverTranscriptInDb(match.id, nextVal).catch(error=>{if(retainedAudio.current===match.audioUrl)setVoNotice('Transcript library save failed: '+String(error));});
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    // A separate studio may commit a different voiceover within the same project.
    // Only that real project change resets the unsaved explicit draft decision.
    if (previousCommittedAudio.current !== existingVoiceover?.audioUrl) {
      previousCommittedAudio.current = existingVoiceover?.audioUrl;
      if (existingVoiceover?.audioUrl !== audioUrl) explicitAudioSelection.current = false;
    }
    const openingEpoch = audioLoadEpoch.current;

    const hydrateAndSync = async () => {
      if (!voDbHydrated) {
        const stored = await loadVoiceoversFromDb();
        if (cancelled) return;
        voDbHydrated = true;
        for (const rec of stored) {
          if (!sessionUploadedVoVault.some((v) => v.id === rec.id)) {
            sessionUploadedVoVault.push({
              id: rec.id,
              name: rec.name,
              audioUrl: createManagedMediaUrl(rec.blob),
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

      if (shouldLoadExisting && existingVoiceover?.audioUrl && !explicitAudioSelection.current && openingEpoch === audioLoadEpoch.current) {
        // Project storage rehydrates its own object URL. Use that exact audio, not a name match.
        await loadAudioSource(existingVoiceover.audioUrl, existingVoiceover.name, existingVoiceover.transcript ?? '', false, 'audio/mp3', false);

      }
    };

    void hydrateAndSync().catch(error=>{if(!cancelled)setVoNotice('Could not load saved voiceovers: '+String(error));});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, existingVoiceover?.audioUrl]);

  const subtitleError = subtitleCues.length ? validateCues(subtitleCues, profile?.durationSec) : null;
  const acousticAnalysis = useMemo(() => {
    if (!profile) return null;
    return analyzeVoiceoverToBlueprints(profile, {
      cutMode,
      minPauseMs,
      beatSensitivity,
      visualStyle,
      transcript: subtitleCues.length && !subtitleError ? subtitleCues.map(c => c.text).join(' ') : transcript,
      audioName,
      variationSeed,
      manualCutsSec,
      removedCutsSec,
      subtitleCues: subtitleError ? undefined : subtitleCues,
      visualCuePlanning: true,
      assembleExplainerClauses:videoStyle==='explainer',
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
    subtitleCues,
    subtitleError,
    videoStyle,
  ]);

  const analysis = acousticAnalysis;

  if (!isOpen) return null;
  if (scriptMode && !agentSettingsOnly) return <ScriptToSceneModal ratio={ratio} directorMode={directorMode} initialFilmStyle={filmStyle} assets={customLibraryAssets} hasVoiceover={Boolean(existingVoiceover)} onClose={()=>setScriptMode(false)} onApply={onApplyScriptScenes}/>;

  const latestUploadedVo = uploadedVOs[0] ?? null;
  const projectCustomVo =
    existingVoiceover && existingVoiceover.audioUrl !== ATTACHED_STUDIO_VOICEOVER.audioUrl
      ? existingVoiceover
      : null;
  const hasCustomUserVo = Boolean(latestUploadedVo || projectCustomVo);

  const handleFileSelected = (file: File | null | undefined) => {
    if (!file || localTranscribing || generationJob.current) return;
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
      const results=await Promise.allSettled(toProcess.map(f=>prepareUploadedMediaItem(f)));
      const prepared=results.filter((r):r is PromiseFulfilledResult<UploadedMediaItem>=>r.status==='fulfilled').map(r=>r.value);
      const failure=results.find(r=>r.status==='rejected');
      if(failure){for(const item of prepared){pendingUploadedMedia.delete(item.previewUrl);discardUnpublishedMediaUrl(item.previewUrl);}throw failure.reason;}
      sessionUploadedMediaVault.push(...prepared);
      for(const item of prepared)pendingUploadedMedia.delete(item.previewUrl);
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
    if (localTranscribing || isDecoding || generationJob.current) return;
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

    if (waveformTool === 'audition' || subtitleCues.length > 0) {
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

  const handleDocumentaryMedia=async(files:FileList|null)=>{
    if(!files?.length || documentaryLoadJob.current || generationJob.current)return;
    const controller=new AbortController();documentaryLoadJob.current=controller;setDocumentaryLoading(true);setErrorMsg(null);
    try{const incoming=Array.from(files);if(incoming.length+sessionDocumentaryVault.length>40)throw Error('Choose up to 40 documentary assets at a time.');
      for(const file of incoming){controller.signal.throwIfAborted();const url=createManagedMediaUrl(file);pendingUploadedMedia.add(url);
        try{const asset=await inspectDocumentaryAsset(file,url,controller.signal);controller.signal.throwIfAborted();sessionDocumentaryVault.push(asset);setDocumentaryAssets([...sessionDocumentaryVault]);}
        catch(err){discardUnpublishedMediaUrl(url);throw err;}finally{pendingUploadedMedia.delete(url);}
      }
    }catch(err){if(!controller.signal.aborted)setErrorMsg(err instanceof Error?err.message:String(err));}
    finally{if(documentaryLoadJob.current===controller){documentaryLoadJob.current=null;setDocumentaryLoading(false);}}
  };
  const noteDocumentaryAsset=(id:string,description:string)=>{const i=sessionDocumentaryVault.findIndex(a=>a.descriptor.assetId===id);if(i>=0){const a=sessionDocumentaryVault[i];sessionDocumentaryVault[i]={...a,descriptor:{...a.descriptor,description:description.slice(0,400)}};setDocumentaryAssets([...sessionDocumentaryVault]);}};
  const removeDocumentaryAsset=(id:string)=>{if(documentaryLoading||generating)return;const i=sessionDocumentaryVault.findIndex(a=>a.descriptor.assetId===id);if(i>=0){sessionDocumentaryVault.splice(i,1);setDocumentaryAssets([...sessionDocumentaryVault]);}};
  const handleGenerate = async () => {
    if (documentaryLoading || !analysis || !profile || !audioUrl || subtitleError || localTranscribing || isDecoding || audioLoadPending.current || generationJob.current || (!activeProcess && !transcript.trim() && !subtitleCues.length)) return;
    const processScene=activeProcess?buildNarratedProcessScene(activeProcess.cues,profile.durationSec,ratio,`process-${crypto.randomUUID()}`):undefined;
    if(activeProcess&&!processScene){
      setProcessNotice('The word timings no longer match this audio.');
      return;
    }
    const controller=new AbortController();generationJob.current=controller;setGenerating(true);
    const check=()=>{controller.signal.throwIfAborted();if(generationJob.current!==controller)throw new DOMException('Cancelled','AbortError');};
    setErrorMsg(null);
    try {
    voiceoverPlayer.stop();
    setIsAuditioning(false);

    const generationAnalysis = analysis;
    let plannedAudioMix:PlannedOfflineAudioMix[]|undefined;
    // Every automatic voiceover build uses Python. Explicitly provided
    // process cue diagrams are existing native timeline material.
    const usingPython=!processScene;
    let scenes=processScene?[processScene]:await generatePythonMotionScenes(generationAnalysis,subtitleCues,ratio,controller.signal,videoStyle,videoStyle==='documentary'?documentaryAssets:[]);
    check();
    if (!processScene && subtitleCues.length) {
      const spans = generationAnalysis.visualSceneSpans??cueSceneSpans(subtitleCues, profile.durationSec);
      if(scenes.length!==spans.length)throw Error('Scene count does not match the subtitle timing. Existing timeline was not changed.');
      scenes = scenes.map((scene, i) => ({...scene, duration: spans[i].durationSec, caption: spans[i].caption, captionWindow: spans[i].captionWindow, ...(generationAnalysis.visualSceneSpans?{captionRows:generationAnalysis.visualSceneSpans[i].captionRows}:{}), transition: videoStyle==='documentary'?scene.transition:'cut'}));
    }
    if (processScene) {
      // Main's offline process diagram is already audio-timed via captionRows; director execution must not retime it.
      assertGeneratedScenes(scenes,profile.durationSec,[]);
    } else if(usingPython){
      // Python owns the complete editable composition: no legacy engine
      // may overwrite its geometry and timing. Keep only the independent
      // existing audio decision path (and user opt-ins).
      const decisions=directPulseScript(scenes.map(s=>s.caption),generationAnalysis.segments.map(b=>({durationSec:b.durationSec,visualBeatsSec:b.beatOffsetsSec.filter(t=>t>=0&&t<b.durationSec)})),true,true);
      plannedAudioMix=scenes.map((s,i)=>({sceneId:s.id,caption:s.caption,durationSec:s.duration,mix:decideSegmentMix(decisions[i],undefined)}));
      assertGeneratedScenes(scenes,profile.durationSec,subtitleCues);
      check();
    }
    const voiceoverMeta: VoiceoverTrackMeta = {
      name: audioName || 'Uploaded Voiceover',
      audioUrl,
      durationSec: profile.durationSec,
      waveform: profile.waveform,
      beatTimes: generationAnalysis.beats.map((b) => b.timeSec),
      pauseTimes: generationAnalysis.pauses.map((p) => p.midSec),
      cutMode,
      visualStyle,
      filmStyle,
      transcript: processScene?.caption ?? ((subtitleCues.length ? subtitleCues.map(c => c.text).join(' ') : transcript.trim()) || undefined),
      subtitleCues: subtitleCues.length ? subtitleCues : undefined,
    };

    await onApplyGeneratedScenes({
      scenes,
      voiceover: voiceoverMeta,
      replaceExisting: true,
      autoMusic,
      enableAutoFoley,
      mode:'offline',
      signal:controller.signal,
      processScene:Boolean(processScene),
      semanticTiming:{beats:generationAnalysis.beats,pauses:generationAnalysis.pauses},
      plannedAudioMix,
    });
    } catch(err) { if(generationJob.current===controller&&!controller.signal.aborted)setErrorMsg(err instanceof Error ? err.message : String(err)); }
    finally {if(generationJob.current===controller){generationJob.current=null;setGenerating(false);}}
  };

  if(agentSettingsOnly)return (
    <div role="dialog" aria-modal="true" aria-label="Editing agent settings" className="kc-pulse-overlay fixed inset-0 z-[100] bg-black/75 flex items-center justify-center p-3" onClick={closeStudio}>
      <section className="w-full max-w-sm rounded-xl border border-[#2A3142] bg-[#13161E] p-4 space-y-3" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="font-semibold">Editing agent settings</h2><button type="button" aria-label="Close editing agent settings" onClick={closeStudio}><X className="w-5 h-5"/></button></div>
        <label className="block text-xs">Mode<select aria-label="Editorial direction" value={directorMode} onChange={e=>onDirectorModeChange?.(e.target.value as PulseDirectorMode)} className="mt-1 w-full p-2 rounded-lg bg-[#141822] border border-[#2A3142] text-[#F4F6F8]"><option value="offline">Offline editing agent</option><option value="legacy-qwen">Optional local Qwen 3 4B editing agent</option></select></label>
        <button type="button" onClick={closeStudio} className="w-full min-h-[40px] rounded-lg bg-[#FF5722] text-sm font-semibold">Done</button>
      </section>
    </div>
  );
  const isDemoActive = audioUrl === ATTACHED_STUDIO_VOICEOVER.audioUrl;
  // Discovery is disabled by default so PulseCut remains fast and fully offline-capable.
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PulseCut™ Smart Auto-Director"
      className="kc-pulse-overlay fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center md:p-6"
      onClick={closeStudio}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="kc-pulse-dialog w-full max-w-5xl bg-[#13161E] border border-[#2A3142] md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-3 md:px-5 py-2 md:py-4 border-b border-[#242A38] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/40 flex items-center justify-center shrink-0">
              <AudioWaveform className="w-5 h-5 text-[#FF5722]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="pulsecut-title"
                className="font-display text-base md:text-lg font-bold text-[#F4F6F8] truncate"
              >
                PulseCut
              </h2>
              <p className="text-[11px] text-[#9AA3B2]">{ratio}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeStudio}
            aria-label="Close PulseCut Studio"
            className="w-9 h-9 rounded-lg hover:bg-[#232938] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div data-testid="pulsecut-scroll-body" className="kc-pulse-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain studio-scroll px-3 py-4 md:p-5">
        <fieldset disabled={generating} className="min-w-0 w-full space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Voiceover</h3>
            <button type="button" onClick={()=>{voiceoverPlayer.stop();setIsAuditioning(false);setScriptMode(true);}} className="rounded-lg border border-[#343C54] bg-[#1A1F2B] px-3 py-2 text-xs font-medium">Script storyboard</button>
          </div>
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
                className="p-2.5 rounded-xl bg-[#0F1117] border border-dashed border-[#343C50] hover:border-[#FF5722]/70 transition-colors flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#1A1F2B] border border-[#2B3244] flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-[#CBD5E1]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                      Upload audio
                    </p>
                    <p className="text-[11px] text-[#9AA3B2] truncate">
                      MP3, WAV, M4A, OGG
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
                  disabled={isDecoding || localTranscribing}
                  className="px-3 py-2 rounded-lg bg-[#222836] hover:bg-[#2D3548] text-xs font-medium text-[#F4F6F8] whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  Choose file
                </button>
              </div>

              {/* One compact saved-audio selector; all existing vault
                  entries, project voiceover and demo remain reachable. */}
              <div className="flex min-w-0 items-center gap-2 rounded-lg border border-[#2C3346] bg-[#181B25] px-3 py-2">
                <FileAudio className="w-4 h-4 shrink-0 text-[#9AA3B2]" aria-hidden="true"/>
                <select aria-label="Saved audio" data-testid="pulsecut-quickload-title"
                  value={uploadedVOs.find(v=>v.audioUrl===audioUrl)?.id??(isDemoActive?'demo':(!latestUploadedVo&&projectCustomVo&&audioUrl===projectCustomVo.audioUrl?'project':''))}
                  disabled={isDecoding||localTranscribing}
                  onChange={e=>{const id=e.target.value;if(id==='demo')handleLoadDemoSample();else if(id==='project')void handleLoadUserLatestVo();else{const item=uploadedVOs.find(v=>v.id===id);if(item)void activateVaultEntry(item);}}}
                  className="min-w-0 flex-1 rounded bg-[#181B25] px-1 py-2 text-xs text-[#F4F6F8]">
                  <option value="">{profile&&audioName?audioName: "Saved audio / demo"}</option>
                  {uploadedVOs.map(entry=><option key={entry.id} value={entry.id}>{entry.name} · {formatTimecode(entry.durationSec)}</option>)}
                  {!latestUploadedVo&&projectCustomVo&&<option value="project">{projectCustomVo.name} · {formatTimecode(projectCustomVo.durationSec)}</option>}
                  <option value="demo">Demo audio</option>
                </select>
              </div>
            </div>

            {voNotice && (!voNotice.startsWith('Loaded your voiceover') || voNotice.includes('Saving to your library')) && (
              <div role="status" data-testid="pulsecut-vo-notice" className="flex items-center justify-between gap-2 text-xs text-[#CBD5E1]">
                <span className="break-words">{voNotice.startsWith('Loaded your voiceover')?'Saving audio…':voNotice}</span>
                <button type="button" aria-label="Dismiss audio notice" onClick={()=>setVoNotice(null)} className="shrink-0"><X className="w-4 h-4"/></button>
              </div>
            )}
          </div>

          {isDecoding && (
            <div className="py-10 rounded-xl bg-[#0F1117] border border-[#242A38] flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 text-[#FF5722] animate-spin" />
              <p className="text-xs text-[#CBD5E1]">
                Reading audio…
              </p>
            </div>
          )}

          {!isDecoding && analysis && profile && (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#232937] bg-[#0F1117] px-3 py-2 text-xs">
                <span className="text-[#9AA3B2]">Duration <strong className="ml-1 text-[#F4F6F8] font-mono">{formatTimecode(profile.durationSec)}</strong></span>
                <strong data-testid="pulsecut-scene-count" className="text-[#FF5722]">{analysis.segments.length} scenes</strong>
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
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Play</span>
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
                        aria-pressed={waveformTool === 'slice' && !subtitleCues.length}
                        disabled={!!subtitleCues.length}
                        hidden={!!subtitleCues.length}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          waveformTool === 'slice'
                            ? 'bg-[#2A3245] text-[#F4F6F8]'
                            : 'text-[#9AA3B2] hover:text-white'
                        }`}
                      >
                        <Scissors className="w-3 h-3" aria-hidden="true" />
                        <span>Split</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setWaveformTool('audition')}
                        aria-pressed={waveformTool === 'audition' || !!subtitleCues.length}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                          (waveformTool === 'audition' || subtitleCues.length > 0)
                            ? 'bg-[#2A3245] text-[#F4F6F8]'
                            : 'text-[#9AA3B2] hover:text-white'
                        }`}
                      >
                        Scrub
                      </button>
                    </div>

                    {!subtitleCues.length && (manualCutsSec.length > 0 || removedCutsSec.length > 0) && (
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
                        Pause
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                        Beat
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-0.5 bg-[#FF5722]" />
                        Scene cut
                      </span>
                    </div>
                    <span>
                      {subtitleCues.length ? 'SRT timing locked' : waveformTool === 'slice' ? 'Tap to split' : 'Tap to scrub'}
                    </span>
                  </div>
                </div>
              </div>

              <PulseCutSubtitles key={audioUrl} profile={profile!} audioUrl={audioUrl} audioName={audioName} audioBlob={activeAudioBlob}
                script={transcript} cues={subtitleCues} auditionTime={auditionTime} disabled={isDecoding}
                onBusyChange={setLocalTranscribing} onScriptChange={handleTranscriptChange}
                onChange={next => { setSubtitleCues(next); clearSmartDirection(); }}
                onSeek={time => { if (!Number.isFinite(time)) return; const t = Math.max(0, Math.min(profile!.durationSec, time)); setAuditionTime(t); voiceoverPlayer.play(audioUrl, t, 1, false); voiceoverPlayer.seek(t); setIsAuditioning(true); }}/>
              <details className="rounded-lg border border-[#262D3D] bg-[#0F1117] p-3">
                <summary className="cursor-pointer text-xs font-medium text-[#CBD5E1]">Advanced timing</summary>
                <div className="mt-2 space-y-2 text-xs text-[#9AA3B2]">
                  <label>Word-timed process JSON
                    <input type="file" accept=".json,application/json" aria-label="Word-timed process JSON"
                      onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void importProcessTimings(file);}} />
                  </label>
                  {activeProcess&&<button type="button" onClick={()=>{setProcessTimings(null);setProcessNotice('');}}>Clear word timings</button>}
                  {processNotice&&<div role="status">{processNotice}</div>}
                  <p>JSON requires text, startSec, endSec, and wordTimes.</p>
                </div>
              </details>
              <details className="rounded-xl border border-[#262D3D] bg-[#0F1117] p-3">
                <summary className="cursor-pointer text-xs font-medium text-[#CBD5E1]">Timing preview · {analysis.segments.length} visual scenes{analysis.visualSceneSpans?` from ${subtitleCues.length} captions`:''}</summary>
                
                <div className="mt-2 md:max-h-56 md:overflow-y-auto divide-y divide-[#262D3D]">{analysis.segments.map(seg=><div key={seg.index} className="flex items-start gap-3 py-2 text-xs"><span className="font-mono text-[#9AA3B2] shrink-0">{formatTimecode(seg.startSec)}–{formatTimecode(seg.endSec)}</span><span className="text-[#CBD5E1]">{seg.caption||'Pause'}</span></div>)}</div>
              </details>
            </>
          )}
        </fieldset>
          <fieldset disabled={generating} className="min-w-0 flex flex-wrap items-center gap-3 rounded-xl border border-[#262D3D] p-3">
            <span className="basis-full text-xs font-medium text-[#CBD5E1]">Audio options</span>
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={enableAutoFoley}
                onChange={(e) => setEnableAutoFoley(e.target.checked)}
                className="accent-[#FF5722] rounded cursor-pointer"
              />
              <span>Sound effects</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1]"><input type="checkbox" checked={autoMusic} onChange={e=>setAutoMusic(e.target.checked)}/> Music</label>
          </fieldset>
        {generating&&<p role="status" className="px-5 py-2 text-xs text-[#CBD5E1]">Building scenes…</p>}
        </div>
        {/* Footer Action Bar */}
        <div className="kc-pulse-footer px-3 md:px-5 pt-2.5 border-t border-[#242A38] bg-[#10131A] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {errorMsg&&<p role="alert" data-testid="pulsecut-error-banner" className="basis-full rounded-lg bg-[#2A1719] px-3 py-2 text-xs text-[#FCA5A5]">{errorMsg}</p>}
          <div className="flex flex-1 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {!activeProcess&&<label className="inline-flex items-center gap-2 text-xs font-medium text-[#CBD5E1]">
              Video Style
              <select value={videoStyle} onChange={e=>setVideoStyle(e.target.value as PythonVideoStyle)} disabled={generating}
                className="min-h-[36px] rounded-lg border border-[#3A4253] bg-[#1C212D] px-2.5 text-xs font-semibold text-[#F4F6F8] outline-none focus-visible:border-[#FF5722] focus-visible:ring-1 focus-visible:ring-[#FF5722] disabled:opacity-50">
                <option value="explainer">Explainer</option>
                <option value="deep-dive">Deep Dive</option>
                <option value="documentary">Documentary</option>
              </select>
            </label>}
            <span className="text-[11px] text-[#9AA3B2]">Replaces current timeline</span>
          </div>


          {videoStyle==='documentary'&&!activeProcess&&<div className="basis-full rounded-lg border border-[#303747] bg-[#171C25] p-2 space-y-2">
            <div className="flex items-center justify-between gap-2"><label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer"><span className="px-3 py-2 rounded-md bg-[#252C39]">Add footage / images</span><input aria-label="Add documentary footage and images" type="file" className="sr-only" accept="image/*,video/*" multiple disabled={documentaryLoading||generating} onChange={e=>{void handleDocumentaryMedia(e.currentTarget.files);e.currentTarget.value='';}}/></label><span className="text-[11px] text-[#9AA3B2]">{documentaryLoading?'Reading local media…':`${documentaryAssets.length} assets`}</span></div>
            {documentaryAssets.length>0&&<div className="max-h-32 overflow-auto space-y-1">{documentaryAssets.map(asset=><div className="text-xs" key={asset.descriptor.assetId}><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[#CBD5E1]" title={asset.descriptor.originalName}>{asset.descriptor.kind==='video'?'Video':'Image'} · {asset.descriptor.originalName}</span><button type="button" disabled={documentaryLoading||generating} onClick={()=>removeDocumentaryAsset(asset.descriptor.assetId)} className="px-2 py-1 text-[#FCA5A5]" aria-label={`Remove ${asset.descriptor.originalName}`}>Remove</button></div><details><summary className="cursor-pointer text-[10px] text-[#9AA3B2]">Optional source note</summary><input aria-label={`Description of ${asset.descriptor.originalName}`} className="w-full rounded bg-[#222936] px-2 py-1 text-[#E2E8F0]" value={asset.descriptor.description} maxLength={400} disabled={documentaryLoading||generating} onChange={e=>noteDocumentaryAsset(asset.descriptor.assetId,e.target.value)} placeholder="What the original shows"/></details></div>)}</div>}
            <p className="text-[11px] text-[#9AA3B2]">Original files stay on this device. Missing footage remains editable.{!('TextDetector' in globalThis)&&' Automatic text-region reading is unavailable in this browser.'}</p>
          </div>}
          <div className="flex w-full sm:w-auto sm:ml-auto items-center gap-2.5">
            <button
              type="button"
              onClick={closeStudio}
              className="min-h-[44px] px-4 rounded-lg bg-[#1C212D] hover:bg-[#272E3E] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={generating || documentaryLoading || !analysis || isDecoding || localTranscribing || !!subtitleError || (!activeProcess && !transcript.trim() && !subtitleCues.length)}
              onClick={()=>void handleGenerate()}
              data-testid="pulsecut-build-scenes-btn"
              className="min-h-[44px] flex-1 sm:flex-none justify-center px-5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{generating?'Building…':activeProcess?'Build process diagram':'Build scenes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
