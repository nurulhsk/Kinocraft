import { recommendSmartBridge } from '../utils/smartBridge';
import { ArrowRight, Layers, Play, Plus, Sparkles } from 'lucide-react';
import type { Scene } from '../types/studio';
import {
  getSceneBridges,
  getTransitionDuration,
  normalizeTransitionType,
  resolveInspectorBridge,
  TRANSITION_GALLERY_ITEMS,
  type CanonicalTransitionType,
} from '../utils/transitions';

interface SceneTransitionGalleryProps {
  scenes: Scene[];
  activeSceneIndex: number;
  focusedBridgeToIndex: number | null;
  onSelectBridge: (toSceneIndex: number) => void;
  onApplyTransition: (
    toSceneIndex: number,
    transition: CanonicalTransitionType,
    duration?: number
  ) => void;
  onApplyTransitionAll: (transition: CanonicalTransitionType, duration: number) => void;
  onSmartBridges?: (target?: number) => void;
  onPreviewBridge: (toSceneIndex: number) => void;
  onAddScene: () => void;
}

function TransitionThumbnail({
  id,
  active,
}: {
  id: CanonicalTransitionType;
  active: boolean;
}) {
  // Visual preview stage depicting Scene A (cool slate) transitioning into Scene B (warm coral)
  const renderSceneA = (extraClass = '') => (
    <div
      className={`absolute inset-0 bg-gradient-to-br from-[#1B2334] via-[#171E2E] to-[#111622] p-1.5 flex flex-col justify-between ${extraClass}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[8px] font-mono font-semibold text-[#94A3B8] leading-none">A</span>
        <span className="w-2.5 h-1 rounded-full bg-[#3B82F6]/70" />
      </div>
      <div className="space-y-1">
        <div className="w-3/4 h-1 rounded-full bg-[#CBD5E1]/70" />
        <div className="w-1/2 h-1 rounded-full bg-[#64748B]/60" />
      </div>
    </div>
  );

  const renderSceneB = (extraClass = '', style?: React.CSSProperties) => (
    <div
      style={style}
      className={`absolute inset-0 bg-gradient-to-br from-[#351D19] via-[#28191B] to-[#17131A] p-1.5 flex flex-col justify-between ${extraClass}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[8px] font-mono font-semibold text-[#FF8A65] leading-none">B</span>
        <span className="w-2.5 h-2.5 rounded-sm bg-[#FF5722]/80" />
      </div>
      <div className="flex items-end gap-0.5 h-3">
        <span className="w-1.5 h-1.5 rounded-xs bg-[#FF5722]/50" />
        <span className="w-1.5 h-2.5 rounded-xs bg-[#FF5722]/80" />
        <span className="w-1.5 h-3 rounded-xs bg-[#FF8A65]" />
      </div>
    </div>
  );

  switch (id) {
    case 'dissolve':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA()}
          {renderSceneB('opacity-55 tg-anim-dissolve-in')}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-gradient-to-r from-transparent via-white/10 to-transparent"
          />
        </div>
      );

    case 'slide':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA('w-1/2 border-r border-[#FF5722]/60 tg-anim-slide-out')}
          {renderSceneB('left-1/2 w-1/2 tg-anim-slide-in')}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-4 flex items-center justify-center pointer-events-none"
          >
            <span className="w-3.5 h-3.5 rounded-full bg-[#0F1115]/85 border border-[#FF5722]/70 flex items-center justify-center">
              <ArrowRight className="w-2 h-2 text-[#FF8A65] rotate-180" />
            </span>
          </div>
        </div>
      );

    case 'zoom':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA('tg-anim-zoom-out')}
          {renderSceneB(
            'scale-[0.72] rounded-md border border-[#FF5722]/70 shadow-lg tg-anim-zoom-in'
          )}
          <div
            aria-hidden="true"
            className={`absolute inset-1.5 rounded border border-dashed pointer-events-none ${
              active ? 'border-[#FF5722]/70' : 'border-white/25'
            }`}
          />
        </div>
      );

    case 'wipe':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA()}
          {renderSceneB('tg-anim-wipe-in', { clipPath: 'inset(0 45% 0 0)' })}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-[55%] w-[1.5px] bg-[#FF5722] shadow-[0_0_6px_#FF5722] pointer-events-none"
          />
        </div>
      );

    case 'slide-up':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA('h-1/2 border-b border-[#FF5722]/60 tg-anim-pushup-out')}
          {renderSceneB('top-1/2 h-1/2 tg-anim-pushup-in')}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center pointer-events-none"
          >
            <span className="w-3.5 h-3.5 rounded-full bg-[#0F1115]/85 border border-[#FF5722]/70 flex items-center justify-center">
              <ArrowRight className="w-2 h-2 text-[#FF8A65] -rotate-90" />
            </span>
          </div>
        </div>
      );

    case 'blur-dissolve':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA('blur-[1.5px] tg-anim-blur-out')}
          {renderSceneB('opacity-65 blur-[0.8px] tg-anim-blur-in')}
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <span className="w-6 h-6 rounded-full border border-[#FF8A65]/50 bg-[#FF5722]/10 blur-[0.5px]" />
          </div>
        </div>
      );

    case 'dip-black':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#050608]">
          {renderSceneA('w-[42%] opacity-85')}
          {renderSceneB('left-[58%] w-[42%] opacity-85 tg-anim-dip-in')}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-[38%] right-[38%] bg-gradient-to-r from-transparent via-black to-transparent pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-black opacity-0 tg-anim-dip-black pointer-events-none"
          />
        </div>
      );

    case 'cut':
      return (
        <div className="relative h-12 w-full rounded-md overflow-hidden border border-[#2A3244] bg-[#0D1017]">
          {renderSceneA('w-1/2')}
          {renderSceneB('left-1/2 w-1/2 tg-anim-cut-in')}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-[1.5px] bg-[#E2E8F0]/80 pointer-events-none"
          />
        </div>
      );
  }
}

