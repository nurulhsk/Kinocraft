/**
 * Camera framing intelligence for flat 2D layers.
 *
 * Pure, deterministic helpers that decide *where* a virtual camera should
 * look and *how tight* it should be, before any camera-motion curve is
 * applied on top. Nothing here models 3D space: subjects are flat layer
 * bounding boxes and the camera is a 2D focus point plus zoom, exactly the
 * pose shape `cameraMotion.ts` already animates.
 *
 * Conventions (shared with `cameraMotion.ts`):
 * - All coordinates are percentages of the frame, 0..100 on both axes.
 * - A subject box is `{ x, y, width, height }` with x/y at its top-left,
 *   in scene space (the un-zoomed stage).
 * - A camera pose is `{ x, y, zoom }`: the scene point placed at frame
 *   centre, and a zoom in [1, 4] by default. A scene point p lands on
 *   screen at `50 + zoom * (p - focus)` percent.
 * - The focus is always clamped to `[50/zoom, 100 - 50/zoom]` so the
 *   viewport never exposes area outside the stage.
 * - Captions occupy a band at the bottom of the frame. Keeping the subject
 *   out of that band is a hard constraint: it outranks shot scale, safe
 *   margins and composition whenever the geometry allows it at all.
 * - Invalid numbers never propagate: every entry point sanitises inputs
 *   to finite values and every output is bounded.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ShotScale = 'wide' | 'medium' | 'close' | 'extreme-close';

/**
 * Where a segment sits in the story arc. Establishing/resolution beats open
 * up; turn/conflict/payoff beats push in.
 */
export type NarrativeArc =
  | 'establishing'
  | 'hook'
  | 'setup'
  | 'build'
  | 'turn'
  | 'conflict'
  | 'payoff'
  | 'resolution';

export type GazeDirection = 'left' | 'right' | 'camera';

/** A flat layer's bounding box in scene space (percent of frame). */
export interface SubjectBox {
  id?: string;
  /** Top-left x, percent of frame width. */
  x: number;
  /** Top-left y, percent of frame height. */
  y: number;
  width: number;
  height: number;
  /** Narrative importance 0..1. Default 0.5. */
  importance?: number;
  /** Which way the subject looks; drives look-room. Default 'camera'. */
  gaze?: GazeDirection;
}

/** Camera pose, identical in shape to `CameraPose` in cameraMotion.ts. */
export interface FramingPose {
  x: number;
  y: number;
  zoom: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SafeArea {
  left: number;
  right: number;
  top: number;
  /** Lowest screen y a subject may reach: above the caption band. */
  bottom: number;
  width: number;
  height: number;
  /** Screen y where the caption band starts. */
  captionTop: number;
  /** Clearance kept between subject and caption band. */
  captionGap: number;
}

export interface FramingOptions {
  /** Force a shot scale instead of deciding one. */
  shotScale?: ShotScale;
  arc?: NarrativeArc;
  /** Segment energy 0..1. Default 0.5. */
  energy?: number;
  /** Override subject importance 0..1 (else derived from the subjects). */
  importance?: number;
  /** Caption band height as percent of frame height. Default 18. */
  captionBandPct?: number;
  /** Clearance above the caption band, percent points. Default 2. */
  captionGapPct?: number;
  /** Set false when the segment has no captions. Default true. */
  captions?: boolean;
  /** Safe-area inset on left/right/top, percent points. Default 5. */
  safeMarginPct?: number;
  /** Extra breathing margin inside the safe area. Default 3. */
  marginPct?: number;
  minZoom?: number;
  maxZoom?: number;
  /**
   * Where the subject's eye line sits inside its box, as a fraction of box
   * height from the top. Default 0.18.
   */
  eyeLineFraction?: number;
}

// ---------------------------------------------------------------------------
// Numeric helpers
// ---------------------------------------------------------------------------

const finiteOr = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clamp = (value: number | undefined, min: number, max: number, fallback: number): number =>
  Math.min(max, Math.max(min, finiteOr(value, fallback)));

const clamp01 = (value: number | undefined, fallback = 0): number =>
  clamp(value, 0, 1, fallback);

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

const zoomBounds = (options: FramingOptions): { minZoom: number; maxZoom: number } => {
  const minZoom = clamp(options.minZoom, 0.25, MAX_ZOOM, MIN_ZOOM);
  const maxZoom = Math.max(minZoom, clamp(options.maxZoom, minZoom, 8, MAX_ZOOM));
  return { minZoom, maxZoom };
};

/** Clamp a focus coordinate so the viewport stays inside the stage. */
const clampFocusAxis = (value: number, zoom: number): number => {
  const margin = 50 / zoom;
  // zoom < 1 would need margin > 50; the stage cannot fill the frame, so
  // pin to centre rather than inverting the interval.
  if (margin >= 50) return 50;
  return clamp(value, margin, 100 - margin, 50);
};

export function sanitizePose(pose: Partial<FramingPose> | undefined, options: FramingOptions = {}): FramingPose {
  const { minZoom, maxZoom } = zoomBounds(options);
  const zoom = clamp(pose?.zoom, minZoom, maxZoom, 1);
  return {
    x: clampFocusAxis(finiteOr(pose?.x, 50), zoom),
    y: clampFocusAxis(finiteOr(pose?.y, 50), zoom),
    zoom,
  };
}

interface CleanSubject extends Required<Omit<SubjectBox, 'id'>> {
  id: string;
}

const sanitizeSubjects = (subjects: readonly SubjectBox[] | undefined): CleanSubject[] =>
  (subjects ?? [])
    .filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.y))
    .map((s, i) => ({
      id: typeof s.id === 'string' && s.id ? s.id : `subject-${i}`,
      x: clamp(s.x, -100, 200, 50),
      y: clamp(s.y, -100, 200, 50),
      width: clamp(s.width, 0.1, 400, 10),
      height: clamp(s.height, 0.1, 400, 10),
      importance: clamp01(s.importance, 0.5),
      gaze: s.gaze === 'left' || s.gaze === 'right' ? s.gaze : 'camera',
    }));

