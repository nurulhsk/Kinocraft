import type { Scene, TransitionType } from '../types/studio';

export type CanonicalTransitionType =
  | 'dissolve'
  | 'slide'
  | 'zoom'
  | 'wipe'
  | 'slide-up'
  | 'blur-dissolve'
  | 'dip-black'
  | 'cut';

export interface TransitionGalleryItem {
  id: CanonicalTransitionType;
  label: string;
  shortLabel: string;
  description: string;
  defaultDuration: number;
  category: 'Classic' | 'Dynamic' | 'Cinema';
}

export interface SceneBridge {
  /** Zero-based index of the bridge (0 = Scene 1 -> Scene 2) */
  bridgeIndex: number;
  fromSceneIndex: number;
  toSceneIndex: number;
  fromScene: Scene;
  toScene: Scene;
  transition: CanonicalTransitionType;
  duration: number;
}

export interface ResolvedInspectorBridge {
  bridge: SceneBridge;
  direction: 'in' | 'out';
  hasIncomingBridge: boolean;
  hasOutgoingBridge: boolean;
  incomingToIndex: number | null;
  outgoingToIndex: number | null;
}

export interface TransitionLayerFrame {
  opacity: number;
  translateXPct: number;
  translateYPct: number;
  scale: number;
  blurPx: number;
  clipInsetRightPct: number;
  /** Only the documentary authored evidence bridge uses a soft reveal mask. */
  featherRightPct?: number;
}

export interface BridgeTransitionFrames {
  outgoing: TransitionLayerFrame;
  incoming: TransitionLayerFrame;
  blackOverlayOpacity: number;
}

export const TRANSITION_GALLERY_ITEMS: TransitionGalleryItem[] = [
  {
    id: 'dissolve',
    label: 'Dissolve',
    shortLabel: 'Dissolve',
    description: 'Smooth filmic cross-dissolve blend',
    defaultDuration: 0.55,
    category: 'Classic',
  },
  {
    id: 'slide',
    label: 'Slide',
    shortLabel: 'Slide',
    description: 'Horizontal push from right to left',
    defaultDuration: 0.5,
    category: 'Dynamic',
  },
  {
    id: 'zoom',
    label: 'Zoom',
    shortLabel: 'Zoom',
    description: 'Camera punch-in depth handoff',
    defaultDuration: 0.55,
    category: 'Dynamic',
  },
  {
    id: 'wipe',
    label: 'Wipe',
    shortLabel: 'Wipe',
    description: 'Clean horizontal curtain reveal',
    defaultDuration: 0.5,
    category: 'Classic',
  },
  {
    id: 'slide-up',
    label: 'Push Up',
    shortLabel: 'Push Up',
    description: 'Vertical lift into the next beat',
    defaultDuration: 0.5,
    category: 'Dynamic',
  },
  {
    id: 'blur-dissolve',
    label: 'Focus Blur',
    shortLabel: 'Blur',
    description: 'Optical rack-focus cross-blend',
    defaultDuration: 0.65,
    category: 'Cinema',
  },
  {
    id: 'dip-black',
    label: 'Dip Black',
    shortLabel: 'Dip',
    description: 'Cinematic fade through black',
    defaultDuration: 0.7,
    category: 'Cinema',
  },
  {
    id: 'cut',
    label: 'Hard Cut',
    shortLabel: 'Cut',
    description: 'Instant frame-accurate cut',
    defaultDuration: 0,
    category: 'Classic',
  },
];

export const TRANSITION_ITEM_MAP: Record<CanonicalTransitionType, TransitionGalleryItem> =
  TRANSITION_GALLERY_ITEMS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CanonicalTransitionType, TransitionGalleryItem>
  );

/**
 * Normalizes legacy 'fade' values to canonical 'dissolve' so existing templates and saved projects
 * seamlessly map to the visual transition gallery.
 */
