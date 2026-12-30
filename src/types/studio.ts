import type { VectorGraphic } from '../utils/vectorForge';
export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type StudioView = 'editor' | 'templates' | 'library' | 'projects';

export type ElementType =
  | 'heading'
  | 'body'
  | 'callout'
  | 'metric'
  | 'stat-pair'
  | 'step-badge'
  | 'chart'
  | 'donut-chart'
  | 'line-chart'
  | 'funnel-chart'
  | 'progress-bar'
  | 'checklist'
  | 'process-flow'
  | 'comparison'
  | 'vector-icon'
  | 'graphic-shape'
  | 'animated-graphic'
  | 'pattern-visual'
  | 'ui-toast'
  | 'browser-card'
  | 'chat-bubble'
  | 'shape'
  | 'image'
  | 'device-frame'
  | 'kinetic-text';

export type EntranceAnimation =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'pop'
  | 'zoom-in'
  | 'rotate-in'
  | 'bounce-in'
  | 'typewriter'
  | 'blur-in';

export type LoopAnimation =
  | 'none'
  | 'float'
  | 'pulse'
  | 'bob'
  | 'sway'
  | 'spin-slow'
  | 'heartbeat'
  | 'shimmer';

export type ExitAnimation =
  | 'none'
  | 'fade-out'
  | 'slide-down-out'
  | 'slide-up-out'
  | 'slide-left-out'
  | 'rotate-out'
  | 'zoom-out'
  | 'slide-right-out';

export type MotionEasing =
  | 'ease-out'
  | 'ease-in'
  | 'ease-in-out'
  | 'elastic'
  | 'bounce'
  | 'spring'
  | 'linear';

export type LayerSfxPreset =
  | 'silk-whoosh'
  | 'kinetic-snap'
  | 'sub-riser'
  | 'glass-pop'
  | 'elastic-boing'
  | 'rubber-bounce'
  | 'sub-thud'
  | 'mechanical-tick'
  | 'data-chime'
  | 'digital-glitch'
  | 'warm-bell'
  | 'vinyl-shimmer'
  | import('../utils/proFoley').ProFoleyId;

export type LayerSfxTrigger = 'on-enter' | 'on-exit' | 'enter-and-exit' | 'loop-pulse';

export interface LayerSoundFx {
  narrationCueSec?: number; // actual caption-row onset, scene-local
  /** Automatic, asserted physical source cue; eligible for bounded dialog-safe gain staging. */
  sourceNarrated?: boolean;
  enabled: boolean;
  preset: LayerSfxPreset;
  trigger: LayerSfxTrigger;
  /** Auto-couples stereo pan (X), body pitch (size), envelope (duration), and Bounce/Elastic physics */
  physicsCoupling: boolean;
  volume: number; // 0.1 - 1
  pitchShift: number; // -12 to +12 semitones
  brightness: number; // 0 - 1 low-pass filter cutoff
  spatialPan: number | 'auto'; // 'auto' or -1 (left) to +1 (right)
  delayOffsetMs: number; // -150 to +300 ms
  /** Optional smart scoring anchor; legacy projects continue to use the entrance time. */
  cueAnchor?: 'first-impact';
}

export type TransitionType =
  | 'cut'
  | 'dissolve'
  | 'fade'
  | 'slide'
  | 'slide-up'
  | 'zoom'
  | 'wipe'
  | 'blur-dissolve'
  | 'dip-black';

export type AssetCategory =
  | 'Icons'
  | 'Graphics'
  | 'Data Blocks'
  | 'Text'
  | 'UI Mockups'
  | 'Diagrams'
  | 'Visuals'
  | 'Motion';

export type VectorGlyphKind =
  | 'rocket'
  | 'shield'
  | 'bolt'
  | 'globe'
  | 'layers'
  | 'target'
  | 'spark'
  | 'cpu'
  | 'wallet'
  | 'chart-up'
  | 'cloud'
  | 'lock'
  | 'play-badge'
  | 'check-ring'
  | 'compass'
  | 'cube'
  | 'pulse'
  | 'megaphone'
  | 'prism'
  | 'workflow';

export type PatternVisualKind =
  | 'iso-grid'
  | 'orbital'
  | 'wave-mesh'
  | 'bauhaus'
  | 'radial-burst'
  | 'data-matrix'
  | 'constellation'
  | 'topography'
  | 'circuit-board'
  | 'soundwave'
  | 'prism-rays'
  | 'hex-hive'
  | 'mountain-layers'
  | 'radar-sweep'
  | 'dna-helix'
  | 'ribbon-flow'
  | 'grid-perspective'
  | 'molecular-graph'
  | 'arch-portal'
  | 'dot-halftone';

