import {importImageFilesToLibraryAssets} from '../utils/customAssetStore';
import {createManagedMediaUrl,discardUnpublishedMediaUrl} from '../utils/projectStore';
import {ParticleForgePanel} from './ParticleForgePanel';
import { DepthMotionPanel } from './DepthMotionPanel';
import { LayerLinkPanel } from './LayerLinkPanel';
import { TypeMotionPanel } from './TypeMotionPanel';
import { LayerFontControls } from './LayerFontControls';
import { showsLayerFontControl } from '../utils/layerFonts';
import { clipWindow, editClip } from '../utils/layerClips';
import { panelOrder } from '../utils/layerOrder';
import { AdvancedInspector } from './AdvancedInspector';
import { normalizeTracks } from '../utils/motionComposer';
import { normalizePhysics } from '../utils/physicsMotion';
import { DocumentaryPanel } from './DocumentaryPanel';
import { PhysicsMotionPanel } from './PhysicsMotionPanel';
import { MotionComposerPanel } from './MotionComposerPanel';
import { CameraMotionPanel } from './CameraMotionPanel';
import { GeoMotionPanel } from './GeoMotionPanel';
import { DataMotionPanel } from './DataMotionPanel';
import { SceneBuilderPanel } from './SceneBuilderPanel';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  ArrowDown,
  ArrowUp,
  Captions,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Play,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
} from 'lucide-react';
import { ALL_LUCIDE_ICON_NAMES } from '../data/assetCatalog';
import { BACKGROUND_PRESETS, COLOR_SWATCHES, GENERATED_MEDIA } from '../data/library';
import type {
  AspectRatio,
  CanvasElement,
  CaptionStyleConfig,
  CaptionTemplateId,
  EntranceAnimation,
  ExitAnimation,
  LoopAnimation,
  MotionEasing,
  Scene,
} from '../types/studio';
import {
  CAPTION_TEMPLATES,
  getCaptionFontCss,
} from '../utils/captionEngine';
import { FOLEY_PRESET_MAP, kinetiFoleyEngine } from '../utils/kinetiFoley';
import { alignElementPosition, ANIM_DURATION_MAX, ANIM_DURATION_MIN, elementTransformPatch, EXIT_DURATION_MIN, FONT_SIZE_MAX, FONT_SIZE_MIN, LOOP_SPEED_MAX, LOOP_SPEED_MIN, rotateElementPatch, sampleEasingCurve, typedAnimDurationPatch, typedDelayPatch, typedExitDurationPatch, typedFontSizePatch, typedLoopSpeedPatch, typedOpacityPatch, typedRotationPatch, type ElementTransformField } from '../utils/timeline';
import type { CanonicalTransitionType } from '../utils/transitions';
import { LayerSoundFxPanel } from './LayerSoundFxPanel';
import { LucideIconRenderer } from './ProceduralVisuals';
import { SceneTransitionGallery } from './SceneTransitionGallery';
import { isTransparentObjectExportable, transparentObjectSvg } from '../utils/transparentObjectExport';

interface InspectorPanelProps {
  aspectRatio?: AspectRatio;
  scenes: Scene[];
  activeSceneIndex: number;
  scene: Scene;
  selectedElement: CanvasElement | null;
  sceneLocalTime: number;
  onSeekSceneTime: (time:number)=>void;
  focusedBridgeToIndex: number | null;
  bridgeFocusTick?: number;
  foleyFocusTick?:number;
  onSelectBridge: (toSceneIndex: number) => void;
  onSelectElement: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commitHistory?: boolean) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onChangeLayerOrder: (id: string, direction: 'up' | 'down') => void;
  onUpdateScene: (patch: Partial<Scene>) => void;
  onApplyBridgeTransition: (
    toSceneIndex: number,
    transition: CanonicalTransitionType,
    duration?: number
  ) => void;
  onApplyTransitionAll: (transition: CanonicalTransitionType, duration: number) => void;
  onSmartBridges?: (target?: number) => void;
  onPreviewBridge: (toSceneIndex: number) => void;
  onAddScene: () => void;
  onStaggerLayers: () => void;
  onPreviewMotion: () => void;
  onAutoFoleyScene: (mode?: 'smart' | 'classic' | 'replace') => void;
  onClearSceneFoley: () => void;
  showCaptions: boolean;
  captionStyle: CaptionStyleConfig;
  onToggleCaptions: () => void;
  onUpdateCaptionStyle: (patch: Partial<CaptionStyleConfig>) => void;
  onApplyCaptionTemplate: (templateId: CaptionTemplateId) => void;
  onOpenCaptionStudio: () => void;
}

const ENTRANCE_OPTIONS: Array<{ id: EntranceAnimation; label: string }> = [
  { id: 'none', label: 'None (Static)' },
  { id: 'fade', label: 'Fade In' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'pop', label: 'Pop Spring' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'bounce-in', label: 'Bounce Drop' },
  { id: 'rotate-in', label: 'Rotate Swing' },
  { id: 'blur-in', label: 'Focus Blur In' },
  { id: 'typewriter', label: 'Typewriter Text' },
];

const LOOP_OPTIONS: Array<{ id: LoopAnimation; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'float', label: 'Gentle Float' },
  { id: 'pulse', label: 'Breathing Pulse' },
  { id: 'bob', label: 'Playful Bob' },
  { id: 'sway', label: 'Pendulum Sway' },
  { id: 'spin-slow', label: 'Slow Orbit Spin' },
  { id: 'heartbeat', label: 'Heartbeat Pop' },
  { id: 'shimmer', label: 'Opacity Shimmer' },
];

const EXIT_OPTIONS: Array<{ id: ExitAnimation; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade-out', label: 'Fade Out' },
  { id: 'slide-down-out', label: 'Slide Down Out' },
  { id: 'slide-up-out', label: 'Slide Up Out' },
  { id: 'slide-left-out', label: 'Slide Left Out' },
  { id: 'rotate-out', label: 'Rotate Out' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'slide-right-out', label: 'Slide Right Out' },
];

interface MotionPresetMeta {
  id: MotionEasing;
  label: string;
  subtitle: string;
  recommendedDuration: number;
  fallbackAnimation: EntranceAnimation;
}

const MOTION_EASING_PRESETS: MotionPresetMeta[] = [
  {
    id: 'ease-out',
    label: 'Ease Out',
    subtitle: 'Crisp studio deceleration',
    recommendedDuration: 0.55,
    fallbackAnimation: 'slide-up',
  },
  {
    id: 'ease-in',
    label: 'Ease In',
    subtitle: 'Gradual acceleration curve',
    recommendedDuration: 0.55,
    fallbackAnimation: 'slide-up',
  },
  {
    id: 'ease-in-out',
    label: 'Ease In-Out',
    subtitle: 'Balanced editorial glide',
    recommendedDuration: 0.65,
    fallbackAnimation: 'slide-up',
  },
  {
    id: 'elastic',
    label: 'Elastic',
    subtitle: 'Harmonic spring overshoot',
    recommendedDuration: 0.85,
    fallbackAnimation: 'pop',
  },
  {
    id: 'bounce',
    label: 'Bounce',
    subtitle: 'Multi-step gravity landing',
    recommendedDuration: 0.8,
    fallbackAnimation: 'bounce-in',
  },
  {
    id: 'spring',
    label: 'Spring',
    subtitle: 'Snappy tactile overshoot',
    recommendedDuration: 0.6,
    fallbackAnimation: 'pop',
  },
  {
    id: 'linear',
    label: 'Linear',
    subtitle: 'Steady constant pace',
    recommendedDuration: 0.55,
    fallbackAnimation: 'slide-left',
  },
];