export function normalizeTransitionType(transition?: TransitionType): CanonicalTransitionType {
  // Owner 2026-12-24: dissolve/blur in this kind of video are very
  // bad and do not fit. A scene with NO transition chosen must not
  // silently dissolve — the honest default is a clean cut. Only an
  // explicit legacy 'fade' (someone/template chose it) still maps
  // to dissolve; unknown/malformed values cut, never blend.
  if (!transition) return 'cut';
  if (transition === 'fade') return 'dissolve';
  if (Object.prototype.hasOwnProperty.call(TRANSITION_ITEM_MAP,transition)) {
    return transition as CanonicalTransitionType;
  }
  return 'cut';
}

export function getTransitionLabel(transition?: TransitionType): string {
  const canonical = normalizeTransitionType(transition);
  return TRANSITION_ITEM_MAP[canonical].label;
}

export function getTransitionShortLabel(transition?: TransitionType): string {
  const canonical = normalizeTransitionType(transition);
  return TRANSITION_ITEM_MAP[canonical].shortLabel;
}

export function getTransitionDuration(
  scene: Pick<Scene, 'transition' | 'transitionDuration'> & { duration?: number }
): number {
  const canonical = normalizeTransitionType(scene.transition);
  if (canonical === 'cut') return 0;
  const fallback = TRANSITION_ITEM_MAP[canonical].defaultDuration;
  const raw = scene.transitionDuration ?? fallback;
  if (!Number.isFinite(raw)) return fallback;
  const clamped = Math.max(0.2, Math.min(1.5, Number(raw.toFixed(2))));
  // Scene-length truth: the bridge is spent from the INCOMING
  // scene's own time, but its length never looked at that scene.
  // A 0.9s bridge into a 0.8s caption scene meant the scene
  // never reached full presence at all — the next scene started
  // while this one was still dissolving in, a perpetual ghost
  // whose subject/hero never became readable. Cap the bridge at
  // 45% of the incoming scene so at least 55% of every scene is
  // fully present; long scenes keep their chosen duration.
  const sceneDuration = scene.duration;
  if (sceneDuration !== undefined && Number.isFinite(sceneDuration) && sceneDuration > 0) {
    const cap = Math.floor(sceneDuration * 0.45 * 60) / 60; // 60fps grid
    if (cap > 0 && clamped > cap) return Number(cap.toFixed(3));
  }
  return clamped;
}

/**
 * Lists every adjacent bridge connecting Scene[i] -> Scene[i + 1].
 * Transition metadata for bridge (i -> i + 1) is stored on Scene[i + 1].
 */
export function getSceneBridges(scenes: Scene[]): SceneBridge[] {
  if (scenes.length < 2) return [];
  const bridges: SceneBridge[] = [];
  for (let i = 0; i < scenes.length - 1; i++) {
    const fromScene = scenes[i];
    const toScene = scenes[i + 1];
    bridges.push({
      bridgeIndex: i,
      fromSceneIndex: i,
      toSceneIndex: i + 1,
      fromScene,
      toScene,
      transition: normalizeTransitionType(toScene.transition),
      duration: getTransitionDuration(toScene),
    });
  }
  return bridges;
}

/**
 * Resolves which scene-to-scene bridge the Scene Inspector should target.
 * - If focusedBridgeToIndex is explicitly chosen (e.g. clicking a timeline bridge chip), use it.
 * - Otherwise, on Scene 1 (index 0), target the outgoing bridge (Scene 1 -> Scene 2).
 * - On middle or last scenes, default to the incoming bridge (Prev -> Current) unless 'out' is preferred.
 */
