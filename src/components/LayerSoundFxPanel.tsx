import { useMemo, useState } from 'react';
import {
  AudioLines,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  CanvasElement,
  LayerSfxPreset,
  LayerSfxTrigger,
  LayerSoundFx,
  Scene,
} from '../types/studio';
import {
  computeLayerPhysicsAudioProfile,
  createDefaultLayerSoundFx,
  FOLEY_PRESET_MAP,
  FOLEY_PRESETS,
  recommendSmartFoley, foleyEnterTime,
  kinetiFoleyEngine,
  type FoleyCategory,
} from '../utils/kinetiFoley';

interface LayerSoundFxPanelProps {
  scene: Scene;
  selectedElement: CanvasElement | null;
  onSelectElement: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>, commitHistory?: boolean) => void;
  onAutoFoleyScene: (mode?: 'smart' | 'classic' | 'replace') => void;
  onClearSceneFoley: () => void;
}

const TRIGGER_OPTIONS: Array<{ id: LayerSfxTrigger; label: string }> = [
  { id: 'on-enter', label: 'On Enter' },
  { id: 'on-exit', label: 'On Exit' },
  { id: 'enter-and-exit', label: 'Enter + Exit' },
  { id: 'loop-pulse', label: 'Loop Pulse' },
];

const FOLEY_CATEGORIES: Array<FoleyCategory | 'All'> = [
  'All',
  'Motion',
  'Impact',
  'UI & Data',
  'Editorial',
  'Cinematic', 'Impacts & Materials', 'Mechanical', 'Nature & Water', 'Transport', 'Science & Technology', 'Finance & Commerce',
];

function recommendPresetForElement(el: CanvasElement): LayerSfxPreset {
  const smart=recommendSmartFoley(el); if(smart)return smart;
  if (el.animation === 'typewriter') return 'mechanical-tick';
  if (el.easing === 'bounce' || el.animation === 'bounce-in') return 'rubber-bounce';
  if (el.easing === 'elastic') return 'elastic-boing';
  if (el.type === 'heading' || el.type === 'body') return 'silk-whoosh';
  if (
    el.type === 'chart' ||
    el.type === 'donut-chart' ||
    el.type === 'line-chart' ||
    el.type === 'funnel-chart' ||
    el.type === 'metric' ||
    el.type === 'stat-pair'
  ) {
    return 'data-chime';
  }
  if (el.type === 'callout') return 'sub-thud';
  if (el.type === 'pattern-visual' || el.type === 'image') return 'vinyl-shimmer';
  return 'glass-pop';
}

