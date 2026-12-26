import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Film, Image as ImageIcon, X } from 'lucide-react';
import { SOCIAL_EXPORT_PRESETS } from '../data/library';
import type { AspectRatio, SocialExportPreset, VideoProject } from '../types/studio';
import { formatTimecode, getCanvasDimensions, getTotalDuration } from '../utils/timeline';
import {readRecovery,type RecoverySession} from '../utils/editorRecovery';
import { renderProjectOffline,recoverEditorExport,discardEditorExport } from '../utils/offlineVideoExporter';
import { exportCoverPng, renderProjectToWebM, projectHasVideoSlots } from '../utils/videoExporter';
import { renderProjectFrameExact } from '../utils/frameExactExporter';
import { normalizeExportProgress } from '../utils/exportProgress';

interface ExportModalProps {
  isOpen: boolean;
  project: VideoProject;
  onClose: () => void;
  onApplyAspectRatio: (ratio: AspectRatio) => void;
}

export function ExportModal({
  isOpen,
  project,
  onClose,
  onApplyAspectRatio,
}: ExportModalProps) {
  const defaultPreset =
    SOCIAL_EXPORT_PRESETS.find((p) => p.aspectRatio === project.aspectRatio) ||
    SOCIAL_EXPORT_PRESETS[0];

  const [selectedPreset, setSelectedPreset] = useState<SocialExportPreset>(defaultPreset);
  const [resolution, setResolution] = useState<'720p' | '1080p'>('1080p');
  const [fps, setFps] = useState<24 | 30 | 60>(60);
  const [captionCopy, setCaptionCopy] = useState(
    `${project.name} — ${project.scenes[0]?.caption || 'Watch our quick product explainer.'}\n\n${defaultPreset.defaultHashtags}`
  );
  const [copiedCaption, setCopiedCaption] = useState(false);

  const cloudFrontend = import.meta.env.VITE_KINOCRAFT_BROWSER_ONLY === 'true';
  const hostedEditorUrl = (()=>{try{const url=new URL(import.meta.env.VITE_KINOCRAFT_HOSTED_EDITOR_URL || '');return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}})();
  const [engine, setEngine] = useState<'mp4' | 'webm' | 'exact' | 'legacy'>(cloudFrontend ? 'exact' : 'mp4');
  const [repairGeneratedColors,setRepairGeneratedColors]=useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [cancelling,setCancelling]=useState(false);
  const [downloading,setDownloading]=useState(false);
  const operationLock=useRef(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<{
    url: string;
    authenticated?:boolean;
    filename: string;
    sizeKb: number;
    extension: string;
    width: number;
    height: number;
    inspection?: {index:number;sceneIndex?:number;flags:string[]}[];
    sampleCount?:number;
    repair?:{attempted:number;accepted:{sceneIndex:number;frame:number;layers:number}[]};
  } | null>(null);

  const [recoverable,setRecoverable]=useState(false);
  const [recovery,setRecovery]=useState<RecoverySession|undefined>();
  const [recoveryReady,setRecoveryReady]=useState(false);
  useEffect(()=>{if(!isOpen)return;if(cloudFrontend){setRecovery(undefined);setRecoveryReady(true);return;}let active=true;setRecoveryReady(false);readRecovery().then(v=>{if(active){setRecovery(v);setRecoveryReady(true);}}).catch(e=>{if(active)setRenderError(String(e));});return()=>{active=false;};},[isOpen,cloudFrontend]);
  const exportAbort = useRef<AbortController | null>(null);
  const previousUrlRef = useRef<string | null>(null);
  const previousDownloadRef = useRef<string | null>(null);
  const releasePreviousDownload = () => {
    if (previousUrlRef.current) { URL.revokeObjectURL(previousUrlRef.current); previousUrlRef.current = null; }
    const url=previousDownloadRef.current;
    previousDownloadRef.current=null;
    if(url)void fetch(url.replace(/\/download$/,''),{method:'DELETE',keepalive:true,signal:AbortSignal.timeout(5000)}).catch(()=>{});
  };

  useEffect(() => {
    if (!isOpen || operationLock.current) return;
    releasePreviousDownload();setExportResult(null);setProgress(0);
    const match =
      SOCIAL_EXPORT_PRESETS.find((p) => p.aspectRatio === project.aspectRatio) ||
      SOCIAL_EXPORT_PRESETS[0];
    setSelectedPreset(match);
    setResolution(match.recommendedResolution);
    setFps(60);
    setCaptionCopy(
      `${project.name} — ${project.scenes[0]?.caption || 'Watch our quick explainer.'}\n\n${match.defaultHashtags}`
    );
    setRenderError(null);
  }, [isOpen, project.aspectRatio, project.name, project.scenes]);

  useEffect(() => {
    return () => {
      exportAbort.current?.abort();
      releasePreviousDownload();
    };
  }, []);

  if (!isOpen) return null;

  const dims = getCanvasDimensions(selectedPreset.aspectRatio, resolution);
  const totalDuration = getTotalDuration(project.scenes);
  const safeSlug = project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'explainer-video';

  const invalidateResult=()=>{releasePreviousDownload();setExportResult(null);setProgress(0);setRenderError(null);};
  const cancelExport=()=>{if(exportAbort.current){setCancelling(true);exportAbort.current.abort();}};
  const handleSelectPreset = (preset: SocialExportPreset) => {
    if(operationLock.current)return;
    setSelectedPreset(preset);
    setResolution(preset.recommendedResolution);
    setFps(60);
    releasePreviousDownload();
    setExportResult(null);
    setProgress(0);
    setCaptionCopy(
      `${project.name} — ${project.scenes[0]?.caption || 'Watch our quick explainer.'}\n\n${preset.defaultHashtags}`
    );
  };

  const handleRenderVideo = async (resume=false) => {
    if(projectHasVideoSlots(project)&&engine!=='exact'){setRenderError('Video media layers require Frame-exact 60fps export. Choose that engine below.');return;}
    if(cloudFrontend && (resume || (engine!=='legacy' && engine!=='exact'))){setRenderError('This export requires a connected rendering server. Choose Frame-exact 60fps or Browser WebM.');return;}
    if(operationLock.current)return;
    operationLock.current=true;
    const controller = new AbortController();
    exportAbort.current = controller;
    setRendering(true);setCancelling(false);
    setProgress(0);
    setRenderError(null);
    releasePreviousDownload();
    setExportResult(null);
    try {
      const settings = {
        aspectRatio: selectedPreset.aspectRatio,
        resolution,
        fps,
        signal: controller.signal,
        onProgress: (pct: number) => {if(!controller.signal.aborted)setProgress(previous=>normalizeExportProgress(previous,pct));},
      };
      const result = resume || (recoverable && engine!=='legacy' && engine!=='exact' && !repairGeneratedColors) ? await recoverEditorExport(project,{...settings,format:engine==='legacy'||engine==='exact'?'mp4':engine},resume) : engine === 'legacy' ? await renderProjectToWebM(project, settings) : engine === 'exact' ? await renderProjectFrameExact(project, settings) : await renderProjectOffline(project, {...settings, format: engine,repairGeneratedColors});
      if(controller.signal.aborted)throw Error('Export cancelled');
      if (previousUrlRef.current) {
        URL.revokeObjectURL(previousUrlRef.current);
      }
      const filename = `${resume && recovery ? recovery.project.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,100) || 'recovered-video' : safeSlug}-${selectedPreset.id}.${result.extension}`;
      const url = 'blob' in result ? URL.createObjectURL(result.blob) : `${result.url}?filename=${encodeURIComponent(filename)}`;
      previousUrlRef.current = 'blob' in result ? url : null;
      previousDownloadRef.current = 'blob' in result || 'authenticated' in result ? null : result.url;
      setExportResult({
        url,
        authenticated:'authenticated' in result,
        filename,
        sizeKb: Math.max(1, Math.round(('blob' in result ? result.blob.size : result.size) / 1024)),
        extension: result.extension,
        width: resume&&recovery?recovery.settings.width:dims.width,
        height: resume&&recovery?recovery.settings.height:dims.height,
        ...("inspection" in result ? {inspection:result.inspection,sampleCount:result.sampleCount,repair:result.repair}:{}),
      });
      setProgress(100);
    } catch (err) {
      setRenderError(controller.signal.aborted?'Export cancelled. You can try again.':err instanceof Error ? err.message : 'Unable to render video in this browser.');
    } finally {
      if(!cloudFrontend){try{setRecovery(await readRecovery());}catch(e){setRenderError(String(e));}}
      exportAbort.current = null;operationLock.current=false;
      setRendering(false);setCancelling(false);
    }
  };

  const streamSavedExport = async () => {
    if(operationLock.current||!recovery||!exportResult?.authenticated)return;
    const picker=(window as unknown as {showSaveFilePicker?: (options:{suggestedName:string})=>Promise<{createWritable:()=>Promise<WritableStream<Uint8Array>>}>}).showSaveFilePicker;
    if(!picker){setRenderError('Direct-to-disk downloads require a browser supporting the File System Access API.');return;}
    operationLock.current=true;setDownloading(true);setRenderError(null);
    try{
      const handle=await picker.call(window,{suggestedName:exportResult.filename});
      const response=await fetch('/api/offline-export/'+recovery.id+'/download',{headers:{'x-export-token':recovery.token},cache:'no-store'});
      if(!response.ok||!response.body)throw Error('Authenticated download failed');
      await response.body.pipeTo(await handle.createWritable());
    }catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setRenderError(String(e));}finally{operationLock.current=false;setDownloading(false);}
  };
  const handleDownloadCover = async () => {
    if(operationLock.current)return;
    operationLock.current=true;setDownloading(true);
    try {
      const blob = await exportCoverPng(project, selectedPreset.aspectRatio, resolution);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeSlug}-cover.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setRenderError('Could not generate cover PNG.');
    }finally{operationLock.current=false;setDownloading(false);}
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(captionCopy);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      setCopiedCaption(false);
      setRenderError('Clipboard access failed. Select and copy the caption manually.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-6"
      onClick={() => { if (!operationLock.current) onClose(); }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] bg-[#151820] border border-[#2A303E] rounded-t-3xl md:rounded-2xl overflow-hidden flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 md:px-6 py-4 border-b border-[#252A36] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="export-modal-title" className="font-display text-lg font-bold text-[#F4F6F8]">
              Export for Social Media
            </h2>
            <p className="text-xs text-[#9AA3B2] tabular-nums">
              {project.name} · {project.scenes.length} scenes · {formatTimecode(totalDuration)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { if (!operationLock.current) onClose(); }}
            aria-label="Close export modal"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#1D222D] hover:bg-[#2A3142] text-[#CBD5E1] flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 md:p-6 space-y-6">
          {!cloudFrontend && recovery && <section data-testid="interrupted-export" className="rounded-lg border border-[#FF5722] p-3 text-sm text-[#F4F6F8]">
            <p>Saved export: {recovery.project.name}. Resume uses the original snapshot, not current edits.</p>
            <div className="flex gap-3 mt-2">
              <button disabled={rendering||downloading} onClick={()=>void handleRenderVideo(true)}>Resume export</button>
              <button disabled={rendering||downloading} onClick={async()=>{if(operationLock.current)return;operationLock.current=true;setDownloading(true);try{await discardEditorExport();invalidateResult();setRecovery(undefined);}catch(e){setRenderError(String(e));}finally{operationLock.current=false;setDownloading(false);}}}>Discard saved export</button>
            </div>
          </section>}
          {!cloudFrontend && <label className="flex gap-2 text-xs text-[#CBD5E1]"><input type="checkbox" checked={recoverable} disabled={rendering||downloading||!!recovery||engine==='legacy'||engine==='exact'||repairGeneratedColors||!recoveryReady} onChange={e=>setRecoverable(e.target.checked)}/> Keep a recoverable export checkpoint (local browser storage)</label>}
          {/* Social Platform Presets */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-[#9AA3B2]">
              1. Choose Social Platform Preset
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SOCIAL_EXPORT_PRESETS.map((preset) => {
                const active = selectedPreset.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={rendering||downloading}
                    onClick={() => handleSelectPreset(preset)}
                    aria-pressed={active}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#211A18] border-[#FF5722]'
                        : 'bg-[#1B1F29] border-[#272D3B] hover:border-[#3E475B]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#F4F6F8] leading-snug">
                      {preset.platform}
                    </p>
                    <p className="text-xs text-[#9AA3B2] font-mono tabular-nums mt-1">
                      {preset.aspectRatio} · 60fps · {preset.maxDurationLabel}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA3B2] pt-1">
              <span>{selectedPreset.safeZoneHint}</span>
              {selectedPreset.aspectRatio !== project.aspectRatio && (
                <button
                  type="button"
                  disabled={rendering||downloading}
                  onClick={() => onApplyAspectRatio(selectedPreset.aspectRatio)}
                  className="text-[#FF6B3D] hover:underline font-medium cursor-pointer"
                >
                  Sync stage to {selectedPreset.aspectRatio}
                </button>
              )}
            </div>
          </div>

          {/* Quality & Output Specs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#232834]">
            <div>
              <label
                htmlFor="export-resolution"
                className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
              >
                Resolution
              </label>
              <select
                id="export-resolution"
                value={resolution}
                disabled={rendering||downloading}
                onChange={(e) => {if(operationLock.current)return;invalidateResult();setResolution(e.target.value as '720p' | '1080p');}}
                className="w-full h-10 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
              >
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p Fast Share</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="export-fps"
                className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
              >
                Frame Rate
              </label>
              <select
                id="export-fps"
                value={fps}
                disabled={rendering||downloading}
                onChange={(e) => {if(operationLock.current)return;invalidateResult();setFps(Number(e.target.value) as 24 | 30 | 60);}}
                className="w-full h-10 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm font-mono tabular-nums text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
              >
                                                <option value={60}>60 fps · Smooth</option>
              </select>
            </div>

            <div className="rounded-lg bg-[#101319] border border-[#252A36] px-3 py-2 flex flex-col justify-center">
              <span className="text-[11px] text-[#9AA3B2]">Output Dimensions</span>
              <span className="font-mono text-sm font-semibold text-[#F4F6F8] tabular-nums mt-0.5">
                {dims.width} × {dims.height} px
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="export-engine" className="block text-xs font-medium text-[#9AA3B2] mb-1.5">Export engine</label>
            <select id="export-engine" disabled={rendering||downloading} value={engine} onChange={e => {if(operationLock.current)return;invalidateResult();setEngine(e.target.value as typeof engine);}} className="w-full h-10 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8]">
              <option value="mp4" disabled={cloudFrontend}>Edit Layout MP4 (Chromium + FFmpeg)</option>
              <option value="webm" disabled={cloudFrontend}>Edit Layout WebM (Chromium + FFmpeg)</option>
              <option value="exact">Frame-exact 60fps (browser encoder; true 60fps file)</option>
              <option value="legacy">Browser WebM (real-time; may differ visually)</option>
            </select>
            {cloudFrontend && <div className="space-y-1 text-xs text-[#CBD5E1]"><p>Online mode: frame-exact 60fps export runs in your browser. Shared-layout export requires a hosted rendering editor.</p>{hostedEditorUrl&&<p><a href={hostedEditorUrl} target="_blank" rel="noopener noreferrer" className="underline text-[#FF946E]">Open private rendering editor</a> · Download a project backup here and restore it there; browser storage is separate.</p>}</div>}
            {engine === 'exact' && <p className="text-xs text-[#9AA3B2] mt-1">Every frame is encoded at exactly 60fps in your browser (WebCodecs). A slower computer renders longer — the file never stutters.</p>}
            {engine !== 'legacy' && engine !== 'exact' && <p className="text-xs text-[#9AA3B2] mt-1">Uses the Edit Layout renderer for every frame, rendered in parallel. Requires Chromium (npm run install:renderer), FFmpeg and FFprobe. Videos up to 30 minutes long.</p>}
          </div>
          {engine !== 'legacy' && engine !== 'exact' && <label className="flex gap-2 text-xs text-[#CBD5E1]"><input type="checkbox" checked={repairGeneratedColors} disabled={rendering||downloading} onChange={e=>{if(operationLock.current)return;invalidateResult();setRepairGeneratedColors(e.target.checked);}}/> Experimental export-only repair of generated text colors (up to 8 scenes; editor unchanged)</label>}
          {/* Social Post Caption Builder */}
          <div className="space-y-2 pt-2 border-t border-[#232834]">
            <div className="flex items-center justify-between">
              <label
                htmlFor="social-post-caption"
                className="text-xs font-semibold text-[#9AA3B2]"
              >
                2. Social Caption & Hashtags
              </label>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedCaption ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Caption</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="social-post-caption"
              rows={3}
              value={captionCopy}
              onChange={(e) => setCaptionCopy(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] focus:outline-none focus:border-[#FF5722] resize-none"
            />
          </div>

          {/* Render Progress / Output State */}
          {(rendering || exportResult || renderError) && (
            <div
              data-testid="export-status-panel"
              className="rounded-xl bg-[#101319] border border-[#252A36] p-4 space-y-3"
            >
              {rendering && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#F4F6F8] font-medium">
                      {cancelling?'Cancelling export…':progress===0?'Preparing media…':progress>=95?'Finalizing video…':`Rendering ${selectedPreset.platform} video…`}
                    </span>
                    <span className="font-mono text-[#FF6B3D] tabular-nums">{progress}%</span>
                  </div>
                  <p className="text-[11px] text-[#9AA3B2]">{engine === 'legacy' ? 'Real-time recording: keep this tab visible. Export takes approximately the video duration.' : engine === 'exact' ? 'Encoding every frame at exactly 60fps in your browser. Keep Kinocraft open until complete.' : 'Rendering the original Edit Layout in Chromium and encoding with FFmpeg. Keep Kinocraft open until complete.'}</p>
                  <button type="button" onClick={cancelExport} disabled={cancelling} className="min-h-[40px] text-xs text-[#FCA5A5] underline disabled:opacity-40">{cancelling?'Cancelling…':'Cancel export'}</button>
                  <div role="progressbar" aria-label="Video export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 w-full rounded-full bg-[#222735] overflow-hidden">
                    <div
                      className="h-full bg-[#FF5722] transition-all duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {renderError && (
                <p className="text-sm text-[#FCA5A5]">{renderError}</p>
              )}

              {exportResult && !rendering && exportResult.sampleCount !== undefined && (
                <details className="text-xs text-[#9AA3B2] border border-[#252A36] rounded-lg p-3">
                  <summary className="cursor-pointer">Rendered-frame review: {exportResult.inspection?.length ?? 0} flagged of {exportResult.sampleCount} sampled frames</summary>
                  {exportResult.repair && <p className="mt-2">Repair: {exportResult.repair.accepted.length} accepted of {exportResult.repair.attempted} inspected candidates. {exportResult.repair.accepted.map(r=>`Scene ${r.sceneIndex+1} (${r.layers} layers)`).join(', ')}</p>}
                  <p className="mt-2">Pixel diagnostics only. Dark or minimal scenes may be intentional; unflagged frames are not certified.</p>
                  <div className="max-h-40 overflow-y-auto mt-2">
                    {exportResult.inspection?.map(item => <p key={item.index}>{item.sceneIndex !== undefined ? `Scene ${item.sceneIndex+1} · ` : ''}Frame {item.index+1}: {item.flags.join(', ')}</p>)}
                  </div>
                </details>
              )}

              {exportResult && !rendering && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#F4F6F8]">
                      Export ready to share
                    </p>
                    <p className="text-xs text-[#9AA3B2] font-mono tabular-nums">
                      {exportResult.filename} · {exportResult.sizeKb} KB · {exportResult.width}×{exportResult.height}
                    </p>
                  </div>
                  {exportResult.authenticated ? <button type="button" disabled={downloading} onClick={()=>void streamSavedExport()}>{downloading?'Saving video…':'Stream saved video to disk'}</button> : <a
                    href={exportResult.url}
                    download={exportResult.filename}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download .{exportResult.extension}</span>
                  </a>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 md:px-6 py-4 border-t border-[#252A36] bg-[#12151C] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={rendering||downloading}
            onClick={handleDownloadCover}
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-semibold text-[#F4F6F8] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <ImageIcon className="w-4 h-4" aria-hidden="true" />
            <span>Save Cover PNG</span>
          </button>

          <button
            type="button"
            disabled={rendering||downloading||(!cloudFrontend&&!!recovery)}
            onClick={()=>void handleRenderVideo()}
            className="min-h-[42px] px-5 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Film className="w-4 h-4" aria-hidden="true" />
            <span>{cancelling?'Cancelling…':rendering ? `Rendering ${progress}%...` : 'Render & Export Video'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
