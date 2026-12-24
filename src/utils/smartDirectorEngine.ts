import {compileComposition,type DirectedComposition} from './legacyDirectedComposition';
import type {
  CanvasElement,
  GraphicShapeKind,
  LoopAnimation,
  MotionEasing,
  PatternVisualKind,
  Scene,
  TransitionType,
  VoiceoverVisualStyle,
} from '../types/studio';
import { autoScoreSceneFoley } from './kinetiFoley';
import type { CanonicalTransitionType } from './transitions';
import {
  buildScenesFromBlueprints,
  PULSECUT_LAYOUT_LABELS,
  type PulseCutLayoutId,
  type SceneSegmentBlueprint,
} from './voiceoverEngine';

export type SmartDirectorLayoutId =
  | PulseCutLayoutId
  | 'media-hero-showcase'
  | 'media-split-story';

export const SMART_DIRECTOR_LAYOUT_LABELS: Record<SmartDirectorLayoutId, string> = {
  ...PULSECUT_LAYOUT_LABELS,
  'media-hero-showcase': 'Uploaded Media Hero',
  'media-split-story': 'Media + Story Split',
};

export const VALID_SMART_LAYOUT_IDS: SmartDirectorLayoutId[] = [
  'media-hero-showcase',
  'media-split-story',
  'editorial-split-right',
  'editorial-split-left',
  'kinetic-spotlight',
  'cadence-process-flow',
  'metric-wave-deck',
  'contrast-comparison',
  'checklist-breakdown',
  'browser-showcase',
  'device-reel-focus',
  'donut-spotlight',
  'quote-chat-card',
  'finale-callout-banner',
];

export const VALID_PATTERN_KINDS: PatternVisualKind[] = [
  'iso-grid',
  'orbital',
  'wave-mesh',
  'bauhaus',
  'radial-burst',
  'data-matrix',
  'constellation',
  'topography',
  'circuit-board',
  'soundwave',
  'prism-rays',
  'hex-hive',
  'mountain-layers',
  'radar-sweep',
  'dna-helix',
  'ribbon-flow',
  'grid-perspective',
  'molecular-graph',
  'arch-portal',
  'dot-halftone',
];

export const VALID_GRAPHIC_SHAPES: GraphicShapeKind[] = [
  'arrow-right',
  'arrow-curved',
  'arrow-double',
  'arrow-zigzag',
  'arrow-loop',
  'speech-bubble',
  'thought-bubble',
  'starburst',
  'shield-crest',
  'hexagon',
  'octagon',
  'diamond',
  'ribbon-banner',
  'seal-check',
  'warning-tri',
  'spark-cluster',
  'corner-frame',
  'underline-swoosh',
  'squiggle-wave',
  'target-reticle',
  'play-tri',
  'map-pin',
  'bookmark-tag',
  'bracket-pair',
  'pill-capsule',
  'dotted-arc',
  'step-chevron',
  'crown-badge',
  'lightning-flash',
  'infinity-loop',
];

export const CURATED_LUCIDE_ICONS: string[] = [
  'Sparkles',
  'Rocket',
  'Zap',
  'ShieldCheck',
  'TrendingUp',
  'BarChart3',
  'Cpu',
  'Globe',
  'Leaf',
  'Mountain',
  'Factory',
  'Car',
  'Smartphone',
  'Laptop',
  'Wallet',
  'DollarSign',
  'Users',
  'Heart',
  'HeartPulse',
  'Brain',
  'Lightbulb',
  'Target',
  'Award',
  'CheckCircle2',
  'AlertTriangle',
  'HelpCircle',
  'Clock',
  'Timer',
  'Camera',
  'Video',
  'Clapperboard',
  'Music',
  'AudioWaveform',
  'Mic',
  'Lock',
  'Cloud',
  'Database',
  'Layers',
  'Workflow',
  'Compass',
  'Flame',
  'Palette',
  'Package',
  'ShoppingBag',
  'Sun',
  'Wind',
  'Droplets',
  'Building2',
  'Briefcase',
  'GraduationCap',
  'BookOpen',
  'MessageSquare',
  'Send',
  'Eye',
  'Star',
  'ThumbsUp',
];

