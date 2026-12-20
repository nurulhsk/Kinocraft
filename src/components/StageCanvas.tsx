import {captionAtSceneTime} from '../utils/captionEngine';
import React, { useEffect, useRef, useState } from 'react';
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
} from '../types/studio';
import {
  clampElementBounds,
  computeElementAnimationState,
  snapPosition,
} from '../utils/timeline';
import {
  computeBridgeTransitionFrames,
  getTransitionDuration,
} from '../utils/transitions';
import { CaptionRenderer } from './CaptionRenderer';
import {
  GraphicShapeSvg,
  LucideIconRenderer,
  ProceduralSceneSvg,
} from './ProceduralVisuals';

interface StageCanvasProps {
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

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string }> = [
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
];

export function StageCanvas({
  projectName,
  aspectRatio,
  scene,
  previousScene,
  sceneLocalTime,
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
  const timedCaption=captionAtSceneTime(scene,scene.captionRows||isPlaying ? sceneLocalTime : Math.min(scene.duration*.32,Math.max(.25,sceneLocalTime)));

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidthPx, setStageWidthPx] = useState(640);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);

  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0) setStageWidthPx(rect.width);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [aspectRatio]);

  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    elementId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    moved: boolean;
  } | null>(null);

  const handleElementPointerDown = (
    e: React.PointerEvent,
    el: CanvasElement,
    mode: 'move' | 'resize'
  ) => {
    if (inlineEditingId === el.id) return;
    e.stopPropagation();
    onSelectElement(el.id);
    if (el.locked) return;

    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture?.(e.pointerId);

    dragStateRef.current = {
      mode,
      elementId: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
      moved: false,
    };
  };

  const handleElementPointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;
    if (Math.abs(dxPct) > 0.3 || Math.abs(dyPct) > 0.3) {
      drag.moved = true;
    }

    if (drag.mode === 'move') {
      const snapped = snapPosition(
        drag.origX + dxPct,
        drag.origY + dyPct,
        drag.origW,
        drag.origH
      );
      setSnapGuides({ x: snapped.snappedX, y: snapped.snappedY });
      onUpdateElement(drag.elementId, { x: snapped.x, y: snapped.y }, false);
    } else {
      const clamped = clampElementBounds(
        drag.origX,
        drag.origY,
        drag.origW + dxPct,
        drag.origH + dyPct
      );
      onUpdateElement(
        drag.elementId,
        { width: clamped.width, height: clamped.height },
        false
      );
    }
  };

  const handleElementPointerUp = () => {
    const drag = dragStateRef.current;
    if (drag && drag.moved) {
      const current = scene.elements.find((item) => item.id === drag.elementId);
      if (current) {
        onUpdateElement(
          current.id,
          { x: current.x, y: current.y, width: current.width, height: current.height },
          true
        );
      }
    }
    dragStateRef.current = null;
    setSnapGuides({ x: false, y: false });
  };

  const handleStageDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleStageDragLeave = () => {
    setIsDragOver(false);
  };

  const handleStageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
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

    const xPct = ((e.clientX - rect.left) / rect.width) * 100 - asset.elementTemplate.width / 2;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100 - asset.elementTemplate.height / 2;
    const bounded = clampElementBounds(
      xPct,
      yPct,
      asset.elementTemplate.width,
      asset.elementTemplate.height
    );
    onDropLibraryAsset(asset, bounded.x, bounded.y);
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
    isPlaying && previousScene !== null && transitionDuration > 0 && sceneLocalTime < transitionDuration;
  const bridgeFrames = isInBridgeTransition
    ? computeBridgeTransitionFrames(scene.transition, sceneLocalTime / transitionDuration)
    : null;

  const sceneTransitionStyle: React.CSSProperties = {};
  if (bridgeFrames) {
    const inc = bridgeFrames.incoming;
    sceneTransitionStyle.opacity = inc.opacity;
    const transforms: string[] = [];
    if (inc.translateXPct !== 0) transforms.push(`translateX(${inc.translateXPct.toFixed(2)}%)`);
    if (inc.translateYPct !== 0) transforms.push(`translateY(${inc.translateYPct.toFixed(2)}%)`);
    if (inc.scale !== 1) transforms.push(`scale(${inc.scale.toFixed(4)})`);
    if (transforms.length > 0) sceneTransitionStyle.transform = transforms.join(' ');
    if (inc.blurPx > 0.05) sceneTransitionStyle.filter = `blur(${inc.blurPx.toFixed(2)}px)`;
    if (inc.clipInsetRightPct > 0.05) {
      sceneTransitionStyle.clipPath = `inset(0 ${inc.clipInsetRightPct.toFixed(2)}% 0 0)`;
    }
  } else if (isPlaying && transitionDuration > 0 && sceneLocalTime < transitionDuration) {
    // First-scene entrance polish when there is no preceding scene
    const introFrames = computeBridgeTransitionFrames(
      scene.transition,
      sceneLocalTime / transitionDuration
    );
    sceneTransitionStyle.opacity = introFrames.incoming.opacity;
    if (introFrames.incoming.scale !== 1) {
      sceneTransitionStyle.transform = `scale(${introFrames.incoming.scale.toFixed(4)})`;
    }
  }

  const outgoingBridgeStyle: React.CSSProperties = {};
  if (bridgeFrames) {
    const out = bridgeFrames.outgoing;
    outgoingBridgeStyle.opacity = out.opacity;
    const transforms: string[] = [];
    if (out.translateXPct !== 0) transforms.push(`translateX(${out.translateXPct.toFixed(2)}%)`);
    if (out.translateYPct !== 0) transforms.push(`translateY(${out.translateYPct.toFixed(2)}%)`);
    if (out.scale !== 1) transforms.push(`scale(${out.scale.toFixed(4)})`);
    if (transforms.length > 0) outgoingBridgeStyle.transform = transforms.join(' ');
    if (out.blurPx > 0.05) outgoingBridgeStyle.filter = `blur(${out.blurPx.toFixed(2)}px)`;
  }

  const sortedElements = [...scene.elements].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <section
      aria-label="Interactive Explainer Video Stage"
      className="flex-1 flex flex-col min-w-0 bg-[#0F1115] overflow-hidden"
    >
      {/* Compact Workspace Utility Bar */}
      <div className="px-3 md:px-5 py-2.5 border-b border-[#252A36] bg-[#13161D] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor="project-title-input" className="sr-only">
            Project name
          </label>
          <input
            id="project-title-input"
            type="text"
            value={projectName}
            onChange={(e) => onChangeProjectName(e.target.value)}
            className="bg-transparent hover:bg-[#1B1F29] focus:bg-[#1B1F29] border border-transparent focus:border-[#FF5722] rounded-md px-2 py-1 text-sm font-medium text-[#F4F6F8] w-44 sm:w-56 truncate focus:outline-none transition-colors"
          />
          <span className="hidden sm:inline text-xs text-[#6B7486]" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs text-[#9AA3B2] whitespace-nowrap">
            {scene.title}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            role="group"
            aria-label="Video aspect ratio"
            className="flex items-center bg-[#0F1115] border border-[#252A36] rounded-lg p-0.5"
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

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo change"
              className="min-w-[34px] min-h-[34px] rounded-lg border border-[#252A36] bg-[#181C24] hover:border-[#3A4356] disabled:opacity-40 disabled:cursor-not-allowed text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo change"
              className="min-w-[34px] min-h-[34px] rounded-lg border border-[#252A36] bg-[#181C24] hover:border-[#3A4356] disabled:opacity-40 disabled:cursor-not-allowed text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleCaptions}
              aria-pressed={showCaptions}
              aria-label="Toggle video captions"
              title="Toggle captions"
              className={`min-w-[34px] min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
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
              className={`min-w-[34px] min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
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
              className={`min-w-[34px] min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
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

      {/* Stage Viewport Well */}
      <div
        className="flex-1 min-h-[260px] flex items-center justify-center p-4 md:p-6 overflow-hidden relative"
        onClick={() => {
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
            ...stageAspectStyle,
            backgroundColor: isInBridgeTransition ? '#07090D' : scene.backgroundColor,
            backgroundImage:
              !isInBridgeTransition && scene.backgroundType === 'gradient' && scene.backgroundGradient
                ? scene.backgroundGradient
                : undefined,
          }}
          className={`relative rounded-xl overflow-hidden shadow-2xl shadow-black/50 border transition-colors select-none ${
            isDragOver ? 'border-[#FF5722] ring-2 ring-[#FF5722]/40' : 'border-[#2D3444]'
          }`}
        >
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
              }}
            >
              {previousScene.backgroundType === 'image' && previousScene.backgroundImage && (
                <>
                  <img
                    src={previousScene.backgroundImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/45" />
                </>
              )}
              {previousScene.elements
                .filter((el) => !el.hidden)
                .sort((a, b) => a.zIndex - b.zIndex)
                .map((el) => (
                  <div
                    key={el.id}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.width}%`,
                      height: `${el.height}%`,
                      opacity: el.opacity,
                      transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                    }}
                    className="absolute overflow-hidden"
                  >
                    {el.type === 'image' && el.imageUrl ? (
                      <img
                        src={el.imageUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover rounded-xl"
                      />
                    ) : el.text ? (
                      <div
                        style={{
                          color: el.color,
                          backgroundColor: el.bgColor,
                          fontSize: `${Math.max(10, el.fontSize * textScale)}px`,
                        }}
                        className="w-full h-full px-2 py-1 rounded-lg font-display font-bold leading-tight truncate"
                      >
                        {el.text}
                      </div>
                    ) : (
                      <div
                        style={{ backgroundColor: el.bgColor || `${el.color}33` }}
                        className="w-full h-full rounded-xl border border-white/10"
                      />
                    )}
                  </div>
                ))}
            </div>
          )}

          {/* Scene Elements Layer (plus incoming backdrop during bridge transition) */}
          <div
            className="absolute inset-0"
            style={{
              ...(isInBridgeTransition
                ? {
                    backgroundColor: scene.backgroundColor,
                    backgroundImage:
                      scene.backgroundType === 'gradient' && scene.backgroundGradient
                        ? scene.backgroundGradient
                        : undefined,
                  }
                : {}),
              ...sceneTransitionStyle,
            }}
          >
            {scene.backgroundType === 'image' && scene.backgroundImage && (
              <>
                <img
                  src={scene.backgroundImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/45 pointer-events-none"
                />
              </>
            )}
            {sortedElements
              .filter((el) => !el.hidden)
              .map((el) => {
                const isSelected = selectedElementId === el.id && !isPlaying;
                const anim = isPlaying
                  ? computeElementAnimationState(el, sceneLocalTime, scene.duration)
                  : {
                      opacity: el.opacity,
                      translateX: 0,
                      translateY: 0,
                      scale: 1,
                      rotationDelta: 0,
                      blurPx: 0,
                    };

                const rawText = el.text ?? '';
                const displayText =
                  isPlaying && anim.visibleTextLength !== undefined
                    ? rawText.slice(0, anim.visibleTextLength)
                    : rawText;

                const rot = (el.rotation ?? 0) + anim.rotationDelta;

                return (
                  <div
                    key={el.id}
                    data-testid={`stage-element-${el.id}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${el.label}: ${el.text || el.type}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectElement(el.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (
                        !el.locked &&
                        el.type !== 'image' &&
                        el.type !== 'shape' &&
                        el.type !== 'graphic-shape' &&
                        el.type !== 'pattern-visual'
                      ) {
                        setInlineEditingId(el.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Delete' || e.key === 'Backspace') {
                        if (inlineEditingId !== el.id && !el.locked) {
                          e.preventDefault();
                          onDeleteElement(el.id);
                        }
                      }
                    }}
                    onPointerDown={(e) => handleElementPointerDown(e, el, 'move')}
                    onPointerMove={handleElementPointerMove}
                    onPointerUp={handleElementPointerUp}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.width}%`,
                      height: `${el.height}%`,
                      zIndex: el.zIndex,
                      opacity: anim.opacity,
                      filter: anim.blurPx > 0.2 ? `blur(${anim.blurPx.toFixed(1)}px)` : undefined,
                      transform: `translate3d(${anim.translateX}px, ${anim.translateY}px, 0) rotate(${rot}deg) scale(${anim.scale})`,
                      touchAction: 'none',
                    }}
                    className={`absolute rounded-lg transition-shadow ${
                      el.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isSelected
                        ? 'ring-2 ring-[#FF5722] ring-offset-1 ring-offset-[#0F1115]'
                        : 'hover:ring-1 hover:ring-white/35'
                    }`}
                  >
                    <StageElementRenderer
                      el={el}
                      displayText={displayText}
                      textScale={textScale}
                      isEditing={inlineEditingId === el.id}
                      onFinishEdit={(nextText) => {
                        onUpdateElement(el.id, { text: nextText }, true);
                        setInlineEditingId(null);
                      }}
                    />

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
                              className="absolute -top-3.5 -right-2.5 w-6 h-6 rounded-full bg-[#1C202B] border border-[#3A4356] hover:bg-[#DC2626] hover:border-[#DC2626] text-white flex items-center justify-center shadow-md cursor-pointer z-20"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>

                            <div
                              role="slider"
                              aria-label={`Resize ${el.label}`}
                              aria-valuenow={Math.round(el.width)}
                              tabIndex={0}
                              onPointerDown={(e) => handleElementPointerDown(e, el, 'resize')}
                              onPointerMove={handleElementPointerMove}
                              onPointerUp={handleElementPointerUp}
                              className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-[#FF5722] border-2 border-white cursor-nwse-resize z-20"
                            />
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

          {showGrid && (
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-35">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-[#FF5722]/25" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-[#FF5722]/25" />
            </div>
          )}

          {showCaptions && timedCaption?.text.trim() && (
            <CaptionRenderer
              caption={timedCaption.text}
              sceneDuration={timedCaption.duration}
              localTime={timedCaption.time}
              styleConfig={captionStyle}
              manualHighlights={timedCaption.highlights}
              stageWidthPx={stageWidthPx}
              isPlaying={isPlaying}
            />
          )}

          {snapGuides.x && (
            <div
              aria-hidden="true"
              className="absolute top-0 bottom-0 left-1/2 w-px bg-[#FF5722] pointer-events-none z-40"
            />
          )}
          {snapGuides.y && (
            <div
              aria-hidden="true"
              className="absolute left-0 right-0 top-1/2 h-px bg-[#FF5722] pointer-events-none z-40"
            />
          )}

          {showSafeZones && (
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-40">
              <div className="absolute inset-x-[8%] top-[10%] bottom-[18%] border border-dashed border-[#FF5722]/75 rounded-md" />
              <span className="absolute top-[11%] left-[10%] text-[10px] font-mono text-[#FF6B3D] bg-[#0F1115]/80 px-1.5 py-0.5 rounded">
                Social Safe Zone
              </span>
            </div>
          )}

          {isDragOver && (
            <div className="absolute inset-0 bg-[#FF5722]/10 flex items-center justify-center pointer-events-none z-50">
              <span className="px-3 py-1.5 rounded-lg bg-[#0F1115]/90 border border-[#FF5722] text-xs font-medium text-white">
                Drop asset on canvas
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface StageElementRendererProps {
  el: CanvasElement;
  displayText: string;
  textScale: number;
  isEditing: boolean;
  onFinishEdit: (nextText: string) => void;
}

function StageElementRenderer({
  el,
  displayText,
  textScale,
  isEditing,
  onFinishEdit,
}: StageElementRendererProps) {
  const [draft, setDraft] = useState(el.text ?? '');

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
        <div className="w-full h-full flex items-start overflow-hidden">
          <p
            style={{
              color: el.color,
              fontSize: `${Math.max(12, Math.round(el.fontSize * textScale))}px`,
              lineHeight: 1.15,
            }}
            className="font-display font-bold tracking-tight text-balance"
          >
            {displayText}
          </p>
        </div>
      );

    case 'body':
      return (
        <div className="w-full h-full flex items-start overflow-hidden">
          <p
            style={{
              color: el.color,
              fontSize: `${Math.max(11, Math.round(el.fontSize * textScale))}px`,
              lineHeight: 1.4,
            }}
            className="font-normal"
          >
            {displayText}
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
              <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5" />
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
              <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5 shrink-0 opacity-85" />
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
              <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4 shrink-0" />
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
            <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4 shrink-0" />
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
              <LucideIconRenderer name={el.lucideIconName} color="#FFFFFF" className="w-4 h-4 shrink-0" />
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
                  <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-4 h-4" />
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
      return (
        <div className="w-full h-full flex items-center justify-center">
          <GraphicShapeSvg kind="arrow-right" color={el.color} />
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
          <GraphicShapeSvg
            kind={el.graphicShapeKind || 'arrow-right'}
            color={el.color}
            secondaryColor={el.secondaryColor || '#F4F6F8'}
          />
        </div>
      );

    case 'image':
      if(el.diagram&&el.imageUrl) return <img src={el.imageUrl} alt={el.label} className="w-full h-full object-contain pointer-events-none" />;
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
          <LucideIconRenderer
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

    case 'pattern-visual':
      return (
        <div className="w-full h-full rounded-xl overflow-hidden border border-white/12">
          <ProceduralSceneSvg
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
            <LucideIconRenderer name={el.lucideIconName} color={el.color} className="w-5 h-5 shrink-0" />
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
}
