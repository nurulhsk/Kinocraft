/**
 * Type Motion layout intelligence — pure, deterministic typography decisions.
 *
 * This module decides *how type is laid out* (hierarchy, fitting, balanced
 * line breaking, alignment/anchoring, script-aware spacing, contrast-safe
 * accent colour, overflow audit + repair). Animation timing stays in
 * typeMotion.ts and per-segment effect choice stays in typeIntelligence.ts;
 * nothing here renders, mutates its input, or depends on the DOM/canvas, so
 * stage and export always agree on the same layout for the same input.
 *
 * Scripts: Bengali ('bn') and Devanagari/Hindi ('hi') are Indic — conjuncts
 * and vowel signs must never be split, tracking must stay ~0 (letter-spacing
 * breaks joining/headline strokes), and line-height must be taller than
 * Latin to clear matras above and below the baseline.
 */

export type TypeLayoutScript = 'bn' | 'hi' | 'latin' | 'mixed' | 'unknown';
export type TypeRole = 'headline' | 'support' | 'accent';
export type TypeAlign = 'left' | 'center' | 'right';
export type TypeComposition =
  | 'center'
  | 'left-rail'
  | 'right-rail'
  | 'lower-third'
  | 'upper-third'
  | 'split'
  | 'full-bleed';
export type TypeAnchor =
  | 'top-left' | 'top-center' | 'top-right'
  | 'middle-left' | 'middle-center' | 'middle-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right';

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const finiteOr = (v: number | undefined, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;

/* ------------------------------------------------------------------ script */

export interface TypeScriptProfile {
  script: TypeLayoutScript;
  /** True when Bengali or Devanagari is present (incl. inside mixed text). */
  indic: boolean;
  graphemeCount: number;
  wordCount: number;
  /** Share of script-bearing graphemes, 0..1 each. */
  shares: { bn: number; hi: number; latin: number; other: number };
}

/** Grapheme clusters — Indic conjuncts/vowel signs stay in one unit. */
export function typeGraphemes(text: string): string[] {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
      (s) => s.segment,
    );
  }
  return Array.from(text);
}

type ClusterScript = 'bn' | 'hi' | 'latin' | 'other' | 'neutral';

function clusterScript(cluster: string): ClusterScript {
  const cp = cluster.codePointAt(0) ?? 0;
  if (cp >= 0x0980 && cp <= 0x09ff) return 'bn';
  if (cp >= 0x0900 && cp <= 0x097f) return 'hi';
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) return 'latin';
  if (/\s/u.test(cluster) || /[\d\p{P}\p{S}]/u.test(cluster)) return 'neutral';
  return 'other';
}

export function detectTypeScript(text: string): TypeScriptProfile {
  const clusters = typeGraphemes(text ?? '');
  const counts = { bn: 0, hi: 0, latin: 0, other: 0 };
  for (const cluster of clusters) {
    const s = clusterScript(cluster);
    if (s !== 'neutral') counts[s] += 1;
  }
  const total = counts.bn + counts.hi + counts.latin + counts.other;
  const shares = {
    bn: total ? counts.bn / total : 0,
    hi: total ? counts.hi / total : 0,
    latin: total ? counts.latin / total : 0,
    other: total ? counts.other / total : 0,
  };
  const present = (['bn', 'hi', 'latin'] as const).filter((k) => shares[k] >= 0.15);
  const script: TypeLayoutScript =
    total === 0 ? 'unknown'
    : present.length > 1 ? 'mixed'
    : present.length === 1 ? present[0]
    : shares.bn >= shares.hi && shares.bn >= shares.latin ? 'bn'
    : shares.hi >= shares.latin ? 'hi' : 'latin';
  return {
    script,
    indic: counts.bn + counts.hi > 0,
    graphemeCount: clusters.length,
    wordCount: (text ?? '').trim().split(/\s+/u).filter(Boolean).length,
    shares: { bn: r2(shares.bn), hi: r2(shares.hi), latin: r2(shares.latin), other: r2(shares.other) },
  };
}

/* ----------------------------------------------------------------- spacing */

export interface TypeSpacing {
  /** Letter-spacing in em. ~0 for Indic so joining/head strokes never break. */
  letterSpacingEm: number;
  /** Unitless line-height. Indic is taller: matras sit above/below baseline. */
  lineHeightRatio: number;
  script: TypeLayoutScript;
  role: TypeRole;
}

const SPACING: Record<'bn' | 'hi' | 'latin', Record<TypeRole, { ls: number; lh: number }>> = {
  bn: {
    headline: { ls: 0, lh: 1.42 },
    support: { ls: 0, lh: 1.58 },
    accent: { ls: 0.01, lh: 1.45 },
  },
  hi: {
    headline: { ls: 0, lh: 1.38 },
    support: { ls: 0, lh: 1.52 },
    accent: { ls: 0.01, lh: 1.42 },
  },
  latin: {
    headline: { ls: -0.02, lh: 1.08 },
    support: { ls: 0, lh: 1.34 },
    accent: { ls: 0.09, lh: 1.2 },
  },
};

export function spacingForType(script: TypeLayoutScript, role: TypeRole = 'support'): TypeSpacing {
  if (script === 'mixed') {
    // Strictest wins: tallest line-height, least tracking of the scripts mixed.
    const bn = SPACING.bn[role];
    const hi = SPACING.hi[role];
    const latin = SPACING.latin[role];
    return {
      letterSpacingEm: Math.min(bn.ls, hi.ls, latin.ls),
      lineHeightRatio: Math.max(bn.lh, hi.lh, latin.lh),
      script,
      role,
    };
  }
  const base = SPACING[script === 'unknown' ? 'latin' : script][role];
  return { letterSpacingEm: base.ls, lineHeightRatio: base.lh, script, role };
}