export type GraphicShapeKind =
  | 'arrow-right'
  | 'arrow-curved'
  | 'arrow-double'
  | 'arrow-zigzag'
  | 'arrow-loop'
  | 'speech-bubble'
  | 'thought-bubble'
  | 'starburst'
  | 'shield-crest'
  | 'hexagon'
  | 'octagon'
  | 'diamond'
  | 'ribbon-banner'
  | 'seal-check'
  | 'warning-tri'
  | 'spark-cluster'
  | 'corner-frame'
  | 'underline-swoosh'
  | 'squiggle-wave'
  | 'target-reticle'
  | 'play-tri'
  | 'map-pin'
  | 'bookmark-tag'
  | 'bracket-pair'
  | 'pill-capsule'
  | 'dotted-arc'
  | 'step-chevron'
  | 'crown-badge'
  | 'lightning-flash'
  | 'infinity-loop';

export interface CanvasElement {
  id: string;
  type: ElementType;
  label: string;
  /** Normalized percentage position (0 - 100) relative to stage width/height */
  x: number;
  y: number;
  /** Normalized percentage dimensions (5 - 100) */
  width: number;
  height: number;
  rotation?: number; // degrees (-180 to 180)
  /** Mirror the layer about its centre (standard editor flip):
   * flipX faces it the other way, flipY turns it over. The box,
   * visual bounds and timing do not change — only the artwork
   * inside the box mirrors, in preview and export alike. */
  flipX?: boolean;
  flipY?: boolean;
  /** She edited/added this layer by hand: Build Scenes regeneration
   * must carry it over instead of overwriting it (2026-12-24). */
  manualEdit?: boolean;
  /** Added/duplicated by hand: regeneration keeps it AND the generated original. */
  manualAdded?: boolean;
  /** Normalized caption of the lost line this hand-added layer was
   * rescued from when its scene vanished in re-transcription and
   * it was parked on the nearest surviving scene. When that line
   * returns (own scene, split pieces, or merged), the layer goes
   * home to it instead of staying in the wrong scene forever. */
  manualRescuedFrom?: string;
  /** type|label this layer had before her first edit (rename-safe matching). */
  manualOrigin?: string;
  /** Only these fields are her applied choice (bulk style/layout/
   * direction tools): regeneration refreshes the rest of the layer
   * and reapplies these. Absent with manualEdit = whole layer hers. */
  manualFields?: string[];
  /** The manual marks above came from the local agent acting on
   * her command, not her own hand: regeneration preserves the
   * agent's work exactly like a hand edit, but the agent may
   * still revise its own work in a later command. Any hand patch
   * clears this, making the layer fully hers and agent-proof. */
  agentEdited?: boolean;
  locked?: boolean;
  hidden?: boolean;
  text?: string;
  subtext?: string;
  accentValue?: string;
  color: string;
  bgColor?: string;
  fontFamily?: CaptionFontFamily; // optional per-layer override; absent retains original design
  fontWeight?: number; // typography weight override 300-900; absent = heading 700 / body 400
  textAlign?: 'left' | 'center' | 'right'; // native heading/body alignment; unset retains left
  textCase?: 'uppercase' | 'lowercase' | 'title'; // typography case override; absent = words as written
  letterSpacing?: number; // typography tracking override in em (-0.05-0.30); absent = heading tight / body normal
  lineHeight?: number; // typography line-height override (0.9-2.0); absent = heading 1.15 / body 1.4
  typeMotion?: import('../utils/typeMotion').TypeMotionSettings;
  /** Kinetic typography layer: letter vector points + per-letter keyframes (scene-local seconds). */
  kinetic?: import('../utils/kineticType').KineticTextData;
  fontSize: number; // px reference at 1080p scale
  opacity: number; // 0 - 1
  animation: EntranceAnimation;
  easing?: MotionEasing;
  animDuration?: number; // seconds (0.18 - 2.5), defaults to 0.55
  physicsMotion?: import('../utils/physicsMotion').PhysicsSettings;
  layerLink?: import('../utils/layerLink').LayerLink;
  particleForge?: import('../utils/particleForge').ParticleSettings;
  depthMotion?: import('../utils/depthMotion').DepthMotion;
  motionTracks?: import('../utils/motionComposer').MotionTracks;
  clipWindow?: { start: number; end: number }; // scene-relative visibility; absent means full scene
  /** Voiceover source phrase and its explicitly classified timing provenance. */
  semanticVisualAnchor?: import('../utils/semanticVisualBeats').SemanticVisualAnchor;
  semanticVisualTiming?: import('../utils/semanticVisualBeats').SemanticVisualTiming;
  /** Python-authored literal action onset on the same normalized editable motion track. */
  semanticMotionEvent?: { sourceText:string; channel:'x'|'y'|'rotation'; at:number; basis:'word'|'cue-estimated'|'scene-context' };
  /** PulseCut object-instance provenance (one representative, editable component IDs). */
  semanticVisualObject?: import('../utils/pulseVisualObjectIdentity').PulseVisualObjectIdentity;
  delay: number; // seconds within clip
  loopAnimation?: LoopAnimation;
  loopSpeed?: number; // multiplier (0.25 - 2.5), defaults to 1
  exitAnimation?: ExitAnimation;
  /** Seconds the exit takes, ending at the scene cut. Absent = 0.45.
   * Directed layers get emotion-paced exits (grief lingers, urgency
   * leaves quick) instead of one fixed window for every scene. */
  exitDuration?: number;
  soundFx?: LayerSoundFx;
  imageUrl?: string;
  mediaKind?: 'image'|'video';
  /** Local documentary asset identity, exact crop and source video in/out. */
  documentaryMedia?: import('../utils/documentaryMedia').DocumentaryMediaSource;
  documentaryAnnotation?: import('../utils/documentaryMedia').DocumentaryAnnotation;
  reservedMedia?: {kind: 'image'|'svg'|'video'; sourceText: string; subject: string};
  vectorForge?: import('../utils/vectorDocument').VectorDocument;
  /** Existing source route drawing, driven by normalized native vertex clock. */
  routeReveal?: import('../utils/routeReveal').RouteReveal;
  vectorGraphic?: VectorGraphic;
  /** Transparent editable diagram layer; ordinary image layers remain framed. */
  diagram?: boolean;
  /** Tight normalized native vector parts map the entire authored square SVG back into their own layer rectangle. */
  diagramFit?: 'fill';
  /** Full-bleed artwork: cover-crops to fill the whole frame edge-to-edge
   * (vertical sentence illustrations), instead of letterboxing. */
  fullBleed?: boolean;
  shapeKind?: 'rect' | 'circle' | 'arrow' | 'pill-bar' | 'divider';
  graphicShapeKind?: GraphicShapeKind;
  glyphKind?: VectorGlyphKind;
  /** Name of any real vector icon from lucide-react's 1,638-icon set */
  lucideIconName?: string;
  badgeStyle?: 'card' | 'outline' | 'minimal' | 'solid';
  patternKind?: PatternVisualKind;
  visualSeed?: number;
  graphicKind?: import('../utils/animatedGraphics').AnimatedGraphicKind;
  documentary?: import('../utils/documentaryStudio').DocumentaryData;
  geoMotion?: import('../utils/geoMotion').GeoMotionData;
  dataMotion?: import('../utils/dataMotion').DataMotionData;
  sceneParts?: import('../utils/sceneBuilder').ScenePart[];
  graphicSpeed?: number;
  graphicFlowSpeed?: number;
  graphicMechanismSpeed?: number;
  graphicIntensity?: number;
  secondaryColor?: string;
  chartValues?: number[];
  chartLabels?: string[];
  listItems?: string[];
  zIndex: number;
}