// ---------------------------------------------------------------------------
// Geometry: union, projection, safe area
// ---------------------------------------------------------------------------

/** Bounding box covering every subject, or null when there are none. */
export function unionBox(subjects: readonly SubjectBox[]): Rect | null {
  const clean = sanitizeSubjects(subjects);
  if (clean.length === 0) return null;
  const left = Math.min(...clean.map((s) => s.x));
  const top = Math.min(...clean.map((s) => s.y));
  const right = Math.max(...clean.map((s) => s.x + s.width));
  const bottom = Math.max(...clean.map((s) => s.y + s.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Project a scene-space box to screen percent under a camera pose. */
export function projectBox(box: Rect, pose: FramingPose): Rect {
  const { x, y, zoom } = sanitizePose(pose);
  return {
    x: 50 + zoom * (finiteOr(box?.x, 50) - x),
    y: 50 + zoom * (finiteOr(box?.y, 50) - y),
    width: Math.max(0, finiteOr(box?.width, 0)) * zoom,
    height: Math.max(0, finiteOr(box?.height, 0)) * zoom,
  };
}

/**
 * The screen region a subject may occupy: inset by the safe margin on
 * left/right/top, and ending above the caption band at the bottom.
 */
export function safeArea(options: FramingOptions = {}): SafeArea {
  const safeMargin = clamp(options.safeMarginPct, 0, 40, 5);
  const captionBand = options.captions === false ? 0 : clamp(options.captionBandPct, 0, 60, 18);
  const captionGap = options.captions === false ? 0 : clamp(options.captionGapPct, 0, 20, 2);
  const captionTop = 100 - captionBand;
  const left = safeMargin;
  const right = 100 - safeMargin;
  const top = safeMargin;
  const bottom = Math.max(top + 1, Math.min(100 - safeMargin, captionTop - captionGap));
  return {
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
    captionTop,
    captionGap,
  };
}

/** Safe area shrunk by the breathing margin; subjects are fitted inside it. */
const effectiveArea = (options: FramingOptions): SafeArea => {
  const area = safeArea(options);
  const margin = clamp(options.marginPct, 0, 20, 3);
  const left = area.left + margin;
  const right = Math.max(left + 1, area.right - margin);
  const top = area.top + margin;
  const bottom = Math.max(top + 1, area.bottom - margin);
  return { ...area, left, right, top, bottom, width: right - left, height: bottom - top };
};

// ---------------------------------------------------------------------------
// Shot-scale decision
// ---------------------------------------------------------------------------

export interface ShotScaleInput {
  /** Number of subjects, or pass `subjects` and it is counted. */
  subjectCount?: number;
  subjects?: readonly SubjectBox[];
  /** Importance 0..1; derived from subjects (their max) when omitted. */
  importance?: number;
  arc?: NarrativeArc;
  energy?: number;
}

export interface ShotScaleDecision {
  scale: ShotScale;
  /** Continuous closeness score before thresholding/capping. */
  score: number;
  subjectCount: number;
  importance: number;
  reasons: string[];
}

const ARC_CLOSENESS: Readonly<Record<NarrativeArc, number>> = Object.freeze({
  establishing: -0.9,
  hook: -0.2,
  setup: -0.8,
  build: 0.2,
  turn: 0.6,
  conflict: 0.7,
  payoff: 0.9,
  resolution: -0.7,
});

const SCALE_ORDER: readonly ShotScale[] = ['wide', 'medium', 'close', 'extreme-close'];

/**
 * Decide wide / medium / close / extreme-close from subject count,
 * importance, narrative arc and energy. More subjects force wider shots
 * (a group cannot be an extreme close-up); importance and payoff/turn/
 * conflict arcs push tighter; establishing/setup/resolution open up.
 */
export function decideShotScale(input: ShotScaleInput = {}): ShotScaleDecision {
  const subjects = sanitizeSubjects(input.subjects);
  const subjectCount = Math.max(
    0,
    Math.round(
      input.subjectCount !== undefined
        ? clamp(input.subjectCount, 0, 1000, subjects.length)
        : subjects.length,
    ),
  );
  const importance = clamp01(
    input.importance ??
      (subjects.length ? Math.max(...subjects.map((s) => s.importance)) : 0.5),
    0.5,
  );
  const energy = clamp01(input.energy, 0.5);
  const arc = input.arc ?? 'build';
  const reasons: string[] = [];

  if (subjectCount === 0) {
    return { scale: 'wide', score: 0, subjectCount, importance, reasons: ['no subjects: wide establishing frame'] };
  }

  const countBase = subjectCount === 1 ? 1.6 : subjectCount === 2 ? 1.1 : subjectCount === 3 ? 0.5 : 0.2;
  reasons.push(`${subjectCount} subject${subjectCount === 1 ? '' : 's'}`);
  const importancePush = (importance - 0.5) * 1.2;
  if (importance >= 0.75) reasons.push('high importance pushes tighter');
  else if (importance <= 0.25) reasons.push('low importance stays wider');
  const arcPush = ARC_CLOSENESS[arc] ?? 0;
  reasons.push(`${arc} arc`);
  const energyPush = (energy - 0.5) * 0.4;

  const score = countBase + importancePush + arcPush + energyPush;
  let index = score < 0.75 ? 0 : score < 1.75 ? 1 : score < 2.6 ? 2 : 3;

  // Hard caps: framing must physically contain the subjects.
  const cap = subjectCount >= 3 ? 1 : subjectCount === 2 ? 2 : 3;
  if (index > cap) {
    index = cap;
    reasons.push(`capped at ${SCALE_ORDER[cap]} for ${subjectCount} subjects`);
  }
  const scale = SCALE_ORDER[index];
  reasons.push(`closeness ${round4(score)} -> ${scale}`);
  return { scale, score: round4(score), subjectCount, importance, reasons };
}

// ---------------------------------------------------------------------------
// Subject-fit zoom
// ---------------------------------------------------------------------------

export interface FitZoomResult {
  /** Zoom to use, clamped to the allowed range. */
  zoom: number;
  /** Largest zoom at which the box still fits the safe area (unclamped). */
  fitZoom: number;
  /** True when `zoom` keeps the whole box inside the safe area. */
  fits: boolean;
  limiting: 'width' | 'height' | 'max-zoom' | 'min-zoom' | null;
  screenWidthPct: number;
  screenHeightPct: number;
  area: SafeArea;
}

/**
 * Largest zoom at which a subject box still fits inside the safe area
 * (caption band excluded) with the breathing margin. If the box is too
 * large to fit even at minimum zoom, `fits` is false and zoom stays at the
 * minimum — the caller must shrink/move the layer, the camera cannot fix it.
 */
export function subjectFitZoom(
  subject: SubjectBox | Rect | readonly SubjectBox[],
  options: FramingOptions = {},
): FitZoomResult {
  const box = Array.isArray(subject) ? unionBox(subject) : (subject as Rect);
  const area = effectiveArea(options);
  const { minZoom, maxZoom } = zoomBounds(options);
  const width = clamp(box?.width, 0.1, 400, 10);
  const height = clamp(box?.height, 0.1, 400, 10);
  const fitByWidth = area.width / width;
  const fitByHeight = area.height / height;
  const fitZoom = Math.min(fitByWidth, fitByHeight);
  const zoom = clamp(fitZoom, minZoom, maxZoom, minZoom);
  const limiting: FitZoomResult['limiting'] =
    fitZoom < minZoom ? 'min-zoom'
    : fitZoom > maxZoom ? 'max-zoom'
    : fitByWidth <= fitByHeight ? 'width'
    : 'height';
  return {
    zoom: round4(zoom),
    fitZoom: round4(fitZoom),
    fits: fitZoom >= minZoom - 1e-9,
    limiting,
    screenWidthPct: round4(width * zoom),
    screenHeightPct: round4(height * zoom),
    area,
  };
}

// ---------------------------------------------------------------------------
// Composition target: rule of thirds, headroom, look-room
// ---------------------------------------------------------------------------

/** Fraction of safe-area height the subject should occupy per shot scale. */
export const SCALE_HEIGHT_OCCUPANCY: Readonly<Record<ShotScale, number>> = Object.freeze({
  wide: 0.55,
  medium: 0.72,
  close: 0.88,
  'extreme-close': 0.98,
});

/** Fraction of safe-area width the subject may occupy per shot scale. */
export const SCALE_WIDTH_OCCUPANCY: Readonly<Record<ShotScale, number>> = Object.freeze({
  wide: 0.85,
  medium: 0.75,
  close: 0.65,
  'extreme-close': 0.8,
});

/** Minimum headroom (percent points above the subject) per shot scale. */
export const SCALE_MIN_HEADROOM: Readonly<Record<ShotScale, number>> = Object.freeze({
  wide: 10,
  medium: 7,
  close: 4,
  'extreme-close': 2,
});

export interface CompositionInput {
  scale: ShotScale;
  /** Subject size on screen at the chosen zoom, percent of frame. */
  screenWidthPct: number;
  screenHeightPct: number;
  gaze?: GazeDirection;
  /** Two balanced subjects anchor at centre instead of a third. */
  balancedPair?: boolean;
  /** Scene-space centre x of the subject; picks the nearer third. */
  subjectCentreX?: number;
}

export interface CompositionTarget {
  /** Screen percent where the subject anchor (centre) should sit. */
  x: number;
  y: number;
  /** Screen y of the eye line at this target. */
  eyeLineY: number;
  /** Desired space above the subject top, percent points. */
  headroomPct: number;
  /** Desired space in the gaze direction, percent points. */
  lookRoomPct: number;
  thirdsX: number;
  reasons: string[];
}

/**
 * Where the subject anchor should sit on screen: on a vertical third with
 * look-room in the gaze direction (looking right -> subject on the left
 * third), eye line on the upper horizontal third, and headroom that
 * tightens as the shot gets closer. The target is clamped so the subject
 * box stays inside the safe area — and above the caption band — whenever
 * it fits there at all.
 */
export function compositionTarget(
  input: CompositionInput,
  options: FramingOptions = {},
): CompositionTarget {
  const area = effectiveArea(options);
  const scale = SCALE_ORDER.includes(input?.scale) ? input.scale : 'medium';
  const screenW = clamp(input?.screenWidthPct, 0, 400, 40);
  const screenH = clamp(input?.screenHeightPct, 0, 400, 40);
  const gaze: GazeDirection = input?.gaze === 'left' || input?.gaze === 'right' ? input.gaze : 'camera';
  const reasons: string[] = [];

  // --- Horizontal: thirds + look-room -------------------------------------
  let thirdsX: number;
  if (input?.balancedPair) {
    thirdsX = 50;
    reasons.push('balanced pair anchors at centre');
  } else if (gaze === 'right') {
    thirdsX = 100 / 3;
    reasons.push('gaze right: subject on left third, look-room to the right');
  } else if (gaze === 'left') {
    thirdsX = 200 / 3;
    reasons.push('gaze left: subject on right third, look-room to the left');
  } else if (scale === 'extreme-close') {
    thirdsX = 50;
    reasons.push('extreme close-up anchors at centre');
  } else {
    // No gaze cue: keep the subject on the side it already occupies so the
    // camera does not cross the stage for no reason.
    thirdsX = finiteOr(input?.subjectCentreX, 50) < 50 ? 100 / 3 : 200 / 3;
    reasons.push('no gaze cue: nearer third');
  }
  const x = screenW >= area.width
    ? 50
    : clamp(thirdsX, area.left + screenW / 2, area.right - screenW / 2, 50);

  // --- Vertical: eye line on upper third, bounded headroom ----------------
  const eyeFraction = clamp(options.eyeLineFraction, 0, 0.9, 0.18);
  const eyeOffset = eyeFraction * screenH; // eye line below subject top
  const minHeadroom = SCALE_MIN_HEADROOM[scale];
  // Eye line at the upper third, unless that would crowd the top or push
  // the subject into the caption band.
  const idealTop = 100 / 3 - eyeOffset;
  const maxTop = area.bottom - screenH; // caption avoidance (hard)
  const minTop = Math.min(area.top + minHeadroom, maxTop);
  const top = clamp(idealTop, minTop, Math.max(minTop, maxTop), minTop);
  const y = top + screenH / 2;
  const headroomPct = top;
  if (top >= maxTop - 1e-9 && idealTop > maxTop) {
    reasons.push('lifted above caption band');
  } else {
    reasons.push('eye line on upper third');
  }

  const lookRoomPct = gaze === 'left' ? x - screenW / 2 : 100 - (x + screenW / 2);
  return {
    x: round4(x),
    y: round4(y),
    eyeLineY: round4(top + eyeOffset),
    headroomPct: round4(headroomPct),
    lookRoomPct: round4(lookRoomPct),
    thirdsX: round4(thirdsX),
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Two-subject balance
// ---------------------------------------------------------------------------

export interface TwoSubjectBalance {
  /** Importance-weighted centre of the pair, scene percent. */
  anchor: { x: number; y: number };
  midpoint: { x: number; y: number };
  /** Normalised weights [first, second], summing to 1. */
  weights: [number, number];
  /** Anchor minus midpoint: how far importance pulls the frame. */
  balanceOffset: { x: number; y: number };
  /** Horizontal distance between subject centres, percent points. */
  separationPct: number;
  /** Screen x each subject centre should aim for (the two thirds). */
  idealScreenX: [number, number];
  dominantId: string | null;
  reasons: string[];
}

const subjectWeight = (s: CleanSubject): number => 0.25 + s.importance;

/**
 * Balance two subjects: the frame anchors on their importance-weighted
 * centre (so the more important subject sits nearer frame centre), and
 * each subject ideally lands on its own vertical third.
 */
export function balanceTwoSubjects(a: SubjectBox, b: SubjectBox): TwoSubjectBalance {
  const [first, second] = sanitizeSubjects([a, b]);
  const centre = (s: CleanSubject) => ({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
  const ca = centre(first);
  const cb = centre(second);
  const wa = subjectWeight(first);
  const wb = subjectWeight(second);
  const total = wa + wb;
  const anchor = {
    x: (ca.x * wa + cb.x * wb) / total,
    y: (ca.y * wa + cb.y * wb) / total,
  };
  const midpoint = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 };
  const leftFirst = ca.x <= cb.x;
  const dominantId =
    Math.abs(first.importance - second.importance) < 0.05
      ? null
      : first.importance > second.importance
        ? first.id
        : second.id;
  const reasons = [
    dominantId
      ? `${dominantId} dominates; anchor pulled toward it`
      : 'equal importance; anchor at midpoint',
  ];
  return {
    anchor: { x: round4(anchor.x), y: round4(anchor.y) },
    midpoint: { x: round4(midpoint.x), y: round4(midpoint.y) },
    weights: [round4(wa / total), round4(wb / total)],
    balanceOffset: { x: round4(anchor.x - midpoint.x), y: round4(anchor.y - midpoint.y) },
    separationPct: round4(Math.abs(cb.x - ca.x)),
    idealScreenX: leftFirst ? [round4(100 / 3), round4(200 / 3)] : [round4(200 / 3), round4(100 / 3)],
    dominantId,
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Full framing
// ---------------------------------------------------------------------------

export interface FramingResult {
  scale: ShotScale;
  pose: FramingPose;
  /** Screen percent where the anchor actually lands. */
  anchorScreen: { x: number; y: number };
  /** Screen percent the composition wanted the anchor at. */
  targetScreen: { x: number; y: number };
  /** Union of subjects projected to screen percent. */
  screenBox: Rect;
  area: SafeArea;
  /** Subject bottom is above the caption band (with gap). */
  captionClear: boolean;
  /** Whole subject union inside the effective safe area. */
  withinSafeArea: boolean;
  /** Subject fits the safe area at this zoom. */
  fits: boolean;
  headroomPct: number;
  lookRoom: { left: number; right: number; gaze: number };
  balance: TwoSubjectBalance | null;
  reasons: string[];
}

interface Candidate {
  pose: FramingPose;
  target: CompositionTarget;
  screenBox: Rect;
  anchorScreen: { x: number; y: number };
  captionOverlap: number;
  safeOverflow: number;
  score: number;
}

/**
 * Frame one or more subjects: decide the shot scale, pick a zoom that
 * gives the scale its occupancy without exceeding the fit zoom, place the
 * anchor on its composition target, and solve the focus under the viewport
 * clamp. Caption avoidance outranks everything: if the preferred zoom
 * range cannot keep the subject above the caption band, the search widens
 * to the full zoom range before giving up (and reports `captionClear:
 * false` only when no legal pose can clear it).
 */
export function frameSubjects(
  subjects: readonly SubjectBox[],
  options: FramingOptions = {},
): FramingResult {
  const clean = sanitizeSubjects(subjects);
  const area = effectiveArea(options);
  const { minZoom, maxZoom } = zoomBounds(options);
  const reasons: string[] = [];

  if (clean.length === 0) {
    const pose = sanitizePose({ x: 50, y: 50, zoom: minZoom }, options);
    return {
      scale: 'wide',
      pose,
      anchorScreen: { x: 50, y: 50 },
      targetScreen: { x: 50, y: 50 },
      screenBox: { x: 50, y: 50, width: 0, height: 0 },
      area,
      captionClear: true,
      withinSafeArea: true,
      fits: true,
      headroomPct: 50,
      lookRoom: { left: 50, right: 50, gaze: 50 },
      balance: null,
      reasons: ['no subjects: wide centred frame'],
    };
  }

  const union = unionBox(clean) as Rect;
  const decision = decideShotScale({
    subjects: clean,
    importance: options.importance,
    arc: options.arc,
    energy: options.energy,
  });
  const scale = options.shotScale && SCALE_ORDER.includes(options.shotScale)
    ? options.shotScale
    : decision.scale;
  reasons.push(...decision.reasons);
  if (scale !== decision.scale) reasons.push(`shot scale overridden to ${scale}`);

  const balance = clean.length === 2 ? balanceTwoSubjects(clean[0], clean[1]) : null;
  if (balance) reasons.push(...balance.reasons);

  // Anchor: weighted centre (pair balance / group), else the subject centre.
  const totalWeight = clean.reduce((sum, s) => sum + subjectWeight(s), 0);
  const anchor = balance
    ? balance.anchor
    : {
        x: clean.reduce((sum, s) => sum + (s.x + s.width / 2) * subjectWeight(s), 0) / totalWeight,
        y: clean.reduce((sum, s) => sum + (s.y + s.height / 2) * subjectWeight(s), 0) / totalWeight,
      };

  const gazeWeight = clean.reduce(
    (sum, s) => sum + (s.gaze === 'right' ? 1 : s.gaze === 'left' ? -1 : 0) * subjectWeight(s),
    0,
  );
  const gaze: GazeDirection = gazeWeight > 0.05 ? 'right' : gazeWeight < -0.05 ? 'left' : 'camera';

  // Desired zoom: the scale's occupancy, never beyond the fit zoom.
  const fit = subjectFitZoom(clean, options);
  const desiredZoom = clamp(
    Math.min(
      (area.height * SCALE_HEIGHT_OCCUPANCY[scale]) / union.height,
      (area.width * SCALE_WIDTH_OCCUPANCY[scale]) / union.width,
      fit.fitZoom,
    ),
    minZoom,
    maxZoom,
    minZoom,
  );
  if (!fit.fits) reasons.push('subject too large to fit safe area at minimum zoom');

  const evaluate = (zoom: number): Candidate => {
    const target = compositionTarget(
      {
        scale,
        screenWidthPct: union.width * zoom,
        screenHeightPct: union.height * zoom,
        gaze,
        balancedPair: clean.length === 2,
        subjectCentreX: anchor.x,
      },
      options,
    );
    // Focus that would put the anchor exactly on target.
    let focusX = anchor.x - (target.x - 50) / zoom;
    let focusY = anchor.y - (target.y - 50) / zoom;
    focusX = clampFocusAxis(focusX, zoom);
    focusY = clampFocusAxis(focusY, zoom);

    // Constraint repair inside the legal focus interval. Caption first:
    // screen bottom <= area.bottom  <=>  focusY >= unionBottom - (area.bottom-50)/zoom.
    const unionBottom = union.y + union.height;
    const captionFocusMin = unionBottom - (area.bottom - 50) / zoom;
    const topFocusMax = union.y + (50 - area.top) / zoom;
    if (captionFocusMin <= clampFocusAxis(100, zoom)) {
      focusY = Math.max(focusY, captionFocusMin);
      focusY = clampFocusAxis(focusY, zoom);
    }
    if (topFocusMax >= clampFocusAxis(0, zoom) && topFocusMax >= captionFocusMin) {
      focusY = Math.min(focusY, topFocusMax);
      focusY = clampFocusAxis(focusY, zoom);
    }
    // Horizontal safe edges, when both can hold at once.
    const rightFocusMin = union.x + union.width - (area.right - 50) / zoom;
    const leftFocusMax = union.x + (50 - area.left) / zoom;
    if (rightFocusMin <= leftFocusMax) {
      focusX = clamp(focusX, Math.max(rightFocusMin, clampFocusAxis(0, zoom)), Math.min(leftFocusMax, clampFocusAxis(100, zoom)), focusX);
      focusX = clampFocusAxis(focusX, zoom);
    }

    const pose = { x: focusX, y: focusY, zoom };
    const screenBox = projectBox(union, pose);
    const anchorScreen = {
      x: 50 + zoom * (anchor.x - focusX),
      y: 50 + zoom * (anchor.y - focusY),
    };
    const captionOverlap = Math.max(0, screenBox.y + screenBox.height - area.bottom);
    const safeOverflow =
      Math.max(0, area.left - screenBox.x) +
      Math.max(0, screenBox.x + screenBox.width - area.right) +
      Math.max(0, area.top - screenBox.y) +
      captionOverlap;
    const compositionDeviation =
      Math.abs(anchorScreen.x - target.x) + Math.abs(anchorScreen.y - target.y);
    const score =
      captionOverlap * 100000 +
      safeOverflow * 20 +
      Math.abs(zoom - desiredZoom) * 15 +
      compositionDeviation * 0.5 +
      zoom * 1e-6;
    return { pose, target, screenBox, anchorScreen, captionOverlap, safeOverflow, score };
  };

  const candidateZooms = (lo: number, hi: number): number[] => {
    const zooms = new Set<number>([desiredZoom, clamp(fit.fitZoom, lo, hi, lo), lo, hi]);
    for (let z = Math.ceil(lo * 50) / 50; z <= hi + 1e-9; z += 0.02) {
      zooms.add(round4(z));
    }
    return [...zooms].filter((z) => z >= lo - 1e-9 && z <= hi + 1e-9);
  };

  // Preferred range keeps the shot scale honest; only caption danger
  // justifies searching the full zoom range.
  const preferredLo = Math.max(minZoom, desiredZoom * 0.6);
  const preferredHi = Math.min(maxZoom, Math.max(desiredZoom * 1.6, desiredZoom));
  let best: Candidate | null = null;
  for (const zoom of candidateZooms(preferredLo, preferredHi)) {
    const candidate = evaluate(zoom);
    if (!best || candidate.score < best.score) best = candidate;
  }
  if (best && best.captionOverlap > 1e-9) {
    for (const zoom of candidateZooms(minZoom, maxZoom)) {
      const candidate = evaluate(zoom);
      if (candidate.score < best.score) best = candidate;
    }
    if (best.captionOverlap <= 1e-9) {
      reasons.push('zoom adjusted beyond shot scale to clear caption band');
    } else {
      reasons.push('caption band cannot be cleared by any legal pose; layer must move up');
    }
  }
  const chosen = best as Candidate;
  reasons.push(...chosen.target.reasons);

  const { screenBox } = chosen;
  const lookRoomLeft = screenBox.x;
  const lookRoomRight = 100 - (screenBox.x + screenBox.width);
  return {
    scale,
    // Exact pose (no rounding): rounding zoom would shift the legal
    // focus margin and could push the viewport outside the stage.
    pose: sanitizePose(chosen.pose, options),
    anchorScreen: { x: round4(chosen.anchorScreen.x), y: round4(chosen.anchorScreen.y) },
    targetScreen: { x: chosen.target.x, y: chosen.target.y },
    screenBox: {
      x: round4(screenBox.x),
      y: round4(screenBox.y),
      width: round4(screenBox.width),
      height: round4(screenBox.height),
    },
    area,
    captionClear: chosen.captionOverlap <= 1e-9,
    withinSafeArea: chosen.safeOverflow <= 1e-9,
    fits: fit.fits && chosen.pose.zoom <= fit.fitZoom + 1e-9,
    headroomPct: round4(screenBox.y),
    lookRoom: {
      left: round4(lookRoomLeft),
      right: round4(lookRoomRight),
      gaze: round4(gaze === 'left' ? lookRoomLeft : gaze === 'right' ? lookRoomRight : Math.min(lookRoomLeft, lookRoomRight)),
    },
    balance,
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Dead-zone follow / reframing
// ---------------------------------------------------------------------------

export interface DeadZone {
  /** Screen-percent rectangle the anchor may wander in without a reframe. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const DEFAULT_DEAD_ZONE: Readonly<DeadZone> = Object.freeze({
  left: 38,
  right: 62,
  top: 28,
  bottom: 58,
});

export interface ReframeOptions extends FramingOptions {
  deadZone?: Partial<DeadZone>;
  /**
   * Fraction of the needed correction applied in one update, 0..1.
   * Default 1 (land exactly on the dead-zone edge). Lower values ease the
   * camera toward the subject over several updates.
   */
  responsiveness?: number;
}

export interface ReframeResult {
  pose: FramingPose;
  /** False when the subject stayed inside the dead zone: pose unchanged. */
  moved: boolean;
  reason: 'inside-dead-zone' | 'dead-zone-exit' | 'caption-or-safe-violation' | 'no-subjects';
  anchorScreen: { x: number; y: number };
  screenBox: Rect;
  captionClear: boolean;
  deadZone: DeadZone;
}

const sanitizeDeadZone = (zone: Partial<DeadZone> | undefined): DeadZone => {
  const left = clamp(zone?.left, 0, 95, DEFAULT_DEAD_ZONE.left);
  const right = clamp(zone?.right, left + 1, 100, DEFAULT_DEAD_ZONE.right);
  const top = clamp(zone?.top, 0, 95, DEFAULT_DEAD_ZONE.top);
  const bottom = clamp(zone?.bottom, top + 1, 100, DEFAULT_DEAD_ZONE.bottom);
  return { left, right, top, bottom };
};

/**
 * Reframe when a subject moves. While the anchor stays inside the dead
 * zone (and the subject is clear of the caption band and safe edges) the
 * camera holds perfectly still — no jitter chasing small movements. When
 * the anchor exits, the camera moves the *minimum* amount that brings it
 * back to the dead-zone edge, not all the way to centre. A caption/safe
 * violation overrides the dead zone and triggers a full reframe.
 */
export function reframeForMovement(
  currentPose: FramingPose,
  subjects: readonly SubjectBox[],
  options: ReframeOptions = {},
): ReframeResult {
  const pose = sanitizePose(currentPose, options);
  const deadZone = sanitizeDeadZone(options.deadZone);
  const clean = sanitizeSubjects(subjects);
  const area = effectiveArea(options);

  if (clean.length === 0) {
    return {
      pose,
      moved: false,
      reason: 'no-subjects',
      anchorScreen: { x: 50, y: 50 },
      screenBox: { x: 50, y: 50, width: 0, height: 0 },
      captionClear: true,
      deadZone,
    };
  }

  const union = unionBox(clean) as Rect;
  const totalWeight = clean.reduce((sum, s) => sum + subjectWeight(s), 0);
  const anchor = {
    x: clean.reduce((sum, s) => sum + (s.x + s.width / 2) * subjectWeight(s), 0) / totalWeight,
    y: clean.reduce((sum, s) => sum + (s.y + s.height / 2) * subjectWeight(s), 0) / totalWeight,
  };
  const screenBox = projectBox(union, pose);
  const anchorScreen = {
    x: 50 + pose.zoom * (anchor.x - pose.x),
    y: 50 + pose.zoom * (anchor.y - pose.y),
  };
  const captionClear = screenBox.y + screenBox.height <= area.bottom + 1e-9;
  const withinSafe =
    screenBox.x >= area.left - 1e-9 &&
    screenBox.x + screenBox.width <= area.right + 1e-9 &&
    screenBox.y >= area.top - 1e-9 &&
    captionClear;

  if (!captionClear || !withinSafe) {
    const reframed = frameSubjects(clean, options);
    return {
      pose: reframed.pose,
      moved: true,
      reason: 'caption-or-safe-violation',
      anchorScreen: reframed.anchorScreen,
      screenBox: reframed.screenBox,
      captionClear: reframed.captionClear,
      deadZone,
    };
  }

  const inside =
    anchorScreen.x >= deadZone.left &&
    anchorScreen.x <= deadZone.right &&
    anchorScreen.y >= deadZone.top &&
    anchorScreen.y <= deadZone.bottom;
  if (inside) {
    return {
      pose,
      moved: false,
      reason: 'inside-dead-zone',
      anchorScreen: { x: round4(anchorScreen.x), y: round4(anchorScreen.y) },
      screenBox,
      captionClear,
      deadZone,
    };
  }

  // Minimal correction: bring the anchor to the nearest dead-zone edge.
  const responsiveness = clamp01(options.responsiveness, 1);
  const targetX = clamp(anchorScreen.x, deadZone.left, deadZone.right, 50);
  const targetY = clamp(anchorScreen.y, deadZone.top, deadZone.bottom, 50);
  const nextPose = sanitizePose(
    {
      x: pose.x + ((anchorScreen.x - targetX) / pose.zoom) * responsiveness,
      y: pose.y + ((anchorScreen.y - targetY) / pose.zoom) * responsiveness,
      zoom: pose.zoom,
    },
    options,
  );
  const nextScreenBox = projectBox(union, nextPose);
  return {
    pose: {
      x: round4(nextPose.x),
      y: round4(nextPose.y),
      zoom: round4(nextPose.zoom),
    },
    moved: nextPose.x !== pose.x || nextPose.y !== pose.y,
    reason: 'dead-zone-exit',
    anchorScreen: {
      x: round4(50 + nextPose.zoom * (anchor.x - nextPose.x)),
      y: round4(50 + nextPose.zoom * (anchor.y - nextPose.y)),
    },
    screenBox: nextScreenBox,
    captionClear: nextScreenBox.y + nextScreenBox.height <= area.bottom + 1e-9,
    deadZone,
  };
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export interface FramingAudit {
  ok: boolean;
  captionClear: boolean;
  withinSafeArea: boolean;
  headroomPct: number;
  lookRoom: { left: number; right: number };
  screenBox: Rect;
  violations: string[];
}

/** Check an existing pose against caption, safe-area and headroom rules. */
export function auditFraming(
  pose: FramingPose,
  subjects: readonly SubjectBox[],
  options: FramingOptions = {},
): FramingAudit {
  const cleanPose = sanitizePose(pose, options);
  const area = effectiveArea(options);
  const union = unionBox(subjects);
  if (!union) {
    return {
      ok: true,
      captionClear: true,
      withinSafeArea: true,
      headroomPct: 50,
      lookRoom: { left: 50, right: 50 },
      screenBox: { x: 50, y: 50, width: 0, height: 0 },
      violations: [],
    };
  }
  const screenBox = projectBox(union, cleanPose);
  const violations: string[] = [];
  const captionClear = screenBox.y + screenBox.height <= area.bottom + 1e-9;
  if (!captionClear) violations.push('subject under caption band');
  if (screenBox.x < area.left - 1e-9) violations.push('subject crosses left safe edge');
  if (screenBox.x + screenBox.width > area.right + 1e-9) violations.push('subject crosses right safe edge');
  if (screenBox.y < area.top - 1e-9) violations.push('subject crosses top safe edge (headroom)');
  return {
    ok: violations.length === 0,
    captionClear,
    withinSafeArea: violations.length === 0,
    headroomPct: round4(screenBox.y),
    lookRoom: {
      left: round4(screenBox.x),
      right: round4(100 - (screenBox.x + screenBox.width)),
    },
    screenBox,
    violations,
  };
}