/* ------------------------------------------------------------ width estimate */

/** Average advance of one grapheme cluster, in em, by script/shape. */
function clusterAdvanceEm(cluster: string): number {
  const cp = cluster.codePointAt(0) ?? 0;
  if (cluster === '\n' || cluster === '\r') return 0;
  if (cluster === ' ') return 0.28;
  if (cluster === '\t') return 0.56;
  const script = clusterScript(cluster);
  if (script === 'bn') return cp >= 0x09e6 && cp <= 0x09ef ? 0.56 : cp === 0x0964 || cp === 0x0965 ? 0.32 : 0.64;
  if (script === 'hi') return cp >= 0x0966 && cp <= 0x096f ? 0.56 : cp === 0x0964 || cp === 0x0965 ? 0.32 : 0.62;
  if (script === 'latin') {
    const ch = cluster[0];
    if ('ilj'.includes(ch)) return 0.28;
    if ('mwMW'.includes(ch)) return 0.86;
    if ('ftr'.includes(ch)) return 0.36;
    if (ch >= 'A' && ch <= 'Z') return 0.68;
    return 0.52;
  }
  if (/\d/u.test(cluster)) return 0.56;
  if (/[\p{P}\p{S}]/u.test(cluster)) return 0.32;
  if (cp >= 0x1100) return 1; // CJK / emoji-width clusters
  if (/\p{M}/u.test(cluster)) return 0; // stray combining mark
  return 0.58;
}

export interface TextWidthOptions {
  script?: TypeLayoutScript;
  letterSpacingEm?: number;
  /** 100..900; heavier weights advance slightly wider. */
  weight?: number;
}

export interface TextWidthEstimate {
  width: number;
  script: TypeLayoutScript;
  graphemeCount: number;
  /** Mean advance per grapheme, in em (before letter-spacing). */
  averageAdvanceEm: number;
}

export function estimateTextWidth(
  text: string,
  fontSize: number,
  options: TextWidthOptions = {},
): TextWidthEstimate {
  const size = Math.max(0, finiteOr(fontSize, 0));
  const clusters = typeGraphemes(text ?? '');
  const weightFactor = 1 + Math.max(0, clamp(finiteOr(options.weight, 400), 100, 900) - 400) / 8000;
  const advanceEm = clusters.reduce((sum, c) => sum + clusterAdvanceEm(c), 0) * weightFactor;
  const tracking = finiteOr(options.letterSpacingEm, 0) * Math.max(0, clusters.length - 1);
  return {
    width: r2(Math.max(0, (advanceEm + tracking) * size)),
    script: options.script ?? detectTypeScript(text ?? '').script,
    graphemeCount: clusters.length,
    averageAdvanceEm: clusters.length ? r2(advanceEm / clusters.length) : 0,
  };
}

/* --------------------------------------------------------- balanced breaking */

export interface LineBreakOptions {
  fontSize: number;
  maxWidth: number;
  maxLines?: number;
  script?: TypeLayoutScript;
  letterSpacingEm?: number;
  weight?: number;
}

export interface LineBreak {
  lines: string[];
  lineWidths: number[];
  widestWidth: number;
  /** 1 = perfectly even line widths, 0 = maximally ragged. */
  balanceScore: number;
  /** A single unbreakable word exceeds maxWidth, or maxLines is exceeded. */
  overflow: boolean;
  script: TypeLayoutScript;
}

function balanceScore(widths: number[]): number {
  const used = widths.filter((w) => w > 0);
  if (used.length <= 1) return 1;
  const mean = used.reduce((a, b) => a + b, 0) / used.length;
  if (mean <= 0) return 1;
  const sd = Math.sqrt(used.reduce((sum, w) => sum + (w - mean) ** 2, 0) / used.length);
  return r2(clamp(1 - sd / mean, 0, 1));
}

/**
 * Balanced (minimum-raggedness) line breaking. Words are never split, so an
 * Indic conjunct or a long Latin word stays whole on its own line and is
 * reported as overflow instead of being cut.
 */