export function SceneTransitionGallery({
  scenes,
  activeSceneIndex,
  focusedBridgeToIndex,
  onSelectBridge,
  onApplyTransition,
  onApplyTransitionAll,
  onSmartBridges,
  onPreviewBridge,
  onAddScene,
}: SceneTransitionGalleryProps) {
  const bridges = getSceneBridges(scenes);
  const resolved = resolveInspectorBridge(scenes, activeSceneIndex, {
    focusedBridgeToIndex,
  });

  if (!resolved || bridges.length === 0) {
    return (
      <div
        data-testid="scene-transition-gallery"
        className="pt-3 border-t border-[#232834] space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F4F6F8]">Transition Gallery</span>
          <span className="text-[10px] font-mono text-[#6B7486]">0 bridges</span>
        </div>
        <div className="p-3 rounded-xl bg-[#0F1117] border border-[#252B39] space-y-2.5">
          <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
            Add a second scene to unlock visual transitions on the bridge between scenes.
          </p>
          <button
            type="button"
            onClick={onAddScene}
            className="w-full min-h-[34px] px-3 rounded-lg bg-[#1D222D] hover:bg-[#FF5722] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Scene 2</span>
          </button>
        </div>
      </div>
    );
  }

  const { bridge } = resolved;
  const activeTransition = normalizeTransitionType(bridge.toScene.transition);
  const activeDuration = getTransitionDuration(bridge.toScene);
  const suggestion = recommendSmartBridge(bridge.fromScene,bridge.toScene,bridge.bridgeIndex>0?bridges[bridge.bridgeIndex-1].transition:undefined);

  return (
    <div
      data-testid="scene-transition-gallery"
      className="pt-3 border-t border-[#232834] space-y-3"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#FF5722] shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-[#F4F6F8] truncate">
            Scene Bridge Transitions
          </span>
        </div>
        <span className="text-[10px] font-mono text-[#9AA3B2] shrink-0">
          {bridges.length} {bridges.length === 1 ? 'bridge' : 'bridges'}
        </span>
      </div>

      {/* Bridge Selector Strip (clearly shows which two scenes are bridged) */}
      <div className="p-2.5 rounded-xl bg-[#0F1117] border border-[#252B39] space-y-2">
        {bridges.length > 1 && (
          <div
            role="group"
            aria-label="Select scene bridge"
            className="flex items-center gap-1 overflow-x-auto studio-scroll pb-0.5"
          >
            {bridges.map((item) => {
              const selected = item.toSceneIndex === bridge.toSceneIndex;
              return (
                <button
                  key={item.toScene.id}
                  type="button"
                  onClick={() => onSelectBridge(item.toSceneIndex)}
                  aria-pressed={selected}
                  className={`px-2 py-1 rounded-md text-[10px] font-mono font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#FF5722] text-white'
                      : 'bg-[#191E29] text-[#9AA3B2] hover:text-[#F4F6F8]'
                  }`}
                >
                  {String(item.fromSceneIndex + 1).padStart(2, '0')}→
                  {String(item.toSceneIndex + 1).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        )}

        <div
          data-testid="active-bridge-summary"
          className="flex items-center gap-1.5 text-[11px] text-[#CBD5E1]"
        >
          <span className="px-1.5 py-0.5 rounded bg-[#1A202D] text-[#E2E8F0] font-medium truncate max-w-[44%]">
            {String(bridge.fromSceneIndex + 1).padStart(2, '0')} {bridge.fromScene.title}
          </span>
          <ArrowRight className="w-3 h-3 text-[#FF5722] shrink-0" aria-hidden="true" />
          <span className="px-1.5 py-0.5 rounded bg-[#241A18] border border-[#FF5722]/35 text-[#FFAB91] font-medium truncate max-w-[44%]">
            {String(bridge.toSceneIndex + 1).padStart(2, '0')} {bridge.toScene.title}
          </span>
        </div>
      </div>

      {onSmartBridges && <details className="rounded-xl border border-[#2C3344] bg-[#0F1117] p-2.5 text-xs text-[#CBD5E1]">
        <summary className="cursor-pointer font-semibold text-[#F4F6F8]">Smart Bridge Director</summary>
        <div className="mt-2 space-y-2">
          <div className="flex justify-between gap-2"><span>Recommended: {TRANSITION_GALLERY_ITEMS.find(item=>item.id===suggestion.transition)?.label}</span><span className="font-mono">{suggestion.duration.toFixed(2)}s</span></div>
          <p className="text-[11px] text-[#9AA3B2]">{suggestion.reason}</p>
          <p className="text-[10px] text-[#9AA3B2]">{bridge.toScene.transitionSource==='manual'?'Manual selection protected from bulk scoring.':bridge.toScene.transitionSource==='smart'?'Smart-scored bridge.':'Existing bridge (unmarked).'}</p>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className="rounded-lg bg-[#FF5722] px-2 py-2 text-white font-semibold" onClick={()=>onSmartBridges(bridge.toSceneIndex)}>Smart Bridge</button>
            <button type="button" className="rounded-lg bg-[#1D222D] border border-[#2C3344] px-2 py-2" onClick={()=>onSmartBridges()}>Smart All</button>
          </div>
          <p className="text-[10px] text-[#9AA3B2]">Offline analysis of scene text, graphic types, motion and timing. No change to scene lengths.</p>
        </div>
      </details>}

      {/* Visual Transition Gallery Grid */}
      <div
        role="group"
        aria-label="Visual transition gallery"
        className="grid grid-cols-2 gap-2"
      >
        {TRANSITION_GALLERY_ITEMS.map((item) => {
          const isSelected = activeTransition === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-active={isSelected ? 'true' : 'false'}
              data-transition-id={item.id}
              aria-pressed={isSelected}
              title={item.description}
              onClick={() =>
                onApplyTransition(
                  bridge.toSceneIndex,
                  item.id,
                  item.id === 'cut'
                    ? 0
                    : activeDuration > 0
                    ? activeDuration
                    : item.defaultDuration
                )
              }
              className={`tg-card group p-1.5 rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#FF5722] ${
                isSelected
                  ? 'bg-[#221916] border-[#FF5722] ring-1 ring-[#FF5722]/60'
                  : 'bg-[#12161E] border-[#252B39] hover:border-[#49536A] hover:bg-[#171C26]'
              }`}
            >
              <TransitionThumbnail id={item.id} active={isSelected} />
              <div className="mt-1.5 px-0.5 flex items-center justify-between gap-1">
                <span
                  className={`text-[11px] font-semibold truncate ${
                    isSelected ? 'text-white' : 'text-[#CBD5E1] group-hover:text-white'
                  }`}
                >
                  {item.label}
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isSelected ? 'bg-[#FF5722]' : 'bg-transparent'
                  }`}
                  aria-hidden="true"
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Bridge Duration Control */}
      <div>
        <div className="flex items-center justify-between text-xs mb-1">
          <label htmlFor="bridge-duration-slider" className="text-[#9AA3B2]">
            Bridge Speed
          </label>
          <span className="font-mono text-[#F4F6F8] tabular-nums">
            {activeTransition === 'cut' ? '0.00s' : `${activeDuration.toFixed(2)}s`}
          </span>
        </div>
        <input
          id="bridge-duration-slider"
          type="range"
          min={0.2}
          max={1.4}
          step={0.05}
          disabled={activeTransition === 'cut'}
          value={activeTransition === 'cut' ? 0.2 : activeDuration}
          onChange={(e) =>
            onApplyTransition(bridge.toSceneIndex, activeTransition, Number(e.target.value))
          }
          className="w-full accent-[#FF5722] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        />
      </div>

      {/* Preview Bridge & Apply All Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onPreviewBridge(bridge.toSceneIndex)}
          className="min-h-[34px] px-2.5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Preview Bridge</span>
        </button>
        <button
          type="button"
          onClick={() => onApplyTransitionAll(activeTransition, activeDuration)}
          className="min-h-[34px] px-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] border border-[#2C3344] text-xs font-medium text-[#F4F6F8] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
        >
          <Layers className="w-3.5 h-3.5 text-[#9AA3B2]" aria-hidden="true" />
          <span>Apply All</span>
        </button>
      </div>
    </div>
  );
}