// Owner 2026-12-24: auto choice never dissolve/blur/wipe/zoom.
const VALID_TRANSITIONS: CanonicalTransitionType[] = [
  'cut',
  'slide',
  'slide-up',
  'dip-black',
];

const VALID_EASINGS: MotionEasing[] = [
  'ease-out',
  'ease-in',
  'ease-in-out',
  'elastic',
  'bounce',
  'spring',
  'linear',
];

export interface UploadedMediaItem {
  id: string;
  name: string;
  mimeType: string;
  previewUrl: string;
  thumbnailBase64: string;
  width: number;
  height: number;
  userNote?: string;
}

export interface SmartDirectedScenePlan {
  sceneIndex: number;
  composition?: DirectedComposition;
  caption: string;
  headline: string;
  subcopy: string;
  visualSource: 'uploaded-media' | 'built-in-graphics';
  matchedMediaId: string | null;
  mediaMatchReason: string;
  layoutId: SmartDirectorLayoutId;
  lucideIconName: string;
  graphicShapeKind: GraphicShapeKind;
  patternKind: PatternVisualKind;
  accentColor: string;
  transition: CanonicalTransitionType;
  easing: MotionEasing;
  metricValue?: string;
  metricLabel?: string;
  beforeText?: string;
  afterText?: string;
  listItems?: string[];
  chartValues?: number[];
  chartLabels?: string[];
  calloutTag?: string;
  highlightedWords?: string[];
}

export interface SmartDirectorResponse {
  transcript: string;
  creativeSummary: string;
  mediaSummaries: Array<{ mediaId: string; visualSummary: string }>;
  scenes: SmartDirectedScenePlan[];
  models: {
    transcribe: string | null;
    director: string;
  };
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function clampText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

/**
 * Validates and normalizes the structured JSON plan returned by Gemini into safe,
 * strongly typed SmartDirectedScenePlan entries bound to real uploaded media IDs
 * and built-in KinoCraft visuals.
 */
export function normalizeDirectorPlans(
  rawScenes: unknown,
  blueprints: SceneSegmentBlueprint[],
  validMediaIds: Set<string>,
  preserveDirection = false
): SmartDirectedScenePlan[] {
  const inputArr = Array.isArray(rawScenes) ? rawScenes : [];
  const byIndex = new Map<number, Record<string, unknown>>();
  inputArr.forEach((item, arrIdx) => {
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const idx =
        typeof rec.sceneIndex === 'number' && Number.isInteger(rec.sceneIndex)
          ? rec.sceneIndex
          : arrIdx;
      byIndex.set(idx, rec);
    }
  });

  const fallbackAccents = ['#FF5722', '#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#FB7185'];
  let prevLayout: SmartDirectorLayoutId | null = null;
  let prevTransition: CanonicalTransitionType | null = null;