export function resolveInspectorBridge(
  scenes: Scene[],
  activeSceneIndex: number,
  options?: {
    focusedBridgeToIndex?: number | null;
    preferredDirection?: 'in' | 'out';
  }
): ResolvedInspectorBridge | null {
  const bridges = getSceneBridges(scenes);
  if (bridges.length === 0) return null;

  const clampedActive = Math.max(0, Math.min(activeSceneIndex, scenes.length - 1));
  const incomingToIndex = clampedActive > 0 ? clampedActive : null;
  const outgoingToIndex = clampedActive < scenes.length - 1 ? clampedActive + 1 : null;

  let targetToIndex: number;
  if (
    options?.focusedBridgeToIndex != null &&
    options.focusedBridgeToIndex >= 1 &&
    options.focusedBridgeToIndex < scenes.length
  ) {
    targetToIndex = options.focusedBridgeToIndex;
  } else if (options?.preferredDirection === 'out' && outgoingToIndex !== null) {
    targetToIndex = outgoingToIndex;
  } else if (options?.preferredDirection === 'in' && incomingToIndex !== null) {
    targetToIndex = incomingToIndex;
  } else if (incomingToIndex !== null) {
    targetToIndex = incomingToIndex;
  } else {
    targetToIndex = 1;
  }

  const bridge = bridges.find((b) => b.toSceneIndex === targetToIndex) ?? bridges[0];
  const direction: 'in' | 'out' = bridge.toSceneIndex === clampedActive ? 'in' : 'out';

  return {
    bridge,
    direction,
    hasIncomingBridge: incomingToIndex !== null,
    hasOutgoingBridge: outgoingToIndex !== null,
    incomingToIndex,
    outgoingToIndex,
  };
}

/**
 * Raised-cosine ease. Velocity truth: cubic peaks at 3x average
 * speed and quint at 5x, so a 0.5s slide barely moved for the
 * first quarter, then jumped ~17% of the frame per 60fps frame
 * mid-bridge — read on screen as stuck, then a rush (jitter).
 * Sine peaks at pi/2 (~1.57x average): gentle zero-velocity ends,
 * no stuck quarter, no mid-bridge lurch, for blends and spatial
 * travel alike.
 */