export function breakBalancedLines(text: string, options: LineBreakOptions): LineBreak {
  const script = options.script ?? detectTypeScript(text ?? '').script;
  const size = Math.max(1, finiteOr(options.fontSize, 16));
  const maxWidth = Math.max(1, finiteOr(options.maxWidth, 1));
  const widthOf = (s: string) =>
    estimateTextWidth(s, size, { script, letterSpacingEm: options.letterSpacingEm, weight: options.weight }).width;

  const paragraphs = (text ?? '').split(/\r?\n/u);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) {
      if (paragraphs.length > 1) lines.push('');
      continue;
    }
    if (words.length > 300) {
      // Greedy fallback keeps pathological inputs bounded; still word-safe.
      let current = '';
      for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (current && widthOf(next) > maxWidth) { lines.push(current); current = word; }
        else current = next;
      }
      if (current) lines.push(current);
      continue;
    }
    const wordWidths = words.map(widthOf);
    // Two tracking units per inter-word space (word->space and space->word),
    // so a line's DP width equals estimateTextWidth of the joined line.
    const spaceWidth = widthOf(' ') + finiteOr(options.letterSpacingEm, 0) * size * 2;
    const lineWidth = (i: number, j: number) =>
      wordWidths.slice(i, j).reduce((a, b) => a + b, 0) + spaceWidth * Math.max(0, j - i - 1);
    const maxLines = options.maxLines && options.maxLines > 0 ? Math.floor(options.maxLines) : undefined;

    // DP over (word index, lines left). Cost = squared slack ratio, last line
    // discounted, single-word last line (widow) penalised, overflow prohibitive.
    const memo = new Map<string, { cost: number; next: number }>();
    const solve = (i: number, linesLeft: number): { cost: number; next: number } => {
      if (i >= words.length) return { cost: 0, next: i };
      const key = `${i}:${linesLeft}`;
      const hit = memo.get(key);
      if (hit) return hit;
      let best = { cost: Number.POSITIVE_INFINITY, next: words.length };
      for (let j = i + 1; j <= words.length; j += 1) {
        const w = lineWidth(i, j);
        const isLast = j === words.length;
        // 0.5px tolerance matches fit/audit, absorbing per-word rounding.
        if (w > maxWidth + 0.5 && j > i + 1) break;
        if (!isLast && linesLeft <= 1) continue;
        const slack = clamp((maxWidth - w) / maxWidth, -2, 1);
        let cost = isLast ? slack * slack * 0.35 : slack * slack;
        cost += 0.01; // prefer fewer lines when otherwise equal
        if (w > maxWidth + 0.5) cost += 100 + ((w - maxWidth) / maxWidth) ** 2 * 100;
        if (isLast && j - i === 1 && i > 0 && w < maxWidth * 0.45) cost += 0.3; // widow
        const rest = isLast ? { cost: 0, next: j } : solve(j, linesLeft - 1);
        const total = cost + rest.cost;
        if (total < best.cost - 1e-9) best = { cost: total, next: j };
      }
      if (!Number.isFinite(best.cost)) best = { cost: 1e6, next: words.length };
      memo.set(key, best);
      return best;
    };
    let i = 0;
    let linesLeft = maxLines ?? words.length;
    while (i < words.length) {
      const { next } = solve(i, Math.max(1, linesLeft));
      const end = Math.max(i + 1, next);
      lines.push(words.slice(i, end).join(' '));
      i = end;
      linesLeft -= 1;
    }
  }

  const lineWidths = lines.map((line) => (line ? widthOf(line) : 0));
  const widestWidth = lineWidths.length ? Math.max(...lineWidths) : 0;
  return {
    lines,
    lineWidths,
    widestWidth: r2(widestWidth),
    balanceScore: balanceScore(lineWidths),
    overflow:
      widestWidth > maxWidth + 0.5 ||
      (options.maxLines !== undefined && lines.length > options.maxLines),
    script,
  };
}

/* ------------------------------------------------------------------- fitting */

export interface FitTextInput {
  text: string;
  maxWidth: number;
  maxHeight?: number;
  preferredSize: number;
  /** Shrink floor — fitting never goes below this. Default max(11, 50% preferred). */
  minSize?: number;
  maxSize?: number;
  maxLines?: number;
  role?: TypeRole;
  script?: TypeLayoutScript;
  weight?: number;
}

export interface FitTextResult {
  fontSize: number;
  lines: string[];
  lineWidths: number[];
  width: number;
  height: number;
  lineHeight: number;
  letterSpacingEm: number;
  script: TypeLayoutScript;
  balanceScore: number;
  /** True only when width, height and line-count bounds all hold. */
  fits: boolean;
  shrunk: boolean;
  /** fontSize / preferredSize, 0..1. */
  scale: number;
}

/** Shrink-to-fit, bounded: result size is always within [minSize, preferred]. */
export function fitTypeText(input: FitTextInput): FitTextResult {
  const role = input.role ?? 'support';
  const script = input.script ?? detectTypeScript(input.text ?? '').script;
  const spacing = spacingForType(script, role);
  const preferred = clamp(finiteOr(input.preferredSize, 32), 1, 1000);
  const cap = Math.min(preferred, clamp(finiteOr(input.maxSize, preferred), 1, 1000));
  const floor = Math.min(cap, Math.max(1, finiteOr(input.minSize, Math.max(11, preferred * 0.5))));
  const maxWidth = Math.max(1, finiteOr(input.maxWidth, 1));
  const maxHeight = input.maxHeight === undefined ? undefined : Math.max(1, finiteOr(input.maxHeight, 1));
  const maxLines = input.maxLines === undefined ? undefined : Math.max(1, Math.floor(input.maxLines));

  const evaluate = (fontSize: number) => {
    const broken = breakBalancedLines(input.text ?? '', {
      fontSize,
      maxWidth,
      maxLines,
      script,
      letterSpacingEm: spacing.letterSpacingEm,
      weight: input.weight,
    });
    const lineHeight = fontSize * spacing.lineHeightRatio;
    const height = broken.lines.length * lineHeight;
    const fits =
      broken.widestWidth <= maxWidth + 0.5 &&
      (maxLines === undefined || broken.lines.length <= maxLines) &&
      (maxHeight === undefined || height <= maxHeight + 0.5);
    return { broken, lineHeight, height, fits };
  };

  let fontSize = cap;
  if (!(input.text ?? '').trim()) {
    fontSize = cap;
  } else if (!evaluate(cap).fits) {
    if (!evaluate(floor).fits) {
      fontSize = floor; // bounded: report overflow at the floor, never below it
    } else {
      let lo = floor;
      let hi = cap;
      for (let step = 0; step < 28; step += 1) {
        const mid = (lo + hi) / 2;
        if (evaluate(mid).fits) lo = mid;
        else hi = mid;
      }
      fontSize = Math.max(floor, Math.floor(lo * 2) / 2); // snap down to 0.5px grid
    }
  }
  const final = evaluate(fontSize);
  return {
    fontSize: r1(fontSize),
    lines: final.broken.lines,
    lineWidths: final.broken.lineWidths,
    width: final.broken.widestWidth,
    height: r2(final.height),
    lineHeight: r2(final.lineHeight),
    letterSpacingEm: spacing.letterSpacingEm,
    script,
    balanceScore: final.broken.balanceScore,
    fits: final.fits,
    shrunk: fontSize < cap - 0.01,
    scale: r2(fontSize / preferred),
  };
}