function formatPanLabel(pan: number): string {
  if (Math.abs(pan) < 0.06) return 'Center';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L ${pct}%` : `R ${pct}%`;
}

export function LayerSoundFxPanel({
  scene,
  selectedElement,
  onSelectElement,
  onUpdateElement,
  onAutoFoleyScene,
  onClearSceneFoley,
}: LayerSoundFxPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<FoleyCategory | 'All'>('All');

  const [search,setSearch]=useState('');
  const filteredPresets=useMemo(()=>FOLEY_PRESETS.filter(p=>(categoryFilter==='All'||p.category===categoryFilter)&&`${p.label} ${p.category} ${p.description}`.toLowerCase().includes(search.toLowerCase().trim())),[categoryFilter,search]);

  const activeLayerSfxCount = useMemo(
    () => scene.elements.filter((el) => el.soundFx?.enabled).length,
    [scene.elements]
  );

  const sortedLayers = useMemo(
    () => [...scene.elements].sort((a, b) => b.zIndex - a.zIndex),
    [scene.elements]
  );

  const physicsProfile = useMemo(() => {
    if (!selectedElement?.soundFx) return null;
    return computeLayerPhysicsAudioProfile(selectedElement, 'enter');
  }, [selectedElement]);

  const patchSfx = (
    el: CanvasElement,
    patch: Partial<LayerSoundFx>,
    auditionAfter = false
  ) => {
    const base = el.soundFx ?? createDefaultLayerSoundFx(recommendPresetForElement(el));
    const nextSfx: LayerSoundFx = { ...base, ...patch };
    if(patch.preset!==undefined||patch.trigger!==undefined)nextSfx.cueAnchor=undefined;
    onUpdateElement(el.id, { soundFx: nextSfx }, true);
    if (auditionAfter && nextSfx.enabled) {
      kinetiFoleyEngine.playLayerElement({ ...el, soundFx: nextSfx }, 'enter', 0.9);
    }
  };

  // Scene-level Layer SFX Mixer when no individual element is selected
  if (!selectedElement) {
    return (
      <div className="space-y-4">
        <div className="p-3 rounded-xl bg-[#0F1115] border border-[#252A36] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <AudioLines className="w-4 h-4 text-[#FF5722]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#F4F6F8]">
                KinetiFoley™ Layer SFX
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#9AA3B2] tabular-nums">
              {activeLayerSfxCount}/{scene.elements.length} scored
            </span>
          </div>
          <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
            Attach physics-coupled stereo sound effects to any individual layer, or intelligently score relevant layers without overwriting existing sound effects.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={()=>onAutoFoleyScene('smart')}
              className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Auto-Foley Scene</span>
            </button>
            {activeLayerSfxCount > 0 && (
              <button
                type="button"
                onClick={onClearSceneFoley}
                aria-label="Clear all sound effects in this scene"
                className="min-h-[36px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#2A191B] text-xs text-[#CBD5E1] hover:text-[#FCA5A5] cursor-pointer transition-colors"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#AAB4C4]">
            <button type="button" className="hover:text-white underline" onClick={()=>onAutoFoleyScene('classic')}>Classic auto-score</button>
            {activeLayerSfxCount>0&&<button type="button" className="hover:text-white underline" onClick={()=>onAutoFoleyScene('replace')}>Re-score existing SFX</button>}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#9AA3B2]">
            Per-Layer Sound Mixer
          </span>
          {sortedLayers.length === 0 ? (
            <p className="text-xs text-[#9AA3B2] py-6 text-center">
              Add layers to attach individual sound effects.
            </p>
          ) : (
            sortedLayers.map((layer) => {
              const sfx = layer.soundFx;
              const presetLabel = sfx?.enabled ? FOLEY_PRESET_MAP[sfx.preset]?.label : null;
              const pan = sfx?.enabled ? computeLayerPhysicsAudioProfile(layer).pan : 0;
              return (
                <div
                  key={layer.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                    sfx?.enabled
                      ? 'bg-[#1D1817] border-[#FF5722]/45'
                      : 'bg-[#191D26] border-[#262C3A] hover:border-[#3A4356]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectElement(layer.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-xs font-medium text-[#F4F6F8] truncate">{layer.label}</p>
                    <p className="text-[10px] text-[#9AA3B2] truncate">
                      {presetLabel ? `${presetLabel} · ${formatPanLabel(pan)}` : 'No SFX · click to add'}
                    </p>
                  </button>

                  {sfx?.enabled ? (
                    <button
                      type="button"
                      onClick={() => kinetiFoleyEngine.playLayerElement(layer, 'enter', 0.9)}
                      aria-label={`Audition SFX on ${layer.label}`}
                      className="w-7 h-7 rounded-lg bg-[#FF5722]/15 hover:bg-[#FF5722] text-[#FF8A65] hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const rec = recommendPresetForElement(layer);
                        patchSfx(layer, createDefaultLayerSoundFx(rec), true);
                        onSelectElement(layer.id);
                      }}
                      aria-label={`Add sound effect to ${layer.label}`}
                      className="px-2 h-7 rounded-lg bg-[#232937] hover:bg-[#FF5722] text-[11px] font-medium text-[#F4F6F8] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>SFX</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const sfx = selectedElement.soundFx;

  // Layer selected, no SFX attached yet
  if (!sfx) {
    const recPreset = recommendPresetForElement(selectedElement);
    const recMeta = FOLEY_PRESET_MAP[recPreset];
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-[#0F1115] border border-[#252A36] text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/40 flex items-center justify-center mx-auto">
            <AudioLines className="w-5 h-5 text-[#FF5722]" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#F4F6F8]">
              KinetiFoley™ Spatial Layer SFX
            </p>
            <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
              Synthesizes live stereo sound automatically coupled to{' '}
              <span className="text-[#F4F6F8] font-medium">{selectedElement.label}</span>&apos;s X position, size weight, and motion easing.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              patchSfx(selectedElement, createDefaultLayerSoundFx(recPreset, 'on-enter'), true)
            }
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add {recMeta.label} SFX</span>
          </button>
        </div>

        <button
          type="button"
          onClick={()=>onAutoFoleyScene('smart')}
          className="w-full min-h-[36px] px-3 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] border border-[#2C3344] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#FF5722]" aria-hidden="true" />
          <span>Auto-Foley Scene</span>
        </button>
        <button type="button" className="text-[10px] text-[#AAB4C4] hover:text-white underline" onClick={()=>onAutoFoleyScene('classic')}>Classic auto-score</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Primary Audition & Enable/Remove Controls */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!sfx.enabled}
          onClick={() => kinetiFoleyEngine.playLayerElement(selectedElement, 'enter', 0.92)}
          className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Audition Layer SFX</span>
        </button>
        <button
          type="button"
          onClick={() => patchSfx(selectedElement, { enabled: !sfx.enabled }, false)}
          aria-label={sfx.enabled ? 'Mute layer SFX' : 'Enable layer SFX'}
          aria-pressed={!sfx.enabled}
          title={sfx.enabled ? 'Mute this layer SFX' : 'Enable this layer SFX'}
          className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
            sfx.enabled
              ? 'bg-[#1B202C] border-[#2C3345] text-[#CBD5E1] hover:text-white'
              : 'bg-[#2A191B] border-[#7F1D1D] text-[#FCA5A5]'
          }`}
        >
          {sfx.enabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onUpdateElement(selectedElement.id, { soundFx: undefined }, true)}
          aria-label="Remove layer SFX"
          title="Remove SFX from layer"
          className="w-9 h-9 rounded-lg bg-[#1B202C] hover:bg-[#2A191B] border border-[#2C3345] text-[#9AA3B2] hover:text-[#FCA5A5] flex items-center justify-center cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live KinetiFoley Physics Visualizer & Stereo Spatial Radar */}
      {physicsProfile && (
        <div
          data-testid="kinetifoley-physics-card"
          className="p-3 rounded-xl bg-[#0F1115] border border-[#252A36] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#F4F6F8] inline-flex items-center gap-1">
              <Zap className="w-3 h-3 text-[#FF5722]" aria-hidden="true" />
              <span>Physics-Coupled Envelope</span>
            </span>
            <span className="font-mono text-[10px] text-[#FF8A65] tabular-nums">
              {physicsProfile.durationSec.toFixed(2)}s
            </span>
          </div>

          {/* 32-Bar Computed Foley Envelope Waveform */}
          <div
            className="h-10 px-1.5 py-1 rounded-lg bg-[#090B10] border border-[#1E2432] flex items-end gap-[2px]"
            aria-hidden="true"
          >
            {physicsProfile.waveformBars.map((bar, idx) => (
              <span
                key={idx}
                className={`flex-1 rounded-xs ${
                  sfx.enabled
                    ? bar > 0.62
                      ? 'bg-[#FF5722]'
                      : 'bg-[#F59E0B]/75'
                    : 'bg-[#363E50]'
                }`}
                style={{ height: `${Math.round(bar * 100)}%` }}
              />
            ))}
          </div>

          {/* Stereo Spatial Stage Radar (L - C - R) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#9AA3B2]">
              <span>L</span>
              <span data-testid="kinetifoley-pan-label" className="text-[#CBD5E1]">
                Stereo: {formatPanLabel(physicsProfile.pan)}
              </span>
              <span>R</span>
            </div>
            <div className="relative h-2 rounded-full bg-[#1B202C] border border-[#283042]">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#3C465C]" />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#FF5722] ring-2 ring-[#0F1115]"
                style={{ left: `${((physicsProfile.pan + 1) / 2) * 100}%` }}
              />
            </div>
          </div>

          {/* Physics Telemetry Summary + Coupling Toggle */}
          <div className="flex items-center justify-between text-[10px] text-[#9AA3B2] pt-1 border-t border-[#1E2330]">
            <span className="truncate">{physicsProfile.physicsSummary}</span>
            <span className="font-mono text-[#CBD5E1] tabular-nums shrink-0">
              {physicsProfile.effectivePitchMult.toFixed(2)}× pitch
            </span>
          </div>

          <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
            <span className="text-[11px] font-medium text-[#CBD5E1]">
              Auto-Couple Motion &amp; X-Pan
            </span>
            <input
              type="checkbox"
              checked={sfx.physicsCoupling}
              onChange={(e) =>
                patchSfx(selectedElement, { physicsCoupling: e.target.checked }, true)
              }
              className="accent-[#FF5722] cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* Foley Preset Selector (12 Procedural Synthesizers) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F4F6F8]">Foley Sound Engine</span>
          <span className="text-[10px] font-mono text-[#9AA3B2]">{FOLEY_PRESETS.length} synth</span>
        </div>

        <input aria-label="Search sound effects" placeholder="Search sound effects…" value={search} onChange={e=>setSearch(e.target.value)} className="w-full rounded-md bg-[#0F1115] border border-[#252A36] px-2 py-1.5 text-xs text-white" />
        <div className="flex flex-wrap gap-1">
          {FOLEY_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#252B39] text-[#F4F6F8]'
                    : 'bg-[#0F1115] text-[#9AA3B2] hover:text-white'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Layer sound effect presets"
          className="grid grid-cols-1 gap-1 max-h-[210px] overflow-y-auto studio-scroll pr-0.5"
        >
          {filteredPresets.map((preset) => {
            const active = sfx.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  patchSfx(
                    selectedElement,
                    {
                      enabled: true,
                      preset: preset.id,
                      brightness: preset.defaultBrightness,
                    },
                    true
                  )
                }
                className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#211A18] border-[#FF5722]/80 text-[#F4F6F8]'
                    : 'bg-[#0F1115] border-[#232834] text-[#CBD5E1] hover:border-[#3A4356]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">{preset.label}</span>
                  <span className="text-[10px] text-[#9AA3B2] shrink-0">{preset.category}</span>
                </div>
                <p className="text-[10px] text-[#8D96A8] truncate">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Trigger Timing */}
      <div className="space-y-1.5 pt-2 border-t border-[#232834]">
        <label htmlFor="sfx-trigger-select" className="block text-xs font-medium text-[#9AA3B2]">
          Trigger Cue
        </label>
        <select
          id="sfx-trigger-select"
          value={sfx.trigger}
          onChange={(e) =>
            patchSfx(selectedElement, { trigger: e.target.value as LayerSfxTrigger }, false)
          }
          className="w-full h-9 px-2.5 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
        >
          {TRIGGER_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        {sfx.cueAnchor==='first-impact'&&<div className="flex items-center justify-between gap-2 text-[10px] text-[#AAB4C4]"><span>Smart first-impact anchor · {foleyEnterTime(selectedElement,0).toFixed(3)}s into clip</span><button type="button" className="underline hover:text-white" onClick={()=>patchSfx(selectedElement,{cueAnchor:undefined})}>Use entrance</button></div>}
      </div>

      {/* Sound DNA Sculpting Sliders */}
      <div className="space-y-3 pt-2 border-t border-[#232834]">
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="sfx-volume-slider" className="text-[#9AA3B2]">
              Layer Volume
            </label>
            <span className="font-mono text-[#F4F6F8] tabular-nums">
              {Math.round(sfx.volume * 100)}%
            </span>
          </div>
          <input
            id="sfx-volume-slider"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={sfx.volume}
            onChange={(e) => patchSfx(selectedElement, { volume: Number(e.target.value) }, false)}
            className="w-full accent-[#FF5722] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="sfx-pitch-slider" className="text-[#9AA3B2]">
              Pitch Shift
            </label>
            <span className="font-mono text-[#F4F6F8] tabular-nums">
              {sfx.pitchShift > 0 ? `+${sfx.pitchShift}` : sfx.pitchShift} st
            </span>
          </div>
          <input
            id="sfx-pitch-slider"
            type="range"
            min={-12}
            max={12}
            step={1}
            value={sfx.pitchShift}
            onChange={(e) =>
              patchSfx(selectedElement, { pitchShift: Number(e.target.value) }, false)
            }
            className="w-full accent-[#FF5722] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="sfx-brightness-slider" className="text-[#9AA3B2]">
              Filter Brightness
            </label>
            <span className="font-mono text-[#F4F6F8] tabular-nums">
              {Math.round(sfx.brightness * 100)}%
            </span>
          </div>
          <input
            id="sfx-brightness-slider"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={sfx.brightness}
            onChange={(e) =>
              patchSfx(selectedElement, { brightness: Number(e.target.value) }, false)
            }
            className="w-full accent-[#FF5722] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="sfx-offset-slider" className="text-[#9AA3B2]">
              Cue Pre-Roll / Trim
            </label>
            <span className="font-mono text-[#F4F6F8] tabular-nums">
              {sfx.delayOffsetMs > 0 ? `+${sfx.delayOffsetMs}` : sfx.delayOffsetMs}ms
            </span>
          </div>
          <input
            id="sfx-offset-slider"
            type="range"
            min={-150}
            max={300}
            step={10}
            value={sfx.delayOffsetMs}
            onChange={(e) =>
              patchSfx(selectedElement, { delayOffsetMs: Number(e.target.value) }, false)
            }
            className="w-full accent-[#FF5722] cursor-pointer"
          />
        </div>

        {/* Auto vs Manual Stereo Pan */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9AA3B2]">Spatial Pan</span>
            <button
              type="button"
              onClick={() =>
                patchSfx(
                  selectedElement,
                  { spatialPan: sfx.spatialPan === 'auto' ? 0 : 'auto' },
                  false
                )
              }
              className="text-[11px] font-medium text-[#FF7A50] hover:text-[#FF9573] cursor-pointer"
            >
              {sfx.spatialPan === 'auto' ? 'Auto (Tracking X)' : 'Switch to Auto X'}
            </button>
          </div>
          {sfx.spatialPan !== 'auto' && (
            <input
              aria-label="Manual stereo pan"
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={sfx.spatialPan}
              onChange={(e) =>
                patchSfx(selectedElement, { spatialPan: Number(e.target.value) }, false)
              }
              className="w-full accent-[#FF5722] cursor-pointer"
            />
          )}
        </div>
      </div>
    </div>
  );
}