  return blueprints.map((bp, idx) => {
    const raw = byIndex.get(idx) ?? {};

    const compositionMedia = (raw.composition as DirectedComposition | undefined)?.layers?.find(l=>l.kind==='media')?.mediaId;
    const rawMediaId = compositionMedia ?? (
      typeof raw.matchedMediaId === 'string' && raw.matchedMediaId.trim()
        ? raw.matchedMediaId.trim()
        : null);
    const hasValidMediaMatch = rawMediaId !== null && validMediaIds.has(rawMediaId);
    const visualSource: 'uploaded-media' | 'built-in-graphics' =
      hasValidMediaMatch && (compositionMedia || raw.visualSource !== 'built-in-graphics')
        ? 'uploaded-media'
        : 'built-in-graphics';

    const requestedLayout = raw.layoutId as SmartDirectorLayoutId;
    let layoutId: SmartDirectorLayoutId;
    if (visualSource === 'uploaded-media') {
      if (requestedLayout === 'media-hero-showcase' || requestedLayout === 'media-split-story') {
        layoutId = requestedLayout;
      } else {
        layoutId = prevLayout === 'media-hero-showcase' ? 'media-split-story' : 'media-hero-showcase';
      }
    } else if (
      VALID_SMART_LAYOUT_IDS.includes(requestedLayout) &&
      requestedLayout !== 'media-hero-showcase' &&
      requestedLayout !== 'media-split-story'
    ) {
      layoutId = requestedLayout;
    } else {
      layoutId = bp.layoutId;
    }

    // Prevent consecutive duplicate layouts when built-in graphics are chosen
    if (!preserveDirection && visualSource === 'built-in-graphics' && layoutId === prevLayout) {
      const builtInPool = VALID_SMART_LAYOUT_IDS.filter(
        (id) => id !== 'media-hero-showcase' && id !== 'media-split-story' && id !== prevLayout
      );
      layoutId = builtInPool[idx % builtInPool.length];
    }
    prevLayout = layoutId;

    const rawIcon = typeof raw.lucideIconName === 'string' ? raw.lucideIconName.trim() : '';
    const lucideIconName = CURATED_LUCIDE_ICONS.includes(rawIcon) ? rawIcon : bp.matchedIcon;

    const rawShape = raw.graphicShapeKind as GraphicShapeKind;
    const graphicShapeKind = VALID_GRAPHIC_SHAPES.includes(rawShape)
      ? rawShape
      : VALID_GRAPHIC_SHAPES[(idx * 3) % VALID_GRAPHIC_SHAPES.length];

    const rawPattern = raw.patternKind as PatternVisualKind;
    const patternKind = VALID_PATTERN_KINDS.includes(rawPattern)
      ? rawPattern
      : VALID_PATTERN_KINDS[(idx * 5) % VALID_PATTERN_KINDS.length];

    const accentColor = isHexColor(raw.accentColor)
      ? raw.accentColor.trim()
      : fallbackAccents[idx % fallbackAccents.length];

    const rawTransition = raw.transition as CanonicalTransitionType;
    let transition: CanonicalTransitionType = VALID_TRANSITIONS.includes(rawTransition)
      ? rawTransition
      : 'cut';
    if (!preserveDirection && transition !== 'cut' && transition === prevTransition) {
      transition = VALID_TRANSITIONS[(VALID_TRANSITIONS.indexOf(transition) + 1) % VALID_TRANSITIONS.length];
    }
    prevTransition = transition;

    const rawEasing = raw.easing as MotionEasing;
    const easing: MotionEasing = VALID_EASINGS.includes(rawEasing) ? rawEasing : bp.easing;

    const caption = preserveDirection ? bp.caption : clampText(raw.caption, 220, bp.caption);
    const headline = clampText(raw.headline, 48, bp.headline);
    const subcopy = clampText(raw.subcopy, 110, caption);
    const mediaMatchReason = clampText(
      raw.mediaMatchReason,
      140,
      visualSource === 'uploaded-media'
        ? 'Matched uploaded visual to spoken caption'
        : `Selected ${SMART_DIRECTOR_LAYOUT_LABELS[layoutId]} built-in graphics for spoken concept`
    );

    const listItems = Array.isArray(raw.listItems)
      ? raw.listItems
          .map((item) => clampText(item, 44))
          .filter(Boolean)
          .slice(0, 3)
      : undefined;

    const chartValues = Array.isArray(raw.chartValues)
      ? raw.chartValues
          .map((v) => Number(v))
          .filter((n) => Number.isFinite(n))
          .map((n) => Math.max(10, Math.min(100, Math.round(n))))
          .slice(0, 5)
      : undefined;

    const chartLabels = Array.isArray(raw.chartLabels)
      ? raw.chartLabels
          .map((l) => clampText(l, 12))
          .filter(Boolean)
          .slice(0, 5)
      : undefined;

    const highlightedWords = Array.isArray(raw.highlightedWords)
      ? raw.highlightedWords
          .map((w) => clampText(w, 28))
          .filter(Boolean)
          .slice(0, 4)
      : undefined;

    return {
      sceneIndex: idx,
      composition: raw.composition as DirectedComposition | undefined,
      caption,
      headline,
      subcopy,
      visualSource,
      matchedMediaId: visualSource === 'uploaded-media' ? rawMediaId : null,
      mediaMatchReason,
      layoutId,
      lucideIconName,
      graphicShapeKind,
      patternKind,
      accentColor,
      transition,
      easing,
      metricValue: clampText(raw.metricValue, 16) || undefined,
      metricLabel: clampText(raw.metricLabel, 34) || undefined,
      beforeText: clampText(raw.beforeText, 36) || undefined,
      afterText: clampText(raw.afterText, 36) || undefined,
      listItems: listItems && listItems.length >= 2 ? listItems : undefined,
      chartValues: chartValues && chartValues.length >= 3 ? chartValues : undefined,
      chartLabels: chartLabels && chartLabels.length >= 3 ? chartLabels : undefined,
      calloutTag: clampText(raw.calloutTag, 24) || undefined,
      highlightedWords,
    };
  });
}