function easeInOutSine(t: number): number {
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export interface TransitionLayerCss {
  opacity: number;
  transform?: string;
  filter?: string;
  clipPath?: string;
  maskImage?: string;
}

/**
 * The one CSS rendering of a bridge layer frame, shared by the
 * preview's outgoing layer, incoming layer AND first-scene intro.
 * The intro used to hand-roll opacity+scale only, so a slide /
 * slide-up / wipe first scene sat fully present and static in
 * preview while export slid/clipped it in over black (85% off-
 * frame at quarter progress), and a blur-dissolve intro previewed
 * sharp while export racked focus — preview judgement did not
 * match the exported video. One helper, every layer, same frame
 * the exporter composites.
 */
export function transitionLayerCss(frame: TransitionLayerFrame): TransitionLayerCss {
  const transforms: string[] = [];
  if (frame.translateXPct !== 0) transforms.push(`translateX(${frame.translateXPct.toFixed(2)}%)`);
  if (frame.translateYPct !== 0) transforms.push(`translateY(${frame.translateYPct.toFixed(2)}%)`);
  if (frame.scale !== 1) transforms.push(`scale(${frame.scale.toFixed(4)})`);
  const edge=100-frame.clipInsetRightPct;
  const feather=frame.featherRightPct??0;
  return {
    opacity: frame.opacity,
    ...(feather>0?{maskImage:`linear-gradient(to right, #000 ${Math.max(0,edge-feather).toFixed(3)}%, transparent ${edge.toFixed(3)}%)`}:{}),
    ...(transforms.length > 0 ? { transform: transforms.join(' ') } : {}),
    ...(frame.blurPx > 0.05 ? { filter: `blur(${frame.blurPx.toFixed(2)}px)` } : {}),
    ...(frame.clipInsetRightPct > 0.05
      ? { clipPath: `inset(0 ${frame.clipInsetRightPct.toFixed(2)}% 0 0)` }
      : {}),
  };
}

/**
 * Pure deterministic visual math for rendering the live bridge between two scenes
 * at normalized progress `rawProgress` in [0, 1].
 */
export function computeBridgeTransitionFrames(
  transition: TransitionType,
  rawProgress: number,
  evidenceSurface = false
): BridgeTransitionFrames {
  const canonical = normalizeTransitionType(transition);
  const p = Number.isFinite(rawProgress)?Math.max(0,Math.min(1,rawProgress)):0;
  const smooth = easeInOutSine(p);
  const spatial = smooth;

  const neutralIncoming: TransitionLayerFrame = {
    opacity: 1,
    translateXPct: 0,
    translateYPct: 0,
    scale: 1,
    blurPx: 0,
    clipInsetRightPct: 0,
  };

  const hiddenOutgoing: TransitionLayerFrame = {
    opacity: 0,
    translateXPct: 0,
    translateYPct: 0,
    scale: 1,
    blurPx: 0,
    clipInsetRightPct: 0,
  };

  if (canonical === 'cut' || p >= 1) {
    return {
      outgoing: hiddenOutgoing,
      incoming: neutralIncoming,
      blackOverlayOpacity: 0,
    };
  }

  // Compositing truth (played-preview flaw): the incoming frame is
  // drawn OVER the outgoing one, so fading BOTH double-counts —
  // outgoing at (1-s) under incoming at s contributes only (1-s)^2
  // and the missing s(1-s) shows the black/stage behind: mid-
  // dissolve was 25% outgoing / 50% incoming / 25% black, a muddy
  // dip where the outgoing scene vanished early. A true cross-
  // dissolve keeps the outgoing frame at full presence underneath
  // and lets the incoming alpha alone do the blend. Same for
  // blur/zoom/slide: the incoming frame covers, it does not need
  // the outgoing to pre-fade. Only dip-black fades both, on
  // purpose, through its black overlay.
  switch (canonical) {
    case 'dissolve':
      return {
        outgoing: { ...hiddenOutgoing, opacity: 1 },
        incoming: { ...neutralIncoming, opacity: smooth },
        blackOverlayOpacity: 0,
      };

    case 'slide':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
          translateXPct: -spatial * 100,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          translateXPct: (1 - spatial) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'slide-up':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
          translateYPct: -spatial * 100,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          translateYPct: (1 - spatial) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'zoom':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
          scale: 1 + smooth * 0.04, // gentle: owner said too much zoom
        },
        incoming: {
          ...neutralIncoming,
          opacity: smooth,
          // Never below full-bleed (owner 2026-12-24: main frame
          // zooming out reveals empty background behind). The
          // incoming frame starts overscanned and settles to 1 —
          // scale < 1 at any progress is forbidden.
          scale: 1.05 - 0.05 * smooth,
        },
        blackOverlayOpacity: 0,
      };

    case 'wipe':
      if (evidenceSurface) {
        // Solid evidence surface: only its leading edge feathers, never
        // the entire page. The restrained continuing optical push and
        // decelerating mask create an opaque layered handoff rather than
        // ghosting source text over a moving image.
        const edge=Math.max(0,Math.min(100,108*spatial-4));
        return {
          outgoing:{...hiddenOutgoing,opacity:1,scale:1+spatial*.025},
          incoming:{...neutralIncoming,opacity:edge<=0?0:1,scale:1.025-.025*spatial,
                    clipInsetRightPct:100-edge,featherRightPct:Math.min(5,edge,Math.max(0,(100-edge)*2))},
          blackOverlayOpacity:0,
        };
      }
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          clipInsetRightPct: (1 - spatial) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'blur-dissolve':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
          blurPx: smooth * 12,
          scale: 1 + smooth * 0.025,
        },
        incoming: {
          ...neutralIncoming,
          opacity: smooth,
          blurPx: (1 - smooth) * 12,
          scale: 1.025 - smooth * 0.025,
        },
        blackOverlayOpacity: 0,
      };

    case 'dip-black': {
      // First half (0 -> 0.5): outgoing fades to black; second half
      // (0.5 -> 1): incoming fades from black. The scene opacities
      // alone ARE the dip curve over the near-black stage/export
      // fill — a black overlay on top double-counted the darkness:
      // composited brightness was (1-ease)^2, so at the quarter
      // point the frame was 25% bright instead of 50%, and the
      // bridge sat near-black for ~31% of its length instead of
      // ~12% — a long dead hold, not a dip. Same double-count the
      // dissolve fix removed; overlay stays 0.
      const firstHalf = p < 0.5;
      const outOpacity = firstHalf ? 1 - easeInOutSine(p * 2) : 0;
      const inOpacity = firstHalf ? 0 : easeInOutSine((p - 0.5) * 2);
      return {
        outgoing: { ...hiddenOutgoing, opacity: outOpacity },
        incoming: { ...neutralIncoming, opacity: inOpacity },
        blackOverlayOpacity: 0,
      };
    }
  }
}
