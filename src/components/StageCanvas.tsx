import { documentaryCoverGeometry, documentarySourceTime, documentaryRevealFraction, type DocumentaryMediaSource } from '../utils/documentaryMedia';
import {effectiveGrade, gradeFilter} from '../utils/chromaCraft';
import {cameraAtTime} from '../utils/cameraMotion';
import {depthCamera, layerDepthFactor} from '../utils/depthMotion';
import {linkedTransforms} from '../utils/layerLink';
import { vectorUrl } from '../utils/vectorDocument';
import {routeRevealDocument} from '../utils/routeReveal';
import { captionAtSceneTime, captionWordTimesForScene, matchingCaptionRows } from '../utils/captionEngine';
import { TypeMotionCanvas } from './TypeMotionCanvas';
import { KineticLayer } from './KineticLayer';
import { normalizeTypeMotion } from '../utils/typeMotion';
import { applyLayerTextCase, metricFontAtScale, isNarratedMetricText, layerFontCss, nativeLayerFontPx, resolvedLayerLetterSpacing, resolvedLayerLineHeight } from '../utils/layerFonts';
import { motionPose } from '../utils/motionComposer';
import { clipVisible, clipWindow } from '../utils/layerClips';
import { clipMotionClock, incomingBridgeMotionTime, outgoingBridgeMotionTime } from '../utils/bridgeMotionClock';
import { AnimatedGraphicCanvas } from './AnimatedGraphicCanvas';
import { ParticleCanvas } from './ParticleCanvas';
import { sceneCaptionTiming } from '../utils/subtitles';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sameLayerVisual, sortStageLayers, stageLayerZIndex } from '../utils/stageLayerCache';
import { cycleSelectionAt, isDecorativeOverlay } from '../utils/stageSelection';
import {
  ArrowRight,
  Captions,
  Check,
  Frame,
  Grid3X3,
  Lock,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { getBuiltInAssetCatalog } from '../data/assetCatalog';
import type {
  AspectRatio,
  CanvasElement,
  CaptionStyleConfig,
  LibraryAsset,
  Scene,
  VideoProject,
} from '../types/studio';
import {
  anchoredResizePosition,
  droppedElementPosition,
  elementVisualSize,
  computeElementAnimationState,
  resizeDeltaForRotation,
  snapPosition,
  snapResizeBounds,
  getCanvasDimensions,
  type ResizeHandle,
} from '../utils/timeline';
import {
  computeBridgeTransitionFrames,
  getTransitionDuration,
  transitionLayerCss,
} from '../utils/transitions';
import { CaptionRenderer } from './CaptionRenderer';
import {
  GraphicShapeSvg,
  LucideIconRenderer,
  ProceduralSceneSvg,
} from './ProceduralVisuals';

interface StageCanvasProps {
  project: VideoProject;
  /** Fixed logical stage size for the offline compositor; editor chrome is omitted. */
  exportSize?: {width:number; height:number};
  projectTime: number;
  previewAtTime: boolean;
  previewResetEpoch?:number;
  strictTimingPreview?: number;
  projectName: string;
  aspectRatio: AspectRatio;
  scene: Scene;
  previousScene: Scene | null;
  sceneLocalTime: number;
  isPlaying: boolean;
  showCaptions: boolean;
  captionStyle: CaptionStyleConfig;
  selectedElementId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  customAssets?: LibraryAsset[];
  onChangeProjectName: (name: string) => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onToggleCaptions: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelectElement: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commitHistory?: boolean) => void;
  onDeleteElement: (id: string) => void;
  onDropLibraryAsset: (asset: LibraryAsset, xPct: number, yPct: number) => void;
  onDropExternalFiles?: (files: FileList, xPct: number, yPct: number) => void;
}

/*
 * Preview performance: static SVG/icon subtrees are memoized on their
 * primitive props so a new element object identity (drag, inspector edit)
 * does not rebuild scene SVG paths; derived strings/settings are cached by
 * object identity instead of recomputed every animation frame.
 */
const MemoProceduralSceneSvg = React.memo(ProceduralSceneSvg);
const MemoGraphicShapeSvg = React.memo(GraphicShapeSvg);
const MemoLucideIconRenderer = React.memo(LucideIconRenderer);
const vectorUrlCache = new WeakMap<object, string>();
function cachedVectorUrl(doc: NonNullable<CanvasElement['vectorForge']>): string {
  let url = vectorUrlCache.get(doc);
  if (!url) { url = vectorUrl(doc); vectorUrlCache.set(doc, url); }
  return url;
}
const layerFontCache = new WeakMap<CanvasElement, string | undefined>();
function cachedLayerFont(el: CanvasElement): string | undefined {
  if (!layerFontCache.has(el)) layerFontCache.set(el, layerFontCss(el));
  return layerFontCache.get(el);
}
const typeMotionSettingsCache = new WeakMap<object, ReturnType<typeof normalizeTypeMotion>>();
function cachedTypeMotion(el: CanvasElement) {
  if (!el.typeMotion) return undefined;
  if (!typeMotionSettingsCache.has(el.typeMotion)) {
    typeMotionSettingsCache.set(el.typeMotion, normalizeTypeMotion(el.typeMotion));
  }
  return typeMotionSettingsCache.get(el.typeMotion);
}
const captionRowsCache = new WeakMap<Scene, ReturnType<typeof matchingCaptionRows>>();
function cachedCaptionRows(scene: Scene) {
  if (!captionRowsCache.has(scene)) captionRowsCache.set(scene, matchingCaptionRows(scene));
  return captionRowsCache.get(scene);
}
const gradeFilterCache = new WeakMap<object, string>();
function cachedGradeFilter(projectGrade: VideoProject['colorGrade'], sceneGrade: Scene['colorGrade']): string {
  const source = sceneGrade ?? projectGrade;
  if (!source) return gradeFilter(effectiveGrade(projectGrade, sceneGrade));
  let filter = gradeFilterCache.get(source);
  if (filter === undefined) {
    filter = gradeFilter(effectiveGrade(projectGrade, sceneGrade));
    gradeFilterCache.set(source, filter);
  }
  return filter;
}
/**
 * Only layers whose transform/opacity actually change per frame earn a
 * compositor layer. Promoting every layer (will-change on all) exhausts
 * shared GPU memory on integrated graphics and causes the jank it meant
 * to prevent; settled static layers are rasterized once by the compositor.
 */
function layerIsAnimating(el: CanvasElement, clipTime: number): boolean {
  if (el.layerLink || el.physicsMotion) return true;
  if (el.motionTracks && Object.values(el.motionTracks).some(keys => keys?.length)) return true;
  if (el.loopAnimation && el.loopAnimation !== 'none') return true;
  if (el.exitAnimation && el.exitAnimation !== 'none') return true;
  return el.animation !== 'none' && clipTime < Math.max(0, el.delay ?? 0) + Math.max(0.18, el.animDuration ?? 0.55) + 0.05;
}

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string }> = [
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
];