/**
 * Resolves exact word indices inside a scene's caption matching Gemini's emphasized keywords.
 */
export function resolveCaptionHighlightIndices(
  caption: string,
  highlightedWords?: string[]
): number[] | undefined {
  if (!caption.trim() || !highlightedWords || highlightedWords.length === 0) return undefined;
  const targets = new Set(
    highlightedWords
      .flatMap((phrase) => phrase.toLowerCase().split(/\s+/))
      .map((w) => w.replace(/[^a-z0-9%$+-]/g, ''))
      .filter((w) => w.length >= 2)
  );
  if (targets.size === 0) return undefined;

  const words = caption.trim().split(/\s+/);
  const indices: number[] = [];
  words.forEach((word, idx) => {
    const clean = word.toLowerCase().replace(/[^a-z0-9%$+-]/g, '');
    if (clean && targets.has(clean)) {
      indices.push(idx);
    }
  });
  return indices.length > 0 ? indices : undefined;
}

const STYLE_BACKGROUNDS: Record<
  VoiceoverVisualStyle,
  Array<{ color: string; gradient: string }>
> = {
  editorial: [
    { color: '#11141B', gradient: 'linear-gradient(135deg, #11141B 0%, #1E2636 100%)' },
    { color: '#17151D', gradient: 'linear-gradient(145deg, #17151D 0%, #271E2E 100%)' },
    { color: '#0F1820', gradient: 'linear-gradient(135deg, #0F1820 0%, #1B2C3B 100%)' },
    { color: '#181414', gradient: 'linear-gradient(145deg, #181414 0%, #2C1E1A 100%)' },
  ],
  kinetic: [
    { color: '#0C0E14', gradient: 'linear-gradient(135deg, #0C0E14 0%, #1C2133 100%)' },
    { color: '#16111B', gradient: 'linear-gradient(135deg, #16111B 0%, #2D1838 100%)' },
    { color: '#141210', gradient: 'linear-gradient(135deg, #141210 0%, #2E2218 100%)' },
    { color: '#0D151B', gradient: 'linear-gradient(145deg, #0D151B 0%, #162D38 100%)' },
  ],
  documentary: [
    { color: '#0E1917', gradient: 'linear-gradient(135deg, #0E1917 0%, #18322B 100%)' },
    { color: '#11161C', gradient: 'linear-gradient(145deg, #11161C 0%, #1E2933 100%)' },
    { color: '#171A15', gradient: 'linear-gradient(135deg, #171A15 0%, #283124 100%)' },
    { color: '#141720', gradient: 'linear-gradient(150deg, #141720 0%, #202C3D 100%)' },
  ],
  data: [
    { color: '#0D131F', gradient: 'linear-gradient(135deg, #0D131F 0%, #18253C 100%)' },
    { color: '#101521', gradient: 'linear-gradient(145deg, #101521 0%, #1F293D 100%)' },
    { color: '#0B161B', gradient: 'linear-gradient(135deg, #0B161B 0%, #142B34 100%)' },
    { color: '#121324', gradient: 'linear-gradient(150deg, #121324 0%, #222544 100%)' },
  ],
};