export interface SceneCaptionRow {text:string;startSec:number;endSec:number;
  /** Verified spoken word onsets (scene-relative seconds) for this
   * row, when the source cues carried them. Without them the
   * karaoke highlight inside the row ran on estimated timing
   * spread over the whole row, drifting from the spoken word
   * whenever narration paused or rushed. */
  wordTimes?: ReadonlyArray<{text:string;startSec:number;endSec:number}>}

export interface Scene {
  motionDraft?: 'choreography'|'media'|'python-editorial';
  /** Optional native film style applied only by PulseCut generation. */
  filmStyle?: import('../utils/pulseFilmStyle').PulseFilmLook;
  /** PulseCut brain BGM section gain for this scene (0.8-1). */
  bgmSectionGain?: number;
  /** Per-line LyricMotion cast (song flow); merges over the
   * project lyric settings, word/beat timing stays project-level. */
  lyricMotion?: Partial<import('../utils/lyricMotion').LyricSettings>;
  pulseAudioMix?: import('../utils/audioEngineIntelligence').AudioSegmentMix;
  colorGrade?: import('../utils/chromaCraft').ColorGrade;
  cameraMotion?: import('../utils/cameraMotion').CameraMotion;
  id: string;
  title: string;
  duration: number; // seconds (1 - 12)
  backgroundType: 'solid' | 'gradient' | 'image';
  backgroundColor: string;
  backgroundGradient?: string;
  backgroundImage?: string;
  transition: TransitionType;
  transitionDuration?: number; // seconds (0.2 - 1.5), defaults to 0.55
  transitionSource?: 'manual' | 'smart';
  transitionReason?: string;
  caption: string;
  captionRows?: SceneCaptionRow[];
  /** Optional scene-relative subtitle visibility window (seconds). */
  captionWindow?: { startSec: number; endSec: number };
  /** Optional indices of words manually toggled for accent emphasis in this scene's caption */
  captionHighlightedWords?: number[];
  /** Scene fields she changed by hand (title/duration/background…):
   * regeneration keeps her values for these fields. */
  manualFields?: string[];
  /** Subset of manualFields the local agent set on her command:
   * preserved across regeneration like her hand choices, but the
   * agent may revise them in a later command. A hand scene patch
   * removes its fields from here. */
  agentFields?: string[];
  /** Normalized caption before she edited it by hand: regeneration
   * matches the generated scene by this, not her edited caption. */
  manualCaptionOrigin?: string;
  /** Scene she added/duplicated by hand: Build Scenes regeneration
   * must keep the whole scene, not replace it with generated ones. */
  manualAdded?: boolean;
  /** `type|label` keys of generated layers she deleted by hand:
   * regeneration must not bring them back. */
  manualDeleted?: string[];
  /** Layer deletions from a scene whose line vanished in
   * re-transcription, riding on a surviving carrier scene with
   * the lost line's caption. Kept apart from manualDeleted: as a
   * plain deletion record on the carrier it deleted the same-label
   * layer in the CARRIER scene on the next build, a layer she
   * never deleted there. Applied only when a generated caption
   * matches the lost line again (it returned, possibly merged). */
  manualOrphanDeleted?: {
    caption: string; keys: string[];
    /** Same-label/role layers she KEPT in the lost scene, by key
     * and zIndex: deleting the second of two same-label objects
     * must not, when the line returns, delete the first she kept
     * and resurrect the deleted second. */
    kept?: { key: string; zIndex: number }[];
  }[];
  /** Her scene choices (hand-set fields, manual transition, moved/
   * restyled generated layers) from a scene whose line vanished in
   * re-transcription, riding on a surviving carrier with the lost
   * line's caption — same orphan rule as manualOrphanDeleted:
   * never applied to the carrier, applied only when a generated
   * caption matches the lost line again (it returned, possibly
   * merged into a neighbour). Without this, a line that vanished
   * for one build and returned on the next lost every choice she
   * had made on it. */
  manualOrphanChoices?: {
    caption: string;
    fields?: Record<string, unknown>;
    transition?: TransitionType;
    transitionDuration?: number;
    elements?: CanvasElement[];
    /** Per recorded element, its ordinal among same-key and
     * same-role layers in the lost scene: moving/restyling the
     * second of two same-label objects must land on the second
     * when the line returns, not erase/restyle the first. */
    elementOrdinals?: { exact: number; role: number }[];
    /** Her edited caption's origin and her hand-set scene order
     * ride too: without them the returned scene matched nothing
     * on the NEXT build (her caption != generated caption, count
     * changed) and every choice reset again. */
    captionOrigin?: string;
    manualOrder?: number;
    /** Subset of the recorded fields/transition the local agent
     * set on her command, so it may still revise them when the
     * line returns instead of being locked out as "her choice". */
    agentFields?: string[];
  }[];
  /** Normalized captions of generated scenes she deleted by hand
   * (stored on a remaining scene): regeneration must not resurrect
   * them. Count-aware — deleting one of two same-caption scenes
   * removes only one. */
  manualDeletedScenes?: string[];
  /** Normalized captions of generated scenes she deleted while this
   * hand-added scene already existed (e.g. she duplicated a scene,
   * then deleted the original): this scene must not cancel those
   * deletion tombstones — only a scene she adds after a deletion
   * counts as re-adding that caption. */
  manualPreDeletionCaptions?: string[];
  /** Her hand-set position after reordering scenes: regeneration
   * keeps her order instead of snapping back to script order. */
  manualOrder?: number;
  elements: CanvasElement[];
}