/* ----------------------------------------------------------------- hierarchy */

export interface TypeHierarchyInput {
  frameWidth: number;
  frameHeight: number;
  /** Support size anchor; derived from the frame when omitted. */
  baseSize?: number;
  /** 0 = quiet/editorial, 1 = loud/hook. Default 0.5. */
  emphasis?: number;
  headlineText?: string;
  supportText?: string;
  accentText?: string;
}

export interface TypeHierarchyLevel {
  role: TypeRole;
  fontSize: number;
  weight: number;
  /** fontSize relative to the support/base size. */
  ratioToBase: number;
  lineHeightRatio: number;
  letterSpacingEm: number;
  script: TypeLayoutScript;
  present: boolean;
}

export interface TypeHierarchy {
  baseSize: number;
  headline: TypeHierarchyLevel;
  support: TypeHierarchyLevel;
  accent: TypeHierarchyLevel;
  ratios: { headlineToSupport: number; supportToAccent: number; headlineToAccent: number };
}

/**
 * Hierarchy decision: headline > support > accent, always. Emphasis widens
 * the headline ratio; a long headline narrows it so fitting has less to undo.
 */
export function decideTypeHierarchy(input: TypeHierarchyInput): TypeHierarchy {
  const frameWidth = Math.max(16, finiteOr(input.frameWidth, 1920));
  const frameHeight = Math.max(16, finiteOr(input.frameHeight, 1080));
  const shortSide = Math.min(frameWidth, frameHeight);
  const emphasis = clamp(finiteOr(input.emphasis, 0.5), 0, 1);
  const base = clamp(finiteOr(input.baseSize, shortSide * 0.034), 12, 64);

  const headlineGraphemes = typeGraphemes(input.headlineText ?? '').length;
  const lengthFactor = clamp(1 - Math.max(0, headlineGraphemes - 42) * 0.004, 0.78, 1);
  const headlineRatio = (1.9 + emphasis * 0.7) * lengthFactor;
  const accentRatio = 0.78 - emphasis * 0.1;

  let headlineSize = Math.min(base * headlineRatio, shortSide * 0.11);
  let supportSize = base;
  let accentSize = Math.max(10, base * accentRatio);
  // Ordering is an invariant, even after caps/floors on tiny frames.
  supportSize = Math.min(supportSize, headlineSize / 1.35);
  accentSize = Math.min(accentSize, supportSize / 1.2);
  headlineSize = Math.max(headlineSize, supportSize * 1.35);

  const level = (
    role: TypeRole,
    fontSize: number,
    weight: number,
    text: string | undefined,
  ): TypeHierarchyLevel => {
    const script = detectTypeScript(text ?? '').script;
    const spacing = spacingForType(script, role);
    return {
      role,
      fontSize: r1(fontSize),
      weight,
      ratioToBase: r2(fontSize / base),
      lineHeightRatio: spacing.lineHeightRatio,
      letterSpacingEm: spacing.letterSpacingEm,
      script,
      present: Boolean(text?.trim()),
    };
  };

  const headline = level('headline', headlineSize, 800, input.headlineText);
  const support = level('support', supportSize, 500, input.supportText);
  const accent = level('accent', accentSize, 700, input.accentText);
  return {
    baseSize: r1(base),
    headline,
    support,
    accent,
    ratios: {
      headlineToSupport: r2(headline.fontSize / support.fontSize),
      supportToAccent: r2(support.fontSize / accent.fontSize),
      headlineToAccent: r2(headline.fontSize / accent.fontSize),
    },
  };
}

/* --------------------------------------------------------- alignment / anchor */

export interface TypeAlignmentInput {
  composition?: TypeComposition;
  /** For 'split': which side the subject occupies; type takes the other side. */
  subjectSide?: 'left' | 'right';
  /** Safe margin as a fraction of frame width. Default 0.06. */
  marginRatio?: number;
}

export interface TypeAlignment {
  composition: TypeComposition;
  align: TypeAlign;
  anchor: TypeAnchor;
  /** Anchor point as frame fractions (0..1). */
  anchorPoint: { x: number; y: number };
  horizontal: 'left' | 'center' | 'right';
  vertical: 'top' | 'middle' | 'bottom';
  /** Widest the type block may grow, as a fraction of frame width. */
  maxWidthRatio: number;
  reason: string;
}

