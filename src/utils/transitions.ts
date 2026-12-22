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
  if (!transition || transition === 'fade') return 'dissolve';
  if (Object.prototype.hasOwnProperty.call(TRANSITION_ITEM_MAP,transition)) {
    return transition as CanonicalTransitionType;
  }
  return 'dissolve';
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
  scene: Pick<Scene, 'transition' | 'transitionDuration'>
): number {
  const canonical = normalizeTransitionType(scene.transition);
  if (canonical === 'cut') return 0;
  const fallback = TRANSITION_ITEM_MAP[canonical].defaultDuration;
  const raw = scene.transitionDuration ?? fallback;
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(0.2, Math.min(1.5, Number(raw.toFixed(2))));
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

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

/**
 * Pure deterministic visual math for rendering the live bridge between two scenes
 * at normalized progress `rawProgress` in [0, 1].
 */
export function computeBridgeTransitionFrames(
  transition: TransitionType,
  rawProgress: number
): BridgeTransitionFrames {
  const canonical = normalizeTransitionType(transition);
  const p = Number.isFinite(rawProgress)?Math.max(0,Math.min(1,rawProgress)):0;
  const smooth = easeInOutCubic(p);
  const crisp = easeOutQuart(p);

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

  switch (canonical) {
    case 'dissolve':
      return {
        outgoing: { ...hiddenOutgoing, opacity: 1 - smooth },
        incoming: { ...neutralIncoming, opacity: smooth },
        blackOverlayOpacity: 0,
      };

    case 'slide':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1 - smooth * 0.25,
          translateXPct: -smooth * 100,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          translateXPct: (1 - smooth) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'slide-up':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1 - smooth * 0.25,
          translateYPct: -smooth * 100,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          translateYPct: (1 - smooth) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'zoom':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1 - smooth,
          scale: 1 + smooth * 0.16,
        },
        incoming: {
          ...neutralIncoming,
          opacity: crisp,
          scale: 0.84 + 0.16 * crisp,
        },
        blackOverlayOpacity: 0,
      };

    case 'wipe':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1,
        },
        incoming: {
          ...neutralIncoming,
          opacity: 1,
          clipInsetRightPct: (1 - smooth) * 100,
        },
        blackOverlayOpacity: 0,
      };

    case 'blur-dissolve':
      return {
        outgoing: {
          ...hiddenOutgoing,
          opacity: 1 - smooth,
          blurPx: smooth * 14,
          scale: 1 + smooth * 0.04,
        },
        incoming: {
          ...neutralIncoming,
          opacity: smooth,
          blurPx: (1 - smooth) * 14,
          scale: 1.04 - smooth * 0.04,
        },
        blackOverlayOpacity: 0,
      };

    case 'dip-black': {
      // First half (0 -> 0.5): outgoing fades to black; second half (0.5 -> 1): incoming fades from black
      const firstHalf = p < 0.5;
      const outOpacity = firstHalf ? 1 - easeInOutCubic(p * 2) : 0;
      const inOpacity = firstHalf ? 0 : easeInOutCubic((p - 0.5) * 2);
      const peakBlack = 1 - Math.abs(p * 2 - 1);
      return {
        outgoing: { ...hiddenOutgoing, opacity: outOpacity },
        incoming: { ...neutralIncoming, opacity: inOpacity },
        blackOverlayOpacity: Math.max(0, Math.min(1, peakBlack)),
      };
    }
  }
}