export type CaptionTemplateId =
  | 'creator-pop'
  | 'karaoke-pill'
  | 'cinema-editorial'
  | 'neon-glow'
  | 'highlighter-tape'
  | 'podcast-box'
  | 'typewriter-wire'
  | 'gradient-impact'
  | 'minimalist-air'
  | 'split-headline';

export type CaptionWordAnimation =
  | 'pop-scale'
  | 'karaoke-pill'
  | 'bounce-lift'
  | 'glow-pulse'
  | 'type-reveal'
  | 'fade-smooth';

export type CaptionFontFamily = 'display' | 'sans' | 'mono' | 'serif' | `custom-${string}`;
export type CaptionTextCase = 'normal' | 'uppercase' | 'title';
export type CaptionShadowStyle = 'none' | 'soft' | 'deep-3d' | 'neon';
export type CaptionPositionPreset = 'top' | 'middle' | 'bottom';

export interface CaptionStyleConfig {
  lyricMotion?: import('../utils/lyricMotion').LyricSettings;
  templateId: CaptionTemplateId;
  wordAnimation: CaptionWordAnimation;
  fontFamily: CaptionFontFamily;
  fontSize: number; // reference px at 1080p scale (16 - 46)
  fontWeight: 500 | 700 | 900;
  textCase: CaptionTextCase;
  letterSpacing: number; // em (-0.02 to 0.12)
  lineHeight: number; // 1.05 - 1.55
  textColor: string;
  activeWordColor: string;
  activePillColor: string;
  keywordColor: string;
  bgColor: string;
  bgOpacity: number; // 0 - 1
  bgBlurPx: number; // 0 - 16
  borderRadiusPx: number; // 0 - 28
  strokeWidthPx: number; // 0 - 4
  strokeColor: string;
  shadowStyle: CaptionShadowStyle;
  position: CaptionPositionPreset;
  verticalOffsetPct: number; // 6 - 92 (% from top)
  align: 'left' | 'center' | 'right';
  maxWidthPct: number; // 50 - 96
  wordsPerChunk: number; // 2 - 12 (12 = full sentence)
  autoEmphasizeKeywords: boolean;
  showSpeakingDot: boolean;
  horizontalOffsetPct?: number; // relative to existing alignment
  captionHeightScale?: number;
  captionOpacity?: number;
}