export function decideTypeAlignment(input: TypeAlignmentInput = {}): TypeAlignment {
  const composition = input.composition ?? 'center';
  const margin = clamp(finiteOr(input.marginRatio, 0.06), 0.01, 0.25);
  const make = (
    align: TypeAlign,
    horizontal: TypeAlignment['horizontal'],
    vertical: TypeAlignment['vertical'],
    maxWidthRatio: number,
    reason: string,
  ): TypeAlignment => ({
    composition,
    align,
    anchor: `${vertical}-${horizontal}` as TypeAnchor,
    anchorPoint: {
      x: r2(horizontal === 'left' ? margin : horizontal === 'right' ? 1 - margin : 0.5),
      y: r2(vertical === 'top' ? margin : vertical === 'bottom' ? 1 - margin : 0.5),
    },
    horizontal,
    vertical,
    maxWidthRatio,
    reason,
  });

  switch (composition) {
    case 'left-rail':
      return make('left', 'left', 'middle', 0.52, 'left rail: type reads down the open left column');
    case 'right-rail':
      return make('right', 'right', 'middle', 0.52, 'right rail: type mirrors the open right column');
    case 'lower-third':
      return make('left', 'left', 'bottom', 0.62, 'lower-third: documentary name/title position');
    case 'upper-third':
      return make('center', 'center', 'top', 0.74, 'upper-third: headline clears the subject below');
    case 'full-bleed':
      return make('center', 'center', 'middle', 0.88, 'full-bleed: type is the picture');
    case 'split': {
      const subjectSide = input.subjectSide ?? 'right';
      return subjectSide === 'left'
        ? make('right', 'right', 'middle', 0.44, 'split: subject left, type takes the right half')
        : make('left', 'left', 'middle', 0.44, 'split: subject right, type takes the left half');
    }
    case 'center':
    default:
      return make('center', 'center', 'middle', 0.74, 'centred: symmetric hook/title composition');
  }
}

/* ------------------------------------------------------------------ contrast */

export interface Rgb { r: number; g: number; b: number }