const EasingSparkline = memo(function EasingSparkline({ easing, active }: { easing: MotionEasing; active: boolean }) {
  const points = useMemo(() => sampleEasingCurve(easing, 24), [easing]);
  const width = 40;
  const height = 24;
  const padX = 3;
  const minY = -0.18;
  const maxY = 1.38;

  const toX = (t: number) => padX + t * (width - padX * 2);
  const toY = (v: number) => {
    const norm = (v - minY) / (maxY - minY);
    return height - 2 - norm * (height - 4);
  };

  const pathD = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.t).toFixed(1)} ${toY(pt.y).toFixed(1)}`)
    .join(' ');
  const targetY = toY(1);
  const baselineY = toY(0);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0"
    >
      <line
        x1={padX}
        y1={targetY}
        x2={width - padX}
        y2={targetY}
        stroke={active ? 'rgba(255,87,34,0.35)' : 'rgba(154,163,178,0.22)'}
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      <line
        x1={padX}
        y1={baselineY}
        x2={width - padX}
        y2={baselineY}
        stroke="rgba(154,163,178,0.18)"
        strokeWidth="1"
      />
      <path
        d={pathD}
        fill="none"
        stroke={active ? '#FF5722' : '#CBD5E1'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});

const BG_IMAGES = [
  { id: 'saas', label: 'SaaS Frame', url: GENERATED_MEDIA.saasExplainer },
  { id: 'product', label: 'Product Studio', url: GENERATED_MEDIA.productLaunch },
  { id: 'workflow', label: '3-Step Process', url: GENERATED_MEDIA.howtoSteps },
  { id: 'fintech', label: 'Fintech Chart', url: GENERATED_MEDIA.fintechStory },
  { id: 'edu', label: 'Prism Optics', url: GENERATED_MEDIA.eduConcept },
];


/** Download ONE illustration layer as a transparent object (SVG =
 * editable paths on transparency; PNG = same artwork rasterized on
 * a transparent canvas). Layers without a vector model never reach
 * here — the buttons only render for exportable layers. */
async function downloadTransparentObject(
  layer: CanvasElement, kind: 'svg' | 'png',
): Promise<void> {
  const file = transparentObjectSvg(layer, 1024);
  if (!file) throw Error('This layer has no editable vector artwork to export.');
  const save = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (kind === 'svg') {
    save(new Blob([file.svg], { type: 'image/svg+xml' }), file.filename);
    return;
  }
  const svgUrl = URL.createObjectURL(new Blob([file.svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(Error('Transparent PNG could not be rendered.'));
      image.src = svgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = file.width; canvas.height = file.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Transparent PNG could not be rendered.');
    ctx.clearRect(0, 0, canvas.width, canvas.height); // stays transparent
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('Transparent PNG could not be rendered.');
    save(blob, file.filename.replace(/\.svg$/, '.png'));
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/** One scene layer row. Memoized: during playback the inspector
 * re-renders at coarse time ticks, but unchanged rows (same layer
 * object, same selection) must not re-render with it. Each row is
 * individually selectable / hideable / lockable / deletable, and
 * vector illustration parts export as transparent objects. */
const LayerRow = memo(function LayerRow({ layer, active, onSelectElement, onUpdateElement, onDeleteElement, onExportTransparent }: {
  layer: CanvasElement;
  active: boolean;
  onSelectElement: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commitHistory?: boolean) => void;
  onDeleteElement: (id: string) => void;
  onExportTransparent: (layer: CanvasElement) => void;
}) {
  const sfxLabel = layer.soundFx?.enabled
    ? FOLEY_PRESET_MAP[layer.soundFx.preset]?.label
    : null;
  return (
    <div
      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
        active
          ? 'bg-[#211A18] border-[#FF5722]/70'
          : 'bg-[#1B1F29] border-[#272D3B] hover:border-[#3A4356]'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectElement(layer.id)}
        className="flex-1 min-w-0 text-left cursor-pointer"
      >
        <p
          className={`text-xs font-medium truncate ${
            layer.hidden ? 'text-[#6B7486] line-through' : 'text-[#F4F6F8]'
          }`}
        >
          {layer.label}
        </p>
        <p className="text-[10px] text-[#9AA3B2] truncate">
          {layer.type} · {layer.animation}
          {layer.easing ? ` (${layer.easing})` : ''}
          {sfxLabel ? ` · SFX` : ''}
        </p>
      </button>

      <div className="flex items-center gap-0.5 shrink-0">
        {sfxLabel && (
          <button
            type="button"
            onClick={() => kinetiFoleyEngine.playLayerElement(layer, 'enter', 0.9)}
            title={`Audition ${sfxLabel}`}
            aria-label={`Audition ${sfxLabel} on ${layer.label}`}
            className="w-7 h-7 rounded-md hover:bg-[#2A3142] text-[#FF8A65] hover:text-[#FF5722] flex items-center justify-center cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        )}
        {isTransparentObjectExportable(layer) && (
          <button
            type="button"
            onClick={() => onExportTransparent(layer)}
            title={`Export ${layer.label} as transparent SVG object`}
            aria-label={`Export ${layer.label} as transparent SVG object`}
            className="w-7 h-7 rounded-md hover:bg-[#2A3142] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onUpdateElement(layer.id, { hidden: !layer.hidden }, true)}
          aria-label={layer.hidden ? `Show ${layer.label}` : `Hide ${layer.label}`}
          className="w-7 h-7 rounded-md hover:bg-[#2A3142] text-[#9AA3B2] hover:text-white flex items-center justify-center cursor-pointer"
        >
          {layer.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onUpdateElement(layer.id, { locked: !layer.locked }, true)}
          aria-label={layer.locked ? `Unlock ${layer.label}` : `Lock ${layer.label}`}
          className={`w-7 h-7 rounded-md hover:bg-[#2A3142] flex items-center justify-center cursor-pointer ${
            layer.locked ? 'text-[#F59E0B]' : 'text-[#9AA3B2] hover:text-white'
          }`}
        >
          {layer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onDeleteElement(layer.id)}
          aria-label={`Remove ${layer.label}`}
          className="w-7 h-7 rounded-md hover:bg-[#2A191B] text-[#9AA3B2] hover:text-[#FCA5A5] flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});

/**
 * Motion timing slider with an exact typed field beside it.
 * Timing was slider-only and the sliders did not cover the
 * values generation produces (0.18s entrances, 0.24-0.45x
 * loops, spoken-word delays), so the thumb sat clamped and
 * the first drag jumped the layer. The field shows the real
 * value, Enter/blur commits through the same typed patch
 * judgement, Escape restores, and an untouched blur never
 * overwrites a generated value with its rounded display.
 */
function MotionTimingField({ id, label, unit, value, min, max, disabled, title, ariaLabel, onCommit }: {
  id: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  title: string;
  ariaLabel: string;
  onCommit: (typed: number) => number | null;
}) {
  const shown = Number(value.toFixed(3));
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <label htmlFor={id} className="text-[#9AA3B2]">{label}</label>
        <span className="inline-flex items-center gap-0.5">
          <input
            key={`${id}-${value}`}
            type="number"
            step="0.01"
            min={min}
            max={max}
            defaultValue={shown}
            disabled={disabled}
            title={title}
            aria-label={ariaLabel}
            onBlur={(e) => {
              const typed = e.currentTarget.valueAsNumber;
              if (typed === shown) { e.currentTarget.value = String(shown); return; }
              const applied = onCommit(typed);
              e.currentTarget.value = String(applied ?? shown);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') { e.currentTarget.value = String(shown); e.currentTarget.blur(); }
            }}
            className="w-16 h-7 px-1.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] tabular-nums text-right focus:outline-none focus:border-[#FF5722] disabled:opacity-50"
          />
          <span className="font-mono text-[#F4F6F8]">{unit}</span>
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={0.01}
        disabled={disabled}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onCommit(Number(e.target.value))}
        className="w-full accent-[#FF5722] cursor-pointer disabled:opacity-50"
      />
    </div>
  );
}

function InspectorPanelImpl({
  aspectRatio = '16:9',
  scenes,
  activeSceneIndex,
  scene,
  selectedElement,
  sceneLocalTime,
  onSeekSceneTime,
  focusedBridgeToIndex,
  bridgeFocusTick,
  foleyFocusTick,
  onSelectBridge,
  onSelectElement,
  onUpdateElement,
  onDuplicateElement,
  onDeleteElement,
  onChangeLayerOrder,
  onUpdateScene,
  onApplyBridgeTransition,
  onApplyTransitionAll,
  onSmartBridges,
  onPreviewBridge,
  onAddScene,
  onStaggerLayers,
  onPreviewMotion,
  onAutoFoleyScene,
  onClearSceneFoley,
  showCaptions,
  captionStyle,
  onToggleCaptions,
  onUpdateCaptionStyle,
  onApplyCaptionTemplate,
  onOpenCaptionStudio,
}: InspectorPanelProps) {
  const [panelTab, setPanelTab] = useState<'properties' | 'motion' | 'sfx' | 'layers'>('properties');
  const [iconQuery, setIconQuery] = useState('');
  const [presetsMenuOpen, setPresetsMenuOpen] = useState(true);

  useEffect(() => {
    if (bridgeFocusTick && bridgeFocusTick > 0) {
      setPanelTab('properties');
    }
  }, [bridgeFocusTick]);

  useEffect(()=>{if(foleyFocusTick)setPanelTab('sfx');},[foleyFocusTick]);

  const sortedLayers = useMemo(
    () => panelOrder(scene.elements),
    [scene.elements],
  );
  const sceneSfxCount = useMemo(
    () => scene.elements.filter((el) => el.soundFx?.enabled).length,
    [scene.elements],
  );
  const [exportError, setExportError] = useState<string | null>(null);
  useEffect(() => { setExportError(null); }, [selectedElement?.id, scene.id]);
  const exportTransparent = useCallback((layer: CanvasElement, kind: 'svg' | 'png') => {
    setExportError(null);
    downloadTransparentObject(layer, kind).catch(error =>
      setExportError(error instanceof Error ? error.message : 'Transparent export failed.'));
  }, []);
  const exportLayerSvg = useCallback(
    (layer: CanvasElement) => exportTransparent(layer, 'svg'), [exportTransparent]);

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    if (!q) return ALL_LUCIDE_ICON_NAMES.slice(0, 18);
    return ALL_LUCIDE_ICON_NAMES.filter((n) => n.toLowerCase().includes(q)).slice(0, 18);
  }, [iconQuery]);

  const handleAlign = (mode: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
    if (!selectedElement || selectedElement.locked) return;
    const aspect = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '1:1' ? 1 : aspectRatio === '4:5' ? 4 / 5 : 16 / 9;
    onUpdateElement(selectedElement.id, alignElementPosition(selectedElement, mode, aspect), true);
  };

  return (
    <aside
      aria-label="Properties Inspector"
      className="flex flex-col h-full bg-[#151820] border-l border-[#252A36] overflow-hidden"
    >
      {/* Header with Style | Motion | SFX | Layers Switcher */}
      <div className="px-4 py-3 border-b border-[#252A36] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[#F4F6F8] truncate">
            {panelTab === 'layers'
              ? 'Scene Layers'
              : panelTab === 'sfx'
              ? selectedElement
                ? `SFX · ${selectedElement.label}`
                : 'Scene Layer SFX'
              : panelTab === 'motion'
              ? selectedElement
                ? `Motion · ${selectedElement.label}`
                : 'Scene Motion'
              : selectedElement
              ? `Edit ${selectedElement.label}`
              : 'Scene Properties'}
          </h2>
          <span className="font-mono text-[11px] text-[#9AA3B2] tabular-nums shrink-0">
            {scene.elements.length} layers
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Inspector mode"
          className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#0F1115] border border-[#252A36]"
        >
          {(
            [
              ['properties', 'Style'],
              ['motion', 'Motion'],
              ['sfx', 'SFX'],
              ['layers', `Layers`],
            ] as const
          ).map(([id, label]) => {
            const hasActiveSfx =
              id === 'sfx' && (selectedElement ? Boolean(selectedElement.soundFx?.enabled) : sceneSfxCount > 0);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={panelTab === id}
                onClick={() => setPanelTab(id)}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1 ${
                  panelTab === id
                    ? 'bg-[#252B39] text-[#F4F6F8]'
                    : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                }`}
              >
                <span>{label}</span>
                {hasActiveSfx && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
        {panelTab === 'sfx' ? (
          <LayerSoundFxPanel
            scene={scene}
            selectedElement={selectedElement}
            onSelectElement={onSelectElement}
            onUpdateElement={onUpdateElement}
            onAutoFoleyScene={onAutoFoleyScene}
            onClearSceneFoley={onClearSceneFoley}
          />
        ) : panelTab === 'layers' ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onStaggerLayers}
              title="Stagger every visible unlocked layer: come in back-to-front, go out front-to-back"
              className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stagger in/out layer by layer</span>
            </button>
            <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
              Objects come in back-to-front and go out front-to-back. Each layer keeps its own
              start/end time below and in Layer timing.
            </p>
            {sortedLayers.length === 0 ? (
              <p className="text-xs text-[#9AA3B2] text-center py-8">
                No layers in this scene yet. Add an asset from the library.
              </p>
            ) : (
              sortedLayers.map((layer) => (
                <LayerRow
                  key={layer.id}
                  layer={layer}
                  active={selectedElement?.id === layer.id}
                  onSelectElement={onSelectElement}
                  onUpdateElement={onUpdateElement}
                  onDeleteElement={onDeleteElement}
                  onExportTransparent={exportLayerSvg}
                />
              ))
            )}
            {exportError && <p role="alert" className="text-xs text-[#FCA5A5]">{exportError}</p>}
          </div>
        ) : panelTab === 'motion' ? (
          selectedElement ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={onPreviewMotion}
                className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#FF5722] hover:bg-[#F4511E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preview Motion on Stage</span>
              </button>

              {/* Motion Presets (Easing Curves Menu) */}
              {(() => {
                const resolvedEasing: MotionEasing =
                  selectedElement.easing ??
                  (selectedElement.animation === 'pop'
                    ? 'spring'
                    : selectedElement.animation === 'bounce-in'
                    ? 'bounce'
                    : 'ease-out');
                const activePreset =
                  MOTION_EASING_PRESETS.find((p) => p.id === resolvedEasing) ??
                  MOTION_EASING_PRESETS[0];

                return (
                  <div className="rounded-xl bg-[#0F1115] border border-[#252A36] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={presetsMenuOpen}
                      aria-controls="motion-presets-menu"
                      onClick={() => setPresetsMenuOpen((prev) => !prev)}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#171B24] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-[#F4F6F8]">
                          Motion Presets
                        </span>
                        <span className="block text-[11px] text-[#9AA3B2] truncate">
                          Easing · {activePreset.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="px-1.5 py-0.5 rounded bg-[#181C26] border border-[#2A303E]">
                          <EasingSparkline easing={activePreset.id} active />
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#9AA3B2] transition-transform ${
                            presetsMenuOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {presetsMenuOpen && (
                      <div
                        id="motion-presets-menu"
                        role="group"
                        aria-label="Motion Presets easing functions"
                        className="p-2 pt-0 space-y-1 border-t border-[#202532]"
                      >
                        <div className="pt-2 space-y-1">
                          {MOTION_EASING_PRESETS.map((preset) => {
                            const active = resolvedEasing === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  const patch: Partial<CanvasElement> = {
                                    easing: preset.id,
                                    animDuration: preset.recommendedDuration,
                                  };
                                  if (selectedElement.animation === 'none') {
                                    patch.animation = preset.fallbackAnimation;
                                  }
                                  onUpdateElement(selectedElement.id, patch, true);
                                }}
                                className={`w-full px-2.5 py-2 rounded-lg border flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#211A18] border-[#FF5722]/80 text-[#F4F6F8]'
                                    : 'bg-[#151820] border-[#232834] text-[#CBD5E1] hover:border-[#3A4356] hover:bg-[#1B1F2A]'
                                }`}
                              >
                                <div
                                  className={`px-1 py-0.5 rounded border shrink-0 ${
                                    active
                                      ? 'bg-[#161213] border-[#FF5722]/40'
                                      : 'bg-[#0F1115] border-[#252A36]'
                                  }`}
                                >
                                  <EasingSparkline easing={preset.id} active={active} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-xs font-medium truncate">
                                      {preset.label}
                                    </span>
                                    <span className="font-mono text-[10px] text-[#9AA3B2] tabular-nums shrink-0">
                                      {preset.recommendedDuration.toFixed(2)}s
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-[#9AA3B2] truncate">
                                    {preset.subtitle}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Entrance Motion */}
              <div className="space-y-3 pt-1">
                <div>
                  <label
                    htmlFor="motion-entrance-select"
                    className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                  >
                    Entrance Motion
                  </label>
                  <select
                    id="motion-entrance-select"
                    disabled={Boolean(selectedElement.locked)}
                    value={selectedElement.animation}
                    onChange={(e) =>
                      onUpdateElement(
                        selectedElement.id,
                        { animation: e.target.value as EntranceAnimation },
                        true
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                  >
                    {ENTRANCE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <MotionTimingField
                  id="motion-duration"
                  label="Entrance Duration"
                  unit="s"
                  value={selectedElement.animDuration ?? 0.55}
                  min={ANIM_DURATION_MIN}
                  max={ANIM_DURATION_MAX}
                  disabled={Boolean(selectedElement.locked)}
                  title={`Type the exact entrance duration in seconds, then press Enter. Values clamp to ${ANIM_DURATION_MIN} to ${ANIM_DURATION_MAX}.`}
                  ariaLabel={`Entrance duration in seconds of ${selectedElement.label}`}
                  onCommit={(typed) => {
                    const patch = typedAnimDurationPatch(typed);
                    if (!patch) return null;
                    if (patch.animDuration !== (selectedElement.animDuration ?? 0.55))
                      onUpdateElement(selectedElement.id, patch, true);
                    return patch.animDuration;
                  }}
                />

                <MotionTimingField
                  id="motion-delay"
                  label="Start Delay"
                  unit="s"
                  value={selectedElement.delay}
                  min={0}
                  max={Math.max(0.5, scene.duration)}
                  disabled={Boolean(selectedElement.locked)}
                  title="Type the exact start delay in seconds, then press Enter. The layer arrives on this cue inside the scene."
                  ariaLabel={`Start delay in seconds of ${selectedElement.label}`}
                  onCommit={(typed) => {
                    const patch = typedDelayPatch(typed, scene.duration);
                    if (!patch) return null;
                    if (patch.delay !== selectedElement.delay)
                      onUpdateElement(selectedElement.id, patch, true);
                    return patch.delay;
                  }}
                />
              </div>

              {/* Continuous Loop Motion */}
              <div className="space-y-3 pt-3 border-t border-[#232834]">
                <div>
                  <label
                    htmlFor="motion-loop-select"
                    className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                  >
                    Continuous Loop Motion
                  </label>
                  <select
                    id="motion-loop-select"
                    disabled={Boolean(selectedElement.locked)}
                    value={selectedElement.loopAnimation ?? 'none'}
                    onChange={(e) =>
                      onUpdateElement(
                        selectedElement.id,
                        { loopAnimation: e.target.value as LoopAnimation },
                        true
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                  >
                    {LOOP_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedElement.loopAnimation && selectedElement.loopAnimation !== 'none' && (
                  <MotionTimingField
                    id="motion-loop-speed"
                    label="Loop Speed"
                    unit="x"
                    value={selectedElement.loopSpeed ?? 1}
                    min={LOOP_SPEED_MIN}
                    max={LOOP_SPEED_MAX}
                    disabled={Boolean(selectedElement.locked)}
                    title={`Type the exact loop speed, then press Enter. Values clamp to ${LOOP_SPEED_MIN} to ${LOOP_SPEED_MAX}.`}
                    ariaLabel={`Loop speed of ${selectedElement.label}`}
                    onCommit={(typed) => {
                      const patch = typedLoopSpeedPatch(typed);
                      if (!patch) return null;
                      if (patch.loopSpeed !== (selectedElement.loopSpeed ?? 1))
                        onUpdateElement(selectedElement.id, patch, true);
                      return patch.loopSpeed;
                    }}
                  />
                )}
              </div>

              {/* Exit Motion */}
              <div className="space-y-2 pt-3 border-t border-[#232834]">
                <label
                  htmlFor="motion-exit-select"
                  className="block text-xs font-medium text-[#9AA3B2]"
                >
                  Exit Motion (at layer out-point)
                </label>
                <select
                  id="motion-exit-select"
                  disabled={Boolean(selectedElement.locked)}
                  value={selectedElement.exitAnimation ?? 'none'}
                  onChange={(e) =>
                    onUpdateElement(
                      selectedElement.id,
                      { exitAnimation: e.target.value as ExitAnimation },
                      true
                    )
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                >
                  {EXIT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {selectedElement.exitAnimation && selectedElement.exitAnimation !== 'none' && (
                  <MotionTimingField
                    id="motion-exit-duration"
                    label="Exit Duration"
                    unit="s"
                    value={selectedElement.exitDuration ?? 0.45}
                    min={EXIT_DURATION_MIN}
                    max={Math.max(EXIT_DURATION_MIN, scene.duration * 0.4)}
                    disabled={Boolean(selectedElement.locked)}
                    title="Type the exact exit duration in seconds, then press Enter. The exit ends at the scene cut and never eats more than 40% of the scene."
                    ariaLabel={`Exit duration in seconds of ${selectedElement.label}`}
                    onCommit={(typed) => {
                      const patch = typedExitDurationPatch(typed, scene.duration);
                      if (!patch) return null;
                      if (patch.exitDuration !== (selectedElement.exitDuration ?? 0.45))
                        onUpdateElement(selectedElement.id, patch, true);
                      return patch.exitDuration;
                    }}
                  />
                )}
              </div>
              <AdvancedInspector key={`motion-${scene.id}-${selectedElement.id}`} sections={[
                { id: 'keyframes', title: Object.keys(normalizeTracks(selectedElement.motionTracks)).length ? 'Motion Composer · Keyframes' : '+ Add custom keyframes', content: <MotionComposerPanel key={selectedElement.id} element={selectedElement} duration={scene.duration} time={sceneLocalTime} onChange={motionTracks=>onUpdateElement(selectedElement.id,{motionTracks},true)} onSeek={onSeekSceneTime} /> },
                ...(showsLayerFontControl(selectedElement.type) && !selectedElement.locked ? [{ id:'typemotion', title:selectedElement.typeMotion?'TypeMotion · Active':'+ Add text animation', content:<TypeMotionPanel element={selectedElement} onChange={typeMotion=>onUpdateElement(selectedElement.id,{typeMotion},true)} onPreview={onPreviewMotion} /> }] : []),
                ...(!selectedElement.locked ? [{ id:'layerlink', title:selectedElement.layerLink?'LayerLink · Linked':'+ Link to parent layer', content:<LayerLinkPanel scene={scene} element={selectedElement} onChange={layerLink=>onUpdateElement(selectedElement.id,{layerLink},true)} /> }] : []),
                ...(!selectedElement.locked ? [{id:'depthmotion',title:selectedElement.depthMotion?'DepthMotion · Active':'+ Add depth / parallax',content:<DepthMotionPanel scene={scene} element={selectedElement} onChange={depthMotion=>onUpdateElement(selectedElement.id,{depthMotion},true)} />}]:[]),
                ...(!selectedElement.locked && selectedElement.type==='shape' ? [{id:'particleforge',title:selectedElement.particleForge?'ParticleForge · Active':'+ Add particle effects',content:<ParticleForgePanel value={selectedElement.particleForge} onChange={particleForge=>onUpdateElement(selectedElement.id,{particleForge},true)} />}]:[]),
                { id: 'physics', title: normalizePhysics(selectedElement.physicsMotion) ? 'PhysicsMotion · Active' : '+ Add physics motion', content: <PhysicsMotionPanel element={selectedElement} onChange={physicsMotion=>onUpdateElement(selectedElement.id,{physicsMotion},true)} /> },
              ]} />
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#9AA3B2] leading-relaxed">
                Select any element on the stage to customize its entrance curve, continuous loop motion, speed, and exit animation.
              </p>
              <button
                type="button"
                onClick={onPreviewMotion}
                className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#252B39] hover:bg-[#FF5722] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preview Scene Motion</span>
              </button>
              <SceneTransitionGallery
                scenes={scenes}
                activeSceneIndex={activeSceneIndex}
                focusedBridgeToIndex={focusedBridgeToIndex}
                onSelectBridge={onSelectBridge}
                onApplyTransition={onApplyBridgeTransition}
                onApplyTransitionAll={onApplyTransitionAll}
                onSmartBridges={onSmartBridges}
                onPreviewBridge={onPreviewBridge}
                onAddScene={onAddScene}
              />
              <AdvancedInspector key={`camera-${scene.id}`} sections={[{id:'camera',title:scene.cameraMotion?.enabled ? 'CameraMotion · Active' : '+ Add camera motion',content:<CameraMotionPanel scene={scene} onChange={onUpdateScene} />}]} />
            </div>
          )
        ) : selectedElement ? (
          <>
            {selectedElement.reservedMedia && <label className="block p-2 rounded border border-white/20 text-xs cursor-pointer">
                {selectedElement.imageUrl||selectedElement.vectorForge?'Replace media':'Fill media slot'} · {selectedElement.reservedMedia.subject}
                <input aria-label="Replace slot media" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg,video/mp4,video/webm" disabled={selectedElement.locked} className="block w-full mt-1" onChange={async ev=>{
                  const file=ev.currentTarget.files?.[0];ev.currentTarget.value='';if(!file)return;
                  try {
                    if(/^video\/(mp4|webm)$/.test(file.type)) {
                      if(!file.size||file.size>25*1024*1024)throw Error('Video must be 1 byte to 25 MB');
                      const url=createManagedMediaUrl(file);
                      try{await new Promise<void>((resolve,reject)=>{const video=document.createElement('video');const timer=setTimeout(()=>{video.removeAttribute('src');reject(Error('Video decode timed out'));},10000);video.onloadeddata=()=>{clearTimeout(timer);video.removeAttribute('src');resolve();};video.onerror=()=>{clearTimeout(timer);video.removeAttribute('src');reject(Error('Video could not be decoded'));};video.muted=true;video.preload='auto';video.src=url;});onUpdateElement(selectedElement.id,{imageUrl:url,mediaKind:'video',vectorForge:undefined},true);}catch(error){discardUnpublishedMediaUrl(url);throw error;}
                    } else {
                      const result=await importImageFilesToLibraryAssets([file]);const url=result.assets[0]?.elementTemplate.imageUrl;
                      if(!url)throw Error(result.rejected[0]??'Could not import media');
                      onUpdateElement(selectedElement.id,{imageUrl:url,mediaKind:'image',vectorForge:undefined},true);
                    }
                    setExportError(null);
                  }catch(error){setExportError(String(error));}
                }}/>
                {exportError&&<span role="alert" className="block text-red-300">{exportError}</span>}
              </label>}
            {/* Quick Alignment & Lock Row */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1" role="group" aria-label="Align element">
                <button
                  type="button"
                  onClick={() => handleAlign('left')}
                  aria-label="Align Left"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('center-h')}
                  aria-label="Center Horizontally"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('right')}
                  aria-label="Align Right"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('top')}
                  aria-label="Align Top"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignStartHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('center-v')}
                  aria-label="Center Vertically"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('bottom')}
                  aria-label="Align Bottom"
                  className="w-7 h-8 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                >
                  <AlignEndHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateElement(selectedElement.id, { locked: !selectedElement.locked }, true)
                }
                aria-pressed={Boolean(selectedElement.locked)}
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  selectedElement.locked
                    ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                    : 'border-[#252A36] bg-[#1D222D] text-[#CBD5E1]'
                }`}
              >
                {selectedElement.locked ? (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Locked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3 h-3" />
                    <span>Lock</span>
                  </>
                )}
              </button>
            </div>

            {/* Exact transform: typed box, same bounds as drag/resize */}
            <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Layer position and size in percent">
              {([
                ['x', 'X %'],
                ['y', 'Y %'],
                ['width', 'W %'],
                ['height', 'H %'],
              ] as [ElementTransformField, string][]).map(([field, label]) => (
                <label key={field} className="block">
                  <span className="block text-[10px] font-medium text-[#9AA3B2] mb-1">{label}</span>
                  <input
                    key={`${selectedElement.id}-${field}-${selectedElement[field]}`}
                    type="number"
                    step="0.1"
                    min={field === 'width' || field === 'height' ? 1 : -99}
                    max={field === 'width' || field === 'height' ? 120 : 99}
                    defaultValue={selectedElement[field]}
                    disabled={Boolean(selectedElement.locked)}
                    title="Type the exact value, then press Enter. A frame-covering layer stays covering; a layer cannot be typed off stage."
                    aria-label={`${label} of ${selectedElement.label}`}
                    onBlur={(e) => {
                      const aspect = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '1:1' ? 1 : aspectRatio === '4:5' ? 4 / 5 : 16 / 9;
                      const patch = elementTransformPatch(selectedElement, field, e.currentTarget.valueAsNumber, aspect);
                      if (!patch || patch[field] === selectedElement[field]) {
                        e.currentTarget.value = String(patch ? patch[field] : selectedElement[field]);
                        return;
                      }
                      onUpdateElement(selectedElement.id, patch, true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') {
                        e.currentTarget.value = String(selectedElement[field]);
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full h-8 px-1.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] tabular-nums focus:outline-none focus:border-[#FF5722] disabled:opacity-50"
                  />
                </label>
              ))}
            </div>

            {/* Text & Data Controls */}
            {selectedElement.type !== 'image' &&
              selectedElement.type !== 'shape' &&
              selectedElement.type !== 'graphic-shape' &&
              selectedElement.type !== 'pattern-visual' && selectedElement.type !== 'animated-graphic' && (
                <div className="space-y-3">
                  {(selectedElement.type === 'metric' ||
                    selectedElement.type === 'stat-pair' ||
                    selectedElement.type === 'step-badge' ||
                    selectedElement.type === 'donut-chart' ||
                    selectedElement.type === 'line-chart' ||
                    selectedElement.type === 'progress-bar' ||
                    selectedElement.type === 'browser-card' ||
                    selectedElement.type === 'chat-bubble' ||
                    selectedElement.type === 'comparison') && (
                    <div>
                      <label
                        htmlFor="inspector-accent-val"
                        className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                      >
                        {selectedElement.type === 'comparison'
                          ? 'After Value'
                          : selectedElement.type === 'browser-card'
                          ? 'URL Address'
                          : selectedElement.type === 'chat-bubble'
                          ? 'Rating / Tag'
                          : 'Highlight Value'}
                      </label>
                      <input
                        id="inspector-accent-val"
                        type="text"
                        value={selectedElement.accentValue ?? ''}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { accentValue: e.target.value }, true)
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm font-mono text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="inspector-text"
                      className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                    >
                      Primary Text
                    </label>
                    <textarea
                      id="inspector-text"
                      rows={2}
                      value={selectedElement.text ?? ''}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, { text: e.target.value }, true)
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] focus:outline-none focus:border-[#FF5722] resize-none"
                    />
                  </div>

                  {(selectedElement.type === 'callout' ||
                    selectedElement.type === 'metric' ||
                    selectedElement.type === 'stat-pair' ||
                    selectedElement.type === 'device-frame' ||
                    selectedElement.type === 'browser-card' ||
                    selectedElement.type === 'chat-bubble' ||
                    selectedElement.type === 'ui-toast' ||
                    selectedElement.type === 'comparison') && (
                    <div>
                      <label
                        htmlFor="inspector-subtext"
                        className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                      >
                        {selectedElement.type === 'comparison'
                          ? 'Before Value'
                          : selectedElement.type === 'chat-bubble'
                          ? 'Author Name'
                          : 'Supporting Line'}
                      </label>
                      <input
                        id="inspector-subtext"
                        type="text"
                        value={selectedElement.subtext ?? ''}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { subtext: e.target.value }, true)
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                      />
                    </div>
                  )}

                  {(selectedElement.type === 'chart' ||
                    selectedElement.type === 'line-chart' ||
                    selectedElement.type === 'donut-chart' ||
                    selectedElement.type === 'funnel-chart' ||
                    selectedElement.type === 'progress-bar') && (
                    <div>
                      <label
                        htmlFor="inspector-chart-values"
                        className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                      >
                        Data Values (0–100, comma separated)
                      </label>
                      <input
                        id="inspector-chart-values"
                        type="text"
                        value={(selectedElement.chartValues ?? [75]).join(', ')}
                        onChange={(e) => {
                          const nums = e.target.value
                            .split(',')
                            .map((s) => Number(s.trim()))
                            .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);
                          if (nums.length > 0) {
                            onUpdateElement(
                              selectedElement.id,
                              {
                                chartValues: nums,
                                accentValue:
                                  selectedElement.type === 'donut-chart' ||
                                  selectedElement.type === 'progress-bar'
                                    ? `${Math.round(nums[0])}%`
                                    : selectedElement.accentValue,
                              },
                              true
                            );
                          }
                        }}
                        className="w-full h-9 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                      />
                    </div>
                  )}

                  {(selectedElement.type === 'checklist' ||
                    selectedElement.type === 'process-flow') && (
                    <div>
                      <label
                        htmlFor="inspector-checklist-rows"
                        className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                      >
                        {selectedElement.type === 'process-flow'
                          ? 'Flow Steps (3 lines)'
                          : 'Checklist Items (one per line)'}
                      </label>
                      <textarea
                        id="inspector-checklist-rows"
                        rows={3}
                        value={(selectedElement.listItems ?? []).join('\n')}
                        onChange={(e) =>
                          onUpdateElement(
                            selectedElement.id,
                            {
                              listItems: e.target.value
                                .split('\n')
                                .map((l) => l.trim())
                                .filter(Boolean),
                            },
                            true
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722] resize-none"
                      />
                    </div>
                  )}
                </div>
              )}

            {/* Inline 1,638-Icon Swapper & Badge Style for Icon-Capable Elements */}
            {(selectedElement.type === 'vector-icon' || selectedElement.lucideIconName) && (
              <div className="space-y-2.5 pt-2 border-t border-[#232834]">
                {selectedElement.type === 'vector-icon' && (
                  <div>
                    <span className="block text-xs font-medium text-[#9AA3B2] mb-1.5">
                      Badge Style
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(['card', 'solid', 'outline', 'minimal'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            onUpdateElement(selectedElement.id, { badgeStyle: st }, true)
                          }
                          className={`py-1 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                            (selectedElement.badgeStyle || 'card') === st
                              ? 'bg-[#FF5722] text-white'
                              : 'bg-[#0F1115] text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <span className="block text-xs font-medium text-[#9AA3B2]">
                  Swap Vector Icon (1,638 built-in)
                </span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6B7486] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={iconQuery}
                    onChange={(e) => setIconQuery(e.target.value)}
                    placeholder="Filter icons (rocket, chart...)"
                    aria-label="Filter icons to swap"
                    className="w-full h-8 pl-8 pr-2 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722]"
                  />
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {filteredIcons.map((iconName) => {
                    const active = selectedElement.lucideIconName === iconName;
                    return (
                      <button
                        key={iconName}
                        type="button"
                        title={iconName}
                        aria-label={`Use ${iconName} icon`}
                        onClick={() =>
                          onUpdateElement(selectedElement.id, { lucideIconName: iconName }, true)
                        }
                        className={`h-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                          active
                            ? 'border-[#FF5722] bg-[#FF5722]/20'
                            : 'border-[#252A36] bg-[#0F1115] hover:border-[#49536A]'
                        }`}
                      >
                        <LucideIconRenderer name={iconName} color="#F4F6F8" className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Color, Background, Scale & Rotation */}
            <div className="space-y-3 pt-2 border-t border-[#232834]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#9AA3B2]">Accent / Text Color</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9AA3B2] cursor-pointer">
                  <span>Custom</span>
                  <input
                    type="color"
                    aria-label="Custom accent color"
                    value={selectedElement.color}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, { color: e.target.value }, true)
                    }
                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((swatch) => {
                  const active = selectedElement.color.toLowerCase() === swatch.toLowerCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => onUpdateElement(selectedElement.id, { color: swatch }, true)}
                      aria-label={`Set color ${swatch}`}
                      aria-pressed={active}
                      style={{ backgroundColor: swatch }}
                      className={`w-7 h-7 rounded-full border transition-transform cursor-pointer ${
                        active
                          ? 'border-white scale-110 ring-2 ring-[#FF5722]'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              {selectedElement.bgColor && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-[#9AA3B2]">Surface Fill</span>
                  <input
                    type="color"
                    aria-label="Custom background fill"
                    value={selectedElement.bgColor}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, { bgColor: e.target.value }, true)
                    }
                    className="w-7 h-6 rounded border-0 bg-transparent cursor-pointer"
                  />
                </div>
              )}

              {showsLayerFontControl(selectedElement.type) && (
                <LayerFontControls key={selectedElement.id} element={selectedElement} onChange={fontFamily => onUpdateElement(selectedElement.id, { fontFamily }, true)} onWeightChange={fontWeight => onUpdateElement(selectedElement.id, { fontWeight }, true)} onCaseChange={textCase => onUpdateElement(selectedElement.id, { textCase }, true)} onLetterSpacingChange={letterSpacing => onUpdateElement(selectedElement.id, { letterSpacing }, true)} onLineHeightChange={lineHeight => onUpdateElement(selectedElement.id, { lineHeight }, true)} onAlignChange={textAlign => onUpdateElement(selectedElement.id, { textAlign }, true)} />
              )}

              {selectedElement.type !== 'image' &&
                selectedElement.type !== 'shape' &&
                selectedElement.type !== 'graphic-shape' &&
                selectedElement.type !== 'pattern-visual' && selectedElement.type !== 'animated-graphic' && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="inspector-fontsize" className="text-[#9AA3B2]">
                        Text Scale
                      </label>
                      <span className="inline-flex items-center gap-0.5">
                        <input
                          key={`${selectedElement.id}-fontsize-${selectedElement.fontSize}`}
                          type="number"
                          step="1"
                          min={FONT_SIZE_MIN}
                          max={FONT_SIZE_MAX}
                          defaultValue={Number(selectedElement.fontSize.toFixed(2))}
                          disabled={Boolean(selectedElement.locked)}
                          title={`Type the exact text size in px, then press Enter. Values clamp to ${FONT_SIZE_MIN} to ${FONT_SIZE_MAX}.`}
                          aria-label={`Text size in px of ${selectedElement.label}`}
                          onBlur={(e) => {
                            const shown = Number(selectedElement.fontSize.toFixed(2));
                            const patch = typedFontSizePatch(e.currentTarget.valueAsNumber);
                            if (!patch || e.currentTarget.valueAsNumber === shown || patch.fontSize === selectedElement.fontSize) {
                              e.currentTarget.value = String(!patch || e.currentTarget.valueAsNumber === shown ? shown : patch.fontSize);
                              return;
                            }
                            onUpdateElement(selectedElement.id, patch, true);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                            if (e.key === 'Escape') {
                              e.currentTarget.value = String(Number(selectedElement.fontSize.toFixed(2)));
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-16 h-7 px-1.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] tabular-nums text-right focus:outline-none focus:border-[#FF5722] disabled:opacity-50"
                        />
                        <span className="font-mono text-[#F4F6F8]">px</span>
                      </span>
                    </div>
                    <input
                      id="inspector-fontsize"
                      type="range"
                      min={FONT_SIZE_MIN}
                      max={FONT_SIZE_MAX}
                      step={1}
                      disabled={Boolean(selectedElement.locked)}
                      value={Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, selectedElement.fontSize))}
                      onChange={(e) => {
                        onUpdateElement(
                          selectedElement.id,
                          { fontSize: Number(e.target.value) },
                          true
                        )
                      }}
                      className="w-full accent-[#FF5722] cursor-pointer"
                    />
                  </div>
                )}

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="inspector-rotation" className="text-[#9AA3B2]">
                    Rotation
                  </label>
                  <span className="inline-flex items-center gap-0.5">
                    <input
                      key={`${selectedElement.id}-rotation-${selectedElement.rotation ?? 0}`}
                      type="number"
                      step="0.5"
                      defaultValue={selectedElement.rotation ?? 0}
                      disabled={Boolean(selectedElement.locked)}
                      title="Type the exact angle in degrees, then press Enter. Angles wrap into -180 to 180."
                      aria-label={`Rotation in degrees of ${selectedElement.label}`}
                      onBlur={(e) => {
                        const aspect = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '1:1' ? 1 : aspectRatio === '4:5' ? 4 / 5 : 16 / 9;
                        const patch = typedRotationPatch(selectedElement, e.currentTarget.valueAsNumber, aspect);
                        if (!patch || (patch.rotation === (selectedElement.rotation ?? 0) && patch.x === selectedElement.x && patch.y === selectedElement.y && (patch.width ?? selectedElement.width) === selectedElement.width && (patch.height ?? selectedElement.height) === selectedElement.height)) {
                          e.currentTarget.value = String(patch ? patch.rotation : (selectedElement.rotation ?? 0));
                          return;
                        }
                        onUpdateElement(selectedElement.id, patch, true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          e.currentTarget.value = String(selectedElement.rotation ?? 0);
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-16 h-7 px-1.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] tabular-nums text-right focus:outline-none focus:border-[#FF5722] disabled:opacity-50"
                    />
                    <span className="font-mono text-[#F4F6F8]">°</span>
                  </span>
                </div>
                <input
                  id="inspector-rotation"
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  disabled={Boolean(selectedElement.locked)}
                  value={selectedElement.rotation ?? 0}
                  onChange={(e) =>
                    onUpdateElement(
                      selectedElement.id,
                      rotateElementPatch(
                        selectedElement,
                        Number(e.target.value),
                        aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '1:1' ? 1 : aspectRatio === '4:5' ? 4 / 5 : 16 / 9
                      ),
                      true
                    )
                  }
                  className="w-full accent-[#FF5722] cursor-pointer"
                />
              </div>

              <div>
                <div className="text-xs mb-1 text-[#9AA3B2]">Flip</div>
                <div className="flex gap-2">
                  {([['flipX', 'Flip horizontally'], ['flipY', 'Flip vertically']] as const).map(([field, label]) => (
                    <button
                      key={field}
                      type="button"
                      disabled={Boolean(selectedElement.locked)}
                      aria-pressed={Boolean(selectedElement[field])}
                      aria-label={`${label}: ${selectedElement.label}`}
                      title={`${label} — mirrors the layer in place; press again to undo`}
                      onClick={() => onUpdateElement(
                        selectedElement.id,
                        { [field]: !selectedElement[field] },
                        true
                      )}
                      className={`flex-1 h-7 rounded-lg border text-xs disabled:opacity-50 ${selectedElement[field] ? 'bg-[#FF5722] border-[#FF5722] text-white' : 'bg-[#0F1115] border-[#2A303E] text-[#F4F6F8]'}`}
                    >
                      {field === 'flipX' ? '⇋ Horizontal' : '⇵ Vertical'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="inspector-opacity" className="text-[#9AA3B2]">
                    Opacity
                  </label>
                  <span className="inline-flex items-center gap-0.5">
                    <input
                      key={`${selectedElement.id}-opacity-${selectedElement.opacity}`}
                      type="number"
                      step="1"
                      min={0}
                      max={100}
                      defaultValue={Number((selectedElement.opacity * 100).toFixed(2))}
                      disabled={Boolean(selectedElement.locked)}
                      title="Type the exact opacity percent, then press Enter. Values clamp to 0 to 100."
                      aria-label={`Opacity percent of ${selectedElement.label}`}
                      onBlur={(e) => {
                        const shown = Number((selectedElement.opacity * 100).toFixed(2));
                        const patch = typedOpacityPatch(e.currentTarget.valueAsNumber);
                        if (!patch || e.currentTarget.valueAsNumber === shown || patch.opacity === selectedElement.opacity) {
                          e.currentTarget.value = String(patch ? Number((patch.opacity * 100).toFixed(2)) : shown);
                          return;
                        }
                        onUpdateElement(selectedElement.id, patch, true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          e.currentTarget.value = String(Number((selectedElement.opacity * 100).toFixed(2)));
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-16 h-7 px-1.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs font-mono text-[#F4F6F8] tabular-nums text-right focus:outline-none focus:border-[#FF5722] disabled:opacity-50"
                    />
                    <span className="font-mono text-[#F4F6F8]">%</span>
                  </span>
                </div>
                <input
                  id="inspector-opacity"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  disabled={Boolean(selectedElement.locked)}
                  value={selectedElement.opacity}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, { opacity: Number(e.target.value) }, true)
                  }
                  className="w-full accent-[#FF5722] cursor-pointer"
                />
              </div>
            </div>

            {/* Layer Actions */}
            <div className="pt-3 border-t border-[#232834] space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeLayerOrder(selectedElement.id, 'up')}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Bring Forward</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLayerOrder(selectedElement.id, 'down')}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send Back</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onDuplicateElement(selectedElement.id)}
                  title="Duplicate in this scene (Ctrl+D) · Ctrl+C copies the layer, Ctrl+V pastes it in any scene"
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteElement(selectedElement.id)}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#2A191B] hover:bg-[#DC2626] text-xs font-medium text-[#FCA5A5] hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
              {isTransparentObjectExportable(selectedElement) && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => exportTransparent(selectedElement, 'svg')}
                    title="Download this layer alone as editable transparent SVG"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Transparent SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportTransparent(selectedElement, 'png')}
                    title="Download this layer alone as transparent PNG"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Transparent PNG</span>
                  </button>
                </div>
              )}
              {exportError && <p role="alert" className="text-xs text-[#FCA5A5]">{exportError}</p>}
            </div>
            {/* Layer in/out timing is always available for the selected layer. */}
            <AdvancedInspector key={`graphics-${scene.id}-${selectedElement.id}`} sections={[
                ...(selectedElement.type === 'animated-graphic' ? [{id:'graphic',title:selectedElement.graphicKind?.startsWith('vm-') ? 'VectorMotion settings' : 'Graphic motion settings',content:
<div className="space-y-3 border-t border-[#252A36] pt-3">
                <h3 className="text-xs font-semibold text-[#F4F6F8]">Graphic motion</h3>
                <label className="block text-xs text-[#9AA3B2]">Motion speed: {(selectedElement.graphicSpeed ?? 1).toFixed(2)}×
                  <input className="w-full" type="range" min={0} max={4} step={0.05} value={selectedElement.graphicSpeed ?? 1}
                    onChange={e => onUpdateElement(selectedElement.id, {graphicSpeed: Number(e.target.value)}, true)} />
                </label>
                {selectedElement.graphicKind?.startsWith('vm-') && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#F4F6F8]">VectorMotion · independent channels</div>
                    {(['graphicFlowSpeed', 'graphicMechanismSpeed', 'graphicIntensity'] as const).filter(key => selectedElement.graphicKind !== 'vm-soil-erosion' || key === 'graphicFlowSpeed').filter(key => key !== 'graphicIntensity' || selectedElement.graphicKind !== 'vm-water-treatment').map(key => (
                      <label key={key} className="block text-xs text-[#9AA3B2]">{key === 'graphicFlowSpeed' ? 'Flow speed' : key === 'graphicMechanismSpeed' ? 'Mechanism speed' : 'Motion amplitude'}: {(selectedElement[key] ?? 1).toFixed(2)}
                        <input className="w-full" type="range" min={0} max={key === 'graphicIntensity' ? 1 : 4} step={0.05} value={selectedElement[key] ?? 1} onChange={e => onUpdateElement(selectedElement.id, {[key]: Number(e.target.value)}, true)} />
                      </label>
                    ))}
                  </div>
                )}
                <label className="flex items-center justify-between text-xs text-[#9AA3B2]">Secondary color
                  <input type="color" value={selectedElement.secondaryColor || '#f3b866'} onChange={e => onUpdateElement(selectedElement.id, {secondaryColor:e.target.value}, true)} />
                </label>
                <button className="text-xs text-[#CBD5E1] border border-[#252A36] rounded px-2 py-1" onClick={()=>onUpdateElement(selectedElement.id,{graphicSpeed:1,graphicFlowSpeed:1,graphicMechanismSpeed:1,graphicIntensity:1,secondaryColor:'#f3b866'},true)}>Reset motion settings</button>
              </div>}] : []),
                ...(selectedElement.type === 'animated-graphic' && selectedElement.graphicKind?.startsWith('sb-') ? [{id:'sb',title:'SceneBuilder settings',content:<SceneBuilderPanel key={selectedElement.id} element={selectedElement} onChange={sceneParts=>onUpdateElement(selectedElement.id,{sceneParts},true)} />}] : []),
                ...(selectedElement.type === 'animated-graphic' && selectedElement.graphicKind?.startsWith('dm-') ? [{id:'dm',title:'DataMotion settings',content:<DataMotionPanel key={selectedElement.id} element={selectedElement} onChange={dataMotion=>onUpdateElement(selectedElement.id,{dataMotion},true)} />}] : []),
                ...(selectedElement.type === 'animated-graphic' && selectedElement.graphicKind?.startsWith('gm-') ? [{id:'gm',title:'GeoMotion settings',content:<GeoMotionPanel key={selectedElement.id} element={selectedElement} onChange={geoMotion=>onUpdateElement(selectedElement.id,{geoMotion},true)} />}] : []),
                ...(selectedElement.type === 'animated-graphic' && selectedElement.graphicKind?.startsWith('ds-') ? [{id:'ds',title:'Documentary settings',content:<DocumentaryPanel key={selectedElement.id} element={selectedElement} onChange={documentary=>onUpdateElement(selectedElement.id,{documentary},true)} />}] : []),
                ...[{id:'timing',title:selectedElement.clipWindow ? 'Layer timing · Active' : '+ Layer in/out timing',content:
                  <fieldset disabled={selectedElement.locked} className="space-y-2 min-w-0">
                    {(['start','end'] as const).map(edge => <label key={`${edge}-${JSON.stringify(selectedElement.clipWindow)}-${scene.duration}`} className="block text-xs text-[#9AA3B2]">{edge === 'start' ? 'Start time (s)' : 'End time (s)'}
                      <input type="number" step="0.001" min={0} max={scene.duration} defaultValue={clipWindow(selectedElement,scene.duration)[edge]} className="w-full rounded bg-[#0F1115] border border-[#2A303E] p-2 text-xs text-[#F4F6F8]" onBlur={e=>{const w=clipWindow(selectedElement,scene.duration);const value=e.currentTarget.valueAsNumber;if(!Number.isFinite(value)){e.currentTarget.value=String(w[edge]);return;}const next=editClip(w,edge,value-w[edge],scene.duration);e.currentTarget.value=String(next[edge]);if(next.start!==w.start||next.end!==w.end)onUpdateElement(selectedElement.id,{clipWindow:next},true);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} />
                    </label>)}
                    <p className="text-xs text-[#9AA3B2]">Duration: {(clipWindow(selectedElement,scene.duration).end-clipWindow(selectedElement,scene.duration).start).toFixed(3)}s</p>
                    {selectedElement.clipWindow && <button type="button" className="text-xs text-[#CBD5E1] border border-[#252A36] rounded px-2 py-1" onClick={()=>onUpdateElement(selectedElement.id,{clipWindow:undefined},true)}>Restore full scene duration</button>}
                    <p className="text-xs text-[#9AA3B2]">Entrance plays at the start time, exit motion at the end time — each layer comes and goes on its own clock.</p>
                  </fieldset>}],
              ]} />
          </>
        ) : (
          /* Scene Properties when no element is selected */
          <>
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="scene-title-input"
                  className="block text-xs font-medium text-[#9AA3B2] mb-1.5"
                >
                  Scene Title
                </label>
                <input
                  id="scene-title-input"
                  type="text"
                  value={scene.title}
                  onChange={(e) => onUpdateScene({ title: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="scene-duration-slider" className="text-[#9AA3B2]">
                    Scene Duration
                  </label>
                  <span className="font-mono text-[#F4F6F8] tabular-nums">
                    {scene.duration.toFixed(1)}s
                  </span>
                </div>
                <input
                  id="scene-duration-slider"
                  type="range"
                  min={1.5}
                  max={10}
                  step={0.5}
                  value={scene.duration}
                  onChange={(e) => onUpdateScene({ duration: Number(e.target.value) })}
                  className="w-full accent-[#FF5722] cursor-pointer"
                />
              </div>

              <SceneTransitionGallery
                scenes={scenes}
                activeSceneIndex={activeSceneIndex}
                focusedBridgeToIndex={focusedBridgeToIndex}
                onSelectBridge={onSelectBridge}
                onApplyTransition={onApplyBridgeTransition}
                onApplyTransitionAll={onApplyTransitionAll}
                onSmartBridges={onSmartBridges}
                onPreviewBridge={onPreviewBridge}
                onAddScene={onAddScene}
              />
            </div>

            <div className="pt-3 border-t border-[#232834] space-y-3" data-testid="inspector-caption-section">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Captions className="w-3.5 h-3.5 text-[#FF5722] shrink-0" aria-hidden="true" />
                  <label
                    htmlFor="scene-caption-input"
                    className="text-xs font-semibold text-[#F4F6F8] truncate"
                  >
                    Voiceover Caption
                  </label>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleCaptions}
                    aria-pressed={showCaptions}
                    aria-label={showCaptions ? 'Hide captions' : 'Show captions'}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                      showCaptions
                        ? 'border-[#10B981]/50 bg-[#10B981]/12 text-[#34D399]'
                        : 'border-[#2E3545] bg-[#181C24] text-[#9AA3B2]'
                    }`}
                  >
                    {showCaptions ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    data-testid="inspector-open-caption-studio"
                    onClick={onOpenCaptionStudio}
                    className="px-2.5 py-1 rounded-md bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>Studio</span>
                  </button>
                </div>
              </div>

              <textarea
                id="scene-caption-input"
                rows={3}
                value={scene.caption}
                onChange={(e) => onUpdateScene({ caption: e.target.value })}
                placeholder="Write narration text shown as captions..."
                className="w-full px-3 py-2 rounded-lg bg-[#0F1115] border border-[#2A303E] text-sm text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722] resize-none"
              />

              {/* Interactive Word Emphasis Clicker */}
              {scene.caption.trim() && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#9AA3B2]">
                    <span>Tap words to emphasize</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(
                        (scene.caption.trim().split(/\s+/).length / Math.max(0.5, scene.duration)) *
                          60
                      )}{' '}
                      WPM
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {scene.caption
                      .trim()
                      .split(/\s+/)
                      .map((word, wIdx) => {
                        const highlighted = (scene.captionHighlightedWords ?? []).includes(wIdx);
                        return (
                          <button
                            key={`${scene.id}-capw-${wIdx}`}
                            type="button"
                            aria-pressed={highlighted}
                            onClick={() => {
                              const current = scene.captionHighlightedWords ?? [];
                              const next = highlighted
                                ? current.filter((i) => i !== wIdx)
                                : [...current, wIdx].sort((a, b) => a - b);
                              onUpdateScene({ captionHighlightedWords: next });
                            }}
                            className={`px-1.5 py-0.5 rounded text-[11px] border cursor-pointer transition-colors ${
                              highlighted
                                ? 'bg-[#FF5722]/20 border-[#FF5722] text-[#FF8A65] font-semibold'
                                : 'bg-[#161B25] border-[#272E3D] text-[#CBD5E1] hover:border-[#49536A]'
                            }`}
                          >
                            {word}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Quick Caption Templates Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#9AA3B2]">Caption Templates</span>
                  <button
                    type="button"
                    onClick={onOpenCaptionStudio}
                    className="text-[#FF8A65] hover:text-[#FF6B3D] font-medium cursor-pointer"
                  >
                    All 10 & Styling
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAPTION_TEMPLATES.slice(0, 6).map((tpl) => {
                    const active = captionStyle.templateId === tpl.id;
                    const s = tpl.style;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        data-testid={`inspector-caption-tpl-${tpl.id}`}
                        aria-pressed={active}
                        onClick={() => onApplyCaptionTemplate(tpl.id)}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition-all ${
                          active
                            ? 'bg-[#1C212D] border-[#FF5722] ring-1 ring-[#FF5722]/50'
                            : 'bg-[#131720] border-[#242B39] hover:border-[#3D465A]'
                        }`}
                      >
                        <div
                          style={{
                            fontFamily: getCaptionFontCss(s.fontFamily),
                            fontWeight: s.fontWeight,
                          }}
                          className="text-[11px] leading-tight truncate flex items-center gap-1"
                        >
                          <span style={{ color: s.textColor }}>{tpl.sampleWords[0]}</span>
                          <span
                            style={{
                              color: s.activeWordColor,
                              backgroundColor:
                                s.activePillColor !== 'transparent'
                                  ? s.activePillColor
                                  : 'transparent',
                              padding: s.activePillColor !== 'transparent' ? '0 3px' : undefined,
                              borderRadius: s.activePillColor !== 'transparent' ? '3px' : undefined,
                            }}
                          >
                            {tpl.sampleWords[1]}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#9AA3B2] mt-1 truncate">{tpl.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fast Pacing & Position Controls */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="inspector-cap-chunk" className="text-[#9AA3B2]">
                      Words/Chunk
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {captionStyle.wordsPerChunk >= 12 ? 'Full' : captionStyle.wordsPerChunk}
                    </span>
                  </div>
                  <input
                    id="inspector-cap-chunk"
                    type="range"
                    min={2}
                    max={12}
                    step={1}
                    value={captionStyle.wordsPerChunk}
                    onChange={(e) =>
                      onUpdateCaptionStyle({ wordsPerChunk: Number(e.target.value) })
                    }
                    className="w-full accent-[#FF5722] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="inspector-cap-pos" className="text-[#9AA3B2]">
                      Y Position
                    </label>
                    <span className="font-mono text-[#F4F6F8] tabular-nums">
                      {captionStyle.verticalOffsetPct}%
                    </span>
                  </div>
                  <input
                    id="inspector-cap-pos"
                    type="range"
                    min={8}
                    max={92}
                    step={1}
                    value={captionStyle.verticalOffsetPct}
                    onChange={(e) =>
                      onUpdateCaptionStyle({ verticalOffsetPct: Number(e.target.value) })
                    }
                    className="w-full accent-[#FF5722] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#232834]">
              <span className="block text-xs font-medium text-[#9AA3B2]">Background Theme</span>
              <div className="grid grid-cols-3 gap-2">
                {BACKGROUND_PRESETS.map((preset) => {
                  const active =
                    scene.backgroundType !== 'image' &&
                    scene.backgroundColor === preset.color &&
                    scene.backgroundGradient === preset.gradient;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateScene({
                          backgroundType: preset.type,
                          backgroundColor: preset.color,
                          backgroundGradient: preset.gradient,
                          backgroundImage: undefined,
                        })
                      }
                      style={{
                        backgroundColor: preset.color,
                        backgroundImage: preset.gradient,
                      }}
                      className={`h-11 rounded-lg border text-[11px] font-medium px-1.5 flex items-end pb-1 cursor-pointer transition-all ${
                        preset.color === '#F3EFE7' ? 'text-[#14171F]' : 'text-white/90'
                      } ${
                        active
                          ? 'border-[#FF5722] ring-1 ring-[#FF5722]'
                          : 'border-[#2E3545] hover:border-[#49536A]'
                      }`}
                    >
                      <span className="truncate">{preset.name}</span>
                    </button>
                  );
                })}
              </div>

              <span className="block text-xs font-medium text-[#9AA3B2] pt-2">
                Illustrated Backdrop
              </span>
              <div className="grid grid-cols-3 gap-2">
                {BG_IMAGES.map((img) => {
                  const active =
                    scene.backgroundType === 'image' && scene.backgroundImage === img.url;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() =>
                        onUpdateScene({
                          backgroundType: 'image',
                          backgroundImage: img.url,
                        })
                      }
                      aria-label={`Set ${img.label} background`}
                      className={`h-12 rounded-lg overflow-hidden border cursor-pointer transition-all ${
                        active
                          ? 'border-[#FF5722] ring-1 ring-[#FF5722]'
                          : 'border-[#2E3545] hover:border-[#49536A]'
                      }`}
                    >
                      <img
                        src={img.url}
                        alt={img.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <AdvancedInspector key={`camera-${scene.id}`} sections={[{id:'camera',title:scene.cameraMotion?.enabled ? 'CameraMotion · Active' : '+ Add camera motion',content:<CameraMotionPanel scene={scene} onChange={onUpdateScene} />}]} />
          </>
        )}
      </div>
    </aside>
  );
}

// Playback commits currentTime every rAF in App; inspector only needs
// scene/selection + coarse time. Memo comparator ignores inline
// callbacks (they capture the same scene while non-function props are
// unchanged) so the heavy panel does not re-render at 60fps.
export const InspectorPanel = memo(InspectorPanelImpl, (a, b) => {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.every(k => typeof a[k] === 'function' || Object.is(a[k], b[k]));
});