export interface AudioTrack {
  id: string;
  title: string;
  mood: string;
  bpm: number;
  durationLabel: string;
  notes: number[];
  waveform: number[];
}

export type VoxScoreProfileId =
  | 'broadcast-duck'
  | 'cinema-swell'
  | 'podcast-pocket'
  | 'beat-sync'
  | 'ambient-breathe';

export interface BackgroundMusicConfig {
  enabled: boolean;
  source: 'library' | 'custom';
  trackId: string | null;
  customName?: string;
  customAudioUrl?: string;
  customWaveform?: number[];
  narrativeContinuity?: boolean; // opt-in automatic music intensity
  manualChoice?: boolean; // she explicitly chose/applied this BGM config (track, tuning, or off) — auto music direction must not overwrite it on regeneration/reload
  sectionBeds?: { startSec: number; endSec: number; trackId: string; emotion?: string; url?: string; bedId?: string }[]; // emotion-section beds, crossfaded (pulseBgmSections); url = royalty-free bed
  bgmCredits?: string; // royalty-free bed licence/credit record (bgmLibrary)
  baseVolume: number; // 0 - 1
  reactiveEnabled: boolean;
  profile: VoxScoreProfileId;
  duckDepth: number; // 0 - 0.9
  vocalPocketDb: number; // 0 to -12 dB at 2.2 kHz
  pauseBloom: number; // 0 - 0.45 boost during breath pauses
  lookaheadMs: number; // 0 - 350 ms
  releaseMs: number; // 120 - 1200 ms
  stemShedding: boolean; // Automatically step back lead melody during dense speech
  beatSyncAccents: boolean; // Subtle rhythmic accents locked to vocal beats
  fadeInSec: number; // 0 - 3s
  fadeOutSec: number; // 0 - 4s
}