export function parseHexColor(value: string | undefined): Rgb | undefined {
  if (!value) return undefined;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(value.trim());
  if (!match) return undefined;
  const hex = match[1].length === 3 ? match[1].split('').map((c) => c + c).join('') : match[1];
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

const toHex = ({ r, g, b }: Rgb) =>
  `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

export function relativeLuminance(color: string | Rgb): number {
  const rgb = typeof color === 'string' ? parseHexColor(color) : color;
  if (!rgb) return 0;
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG contrast ratio, 1..21. Invalid colours yield 1 (no contrast). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (!parseHexColor(a) || !parseHexColor(b)) return 1;
  return r2((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05));
}

export interface AccentColorInput {
  palette: readonly string[];
  background: string;
  /** Main text colour; the accent avoids duplicating it when it can. */
  foreground?: string;
  /** WCAG floor. Default 4.5 (3 is legitimate for large display type). */
  minContrast?: number;
  /** Brand colour to stay closest to among palette entries that pass. */
  preferred?: string;
}

export interface AccentColorChoice {
  color: string;
  /** Palette entry the choice came from (before any repair blend). */
  original: string;
  background: string;
  contrast: number;
  minContrast: number;
  meets: boolean;
  /** True when no palette entry passed and the closest was blended to pass. */
  adjusted: boolean;
  evaluated: number;
}

/**
 * Contrast-safe accent from a palette. Palette order is brand priority: the
 * first entry that passes wins (unless `preferred` asks for the nearest).
 * When nothing passes, the highest-contrast entry is blended the minimum
 * amount toward black or white until it does — hue family is preserved as
 * far as the contrast floor allows.
 */
export function chooseAccentColor(input: AccentColorInput): AccentColorChoice {
  const background = parseHexColor(input.background) ? toHex(parseHexColor(input.background)!) : '#101418';
  const minContrast = clamp(finiteOr(input.minContrast, 4.5), 1, 21);
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const entry of input.palette ?? []) {
    const rgb = parseHexColor(entry);
    if (!rgb) continue;
    const hex = toHex(rgb);
    if (!seen.has(hex)) { seen.add(hex); candidates.push(hex); }
  }
  if (!candidates.length) candidates.push('#ffffff', '#000000');

  const foreground = input.foreground ? parseHexColor(input.foreground) : undefined;
  const foregroundHex = foreground ? toHex(foreground) : undefined;
  const scored = candidates.map((color, index) => ({
    color,
    index,
    contrast: contrastRatio(color, background),
    duplicatesForeground: color === foregroundHex,
  }));
  const passing = scored.filter((s) => s.contrast >= minContrast);
  const passingDistinct = passing.filter((s) => !s.duplicatesForeground);
  const pool = passingDistinct.length ? passingDistinct : passing;

  if (pool.length) {
    let chosen = pool[0];
    const preferred = input.preferred ? parseHexColor(input.preferred) : undefined;
    if (preferred) {
      const distance = (hex: string) => {
        const rgb = parseHexColor(hex)!;
        return (rgb.r - preferred.r) ** 2 + (rgb.g - preferred.g) ** 2 + (rgb.b - preferred.b) ** 2;
      };
      chosen = [...pool].sort((a, b) => distance(a.color) - distance(b.color) || a.index - b.index)[0];
    }
    return {
      color: chosen.color,
      original: chosen.color,
      background,
      contrast: chosen.contrast,
      minContrast,
      meets: true,
      adjusted: false,
      evaluated: scored.length,
    };
  }

  const best = [...scored].sort((a, b) => b.contrast - a.contrast || a.index - b.index)[0];
  const base = parseHexColor(best.color)!;
  let repaired: { hex: string; contrast: number; amount: number } | undefined;
  for (const target of [{ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }] as Rgb[]) {
    for (let step = 1; step <= 50; step += 1) {
      const amount = step / 50;
      const blended: Rgb = {
        r: base.r + (target.r - base.r) * amount,
        g: base.g + (target.g - base.g) * amount,
        b: base.b + (target.b - base.b) * amount,
      };
      const hex = toHex(blended);
      const contrast = contrastRatio(hex, background);
      if (contrast >= minContrast) {
        if (!repaired || amount < repaired.amount) repaired = { hex, contrast, amount };
        break;
      }
    }
  }
  const fallback = contrastRatio('#000000', background) >= contrastRatio('#ffffff', background)
    ? '#000000' : '#ffffff';
  const color = repaired?.hex ?? fallback;
  const contrast = contrastRatio(color, background);
  return {
    color,
    original: best.color,
    background,
    contrast,
    minContrast,
    meets: contrast >= minContrast,
    adjusted: color !== best.color,
    evaluated: scored.length,
  };
}

/** British-spelling alias. */
export const chooseAccentColour = chooseAccentColor;

/* ----------------------------------------------------------- audit and repair */

export interface TypeBlock {
  id: string;
  role: TypeRole;
  text: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  fontSize: number;
  minFontSize?: number;
  maxLines?: number;
  weight?: number;
  color?: string;
  background?: string;
}

export interface TypeFrame {
  width: number;
  height: number;
  /** Safe margin in px on every side. Default 0 for audit. */
  safeMargin?: number;
}

export type TypeLayoutIssue =
  | 'empty'
  | 'line-overflow'
  | 'height-overflow'
  | 'too-many-lines'
  | 'outside-frame'
  | 'below-min-size'
  | 'low-contrast'
  | 'hierarchy-inversion';

export interface TypeBlockAudit {
  id: string;
  role: TypeRole;
  issues: TypeLayoutIssue[];
  lines: string[];
  measuredWidth: number;
  measuredHeight: number;
  overflowX: number;
  overflowY: number;
  contrast?: number;
}

export interface TypeLayoutAudit {
  ok: boolean;
  issueCount: number;
  blocks: TypeBlockAudit[];
}

export function auditTypeLayout(blocks: readonly TypeBlock[], frame: TypeFrame): TypeLayoutAudit {
  const margin = Math.max(0, finiteOr(frame.safeMargin, 0));
  const frameWidth = Math.max(1, finiteOr(frame.width, 1));
  const frameHeight = Math.max(1, finiteOr(frame.height, 1));
  const headline = blocks.find((b) => b.role === 'headline' && b.text.trim());
  const support = blocks.find((b) => b.role === 'support' && b.text.trim());
  const accent = blocks.find((b) => b.role === 'accent' && b.text.trim());

  const audited = blocks.map((block): TypeBlockAudit => {
    const issues: TypeLayoutIssue[] = [];
    const script = detectTypeScript(block.text ?? '').script;
    const spacing = spacingForType(script, block.role);
    const broken = breakBalancedLines(block.text ?? '', {
      fontSize: block.fontSize,
      maxWidth: Math.max(1, block.width),
      maxLines: block.maxLines,
      script,
      letterSpacingEm: spacing.letterSpacingEm,
      weight: block.weight,
    });
    const measuredHeight = r2(broken.lines.length * block.fontSize * spacing.lineHeightRatio);
    if (!block.text.trim()) issues.push('empty');
    if (broken.widestWidth > block.width + 0.5) issues.push('line-overflow');
    if (block.height !== undefined && measuredHeight > block.height + 0.5) issues.push('height-overflow');
    if (block.maxLines !== undefined && broken.lines.length > block.maxLines) issues.push('too-many-lines');
    const right = block.x + block.width;
    const bottom = block.y + (block.height ?? measuredHeight);
    if (block.x < margin - 0.5 || block.y < margin - 0.5 ||
        right > frameWidth - margin + 0.5 || bottom > frameHeight - margin + 0.5) {
      issues.push('outside-frame');
    }
    if (block.minFontSize !== undefined && block.fontSize < block.minFontSize - 0.01) {
      issues.push('below-min-size');
    }
    let contrast: number | undefined;
    if (block.color && block.background) {
      contrast = contrastRatio(block.color, block.background);
      if (contrast < 4.5) issues.push('low-contrast');
    }
    if (block === headline && support && headline.fontSize <= support.fontSize) issues.push('hierarchy-inversion');
    if (block === support && accent && support.fontSize <= accent.fontSize) issues.push('hierarchy-inversion');
    return {
      id: block.id,
      role: block.role,
      issues,
      lines: broken.lines,
      measuredWidth: broken.widestWidth,
      measuredHeight,
      overflowX: r2(Math.max(0, broken.widestWidth - block.width, right - (frameWidth - margin), margin - block.x)),
      overflowY: r2(Math.max(
        0,
        block.height !== undefined ? measuredHeight - block.height : 0,
        bottom - (frameHeight - margin),
        margin - block.y,
      )),
      contrast,
    };
  });
  const issueCount = audited.reduce((sum, b) => sum + b.issues.length, 0);
  return { ok: issueCount === 0, issueCount, blocks: audited };
}

export interface TypeRepair {
  id: string;
  action:
    | 'clamp-position'
    | 'clamp-width'
    | 'expand-height'
    | 'shrink-to-fit'
    | 'contrast-repair'
    | 'restore-hierarchy';
  detail: string;
}

export interface TypeLayoutRepair {
  blocks: TypeBlock[];
  repairs: TypeRepair[];
  audit: TypeLayoutAudit;
  /** Block ids still failing after repair (text is never truncated to hide it). */
  unresolved: string[];
}

export interface RepairTypeLayoutOptions {
  palette?: readonly string[];
  background?: string;
  minContrast?: number;
}

/**
 * Repair overflow without touching the words: clamp into the safe frame,
 * expand height when the frame allows it (preserves hierarchy), otherwise
 * shrink-to-fit down to the block's floor, fix contrast from the palette,
 * and restore headline > support > accent ordering.
 */
export function repairTypeLayout(
  blocks: readonly TypeBlock[],
  frame: TypeFrame,
  options: RepairTypeLayoutOptions = {},
): TypeLayoutRepair {
  const frameWidth = Math.max(1, finiteOr(frame.width, 1));
  const frameHeight = Math.max(1, finiteOr(frame.height, 1));
  const margin = clamp(
    finiteOr(frame.safeMargin, Math.min(frameWidth, frameHeight) * 0.04),
    0,
    Math.min(frameWidth, frameHeight) / 2 - 1,
  );
  const safeWidth = Math.max(1, frameWidth - margin * 2);
  const safeHeight = Math.max(1, frameHeight - margin * 2);
  const repairs: TypeRepair[] = [];
  const repaired: TypeBlock[] = blocks.map((source) => ({ ...source }));

  for (const block of repaired) {
    if (block.width > safeWidth || block.width <= 0) {
      repairs.push({ id: block.id, action: 'clamp-width', detail: `width ${r1(block.width)} -> ${r1(safeWidth)}` });
      block.width = safeWidth;
    }
    const clampedX = clamp(finiteOr(block.x, margin), margin, frameWidth - margin - block.width);
    const knownHeight = Math.min(block.height ?? 0, safeHeight);
    const clampedY = clamp(finiteOr(block.y, margin), margin, frameHeight - margin - knownHeight);
    if (clampedX !== block.x || clampedY !== block.y) {
      repairs.push({
        id: block.id,
        action: 'clamp-position',
        detail: `(${r1(block.x)},${r1(block.y)}) -> (${r1(clampedX)},${r1(clampedY)})`,
      });
      block.x = r2(clampedX);
      block.y = r2(clampedY);
    }
    if (block.height !== undefined && block.height > safeHeight) block.height = safeHeight;

    const background = block.background ?? options.background;
    if (block.color && background && contrastRatio(block.color, background) < (options.minContrast ?? 4.5)) {
      const choice = chooseAccentColor({
        palette: options.palette?.length ? options.palette : [block.color],
        background,
        minContrast: options.minContrast,
        preferred: block.color,
      });
      repairs.push({
        id: block.id,
        action: 'contrast-repair',
        detail: `${block.color} -> ${choice.color} (${choice.contrast}:1 on ${background})`,
      });
      block.color = choice.color;
      block.background = background;
    }

    if (!block.text.trim()) continue;
    const availableHeight = frameHeight - margin - block.y;
    const fit = fitTypeText({
      text: block.text,
      maxWidth: block.width,
      maxHeight: Math.max(block.height ?? 0, Math.min(availableHeight, safeHeight)),
      preferredSize: block.fontSize,
      minSize: block.minFontSize ?? Math.max(11, block.fontSize * 0.55),
      maxLines: block.maxLines,
      role: block.role,
      weight: block.weight,
    });
    if (fit.fontSize < block.fontSize - 0.01) {
      repairs.push({
        id: block.id,
        action: 'shrink-to-fit',
        detail: `${r1(block.fontSize)}px -> ${fit.fontSize}px${fit.fits ? '' : ' (floor reached, still overflowing)'}`,
      });
      block.fontSize = fit.fontSize;
    }
    if (block.height !== undefined && fit.height > block.height + 0.5 && fit.height <= availableHeight + 0.5) {
      repairs.push({
        id: block.id,
        action: 'expand-height',
        detail: `height ${r1(block.height)} -> ${r1(fit.height)}`,
      });
      block.height = r2(fit.height);
    }
  }

  // Restore ordering by shrinking the lower level, never by growing past fit.
  const byRole = (role: TypeRole) => repaired.find((b) => b.role === role && b.text.trim());
  const pairs: Array<[TypeBlock | undefined, TypeBlock | undefined]> = [
    [byRole('headline'), byRole('support')],
    [byRole('support'), byRole('accent')],
  ];
  for (const [higher, lower] of pairs) {
    if (higher && lower && lower.fontSize >= higher.fontSize) {
      const target = Math.max(lower.minFontSize ?? 10, higher.fontSize / 1.35);
      if (target < lower.fontSize) {
        repairs.push({
          id: lower.id,
          action: 'restore-hierarchy',
          detail: `${lower.role} ${r1(lower.fontSize)}px -> ${r1(target)}px below ${higher.role} ${r1(higher.fontSize)}px`,
        });
        lower.fontSize = r1(target);
      }
    }
  }

  const audit = auditTypeLayout(repaired, { ...frame, safeMargin: margin });
  return {
    blocks: repaired,
    repairs,
    audit,
    unresolved: audit.blocks.filter((b) => b.issues.length).map((b) => b.id),
  };
}

/* ------------------------------------------------------------------ full plan */

export interface TypeLayoutPlanInput {
  headline?: string;
  support?: string;
  accent?: string;
  frameWidth: number;
  frameHeight: number;
  composition?: TypeComposition;
  subjectSide?: 'left' | 'right';
  emphasis?: number;
  baseSize?: number;
  palette?: readonly string[];
  background?: string;
  foreground?: string;
  minContrast?: number;
}

export interface PlannedTypeBlock extends TypeBlock {
  lines: string[];
  lineHeight: number;
  letterSpacingEm: number;
  align: TypeAlign;
  script: TypeLayoutScript;
  fits: boolean;
}

export interface TypeLayoutPlan {
  hierarchy: TypeHierarchy;
  alignment: TypeAlignment;
  accentColor: AccentColorChoice;
  foreground: string;
  background: string;
  script: TypeLayoutScript;
  blocks: PlannedTypeBlock[];
  audit: TypeLayoutAudit;
}

/**
 * One-call layout: hierarchy -> alignment -> contrast-safe accent -> fitted,
 * stacked blocks (accent kicker, headline, support) -> audited. If the stack
 * is taller than the safe frame, all levels scale down together so ordering
 * survives.
 */
export function planTypeLayout(input: TypeLayoutPlanInput): TypeLayoutPlan {
  const frameWidth = Math.max(16, finiteOr(input.frameWidth, 1920));
  const frameHeight = Math.max(16, finiteOr(input.frameHeight, 1080));
  const background = parseHexColor(input.background) ? toHex(parseHexColor(input.background)!) : '#101418';
  const foreground = parseHexColor(input.foreground)
    ? toHex(parseHexColor(input.foreground)!)
    : contrastRatio('#ffffff', background) >= contrastRatio('#000000', background) ? '#ffffff' : '#000000';
  const hierarchy = decideTypeHierarchy({
    frameWidth,
    frameHeight,
    baseSize: input.baseSize,
    emphasis: input.emphasis,
    headlineText: input.headline,
    supportText: input.support,
    accentText: input.accent,
  });
  const alignment = decideTypeAlignment({
    composition: input.composition,
    subjectSide: input.subjectSide,
  });
  const accentColor = chooseAccentColor({
    palette: input.palette?.length ? input.palette : ['#ff784b', '#ffd166', '#7bd3f7', foreground],
    background,
    foreground,
    minContrast: input.minContrast,
  });

  const marginX = frameWidth * 0.06;
  const marginY = Math.min(frameWidth, frameHeight) * 0.06;
  const maxWidth = frameWidth * alignment.maxWidthRatio;
  const allSpecs: Array<{ role: TypeRole; text?: string; level: TypeHierarchyLevel; maxLines: number; color: string }> = [
    { role: 'accent', text: input.accent, level: hierarchy.accent, maxLines: 2, color: accentColor.color },
    { role: 'headline', text: input.headline, level: hierarchy.headline, maxLines: 3, color: foreground },
    { role: 'support', text: input.support, level: hierarchy.support, maxLines: 3, color: foreground },
  ];
  const specs = allSpecs.filter((s) => s.text?.trim());

  let blocks: PlannedTypeBlock[] = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const scale = 0.85 ** attempt;
    const fitted = specs.map((spec) => ({
      spec,
      fit: fitTypeText({
        text: spec.text!,
        maxWidth,
        preferredSize: spec.level.fontSize * scale,
        minSize: Math.max(10, spec.level.fontSize * 0.45),
        maxLines: spec.maxLines,
        role: spec.role,
        weight: spec.level.weight,
      }),
    }));
    const gap = hierarchy.baseSize * 0.45 * scale;
    const totalHeight =
      fitted.reduce((sum, f) => sum + f.fit.height, 0) + gap * Math.max(0, fitted.length - 1);
    let y =
      alignment.vertical === 'top' ? marginY
      : alignment.vertical === 'bottom' ? frameHeight - marginY - totalHeight
      : (frameHeight - totalHeight) / 2;
    blocks = fitted.map(({ spec, fit }) => {
      const width = Math.max(1, Math.min(maxWidth, fit.width));
      const x =
        alignment.horizontal === 'left' ? marginX
        : alignment.horizontal === 'right' ? frameWidth - marginX - width
        : (frameWidth - width) / 2;
      const block: PlannedTypeBlock = {
        id: spec.role,
        role: spec.role,
        text: spec.text!,
        x: r2(x),
        y: r2(y),
        width: r2(width),
        height: fit.height,
        fontSize: fit.fontSize,
        maxLines: spec.maxLines,
        weight: spec.level.weight,
        color: spec.color,
        background,
        lines: fit.lines,
        lineHeight: fit.lineHeight,
        letterSpacingEm: fit.letterSpacingEm,
        align: alignment.align,
        script: fit.script,
        fits: fit.fits,
      };
      y += fit.height + gap;
      return block;
    });
    if (totalHeight <= frameHeight - marginY * 2 + 0.5) break;
  }

  return {
    hierarchy,
    alignment,
    accentColor,
    foreground,
    background,
    script: detectTypeScript([input.accent, input.headline, input.support].filter(Boolean).join(' ')).script,
    blocks,
    audit: auditTypeLayout(blocks, {
      width: frameWidth,
      height: frameHeight,
      safeMargin: Math.min(marginX, marginY),
    }),
  };
}