export function StageCanvas({
  project, projectTime, previewAtTime, previewResetEpoch=0, strictTimingPreview = 0, exportSize,
  projectName,
  aspectRatio,
  scene,
  previousScene,
  sceneLocalTime:logicalSceneLocalTime,
  isPlaying,
  showCaptions,
  captionStyle,
  selectedElementId,
  canUndo,
  canRedo,
  customAssets = [],
  onChangeProjectName,
  onChangeAspectRatio,
  onToggleCaptions,
  onUndo,
  onRedo,
  onSelectElement,
  onUpdateElement,
  onDeleteElement,
  onDropLibraryAsset,
  onDropExternalFiles,
}: StageCanvasProps) {
  // At the exact logical project endpoint, hold the last display sample.
  // The playhead/timecode and caption timing stay on the authored clock;
  // never extend clip visibility or adjust exports to manufacture a frame.
  const isFinalPreviewEndpoint=!exportSize&&project.scenes.at(-1)?.id===scene.id&&
    Number.isFinite(logicalSceneLocalTime)&&Number.isFinite(scene.duration)&&scene.duration>0&&
    logicalSceneLocalTime>=scene.duration-1e-7;
  const sceneLocalTime=isFinalPreviewEndpoint?Math.max(0,scene.duration-Math.min(1/60,scene.duration/2)):logicalSceneLocalTime;
  const captionTime=logicalSceneLocalTime;
  const [manualPreviewState,setManualPreviewState]=useState({epoch:previewResetEpoch,active:false});
  const manualPreview=manualPreviewState.epoch===previewResetEpoch&&manualPreviewState.active;
  const setExactPreview=(active:boolean)=>setManualPreviewState({epoch:previewResetEpoch,active});
  const [layoutOverride, setLayoutOverride] = useState(false);
  useEffect(() => { if (isPlaying || strictTimingPreview > 0) setLayoutOverride(false); }, [isPlaying, strictTimingPreview]);
  useEffect(()=>{setLayoutOverride(false);},[previewResetEpoch]);
  // Scene identity is stable during playback; don't rescan every layer
  // (and renormalize grades) on every animation frame.
  const { cameraActive, composerActive, gradeActive } = useMemo(() => ({
    cameraActive: Boolean(scene.cameraMotion?.enabled || previousScene?.cameraMotion?.enabled),
    composerActive: Boolean(scene.elements.some(el => el.layerLink || el.physicsMotion || Object.values(el.motionTracks ?? {}).some(keys => keys.length)) || previousScene?.elements.some(el => el.layerLink || el.physicsMotion || Object.values(el.motionTracks ?? {}).some(keys => keys.length))),
    gradeActive: effectiveGrade(project.colorGrade, scene.colorGrade).enabled || Boolean(previousScene && effectiveGrade(project.colorGrade, previousScene.colorGrade).enabled),
  }), [scene, previousScene, project.colorGrade]);
  const autoCameraPreview = (cameraActive || composerActive || gradeActive) && (isPlaying || (previewAtTime && !layoutOverride));
  const exactPreview = Boolean(exportSize) || manualPreview || autoCameraPreview;
  const evaluated = isPlaying || (previewAtTime && !layoutOverride);
  // Main's timed caption rows take precedence when they still match the caption text;
  // otherwise the branch captionWindow path below is used unchanged.
  const captionRowsMatch = Boolean(cachedCaptionRows(scene));
  const rowCaption = captionRowsMatch
    ? captionAtSceneTime(scene, (evaluated || captionStyle.lyricMotion) ? captionTime : Math.min(scene.duration * 0.32, Math.max(0.25, captionTime)))
    : undefined;
  // Render preview is a view, not a lock (owner 2026-12-24: generated
  // layers could not be manually edited at all). Camera/composer/grade
  // scenes auto-enter exact preview, and that used to make every
  // PulseCut layer unselectable. Paused preview stays fully editable —
  // click selects, drag moves, double-click edits text; only actual
  // playback and export rendering are read-only.
  const readOnly = Boolean(exportSize) || isPlaying;
  // Owner 2026-12-24: separate things in the timeline were not
  // editable on screen. Two mechanical causes: full-frame decorative
  // overlays (backdrop, background pattern, grade, text scrim, song
  // dim, particles, letterbox — see stageSelection.ts) sat above the
  // separate object layer and swallowed every click, and layers
  // outside their timing window at the playhead were not rendered at
  // all. Overlays are click-through while editing (still selectable
  // in the Layers panel, then interactive on stage, clicking again
  // cycles to the object underneath); out-of-window layers render
  // ghosted but selectable/draggable when paused.
  const pressRef = useRef<{ elementId: string; wasSelected: boolean } | null>(null);
  const previewSize = getCanvasDimensions(aspectRatio, '1080p');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageSettings=useRef<HTMLDialogElement>(null);
  const [stageWidthPx, setStageWidthPx] = useState(exportSize?.width ?? 640);
  const [stageHeightPx, setStageHeightPx] = useState(exportSize?.height ?? 360);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (exportSize) { setStageWidthPx(exportSize.width); setStageHeightPx(exportSize.height); return; }
    const node = stageRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0) setStageWidthPx(rect.width);
      if (rect.height > 0) setStageHeightPx(rect.height);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [aspectRatio, exportSize?.width, exportSize?.height]);

  useEffect(() => { if (readOnly) { setInlineEditingId(null); setSnapGuides({x:[],y:[]}); setIsDragOver(false); } }, [readOnly]);

  const [dragDraft, setDragDraft] = useState<{sceneId:string; elementId:string; patch:Partial<CanvasElement>} | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    handle: ResizeHandle;
    pointerId: number;
    sceneId: string;
    elementId: string;
    patch: Partial<CanvasElement>;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origRotation: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    dragStateRef.current = null;
    setDragDraft(null);
    setSnapGuides({x:[],y:[]});
  }, [scene.id, readOnly]);

  const handleElementPointerDown = (
    e: React.PointerEvent,
    el: CanvasElement,
    mode: 'move' | 'resize',
    handle: ResizeHandle = 'bottom-right'
  ) => {
    if (readOnly || inlineEditingId === el.id || !e.isPrimary || e.button !== 0 || dragStateRef.current) return;
    e.stopPropagation();
    pressRef.current = { elementId: el.id, wasSelected: selectedElementId === el.id };
    onSelectElement(el.id);
    if (el.locked) return;

    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture?.(e.pointerId);

    dragStateRef.current = {
      mode,
      handle,
      pointerId: e.pointerId,
      sceneId: scene.id,
      elementId: el.id,
      patch: {},
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
      origRotation: el.rotation ?? 0,
      moved: false,
    };
  };

  const handleElementPointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const stage = stageRef.current;
    if (readOnly || !drag || !stage || drag.pointerId !== e.pointerId || drag.sceneId !== scene.id) return;
    e.stopPropagation();

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;
    if (!drag.moved && Math.abs(dxPct) <= 0.3 && Math.abs(dyPct) <= 0.3) return;
    drag.moved = true;

    // Other layers lend their visual edges/centres as snap
    // lines, so she can rest this layer flush against or
    // centred on a neighbour instead of aligning by eye —
    // while moving it, and now while resizing it too, where
    // the dragged edge rests on the neighbour's line.
    // Their visual boxes also lend equal-spacing snap while
    // moving: dragged between two neighbours in the same
    // row or column, the layer rests with the same gap on
    // both sides. Hidden and decorative setting layers lend
    // nothing, and a frame-covering axis lends no line or
    // box of its own.
    const aspect = rect.width / rect.height;
    const guideLines = {
      x: [] as number[], y: [] as number[],
      boxes: {
        x: [] as Array<{ start: number; end: number; crossStart: number; crossEnd: number }>,
        y: [] as Array<{ start: number; end: number; crossStart: number; crossEnd: number }>,
      },
    };
    for (const other of scene.elements) {
      if (other.id === drag.elementId || other.hidden || isDecorativeOverlay(other)) continue;
      const visual = elementVisualSize(other, aspect);
      const left = other.x + (other.width - visual.width) / 2;
      const top = other.y + (other.height - visual.height) / 2;
      if (other.width < 100 && visual.width < 100) {
        guideLines.x.push(left, left + visual.width / 2, left + visual.width);
        guideLines.boxes.x.push({
          start: left, end: left + visual.width,
          crossStart: top, crossEnd: top + visual.height,
        });
      }
      if (other.height < 100 && visual.height < 100) {
        guideLines.y.push(top, top + visual.height / 2, top + visual.height);
        guideLines.boxes.y.push({
          start: top, end: top + visual.height,
          crossStart: left, crossEnd: left + visual.width,
        });
      }
    }

    if (drag.mode === 'move') {
      const snapped = snapPosition(
        drag.origX + dxPct,
        drag.origY + dyPct,
        drag.origW,
        drag.origH,
        2.2,
        { x: drag.origX, y: drag.origY },
        drag.origRotation,
        aspect,
        guideLines
      );
      // An equal-spacing rest marks both gap boundaries on
      // each side; an ordinary anchor snap marks one line.
      setSnapGuides({ x: snapped.guidesX, y: snapped.guidesY });
      drag.patch = { x: snapped.x, y: snapped.y };
    } else {
      const delta = resizeDeltaForRotation(dxPct, dyPct, drag.origRotation, aspect, drag.handle);
      // Shift keeps the layer's own shape while resizing, the
      // way every editor she knows behaves; without it the
      // drag stays free, exactly as before. Any of the four
      // corners or four edge midpoints can be dragged; the
      // opposite corner or edge holds, and an edge drag moves
      // only its own axis. Alt grows from the centre instead,
      // both sides at once, so a centred layer stays centred;
      // Shift+Alt keeps its shape about that centre. The
      // dragged edge also snaps to the align margin, the
      // frame edge and a neighbour layer's line, with the
      // guide drawn where the edge rests, the same magnet a
      // move drag already had.
      const origBounds = { x: drag.origX, y: drag.origY, width: drag.origW, height: drag.origH };
      // With Alt the handle follows the pointer and the
      // opposite side mirrors it, so the size changes by
      // twice the travel.
      const travel = e.altKey ? 2 : 1;
      const snapped = snapResizeBounds(
        origBounds,
        drag.origW + travel * delta.dw,
        drag.origH + travel * delta.dh,
        drag.origRotation,
        aspect,
        drag.handle,
        { centre: e.altKey, lockAspect: e.shiftKey, guides: guideLines }
      );
      // Both edges of a symmetric (Alt / Shift-edge) axis can
      // rest on a guide at once; draw every resting line, the
      // way an equal-spacing move already does.
      setSnapGuides({ x: snapped.guidesX, y: snapped.guidesY });
      if (e.altKey) {
        drag.patch = { x: snapped.x, y: snapped.y, width: snapped.width, height: snapped.height };
      } else {
        const anchor = anchoredResizePosition(
          origBounds,
          snapped.width, snapped.height, drag.origRotation, aspect, drag.handle
        );
        drag.patch = { x: anchor.x, y: anchor.y, width: snapped.width, height: snapped.height };
      }
    }
    setDragDraft({sceneId: drag.sceneId, elementId: drag.elementId, patch: drag.patch});
  };

  const finishElementPointer = (e: React.PointerEvent, commit: boolean) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragStateRef.current = null;
    setDragDraft(null);
    setSnapGuides({ x: [], y: [] });
    // Clicking again on an already-selected layer cycles selection
    // to the next layer underneath the same point, so every stacked
    // timeline layer is reachable on the stage itself.
    const press = pressRef.current; pressRef.current = null;
    if (commit && !readOnly && !drag.moved && drag.mode === 'move' && press?.wasSelected && drag.sceneId === scene.id) {
      const stage = stageRef.current; const rect = stage?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        const px = ((e.clientX - rect.left) / rect.width) * 100;
        const py = ((e.clientY - rect.top) / rect.height) * 100;
        const nextId = cycleSelectionAt(scene.elements, drag.elementId, px, py, rect.width / rect.height);
        if (nextId) onSelectElement(nextId);
      }
      return;
    }
    if (!commit || readOnly || !drag.moved || drag.sceneId !== scene.id) return;
    const current = scene.elements.find(item => item.id === drag.elementId);
    if (!current || current.locked) return;
    if (Object.entries(drag.patch).some(([key,value]) => current[key as keyof CanvasElement] !== value)) {
      onUpdateElement(current.id, drag.patch, true);
    }
  };

  const handleStageDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (readOnly) { e.dataTransfer.dropEffect = 'none'; return; }
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleStageDragLeave = () => {
    setIsDragOver(false);
  };

  const handleStageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (readOnly) return;
    const stage = stageRef.current;
    if (!stage) return;

    const rect = stage.getBoundingClientRect();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropExternalFiles) {
      const rawX = ((e.clientX - rect.left) / rect.width) * 100;
      const rawY = ((e.clientY - rect.top) / rect.height) * 100;
      onDropExternalFiles(e.dataTransfer.files, rawX, rawY);
      return;
    }

    const assetId = e.dataTransfer.getData('application/x-kinocraft-asset');
    const asset =
      customAssets.find((a) => a.id === assetId) ??
      getBuiltInAssetCatalog().find((a) => a.id === assetId);
    if (!asset) return;

    const dropped = droppedElementPosition(
      asset.elementTemplate.width,
      asset.elementTemplate.height,
      ((e.clientX - rect.left) / rect.width) * 100,
      ((e.clientY - rect.top) / rect.height) * 100,
      asset.elementTemplate.rotation ?? 0,
      rect.width / rect.height
    );
    onDropLibraryAsset(asset, dropped.x, dropped.y);
  };

  const stageAspectStyle =
    aspectRatio === '9:16'
      ? { aspectRatio: '9 / 16', height: '100%', maxHeight: '520px', maxWidth: '100%' }
      : aspectRatio === '4:5'
      ? { aspectRatio: '4 / 5', height: '100%', maxHeight: '510px', maxWidth: '100%' }
      : aspectRatio === '1:1'
      ? { aspectRatio: '1 / 1', height: '100%', maxHeight: '490px', maxWidth: '100%' }
      : { aspectRatio: '16 / 9', width: '100%', maxWidth: '780px', maxHeight: '100%' };

  const baseRefWidth = aspectRatio === '16:9' ? 1040 : aspectRatio === '9:16' ? 680 : 760;
  const textScale = Math.max(0.32, Math.min(1.1, stageWidthPx / baseRefWidth));

  const transitionDuration = getTransitionDuration(scene);
  const isInBridgeTransition =
    evaluated && previousScene !== null && transitionDuration > 0 && sceneLocalTime < transitionDuration;
  // First-scene entrance: export composites the full incoming
  // frame over black (slide/wipe/blur included), so preview must
  // render that same frame — opacity+scale only left slide/wipe
  // intros static in preview and sliding/clipped in export.
  const isInIntroTransition =
    evaluated && previousScene === null && transitionDuration > 0 && sceneLocalTime < transitionDuration;
  const bridgeFrames = isInBridgeTransition || isInIntroTransition
    ? computeBridgeTransitionFrames(scene.transition, sceneLocalTime / transitionDuration, scene.transitionSource==='smart'&&scene.transitionReason==='Documentary evidence surface reveal')
    : null;

  const sceneTransitionStyle: React.CSSProperties = bridgeFrames
    ? transitionLayerCss(bridgeFrames.incoming)
    : {};
  const outgoingBridgeStyle: React.CSSProperties = isInBridgeTransition && bridgeFrames
    ? transitionLayerCss(bridgeFrames.outgoing)
    : {};

  const camera = evaluated && scene.cameraMotion?.enabled ? cameraAtTime(scene.cameraMotion, sceneLocalTime, scene.duration) : undefined;
  const grade = evaluated ? cachedGradeFilter(project.colorGrade, scene.colorGrade) : 'none';
  const cameraTransform = (c: NonNullable<typeof camera>) => `translate3d(${(50-c.x)*stageWidthPx*c.zoom/100}px, ${(50-c.y)*stageHeightPx*c.zoom/100}px, 0) scale(${c.zoom})`;
  const layerTransformFor = (sc: Scene, cam: typeof camera, time: number, el: CanvasElement, x: number, y: number) => {
    if (!evaluated || (!cam && !el.layerLink)) return '';
    const cx = (x + el.width/2)*stageWidthPx/100, cy = (y + el.height/2)*stageHeightPx/100;
    const parts = [`translate(${-cx}px, ${-cy}px)`];
    if (cam) {
      const c = depthCamera(cam, layerDepthFactor(sc, el));
      parts.push(`translate(${stageWidthPx/2}px, ${stageHeightPx/2}px) scale(${c.zoom}) translate(${-c.x*stageWidthPx/100}px, ${-c.y*stageHeightPx/100}px)`);
    }
    if (el.layerLink) for (const p of linkedTransforms(sc, el, time, stageWidthPx, stageHeightPx, Math.min(stageWidthPx,stageHeightPx)/1080)) {
      parts.push(`translate(${p.x}px, ${p.y}px) rotate(${p.rotation}rad) scale(${p.scale}) translate(${-p.anchorX}px, ${-p.anchorY}px)`);
    }
    parts.push(`translate(${cx}px, ${cy}px)`);
    return parts.join(' ');
  };
  const layerTransform = (el: CanvasElement, x: number, y: number) => layerTransformFor(scene, camera, sceneLocalTime, el, x, y);
  // Outgoing bridge scene keeps its own camera end pose and grade in
  // export (drawProjectFrame draws it whole at its duration); preview
  // must hold the same pose or the scene snaps un-zoomed/ungraded the
  // frame the bridge starts.
  const previousCamera = evaluated && previousScene?.cameraMotion?.enabled
    ? cameraAtTime(previousScene.cameraMotion, previousScene.duration, previousScene.duration) : undefined;
  const previousGrade = evaluated && previousScene ? cachedGradeFilter(project.colorGrade, previousScene.colorGrade) : 'none';

  const sortedElements = useMemo(() => sortStageLayers(scene.elements), [scene.elements]);
  const sortedPreviousElements = useMemo(() => previousScene ? sortStageLayers(previousScene.elements) : [], [previousScene?.elements]);

  // The utility bar does not depend on playback time. Memoizing
  // its element keeps React from re-diffing (and the browser from
  // repainting) its inputs/buttons on every 60fps commit; only
  // the stage surface below updates per frame.
  const stageToolbar = useMemo(() => exportSize ? null : (
      <div className="hidden lg:flex px-2 lg:px-5 py-1 lg:py-2.5 border-b border-[#252A36] bg-[#13161D] flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-1 lg:gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor="project-title-input" className="sr-only">
            Project name
          </label>
          <input
            id="project-title-input"
            type="text"
            value={projectName}
            onChange={(e) => onChangeProjectName(e.target.value)}
            className="bg-transparent hover:bg-[#1B1F29] focus:bg-[#1B1F29] border border-transparent focus:border-[#FF5722] rounded-md px-2 py-1 text-sm font-medium text-[#F4F6F8] w-full lg:w-44 xl:w-56 min-h-[32px] truncate focus:outline-none transition-colors"
          />
          <span className="hidden sm:inline text-xs text-[#6B7486]" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs text-[#9AA3B2] whitespace-nowrap">
            {scene.title}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto lg:flex-wrap lg:overflow-visible">
          <div
            role="group"
            aria-label="Video aspect ratio"
            className="shrink-0 flex items-center bg-[#0F1115] border border-[#252A36] rounded-lg p-0.5"
          >
            {ASPECT_OPTIONS.map((opt) => {
              const active = aspectRatio === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAspectRatio(opt.id)}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded-md font-mono text-[11px] font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#252B39] text-[#F4F6F8]'
                      : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="shrink-0 flex items-center gap-1">
            <button type="button" onClick={() => { if (exactPreview) { setExactPreview(false); if (autoCameraPreview) setLayoutOverride(true); } else { setExactPreview(true); } }} disabled={isPlaying && (cameraActive || composerActive || gradeActive)} aria-pressed={exactPreview} title="Render preview — layers stay selectable and editable while paused" className={`px-2 py-2 rounded border text-[10px] ${exactPreview ? 'border-[#FF5722] text-[#FF6B3D]' : 'border-[#252A36] text-[#CBD5E1]'}`}>
              {isPlaying && (cameraActive || composerActive || gradeActive) ? 'Render preview active' : exactPreview ? 'Edit layout' : 'Render preview'}
            </button>
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo change"
              className="min-w-[42px] min-h-[42px] lg:min-w-[34px] lg:min-h-[34px] rounded-lg border border-[#252A36] bg-[#181C24] hover:border-[#3A4356] disabled:opacity-40 disabled:cursor-not-allowed text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo change"
              className="min-w-[42px] min-h-[42px] lg:min-w-[34px] lg:min-h-[34px] rounded-lg border border-[#252A36] bg-[#181C24] hover:border-[#3A4356] disabled:opacity-40 disabled:cursor-not-allowed text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleCaptions}
              aria-pressed={showCaptions}
              aria-label="Toggle video captions"
              title="Toggle captions"
              className={`min-w-[42px] min-h-[42px] lg:min-w-[34px] lg:min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                showCaptions
                  ? 'border-[#FF5722]/70 bg-[#FF5722]/15 text-[#FF6B3D]'
                  : 'border-[#252A36] bg-[#181C24] text-[#9AA3B2] hover:text-[#F4F6F8]'
              }`}
            >
              <Captions className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((prev) => !prev)}
              aria-pressed={showGrid}
              aria-label="Toggle alignment grid"
              title="Toggle alignment grid"
              className={`min-w-[42px] min-h-[42px] lg:min-w-[34px] lg:min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                showGrid
                  ? 'border-[#FF5722]/70 bg-[#FF5722]/15 text-[#FF6B3D]'
                  : 'border-[#252A36] bg-[#181C24] text-[#9AA3B2] hover:text-[#F4F6F8]'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSafeZones((prev) => !prev)}
              aria-pressed={showSafeZones}
              aria-label="Toggle social safe zone guides"
              title="Toggle social safe zones"
              className={`min-w-[42px] min-h-[42px] lg:min-w-[34px] lg:min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                showSafeZones
                  ? 'border-[#FF5722]/70 bg-[#FF5722]/15 text-[#FF6B3D]'
                  : 'border-[#252A36] bg-[#181C24] text-[#9AA3B2] hover:text-[#F4F6F8]'
              }`}
            >
              <Frame className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
  ), [exportSize, projectName, scene.title, aspectRatio, exactPreview, autoCameraPreview, isPlaying, cameraActive, composerActive, gradeActive, canUndo, canRedo, showCaptions, showGrid, showSafeZones, onChangeProjectName, onChangeAspectRatio, onToggleCaptions, onUndo, onRedo]);

  return (
    <section
      aria-label="Interactive Explainer Video Stage"
      className="flex-1 flex flex-col min-w-0 bg-[#0F1115] overflow-hidden"
    >
      {/* Compact Workspace Utility Bar */}
      {stageToolbar}
      {/* Stage Viewport Well */}
      <div
        className={exportSize ? "relative overflow-hidden" : "kc-mobile-stage-well flex-1 min-h-[160px] lg:min-h-[260px] flex items-center justify-center p-2 lg:p-6 overflow-hidden relative"}
        onClick={() => {
          if (readOnly) return;
          onSelectElement(null);
          setInlineEditingId(null);
        }}
      >
        <div
          ref={stageRef}
          data-testid="video-stage"
          data-element-count={scene.elements.length}
          data-aspect-ratio={aspectRatio}
          data-playing={isPlaying ? 'true' : 'false'}
          onDragOver={handleStageDragOver}
          onDragLeave={handleStageDragLeave}
          onDrop={handleStageDrop}
          style={{
            ...(exportSize ? {width:exportSize.width,height:exportSize.height,flexShrink:0} : {...stageAspectStyle,"--kc-ratio":previewSize.width/previewSize.height}),
            // Never an empty stage behind a moving frame: zoom/slide
            // transitions transform the whole scene layer, so whatever
            // sits behind it shows at the edges. That must be the
            // scene's own background, full-bleed — not bare black.
            backgroundColor: scene.backgroundColor,
            backgroundImage:
              scene.backgroundType === 'gradient' && scene.backgroundGradient
                ? scene.backgroundGradient
                : undefined,
          }}
          className={exportSize ? "relative overflow-hidden select-none" : `kc-mobile-stage relative rounded-sm lg:rounded-xl overflow-hidden shadow-2xl shadow-black/50 border transition-colors select-none ${
            isDragOver ? 'border-[#FF5722] ring-2 ring-[#FF5722]/40' : 'border-[#2D3444]'
          }`}
        >
          {/* Shared layout renderer: preview never covers it with an export canvas. */}
          {/* Outgoing Scene A Snapshot during Active Scene-Bridge Transition */}
          {isInBridgeTransition && previousScene && bridgeFrames && (
            <div
              aria-hidden="true"
              data-testid="bridge-outgoing-layer"
              className="absolute inset-0 pointer-events-none overflow-hidden"
              style={{
                backgroundColor: previousScene.backgroundColor,
                backgroundImage:
                  previousScene.backgroundType === 'gradient' && previousScene.backgroundGradient
                    ? previousScene.backgroundGradient
                    : undefined,
                ...outgoingBridgeStyle,
                filter: [outgoingBridgeStyle.filter, previousGrade === "none" ? undefined : previousGrade].filter(Boolean).join(" ") || undefined,
              }}
            >
              {previousCamera && <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{backgroundColor:previousScene.backgroundColor, backgroundImage:previousScene.backgroundType==='gradient'?previousScene.backgroundGradient:undefined,transform:cameraTransform(previousCamera)}} />}
              {previousScene.backgroundType === 'image' && previousScene.backgroundImage && (
                <>
                  <img
                    src={previousScene.backgroundImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                    style={previousCamera ? {transform:cameraTransform(previousCamera)} : undefined}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/45" />
                </>
              )}
              {sortedPreviousElements
                .filter((el) => !el.hidden && clipVisible(el, previousScene.duration, previousScene.duration))
                .map((el, paintIndex) => {
                  // Outgoing scene keeps living through the bridge: loop
                  // life and pose continue past its end instead of a frozen
                  // snapshot that jumps when the transition starts.
                  const contTime = outgoingBridgeMotionTime(previousScene.duration,sceneLocalTime,transitionDuration);
                  const clock = clipMotionClock(clipWindow(el,previousScene.duration),contTime);
                  const pose = motionPose(el,clock.time,clock.duration);
                  const anim = computeElementAnimationState({ ...el, opacity: pose.opacity },clock.time,clock.duration);
                  const fontCss = cachedLayerFont(el);
                  return (
                  <div
                    key={el.id}
                    style={{
                      left: 0, top: 0,
                      zIndex: stageLayerZIndex(paintIndex),
                      width: `${el.width}%`,
                      height: `${el.height}%`,
                      opacity: anim.opacity,
                      filter: anim.blurPx > 0.2 ? `blur(${anim.blurPx.toFixed(1)}px)` : undefined,
                      transform: `translate3d(${pose.x*stageWidthPx/100}px, ${pose.y*stageHeightPx/100}px, 0) ${layerTransformFor(previousScene, previousCamera, contTime, el, pose.x, pose.y)} translate3d(${anim.translateX}px, ${anim.translateY}px, 0) rotate(${pose.rotation + anim.rotationDelta}deg) scale(${anim.scale * pose.scale * (el.flipX ? -1 : 1)}, ${anim.scale * pose.scale * (el.flipY ? -1 : 1)})`,
                      willChange: layerIsAnimating(el, clock.time) ? 'transform, opacity' : undefined,
                      contain: el.type==='heading'||el.type==='body' ? 'layout style' : 'layout paint style',
                    }}
                    className={`absolute ${el.type==='heading'||el.type==='body' ? 'overflow-visible' : 'overflow-hidden'}`}
                  >
                    <div className={fontCss ? "kinocraft-layer-font contents" : "contents"} style={fontCss ? {"--layer-font-family":fontCss} as React.CSSProperties : undefined}>
                      {el.kinetic ? <KineticLayer el={el} time={contTime} editable={false} /> : (el.type==='heading'||el.type==='body') && cachedTypeMotion(el) ? <TypeMotionCanvas element={el} time={clock.time-Math.max(0,el.delay??0)} unit={Math.min(stageWidthPx,stageWidthPx*previewSize.height/previewSize.width)/1080} /> : <StageElementRenderer el={el} graphicTime={Math.max(0,clock.time-el.delay)} routeProgress={clock.duration>0?clock.time/clock.duration:1} displayText={anim.visibleTextLength !== undefined ? (el.text??'').slice(0, anim.visibleTextLength) : (el.text??'')} textScale={textScale} authoredStageWidth={stageWidthPx} authoredStageHeight={stageHeightPx} isEditing={false} onFinishEdit={()=>{}} />}
                    </div>
                  </div>
                  );
                })}
            </div>
          )}

          {/* Scene Elements Layer (plus incoming backdrop during bridge transition) */}
          <div
            className="absolute inset-0"
            style={{
              ...(isInBridgeTransition || isInIntroTransition
                ? {
                    backgroundColor: scene.backgroundColor,
                    backgroundImage:
                      scene.backgroundType === 'gradient' && scene.backgroundGradient
                        ? scene.backgroundGradient
                        : undefined,
                  }
                : {}),
              ...sceneTransitionStyle,
              willChange: evaluated && sceneTransitionStyle.transform ? 'transform' : undefined,
              contain: 'paint',
              filter: [sceneTransitionStyle.filter, grade === "none" ? undefined : grade].filter(Boolean).join(" ") || undefined,
            }}
          >
            {camera && <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{backgroundColor:scene.backgroundColor, backgroundImage:scene.backgroundType==='gradient'?scene.backgroundGradient:undefined,transform:cameraTransform(camera)}} />}
            {scene.backgroundType === 'image' && scene.backgroundImage && (
              <>
                <img
                  src={scene.backgroundImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  style={camera ? {transform:cameraTransform(camera)} : undefined}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/45 pointer-events-none"
                />
              </>
            )}
            {sortedElements
              // Paused editing shows every timeline layer: one whose
              // timing window is not at the playhead renders ghosted
              // below instead of vanishing from the stage. Playback
              // and export keep exact clip visibility.
              .filter((el) => !el.hidden && (readOnly && evaluated ? clipVisible(el, sceneLocalTime, scene.duration) : true))
              .map((sourceElement, paintIndex) => {
                const el = !readOnly && dragDraft?.sceneId === scene.id && dragDraft.elementId === sourceElement.id ? {...sourceElement,...dragDraft.patch} : sourceElement;
                const isSelected = selectedElementId === el.id && !readOnly;
                const window = clipWindow(el, scene.duration);
                // During a bridge the entrance is already underway as the
                // scene is revealed; starting it at zero under a dissolve
                // read as invisible-then-pop (transition not right).
                const clock = clipMotionClock(window,incomingBridgeMotionTime(sceneLocalTime,transitionDuration,isInBridgeTransition));
                const clipTime = clock.time;
                const outsideWindow = evaluated && !readOnly && !clipVisible(el, sceneLocalTime, scene.duration);
                const pose = evaluated && !outsideWindow && (!isSelected || strictTimingPreview || isPlaying) && !layoutOverride ? motionPose(el, clipTime, clock.duration) : {x:el.x,y:el.y,rotation:el.rotation??0,opacity:el.opacity,scale:1};
                const anim = evaluated && !outsideWindow && (!isSelected || strictTimingPreview || isPlaying)
                  ? computeElementAnimationState({...el, opacity:pose.opacity}, clipTime, clock.duration)
                  : { opacity: outsideWindow && !isSelected ? el.opacity * 0.35 : el.opacity, translateX: 0, translateY: 0, scale: 1, rotationDelta: 0, blurPx: 0, visibleTextLength: undefined };

                const rawText = el.text ?? '';
                const displayText =
                  anim.visibleTextLength !== undefined
                    ? rawText.slice(0, anim.visibleTextLength)
                    : rawText;

                const rot = pose.rotation + anim.rotationDelta;
                const fontCss = cachedLayerFont(el);

                return (
                  <div
                    key={el.id}
                    data-testid={`stage-element-${el.id}`}
                    role={readOnly ? undefined : "button"}
                    tabIndex={readOnly ? -1 : 0}
                    aria-label={`${el.label}: ${el.text || el.type}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!readOnly) onSelectElement(el.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (
                        !readOnly && !el.locked &&
                        el.type !== 'image' &&
                        el.type !== 'shape' &&
                        el.type !== 'graphic-shape' &&
                        el.type !== 'pattern-visual' && el.type !== 'animated-graphic'
                      ) {
                        setInlineEditingId(el.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!readOnly && (e.key === 'Delete' || e.key === 'Backspace')) {
                        if (inlineEditingId !== el.id && !el.locked) {
                          e.preventDefault();
                          onDeleteElement(el.id);
                        }
                      }
                    }}
                    onPointerDown={(e) => handleElementPointerDown(e, el, 'move')}
                    onPointerMove={handleElementPointerMove}
                    onPointerUp={e => finishElementPointer(e, true)}
                     onPointerCancel={e => finishElementPointer(e, false)}
                     onLostPointerCapture={e => finishElementPointer(e, false)}
                    style={{
                      // Smoothness: during playback position by transform
                      // only (no per-frame left/top layout thrash).
                      left: evaluated ? 0 : `${pose.x}%`,
                      top: evaluated ? 0 : `${pose.y}%`,
                      width: `${el.width}%`,
                      height: `${el.height}%`,
                      zIndex: stageLayerZIndex(paintIndex),
                      opacity: anim.opacity,
                      filter: anim.blurPx > 0.2 ? `blur(${anim.blurPx.toFixed(1)}px)` : undefined,
                      transform: `${evaluated ? `translate3d(${pose.x*stageWidthPx/100}px, ${pose.y*stageHeightPx/100}px, 0) ` : ''}${layerTransform(el, pose.x, pose.y)} translate3d(${anim.translateX}px, ${anim.translateY}px, 0) rotate(${rot}deg) scale(${anim.scale * pose.scale * (el.flipX ? -1 : 1)}, ${anim.scale * pose.scale * (el.flipY ? -1 : 1)})`,
                      backfaceVisibility: 'hidden',
                      // Only genuinely animating layers get a compositor
                      // layer; static layers stay in the shared raster.
                      willChange: isPlaying && layerIsAnimating(el, clipTime) ? 'transform, opacity' : undefined,
                      contain: readOnly ? (el.type==='heading'||el.type==='body' ? 'layout style' : 'layout paint style') : undefined,
                      // Decorative overlays never block the real
                      // layers under them while editing.
                      pointerEvents: !readOnly && isDecorativeOverlay(el) && !isSelected ? 'none' : undefined,
                      outline: outsideWindow && !isSelected ? '1px dashed rgba(255,255,255,.45)' : undefined,
                      outlineOffset: outsideWindow && !isSelected ? '-1px' : undefined,
                      touchAction: 'none',
                    }}
                    className={`absolute rounded-lg ${evaluated ? '' : 'transition-shadow'} ${
                      readOnly || el.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isSelected
                        ? 'ring-2 ring-[#FF5722] ring-offset-1 ring-offset-[#0F1115]'
                        : readOnly ? '' : 'hover:ring-1 hover:ring-white/35'
                    }`}
                  >
                    <div className={fontCss ? "kinocraft-layer-font contents" : "contents"} style={fontCss ? { "--layer-font-family": fontCss } as React.CSSProperties : undefined}>
                    {el.kinetic ? <KineticLayer el={el} time={sceneLocalTime} editable={isSelected && !readOnly && !isPlaying} onUpdate={onUpdateElement} /> : evaluated && (!isSelected || strictTimingPreview || isPlaying) && (readOnly || inlineEditingId !== el.id) && (el.type==='heading'||el.type==='body') && cachedTypeMotion(el) ? <TypeMotionCanvas element={el} time={clipTime-Math.max(0,el.delay??0)} unit={Math.min(stageWidthPx,stageWidthPx*previewSize.height/previewSize.width)/1080} /> : <StageElementRenderer
                      el={el}
                      graphicTime={Math.max(0, clipTime - el.delay)}
                      routeProgress={evaluated&&clock.duration>0?clipTime/clock.duration:1}
                      displayText={displayText}
                      textScale={textScale}
                      authoredStageWidth={stageWidthPx}
                      authoredStageHeight={stageHeightPx}
                      isEditing={!readOnly && inlineEditingId === el.id}
                      onFinishEdit={(nextText) => {
                        onUpdateElement(el.id, { text: nextText }, true);
                        setInlineEditingId(null);
                      }}
                    />}
                    </div>

                    {isSelected && (
                      <>
                        {el.locked ? (
                          <span
                            aria-label={`${el.label} is locked`}
                            className="absolute -top-3.5 -right-2.5 w-6 h-6 rounded-full bg-[#1C202B] border border-[#F59E0B] text-[#F59E0B] flex items-center justify-center shadow-md z-20"
                          >
                            <Lock className="w-3 h-3" />
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={`Delete ${el.label}`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteElement(el.id);
                              }}
                              className="absolute -top-3.5 right-3 w-6 h-6 rounded-full bg-[#1C202B] border border-[#3A4356] hover:bg-[#DC2626] hover:border-[#DC2626] text-white flex items-center justify-center shadow-md cursor-pointer z-20"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>

                            {([
                              ['top-left', '-top-1.5 -left-1.5 cursor-nwse-resize'],
                              ['top', '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize'],
                              ['top-right', '-top-1.5 -right-1.5 cursor-nesw-resize'],
                              ['right', 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize'],
                              ['bottom-right', '-bottom-1.5 -right-1.5 cursor-nwse-resize'],
                              ['bottom', '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize'],
                              ['bottom-left', '-bottom-1.5 -left-1.5 cursor-nesw-resize'],
                              ['left', 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize'],
                            ] as [ResizeHandle, string][]).map(([handle, placement]) => (
                              <div
                                key={handle}
                                role="slider"
                                title="Drag to resize · hold Shift to keep shape · hold Alt to grow from centre"
                                aria-label={`Resize ${el.label} from ${handle.replace('-', ' ')}`}
                                aria-valuenow={Math.round(handle === 'top' || handle === 'bottom' ? el.height : el.width)}
                                tabIndex={0}
                                onPointerDown={(e) => handleElementPointerDown(e, el, 'resize', handle)}
                                onPointerMove={handleElementPointerMove}
                                onPointerUp={e => finishElementPointer(e, true)}
                       onPointerCancel={e => finishElementPointer(e, false)}
                       onLostPointerCapture={e => finishElementPointer(e, false)}
                                className={`absolute ${placement} w-3.5 h-3.5 rounded-sm bg-[#FF5722] border-2 border-white z-20`}
                              />
                            ))}
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
          </div>

          {bridgeFrames && bridgeFrames.blackOverlayOpacity > 0.01 && (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-black pointer-events-none z-30"
              style={{ opacity: bridgeFrames.blackOverlayOpacity }}
            />
          )}

          {!readOnly && showGrid && (
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-35">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-[#FF5722]/25" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-[#FF5722]/25" />
            </div>
          )}

          {showCaptions && (captionRowsMatch ? Boolean(rowCaption?.text.trim()) : Boolean(scene.caption.trim()) && (!scene.captionWindow || (captionTime >= sceneCaptionTiming(scene).start && captionTime < sceneCaptionTiming(scene).end))) && (
            <CaptionRenderer
              caption={rowCaption ? rowCaption.text : scene.caption}
              sceneId={scene.id}
              sceneDuration={rowCaption ? rowCaption.duration : sceneCaptionTiming(scene).duration}
              localTime={rowCaption ? rowCaption.time : scene.captionWindow ? captionTime - sceneCaptionTiming(scene).start : (evaluated || captionStyle.lyricMotion) ? captionTime : Math.min(scene.duration * 0.32, Math.max(0.25, captionTime))}
              styleConfig={scene.lyricMotion && captionStyle.lyricMotion
                ? { ...captionStyle, lyricMotion: { ...captionStyle.lyricMotion, ...scene.lyricMotion } }
                : captionStyle}
              manualHighlights={rowCaption ? rowCaption.highlights : scene.captionHighlightedWords}
              // Real Whisper/SRT onsets from the voiceover cues, so
              // the karaoke highlight follows the spoken word instead
              // of estimated timing. Playback/exact preview only: the
              // paused editing preview keeps estimated timing so the
              // caption never vanishes from under her while she edits.
              wordTimes={!evaluated
                ? undefined
                : rowCaption
                  ? rowCaption.wordTimes ?? captionWordTimesForScene(
                      project.voiceover?.subtitleCues,
                      rowCaption.text,
                      projectTime - captionTime + rowCaption.startSec,
                      rowCaption.duration,
                      0,
                    )
                  : captionWordTimesForScene(
                      project.voiceover?.subtitleCues,
                      scene.caption,
                      projectTime - captionTime,
                      scene.duration,
                      sceneCaptionTiming(scene).start,
                    )}
              stageWidthPx={stageWidthPx}
              isPlaying={isPlaying}
            />
          )}

          {!readOnly && snapGuides.x.map((guide) => (
            <div
              key={`snap-x-${guide}`}
              aria-hidden="true"
              className="absolute top-0 bottom-0 w-px bg-[#FF5722] pointer-events-none z-40"
              style={{ left: `${guide}%` }}
            />
          ))}
          {!readOnly && snapGuides.y.map((guide) => (
            <div
              key={`snap-y-${guide}`}
              aria-hidden="true"
              className="absolute left-0 right-0 h-px bg-[#FF5722] pointer-events-none z-40"
              style={{ top: `${guide}%` }}
            />
          ))}

          {!readOnly && showSafeZones && (
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-40">
              <div className="absolute inset-x-[8%] top-[10%] bottom-[18%] border border-dashed border-[#FF5722]/75 rounded-md" />
              <span className="absolute top-[11%] left-[10%] text-[10px] font-mono text-[#FF6B3D] bg-[#0F1115]/80 px-1.5 py-0.5 rounded">
                Social Safe Zone
              </span>
            </div>
          )}

          {!readOnly && isDragOver && (
            <div className="absolute inset-0 bg-[#FF5722]/10 flex items-center justify-center pointer-events-none z-50">
              <span className="px-3 py-1.5 rounded-lg bg-[#0F1115]/90 border border-[#FF5722] text-xs font-medium text-white">
                Drop asset on canvas
              </span>
            </div>
          )}
        </div>
      </div>
      {!exportSize&&<div className="lg:hidden shrink-0 h-12 flex items-center justify-between px-3 gap-2 bg-[#101216] border-t border-white/5">
        <select aria-label="Mobile video aspect ratio" value={aspectRatio} onChange={e=>onChangeAspectRatio(e.target.value as AspectRatio)} className="h-10 px-2 bg-[#1A1D23] rounded-lg border border-white/10 text-xs font-medium">{ASPECT_OPTIONS.map(opt=><option key={opt.id} value={opt.id}>{opt.label}</option>)}</select>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Undo mobile change" onClick={onUndo} disabled={!canUndo} className="w-10 h-10 grid place-items-center rounded-lg disabled:opacity-25 active:bg-white/10"><Undo2 className="w-5 h-5"/></button>
          <button type="button" aria-label="Redo mobile change" onClick={onRedo} disabled={!canRedo} className="w-10 h-10 grid place-items-center rounded-lg disabled:opacity-25 active:bg-white/10"><Redo2 className="w-5 h-5"/></button>
        </div>
        <button type="button" aria-label="Preview settings" onClick={()=>stageSettings.current?.showModal()} className="h-10 px-2 text-xs text-[#CBD5E1] flex gap-1.5 items-center rounded-lg active:bg-white/10"><Grid3X3 className="w-4 h-4"/>View</button>
        <dialog ref={stageSettings} className="m-auto w-[min(340px,calc(100%_-_24px))] rounded-2xl border border-white/15 bg-[#191D24] text-white p-4 backdrop:bg-black/70">
          <div className="flex items-center justify-between mb-3"><h2 className="font-semibold">Preview settings</h2><button type="button" className="min-h-11 px-3 text-sm" onClick={()=>stageSettings.current?.close()}>Done</button></div>
          <div className="grid gap-2">
            <button type="button" disabled={isPlaying&&(cameraActive||composerActive||gradeActive)} aria-pressed={exactPreview} onClick={()=>{if(exactPreview){setExactPreview(false);if(autoCameraPreview)setLayoutOverride(true);}else setExactPreview(true);}} className="min-h-11 text-left px-3 rounded-lg bg-white/5">Render preview: {exactPreview?'On':'Off'}</button>
            <button type="button" aria-pressed={showCaptions} onClick={onToggleCaptions} className="min-h-11 text-left px-3 rounded-lg bg-white/5">Captions: {showCaptions?'On':'Off'}</button>
            <button type="button" aria-pressed={showGrid} onClick={()=>setShowGrid(v=>!v)} className="min-h-11 text-left px-3 rounded-lg bg-white/5">Alignment grid: {showGrid?'On':'Off'}</button>
            <button type="button" aria-pressed={showSafeZones} onClick={()=>setShowSafeZones(v=>!v)} className="min-h-11 text-left px-3 rounded-lg bg-white/5">Safe zones: {showSafeZones?'On':'Off'}</button>
          </div>
        </dialog>
      </div>}
    </section>
  );
}

interface StageElementRendererProps {
  el: CanvasElement;
  graphicTime: number;
  routeProgress?:number;
  displayText: string;
  textScale: number;
  authoredStageWidth?:number;
  authoredStageHeight?:number;
  isEditing: boolean;
  onFinishEdit: (nextText: string) => void;
}

function SlotVideo({url,time,documentary,style}:{url:string;time:number;documentary?:DocumentaryMediaSource;style?:React.CSSProperties}) {
 const ref=useRef<HTMLVideoElement>(null);
 const sync=()=>{const video=ref.current;if(!video||!Number.isFinite(video.duration))return;const t=documentary?documentarySourceTime(documentary,time,video.duration):Math.max(0,Math.min(video.duration-.02,time));if(Math.abs(video.currentTime-t)>(documentary?.kind==='video' ? .001 : .02))video.currentTime=t;};
 useEffect(sync,[url,time,documentary]);
 return <video ref={ref} src={url} muted playsInline preload="auto" onLoadedData={sync} style={style} className={style?"pointer-events-none":"w-full h-full object-cover pointer-events-none"}/>;
}
function DocumentarySlot({el,time,stageWidth,stageHeight}:{el:CanvasElement;time:number;stageWidth?:number;stageHeight?:number}) {
 const source=el.documentaryMedia!;
 const boxRatio=stageWidth&&stageHeight?el.width*stageWidth/(el.height*stageHeight):source.width*source.crop.width/(source.height*source.crop.height);
 const {outer,inner}=documentaryCoverGeometry(source,boxRatio);
 const styleFor=(b:{x?:number;y?:number;left:number;top:number;width:number;height:number}):React.CSSProperties=>({position:'absolute',left:b.left+'%',top:b.top+'%',width:b.width+'%',height:b.height+'%',maxWidth:'none',maxHeight:'none'});
 return <div className="absolute inset-0 overflow-hidden pointer-events-none"><div style={styleFor(outer)} className="overflow-hidden">
  {el.mediaKind==='video'?<SlotVideo url={el.imageUrl!} time={time} documentary={source} style={styleFor(inner)}/>:<img src={el.imageUrl} alt={el.label} style={styleFor(inner)} className="pointer-events-none"/>}
 </div></div>;
}

const StageElementRenderer = React.memo(function StageElementRenderer({
  el,
  displayText,
  graphicTime,
  routeProgress,
  textScale,
  authoredStageWidth,
  authoredStageHeight,
  isEditing,
  onFinishEdit,
}: StageElementRendererProps) {
  const [draft, setDraft] = useState(el.text ?? '');
  const exactText=authoredStageWidth!==undefined&&authoredStageHeight!==undefined&&(el.type==='heading'||el.type==='body');
  const metricText=exactText&&isNarratedMetricText(el);
  const [fontEpoch,setFontEpoch]=useState(0);
  useEffect(()=>{
    if(!metricText||typeof document==='undefined'||!document.fonts)return;
    let active=true;
    const ready=()=>{if(active)setFontEpoch(v=>v+1);};
    void document.fonts.ready.then(ready);
    document.fonts.addEventListener('loadingdone',ready);
    return ()=>{active=false;document.fonts.removeEventListener('loadingdone',ready);};
  },[metricText,el.fontFamily,el.fontWeight]);
  const authoredFontPx=useMemo(()=>{
    if(!exactText)return undefined;
    const nominal=nativeLayerFontPx(el.fontSize,authoredStageWidth!,authoredStageHeight!);
    if(!metricText||typeof document==='undefined')return nominal;
    const ctx=document.createElement('canvas').getContext('2d');
    return ctx?metricFontAtScale(ctx,el,el.text??'',Math.min(authoredStageWidth!,authoredStageHeight!)/1080,authoredStageWidth!*el.width/100):nominal;
  },[exactText,metricText,authoredStageWidth,authoredStageHeight,el.fontSize,el.width,el.type,el.label,el.text,el.fontFamily,el.fontWeight,el.textCase,el.letterSpacing,fontEpoch]);

  useEffect(() => {
    setDraft(el.text ?? '');
  }, [el.text, isEditing]);

  if (isEditing) {
    return (
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onFinishEdit(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onFinishEdit(draft);
          }
          if (e.key === 'Escape') {
            onFinishEdit(el.text ?? '');
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ fontSize: `${Math.max(12, Math.round(el.fontSize * textScale))}px`, color: el.color }}
        className="w-full h-full bg-[#0F1115]/80 rounded-lg p-2 resize-none outline-none border border-[#FF5722]"
      />
    );
  }

  switch (el.type) {
    case 'heading':
      return (
        <div className="w-full h-full flex items-start overflow-visible">
          <p
            style={{
              color: el.color,
              fontSize: `${authoredFontPx??Math.max(12, Math.round(el.fontSize * textScale))}px`,
              fontFamily:exactText?layerFontCss(el):undefined,
              lineHeight: resolvedLayerLineHeight(el),
              fontWeight: el.fontWeight,
              textAlign: el.textAlign,
              width: el.textAlign&&el.textAlign!=='left'?'100%':undefined,
              textTransform: exactText?undefined:el.textCase === 'title' ? 'capitalize' : el.textCase,
              letterSpacing: exactText?`${resolvedLayerLetterSpacing(el)}em`:el.letterSpacing !== undefined ? `${el.letterSpacing}em` : undefined,
              whiteSpace:metricText?'nowrap':undefined,
              textShadow: exactText?'none':'0 3px 22px rgba(0,0,0,.55), 0 1px 4px rgba(0,0,0,.6)',
            }}
            className={exactText?"font-display font-bold":"font-display font-bold tracking-tight text-balance"}
          >
            {exactText?applyLayerTextCase(el,displayText):displayText}
          </p>
        </div>
      );

    case 'body':
      return (
        <div className="w-full h-full flex items-start overflow-visible">
          <p
            style={{
              color: el.color,
              fontSize: `${authoredFontPx??Math.max(11, Math.round(el.fontSize * textScale))}px`,
              fontFamily:exactText?layerFontCss(el):undefined,
              lineHeight: resolvedLayerLineHeight(el),
              fontWeight: el.fontWeight,
              textAlign: el.textAlign,
              width: el.textAlign&&el.textAlign!=='left'?'100%':undefined,
              textTransform: exactText?undefined:el.textCase === 'title' ? 'capitalize' : el.textCase,
              letterSpacing: exactText?`${resolvedLayerLetterSpacing(el)}em`:el.letterSpacing !== undefined ? `${el.letterSpacing}em` : undefined,
            }}
            className="font-normal"
          >
            {exactText?applyLayerTextCase(el,displayText):displayText}
          </p>
        </div>
      );

    case 'callout':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1E232E' }}
          className="w-full h-full rounded-xl border border-white/12 px-3 py-2 flex items-center gap-2.5 overflow-hidden"
        >
          {el.lucideIconName && (
            <div
              style={{ backgroundColor: `${el.color}20`, borderColor: `${el.color}40` }}
              className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
            >
              <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p
              style={{
                color: el.color,
                fontSize: `${Math.max(11, Math.round(el.fontSize * textScale))}px`,
              }}
              className="font-display font-semibold leading-tight truncate"
            >
              {displayText}
            </p>
            {el.subtext && (
              <p
                style={{ fontSize: `${Math.max(9.5, Math.round(el.fontSize * 0.72 * textScale))}px` }}
                className="text-white/80 mt-0.5 leading-snug line-clamp-2"
              >
                {el.subtext}
              </p>
            )}
          </div>
        </div>
      );

    case 'metric':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-center overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{
                color: el.color,
                fontSize: `${Math.max(18, Math.round(el.fontSize * textScale))}px`,
              }}
              className="font-mono font-bold tabular-nums leading-none truncate"
            >
              {el.accentValue || '+100%'}
            </span>
            {el.lucideIconName && (
              <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5 shrink-0 opacity-85" />
            )}
          </div>
          <span
            style={{ fontSize: `${Math.max(11, Math.round(18 * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] mt-1.5 leading-tight truncate"
          >
            {displayText}
          </span>
          {el.subtext && (
            <span
              style={{ fontSize: `${Math.max(9, Math.round(13 * textScale))}px` }}
              className="text-[#9AA3B2] mt-0.5 truncate"
            >
              {el.subtext}
            </span>
          )}
        </div>
      );

    case 'stat-pair':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29' }}
          className="w-full h-full rounded-xl border border-white/10 p-2.5 flex flex-col justify-between gap-2 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * 0.85 * textScale))}px` }}
              className="font-display font-semibold text-[#F4F6F8] truncate"
            >
              {displayText}
            </span>
            {el.lucideIconName && (
              <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4 shrink-0" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
            <div className="rounded-lg bg-white/6 px-2.5 py-1.5 flex flex-col justify-center overflow-hidden">
              <span className="text-[9px] text-[#9AA3B2]">Baseline</span>
              <span
                style={{ fontSize: `${Math.max(11, Math.round(18 * textScale))}px` }}
                className="font-mono font-semibold text-[#CBD5E1] truncate tabular-nums"
              >
                {el.subtext || 'Old'}
              </span>
            </div>
            <div
              style={{ backgroundColor: `${el.color}24`, borderColor: `${el.color}70` }}
              className="rounded-lg border px-2.5 py-1.5 flex flex-col justify-center overflow-hidden"
            >
              <span className="text-[9px] text-white/75">Target</span>
              <span
                style={{ color: el.color, fontSize: `${Math.max(11, Math.round(18 * textScale))}px` }}
                className="font-mono font-bold truncate tabular-nums"
              >
                {el.accentValue || '+90%'}
              </span>
            </div>
          </div>
        </div>
      );

    case 'step-badge':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1D222D' }}
          className="w-full h-full rounded-xl border border-white/10 px-2.5 flex items-center gap-2 overflow-hidden"
        >
          <span
            style={{
              backgroundColor: el.color,
              fontSize: `${Math.max(9, Math.round(14 * textScale))}px`,
            }}
            className="px-1.5 py-0.5 rounded-md text-white font-mono font-bold tabular-nums shrink-0"
          >
            {el.accentValue || '01'}
          </span>
          <span
            style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate flex-1"
          >
            {displayText}
          </span>
          {el.lucideIconName && (
            <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4 shrink-0" />
          )}
        </div>
      );

    case 'chart': {
      const values = el.chartValues ?? [34, 52, 74, 96];
      const labels = el.chartLabels ?? ['W1', 'W2', 'W3', 'W4'];
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1A1F29' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-between overflow-hidden"
        >
          <span
            style={{ fontSize: `${Math.max(11, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate"
          >
            {displayText}
          </span>
          <div className="flex-1 flex items-end gap-2 pt-2 min-h-0">
            {values.map((v, idx) => (
              <div key={idx} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                <div
                  style={{
                    height: `${Math.max(10, Math.min(100, v))}%`,
                    backgroundColor: idx === values.length - 1 ? el.color : 'rgba(244,246,248,0.2)',
                  }}
                  className="w-full rounded-t-md transition-all"
                />
                <span className="font-mono text-[10px] text-[#9AA3B2] tabular-nums">
                  {labels[idx] ?? idx + 1}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'funnel-chart': {
      const vals = el.chartValues ?? [100, 62, 28];
      const labels = el.chartLabels ?? ['Views', 'Trials', 'Paid'];
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1A1F29' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-between gap-1.5 overflow-hidden"
        >
          <span
            style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate"
          >
            {displayText}
          </span>
          <div className="flex-1 flex flex-col justify-center gap-1.5 min-h-0">
            {vals.slice(0, 4).map((v, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="text-[10px] text-[#CBD5E1] w-16 truncate shrink-0">
                  {labels[idx] ?? `Stage ${idx + 1}`}
                </span>
                <div className="flex-1 h-3 rounded-md bg-white/10 overflow-hidden">
                  <div
                    style={{
                      width: `${Math.max(10, Math.min(100, v))}%`,
                      backgroundColor: el.color,
                      opacity: 1 - idx * 0.2,
                    }}
                    className="h-full rounded-md"
                  />
                </div>
                <span className="font-mono text-[10px] text-[#9AA3B2] tabular-nums w-8 text-right shrink-0">
                  {Math.round(v)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'device-frame':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#0F1115' }}
          className="w-full h-full rounded-[22px] border-[3px] border-[#3A4356] p-2 flex flex-col overflow-hidden"
        >
          <div className="w-2 h-2 rounded-full bg-[#2A303E] mx-auto mb-2 shrink-0" />
          <div
            style={{ backgroundColor: el.color }}
            className="rounded-xl p-2 text-white shrink-0 flex items-center gap-1.5"
          >
            {el.lucideIconName && (
              <MemoLucideIconRenderer name={el.lucideIconName} color="#FFFFFF" className="w-4 h-4 shrink-0" />
            )}
            <p
              style={{ fontSize: `${Math.max(9.5, Math.round(el.fontSize * textScale))}px` }}
              className="font-display font-bold leading-tight truncate"
            >
              {displayText}
            </p>
          </div>
          <div className="mt-2 flex-1 rounded-xl bg-[#181C24] border border-white/8 p-2 flex flex-col justify-between overflow-hidden">
            <p
              style={{ fontSize: `${Math.max(9, Math.round(14 * textScale))}px` }}
              className="text-[#CBD5E1] leading-snug"
            >
              {el.subtext || 'Touch-ready mobile preview'}
            </p>
            <div className="space-y-1.5">
              <div className="h-1.5 w-3/4 rounded bg-white/15" />
              <div className="h-1.5 w-1/2 rounded bg-white/10" />
            </div>
          </div>
        </div>
      );

    case 'browser-card':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#161A23' }}
          className="w-full h-full rounded-xl border border-white/12 flex flex-col overflow-hidden"
        >
          <div className="px-2.5 py-1.5 bg-[#1F2532] border-b border-white/10 flex items-center gap-1.5 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#EF4444]/85" />
            <span className="w-2 h-2 rounded-full bg-[#F59E0B]/85" />
            <span className="w-2 h-2 rounded-full bg-[#10B981]/85" />
            <span className="ml-1.5 px-2 py-0.5 rounded bg-[#0F1115] font-mono text-[9px] text-[#9AA3B2] truncate flex-1">
              {el.accentValue || 'app.kinocraft.io'}
            </span>
          </div>
          <div className="p-3 flex-1 flex flex-col justify-between overflow-hidden">
            <div className="flex items-center gap-2">
              {el.lucideIconName && (
                <div
                  style={{ backgroundColor: `${el.color}20` }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                >
                  <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <p
                  style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
                  className="font-display font-semibold text-[#F4F6F8] truncate"
                >
                  {displayText}
                </p>
                {el.subtext && (
                  <p className="text-[10px] text-[#9AA3B2] truncate">{el.subtext}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-2">
              <div className="h-5 rounded bg-white/6" />
              <div className="h-5 rounded bg-white/10" />
              <div style={{ backgroundColor: `${el.color}38` }} className="h-5 rounded" />
            </div>
          </div>
        </div>
      );

    case 'chat-bubble':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29', borderColor: `${el.color}66` }}
          className="w-full h-full rounded-2xl border p-3 flex flex-col justify-between overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-[#CBD5E1] truncate">
              {el.subtext || 'Verified Creator'}
            </span>
            <span
              style={{ color: el.color }}
              className="font-mono text-[10px] font-bold shrink-0"
            >
              {el.accentValue || '5.0 ★'}
            </span>
          </div>
          <p
            style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
            className="text-[#F4F6F8] leading-snug line-clamp-3 mt-1"
          >
            "{displayText}"
          </p>
        </div>
      );

    case 'shape':
      if (el.particleForge) return <ParticleCanvas settings={el.particleForge} time={graphicTime} />;
      if(el.shapeKind!=='arrow')return <div className="w-full h-full" style={{backgroundColor:el.color,borderRadius:el.shapeKind==='circle'?'50%':4}}/>;
      return (
        <div className="w-full h-full flex items-center justify-center">
          <MemoGraphicShapeSvg kind="arrow-right" color={el.color} />
        </div>
      );

    case 'graphic-shape':
      return (
        <div
          style={{
            backgroundColor: el.badgeStyle === 'card' ? el.bgColor || '#1B1F29' : 'transparent',
            borderColor: el.badgeStyle === 'card' ? `${el.color}66` : 'transparent',
          }}
          className="w-full h-full rounded-xl border p-2 flex items-center justify-center"
        >
          <MemoGraphicShapeSvg
            kind={el.graphicShapeKind || 'arrow-right'}
            color={el.color}
            secondaryColor={el.secondaryColor || '#F4F6F8'}
          />
        </div>
      );

    case 'image':
      if(el.vectorForge&&(!el.reservedMedia||!el.imageUrl)) {
        if(el.routeReveal){
          const doc=routeRevealDocument(el.vectorForge,el.routeReveal,routeProgress??1);
          return doc?<svg data-route-reveal={el.id} viewBox={doc.viewBox.join(' ')} preserveAspectRatio="xMidYMid meet" className="w-full h-full pointer-events-none" aria-label={el.label}>{doc.paths.map((p,i)=><path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} opacity={p.opacity} strokeLinejoin="round" strokeLinecap="round"/>)}</svg>:null;
        }
        const fraction=documentaryRevealFraction(el.documentaryAnnotation,graphicTime),remaining=(1-fraction)*100;
        const reveal=el.documentaryAnnotation?.reveal;
        const style=reveal?{clipPath:reveal.direction==='rtl'?`inset(0 0 0 ${remaining}%)`:`inset(0 ${remaining}% 0 0)`}:undefined;
        return <img src={cachedVectorUrl(el.vectorForge)} alt={el.label} style={style} className="w-full h-full object-contain pointer-events-none"/>;
      }
      if(el.reservedMedia&&el.documentaryMedia&&el.imageUrl)return <DocumentarySlot el={el} time={graphicTime} stageWidth={authoredStageWidth} stageHeight={authoredStageHeight}/>;
      if(el.reservedMedia)return el.imageUrl ? el.mediaKind==='video'?<SlotVideo url={el.imageUrl} time={graphicTime}/>:<img src={el.imageUrl} alt={el.label} className="w-full h-full object-cover pointer-events-none"/> : <div className="w-full h-full border-2 border-dashed border-[#FF8059]/90 flex items-center justify-center overflow-hidden text-center pointer-events-none" aria-label={el.label}><div className="px-1 max-w-full"><span className="block font-mono uppercase font-semibold text-[#FF8059]" style={{fontSize:Math.max(9,Math.round(15*textScale))}}>Add {el.reservedMedia.kind}</span><span className="block font-semibold leading-tight break-words text-[#FF8059]" style={{fontSize:Math.max(11,Math.round(24*textScale))}}>{el.reservedMedia.subject}</span></div></div>;
      if(el.diagram&&el.imageUrl) return <img src={el.imageUrl} alt={el.label} className={`w-full h-full ${el.fullBleed?'object-cover':el.diagramFit==='fill'&&el.vectorGraphic?'object-fill':'object-contain'} pointer-events-none`} />;
      return (
        <div className="w-full h-full rounded-xl overflow-hidden border border-white/12 bg-[#1B1F29]">
          {el.imageUrl ? (
            <img
              src={el.imageUrl}
              alt={el.label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover pointer-events-none"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-[#9AA3B2]">
              {el.label}
            </div>
          )}
        </div>
      );

    case 'donut-chart': {
      const pct = Math.min(100, Math.max(5, el.chartValues?.[0] ?? 86));
      const r = 34;
      const circ = 2 * Math.PI * r;
      const offset = circ * (1 - pct / 100);
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#171E20' }}
          className="w-full h-full rounded-xl border border-white/10 p-2.5 flex flex-col items-center justify-center gap-1 overflow-hidden"
        >
          <div className="relative flex-1 min-h-0 aspect-square flex items-center justify-center">
            <svg viewBox="0 0 88 88" className="w-full h-full">
              <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(244,246,248,0.14)" strokeWidth="8" />
              <circle
                cx="44"
                cy="44"
                r={r}
                fill="none"
                stroke={el.color}
                strokeWidth="8"
                strokeDasharray={circ}
                strokeDashoffset={offset}
                strokeLinecap="round"
                transform="rotate(-90 44 44)"
              />
            </svg>
            <span
              style={{ fontSize: `${Math.max(12, Math.round(el.fontSize * 0.68 * textScale))}px` }}
              className="absolute font-mono font-bold text-[#F4F6F8] tabular-nums"
            >
              {el.accentValue || `${pct}%`}
            </span>
          </div>
          <span
            style={{ fontSize: `${Math.max(10, Math.round(16 * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate max-w-full"
          >
            {displayText}
          </span>
        </div>
      );
    }

    case 'line-chart': {
      const vals = el.chartValues ?? [22, 38, 52, 74, 95];
      const pts = vals
        .map((v, idx) => {
          const x = 6 + (idx / Math.max(1, vals.length - 1)) * 88;
          const y = 44 - (Math.min(100, Math.max(5, v)) / 100) * 36;
          return `${x},${y}`;
        })
        .join(' ');
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#191B22' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-between overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
              className="font-display font-semibold text-[#F4F6F8] truncate"
            >
              {displayText}
            </span>
            {el.accentValue && (
              <span
                style={{ color: el.color, fontSize: `${Math.max(10, Math.round(18 * textScale))}px` }}
                className="font-mono font-bold tabular-nums shrink-0"
              >
                {el.accentValue}
              </span>
            )}
          </div>
          <svg viewBox="0 0 100 50" preserveAspectRatio="none" className="w-full flex-1 mt-1">
            <polyline
              points={pts}
              fill="none"
              stroke={el.color}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    }

    case 'progress-bar': {
      const pct = Math.min(100, Math.max(5, el.chartValues?.[0] ?? 75));
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29' }}
          className="w-full h-full rounded-xl border border-white/10 px-3 py-2 flex flex-col justify-center gap-2 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
              className="font-display font-semibold text-[#F4F6F8] truncate"
            >
              {displayText}
            </span>
            <span
              style={{ color: el.color, fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
              className="font-mono font-bold tabular-nums shrink-0"
            >
              {el.accentValue || `${pct}%`}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-white/12 overflow-hidden">
            <div
              style={{ width: `${pct}%`, backgroundColor: el.color }}
              className="h-full rounded-full"
            />
          </div>
        </div>
      );
    }

    case 'checklist': {
      const rows = el.listItems ?? ['Fast setup', 'Editable motion blocks', 'Direct export'];
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#171C24' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-center gap-1.5 overflow-hidden"
        >
          <p
            style={{ fontSize: `${Math.max(11, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate"
          >
            {displayText}
          </p>
          <div className="space-y-1">
            {rows.slice(0, 3).map((item, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <Check
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: el.color }}
                  aria-hidden="true"
                />
                <span
                  style={{ fontSize: `${Math.max(9.5, Math.round(15 * textScale))}px` }}
                  className="text-[#CBD5E1] truncate"
                >
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'process-flow': {
      const steps = el.listItems ?? ['Step 1', 'Step 2', 'Step 3'];
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#171C24' }}
          className="w-full h-full rounded-xl border border-white/10 p-3 flex flex-col justify-between gap-2 overflow-hidden"
        >
          <span
            style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate"
          >
            {displayText}
          </span>
          <div className="flex items-center gap-1.5 flex-1 min-h-0">
            {steps.slice(0, 3).map((step, idx) => (
              <React.Fragment key={idx}>
                <div
                  style={{
                    backgroundColor: idx === 2 ? el.color : 'rgba(255,255,255,0.06)',
                    borderColor: `${el.color}66`,
                  }}
                  className="flex-1 h-full rounded-lg border px-2 py-1 flex flex-col items-center justify-center text-center overflow-hidden"
                >
                  <span className="font-mono text-[9px] opacity-75">0{idx + 1}</span>
                  <span
                    style={{ fontSize: `${Math.max(9, Math.round(14 * textScale))}px` }}
                    className={`font-semibold leading-tight truncate max-w-full ${
                      idx === 2 ? 'text-white' : 'text-[#F4F6F8]'
                    }`}
                  >
                    {step}
                  </span>
                </div>
                {idx < 2 && <ArrowRight className="w-3.5 h-3.5 text-[#9AA3B2] shrink-0" aria-hidden="true" />}
              </React.Fragment>
            ))}
          </div>
        </div>
      );
    }

    case 'comparison':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29' }}
          className="w-full h-full rounded-xl border border-white/10 p-2.5 flex flex-col justify-between gap-2 overflow-hidden"
        >
          <span
            style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
            className="font-display font-semibold text-[#F4F6F8] truncate"
          >
            {displayText}
          </span>
          <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
            <div className="rounded-lg bg-white/6 px-2 py-1 flex flex-col justify-center overflow-hidden">
              <span className="text-[9px] text-[#9AA3B2]">Before</span>
              <span
                style={{ fontSize: `${Math.max(10, Math.round(16 * textScale))}px` }}
                className="font-medium text-[#CBD5E1] truncate"
              >
                {el.subtext || 'Manual'}
              </span>
            </div>
            <div
              style={{ backgroundColor: el.color }}
              className="rounded-lg px-2 py-1 flex flex-col justify-center overflow-hidden"
            >
              <span className="text-[9px] text-white/80">After</span>
              <span
                style={{ fontSize: `${Math.max(10, Math.round(16 * textScale))}px` }}
                className="font-bold text-white truncate"
              >
                {el.accentValue || 'Automated'}
              </span>
            </div>
          </div>
        </div>
      );

    case 'vector-icon': {
      const style = el.badgeStyle || 'card';
      return (
        <div
          style={{
            backgroundColor:
              style === 'solid'
                ? el.color
                : style === 'minimal'
                ? 'transparent'
                : el.bgColor || '#1B1F29',
            borderColor: style === 'minimal' ? 'transparent' : `${el.color}70`,
          }}
          className="w-full h-full rounded-2xl border p-2 flex flex-col items-center justify-center gap-1 overflow-hidden"
        >
          <MemoLucideIconRenderer
            name={el.lucideIconName}
            color={style === 'solid' ? '#FFFFFF' : el.color}
            className="w-3/5 h-3/5 max-w-[54px] max-h-[54px]"
          />
          {displayText && (
            <span
              style={{ fontSize: `${Math.max(9, Math.round(el.fontSize * textScale))}px` }}
              className={`font-display font-semibold truncate max-w-full ${
                style === 'solid' ? 'text-white' : 'text-[#F4F6F8]'
              }`}
            >
              {displayText}
            </span>
          )}
        </div>
      );
    }

    case 'animated-graphic':
      return <AnimatedGraphicCanvas graphic={el} time={graphicTime} />;
    case 'pattern-visual':
      // One whole frame only: a full-frame pattern is the scene
      // background itself, never a bordered inner card.
      return (
        <div className={el.width >= 99 && el.height >= 99 ? 'w-full h-full overflow-hidden' : 'w-full h-full rounded-xl overflow-hidden border border-white/12'}>
          <MemoProceduralSceneSvg
            kind={el.patternKind || 'constellation'}
            seed={el.visualSeed ?? 1}
            color={el.color}
            secondaryColor={el.secondaryColor || '#38BDF8'}
            bgColor={el.bgColor || '#141821'}
          />
        </div>
      );

    case 'ui-toast':
      return (
        <div
          style={{ backgroundColor: el.bgColor || '#1B1F29', borderColor: `${el.color}70` }}
          className="w-full h-full rounded-xl border px-3 py-2 flex items-center gap-2.5 overflow-hidden"
        >
          {el.lucideIconName ? (
            <MemoLucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5 shrink-0" />
          ) : (
            <span
              style={{ backgroundColor: el.color }}
              className="w-2.5 h-2.5 rounded-full shrink-0"
            />
          )}
          <div className="min-w-0">
            <p
              style={{ fontSize: `${Math.max(10, Math.round(el.fontSize * textScale))}px` }}
              className="font-display font-semibold text-[#F4F6F8] truncate"
            >
              {displayText}
            </p>
            {el.subtext && (
              <p
                style={{ fontSize: `${Math.max(9, Math.round(14 * textScale))}px` }}
                className="text-[#9AA3B2] truncate"
              >
                {el.subtext}
              </p>
            )}
          </div>
        </div>
      );
  }
}, sameLayerVisual);