export type VoiceoverCutMode = 'hybrid' | 'pauses' | 'beats';

export type VoiceoverVisualStyle = 'editorial' | 'kinetic' | 'documentary' | 'data';

export type SceneArchetype =
  | 'hook-opener'
  | 'punch-word'
  | 'rapid-cadence'
  | 'editorial-story'
  | 'cliffhanger-cta';

export interface DetectedPause {
  startSec: number;
  endSec: number;
  midSec: number;
  durationMs: number;
  depth: number; // 0 - 1 (1 = deepest silence)
}

export interface DetectedBeat {
  timeSec: number;
  strength: number; // 0 - 1
  isPrimary: boolean;
}

export interface VoiceoverTrackMeta {
  name: string;
  audioUrl: string;
  durationSec: number;
  waveform: number[]; // ~120 normalized peaks (0 - 1)
  beatTimes: number[];
  pauseTimes: number[];
  cutMode: VoiceoverCutMode;
  visualStyle: VoiceoverVisualStyle;
  filmStyle?: import('../utils/pulseFilmStyle').PulseFilmStyle;
  transcript?: string;
  subtitleCues?: Array<{startSec: number; endSec: number; text: string; wordTimes?: Array<{startSec: number; endSec: number; text: string}>}>;
}

export interface AudioMasterConfig {
  enabled:boolean; voice:number; music:number; foley:number; musicDuck:number; foleyDuck:number; headroom:number;
}

export interface VideoProject {
  colorGrade?: import('../utils/chromaCraft').ColorGrade;
  chromaPalette?: {hue:number;kind:'analogous'|'complementary'|'triadic'};
  audioMaster?: AudioMasterConfig;
  id: string;
  name: string;
  category: string;
  aspectRatio: AspectRatio;
  updatedAt: string;
  audioTrackId: string | null;
  audioVolume: number; // 0 - 1
  audioMuted: boolean;
  showCaptions: boolean;
  captionStyle?: CaptionStyleConfig;
  voiceover?: VoiceoverTrackMeta | null;
  backgroundMusic?: BackgroundMusicConfig;
  scenes: Scene[];
}

export type TemplateCategory =
  | 'Product'
  | 'Marketing'
  | 'Education'
  | 'Social'
  | 'Data & Finance'
  | 'Broadcast'
  | 'Typography'
  | 'UI & App'
  | 'Keynote'
  | 'Stingers';

export type TemplateMotionStyle =
  | 'Kinetic Spring'
  | 'Editorial Smooth'
  | 'Elastic Pop'
  | 'Broadcast Crisp'
  | 'Cinematic Slow';

export interface TemplateItem {
  id: string;
  name: string;
  category: TemplateCategory;
  industry?: string;
  motionStyle?: TemplateMotionStyle;
  layoutId?: string;
  accentColor?: string;
  tags?: string[];
  description: string;
  aspectRatio: AspectRatio;
  thumbnailUrl: string;
  durationSec: number;
  sceneCount: number;
  audioTrackId: string;
  captionStyle?: CaptionStyleConfig;
  scenes: Scene[];
}

export interface LibraryAsset {
  id: string;
  name: string;
  category: AssetCategory;
  industry: string;
  tags: string[];
  description: string;
  thumbnailUrl?: string;
  previewKind?:
    | 'heading'
    | 'lower-third'
    | 'metric'
    | 'stat-pair'
    | 'step'
    | 'chart-bar'
    | 'chart-donut'
    | 'chart-line'
    | 'chart-funnel'
    | 'progress'
    | 'checklist'
    | 'process-flow'
    | 'comparison'
    | 'arrow'
    | 'graphic-shape'
    | 'device'
    | 'browser-card'
    | 'chat-bubble'
    | 'ui-toast'
    | 'callout'
    | 'vector-icon'
    | 'animated-graphic'
    | 'pattern-visual'
    | 'image';
  isCustom?: boolean;
  customMimeType?: string;
  customFileSize?: number;
  importedAt?: string;
  elementTemplate: Omit<CanvasElement, 'id' | 'x' | 'y' | 'zIndex'>;
}

export interface SocialExportPreset {
  id: string;
  platform: string;
  label: string;
  aspectRatio: AspectRatio;
  recommendedResolution: '720p' | '1080p';
  recommendedFps: 24 | 30 | 60;
  maxDurationLabel: string;
  safeZoneHint: string;
  defaultHashtags: string;
}