/**
 * Compiles AI-directed semantic scene plans + uploaded media matches + acoustic blueprints
 * into complete, directly editable KinoCraft Scenes with beat-synced animations,
 * uploaded photos/graphics where matched, rich built-in motion layouts where needed,
 * highlighted voiceover captions, and physics-coupled KinetiFoley SFX.
 */
export function compileSmartDirectedScenes(params: {
  blueprints: SceneSegmentBlueprint[];
  plans: SmartDirectedScenePlan[];
  uploadedMedia: UploadedMediaItem[];
  visualStyle: VoiceoverVisualStyle;
  enableAutoFoley?: boolean;
}): Scene[] {
  const { blueprints, plans, uploadedMedia, visualStyle, enableAutoFoley = true } = params;
  const mediaById = new Map(uploadedMedia.map((m) => [m.id, m]));
  const uid = Date.now().toString(36);
  const bgPool = STYLE_BACKGROUNDS[visualStyle];

  return blueprints.map((bp, idx) => {
    const plan = plans[idx];
    if (!plan) {
      const [fallbackScene] = buildScenesFromBlueprints([bp], visualStyle, idx);
      return fallbackScene;
    }

    // Original compositions never enter the legacy layout compiler.
    if (plan.composition) {
      const scene = compileComposition({id:`smart-scene-${uid}-${idx}`,title:plan.headline,duration:bp.durationSec,backgroundType:'solid',backgroundColor:plan.composition.background,transition:plan.transition as TransitionType,caption:bp.caption,captionHighlightedWords:resolveCaptionHighlightIndices(bp.caption,plan.highlightedWords),elements:[]},plan.composition,uploadedMedia);
      return enableAutoFoley ? {...scene,elements:autoScoreSceneFoley(scene,true)} : scene;
    }

    const beat0 = bp.beatOffsetsSec[0] !== undefined ? Math.min(0.24, bp.beatOffsetsSec[0]) : 0.05;
    const beat1 =
      bp.beatOffsetsSec[1] !== undefined
        ? Math.min(bp.durationSec * 0.45, Math.max(0.2, bp.beatOffsetsSec[1]))
        : Math.min(0.32, bp.durationSec * 0.22);
    const beat2 =
      bp.beatOffsetsSec[2] !== undefined
        ? Math.min(bp.durationSec * 0.68, Math.max(beat1 + 0.16, bp.beatOffsetsSec[2]))
        : Math.min(0.62, bp.durationSec * 0.4);

    const bg = bgPool[idx % bgPool.length];
    const matchedMedia = plan.matchedMediaId ? mediaById.get(plan.matchedMediaId) ?? null : null;
    const captionHighlights = resolveCaptionHighlightIndices(plan.caption, plan.highlightedWords);

    let scene: Scene;

    if (matchedMedia && plan.visualSource === 'uploaded-media') {
      const elements: CanvasElement[] = [];

      if (plan.layoutId === 'media-hero-showcase') {
        // High-impact uploaded photo/graphic centerpiece + semantic kinetic title & badge
        elements.push(
          {
            id: `smart-${uid}-${idx}-media`,
            type: 'image',
            label: matchedMedia.name,
            imageUrl: matchedMedia.previewUrl,
            x: 5,
            y: 8,
            width: 90,
            height: 68,
            color: plan.accentColor,
            fontSize: 18,
            opacity: 0.96,
            animation: 'zoom-in',
            easing: 'ease-out',
            animDuration: 0.65,
            delay: 0,
            loopAnimation: 'pulse',
            loopSpeed: 0.6,
            zIndex: 1,
          },
          {
            id: `smart-${uid}-${idx}-badge`,
            type: 'step-badge',
            label: 'Scene Cue',
            x: 8,
            y: 12,
            width: 38,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: plan.calloutTag || 'Featured Visual',
            lucideIconName: plan.lucideIconName,
            color: plan.accentColor,
            bgColor: '#0F131CE6',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-right',
            easing: 'spring',
            animDuration: 0.45,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `smart-${uid}-${idx}-callout`,
            type: 'callout',
            label: 'Caption Headline',
            x: 8,
            y: 52,
            width: 68,
            height: 22,
            text: plan.headline,
            subtext: plan.subcopy !== plan.headline ? plan.subcopy : undefined,
            lucideIconName: plan.lucideIconName,
            color: plan.accentColor,
            bgColor: '#0E1118EB',
            fontSize: 24,
            opacity: 1,
            animation: 'slide-up',
            easing: plan.easing,
            animDuration: 0.55,
            delay: beat1,
            zIndex: 3,
          }
        );
      } else {
        // 'media-split-story': Alternating left/right framed uploaded media + rich story layers
        const mediaOnRight = idx % 2 === 0;
        const mediaX = mediaOnRight ? 50 : 6;
        const textX = mediaOnRight ? 6 : 52;
        const loopAnim: LoopAnimation = bp.avgEnergy > 0.5 ? 'float' : 'none';

        elements.push(
          {
            id: `smart-${uid}-${idx}-media`,
            type: 'image',
            label: matchedMedia.name,
            imageUrl: matchedMedia.previewUrl,
            x: mediaX,
            y: 12,
            width: 44,
            height: 64,
            color: plan.accentColor,
            fontSize: 18,
            opacity: 1,
            animation: mediaOnRight ? 'slide-left' : 'slide-right',
            easing: 'spring',
            animDuration: 0.62,
            delay: beat0,
            loopAnimation: loopAnim,
            loopSpeed: 0.75,
            zIndex: 1,
          },
          {
            id: `smart-${uid}-${idx}-badge`,
            type: 'step-badge',
            label: 'Topic Tag',
            x: textX,
            y: 12,
            width: 40,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: plan.calloutTag || bp.archetypeLabel,
            lucideIconName: plan.lucideIconName,
            color: plan.accentColor,
            bgColor: '#191E2A',
            fontSize: 16,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.42,
            delay: 0,
            zIndex: 2,
          },
          {
            id: `smart-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Scene Headline',
            x: textX,
            y: 27,
            width: 42,
            height: 26,
            text: plan.headline,
            color: '#F4F6F8',
            fontSize: 33,
            opacity: 1,
            animation: 'slide-up',
            easing: plan.easing,
            animDuration: 0.52,
            delay: beat0,
            zIndex: 3,
          },
          plan.metricValue
            ? {
                id: `smart-${uid}-${idx}-metric`,
                type: 'metric',
                label: 'Spoken Stat',
                x: textX,
                y: 55,
                width: 42,
                height: 22,
                accentValue: plan.metricValue,
                text: plan.metricLabel || plan.calloutTag || 'Key Figure',
                lucideIconName: plan.lucideIconName,
                color: plan.accentColor,
                bgColor: '#161B26',
                fontSize: 28,
                opacity: 1,
                animation: 'pop',
                easing: 'spring',
                animDuration: 0.54,
                delay: beat2,
                zIndex: 4,
              }
            : {
                id: `smart-${uid}-${idx}-toast`,
                type: 'ui-toast',
                label: 'Key Takeaway',
                x: textX,
                y: 56,
                width: 42,
                height: 20,
                text: plan.subcopy,
                subtext: `Visual: ${matchedMedia.name}`,
                lucideIconName: plan.lucideIconName,
                color: plan.accentColor,
                bgColor: '#161C28',
                fontSize: 15,
                opacity: 1,
                animation: 'slide-up',
                easing: 'ease-out',
                animDuration: 0.52,
                delay: beat2,
                zIndex: 4,
              }
        );
      }

      scene = {
        id: `smart-scene-${uid}-${idx}`,
        title: `${plan.headline.slice(0, 26)} · ${bp.startSec.toFixed(1)}s`,
        duration: bp.durationSec,
        backgroundType: 'gradient',
        backgroundColor: bg.color,
        backgroundGradient: bg.gradient,
        transition: plan.transition as TransitionType,
        caption: plan.caption,
        captionHighlightedWords: captionHighlights,
        elements,
      };
    } else {
      // Built-in intelligent motion graphics: enrich the blueprint with Gemini's semantic data & compile!
      const builtInLayout: PulseCutLayoutId =
        plan.layoutId === 'media-hero-showcase' || plan.layoutId === 'media-split-story'
          ? bp.layoutId
          : plan.layoutId;

      const enrichedBlueprint: SceneSegmentBlueprint = {
        ...bp,
        layoutId: builtInLayout,
        layoutLabel: PULSECUT_LAYOUT_LABELS[builtInLayout],
        headline: plan.headline,
        caption: plan.caption,
        matchedIcon: plan.lucideIconName,
        easing: plan.easing,
        subItems:
          plan.listItems && plan.listItems.length >= 2
            ? plan.listItems
            : plan.beforeText && plan.afterText
            ? [plan.beforeText, plan.afterText, plan.headline]
            : bp.subItems,
        energyCurve:
          plan.chartValues && plan.chartValues.length >= 3 ? plan.chartValues : bp.energyCurve,
      };

      const [compiled] = buildScenesFromBlueprints([enrichedBlueprint], visualStyle, idx);

      // Inject Gemini's semantic specifics (accentColor, patternKind, graphicShapeKind, metricValue, before/after, chartLabels, calloutTag)
      const tunedElements = compiled.elements.map((el) => {
        const next: CanvasElement = { ...el };
        if (el.type === 'pattern-visual') {
          next.patternKind = plan.patternKind;
          next.color = plan.accentColor;
        } else if (el.type === 'graphic-shape') {
          next.graphicShapeKind = plan.graphicShapeKind;
          next.color = plan.accentColor;
        } else if (el.type === 'metric') {
          next.color = plan.accentColor;
          if (plan.metricValue) next.accentValue = plan.metricValue;
          if (plan.metricLabel) next.text = plan.metricLabel;
        } else if (el.type === 'donut-chart') {
          next.color = plan.accentColor;
          if (plan.metricValue) next.accentValue = plan.metricValue;
          if (plan.metricLabel) next.text = plan.metricLabel;
        } else if (el.type === 'line-chart') {
          next.color = plan.accentColor;
          if (plan.chartLabels) next.chartLabels = plan.chartLabels;
          if (plan.metricValue) next.accentValue = plan.metricValue;
        } else if (el.type === 'comparison') {
          next.color = plan.accentColor;
          if (plan.beforeText) next.subtext = plan.beforeText;
          if (plan.afterText) next.accentValue = plan.afterText;
        } else if (el.type === 'step-badge') {
          next.color = plan.accentColor;
          if (plan.calloutTag) next.text = plan.calloutTag;
        } else if (el.type === 'callout') {
          if (el.bgColor && el.bgColor !== '#171D2A' && el.bgColor !== '#181E2B') {
            next.bgColor = plan.accentColor;
          } else {
            next.color = plan.accentColor;
          }
          if (plan.subcopy && plan.subcopy !== plan.headline) {
            next.subtext = plan.subcopy;
          }
        } else if (el.type === 'vector-icon' || el.type === 'ui-toast' || el.type === 'process-flow' || el.type === 'checklist' || el.type === 'browser-card' || el.type === 'device-frame' || el.type === 'chat-bubble') {
          next.color = plan.accentColor;
          if (el.type === 'ui-toast' && plan.subcopy) {
            next.subtext = plan.subcopy;
          }
        }
        return next;
      });

      scene = {
        ...compiled,
        id: `smart-scene-${uid}-${idx}`,
        title: `${plan.headline.slice(0, 26)} · ${bp.startSec.toFixed(1)}s`,
        transition: plan.transition as TransitionType,
        caption: plan.caption,
        captionHighlightedWords: captionHighlights,
        elements: tunedElements,
      };
    }

    if (enableAutoFoley) {
      scene = {
        ...scene,
        elements: autoScoreSceneFoley(scene, true),
      };
    }

    return scene;
  });
}
