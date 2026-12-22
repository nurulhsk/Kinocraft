/**
 * Evidence chart-decision intelligence.
 *
 * Pure and deterministic: the same literal dataset always yields the same
 * decision. HARD RULE — nothing here invents data. Every value, label and
 * highlight in a decision is copied from the caller's dataset (which itself
 * must come from literal narration/dataset values); the only new numbers are
 * transparent arithmetic on those values (share of the literal total, ratio
 * to a literal reference point, range, quartiles) and presentation choices
 * (axis baseline, label thinning, build order). Axis domains are never
 * padded with invented headroom: they end exactly at literal extremes or 0.
 */

export type EvidenceChartKind =
  | 'bar'
  | 'line'
  | 'area'
  | 'share'
  | 'ratio'
  | 'compare'
  | 'stat-callout'
  /** No literal data survived validation — render no chart rather than invent one. */
  | 'none';

export type EvidenceDatasetShape =
  | 'empty'
  | 'single'
  | 'categories'
  | 'time-series'
  | 'share'
  | 'flow';

export type EvidenceNumberSystem = 'indian' | 'western';
export type EvidenceDigitScript = 'latin' | 'bengali' | 'devanagari';

export interface EvidencePoint {
  /** Literal label from the dataset/narration. Never generated here. */
  label: string;
  /** Literal value from the dataset/narration. Never generated here. */
  value: number;
  /** Explicit time coordinate; when present on every point and increasing, the shape is a time series. */
  time?: number;
  /** Position in the narration (0-based or 1-based, only relative order matters). */
  narrationOrder?: number;
  /** True when the narration explicitly names this point's value. */
  narrated?: boolean;
}

export interface EvidenceFlow {
  source: string;
  target: string;
  value: number;
  narrationOrder?: number;
  narrated?: boolean;
}

export interface EvidenceChartInput {
  points?: readonly EvidencePoint[];
  flows?: readonly EvidenceFlow[];
  /** Caller-declared semantics taken from the narration/dataset, not guessed values. */
  semantics?: 'categories' | 'time-series' | 'share-of-whole' | 'flow';
  intent?: 'auto' | 'trend' | 'compare' | 'share' | 'ratio' | 'single-stat';
  /** Explicitly requested kind; honoured only when honest for this dataset. */
  requestedKind?: EvidenceChartKind;
  /** Literal label of the reference point for a ratio chart. Must exist in the dataset. */
  referenceLabel?: string;
  /** Literal label the narration highlights. Must exist in the dataset. */
  narratedLabel?: string;
  highlightMode?: 'auto' | 'max' | 'min' | 'narrated' | 'none';
  /** True when values accumulate over time (volume/cumulative) — favours area over line. */
  cumulative?: boolean;
  unit?: string;
  /** A caller-requested axis minimum; evaluated against honesty rules, never blindly applied. */
  requestedAxisMin?: number;
  /** Set false to forbid a log scale even when the range is huge. Default: allowed when justified. */
  allowLogScale?: boolean;
  /** Maximum category/time labels to show before thinning. */
  maxLabels?: number;
  numberSystem?: EvidenceNumberSystem;
  digitScript?: EvidenceDigitScript;
  /** Decimal places kept (trailing zeros trimmed) when formatting values. Default 2. */
  decimals?: number;
}

export interface EvidenceOutlier {
  index: number;
  label: string;
  value: number;
  side: 'high' | 'low';
}

export interface EvidenceDatasetAnalysis {
  shape: EvidenceDatasetShape;
  /** Points/flows that survived validation. */
  count: number;
  /** Entries dropped for a missing label or a non-finite value. Never repaired with invented values. */
  invalidCount: number;
  min: number | null;
  max: number | null;
  /** max - min of literal values; null when empty. */
  range: number | null;
  sum: number | null;
  hasNegatives: boolean;
  hasZero: boolean;
  negativeCount: number;
  zeroCount: number;
  /** max / smallest positive value; null when not defined. Drives the log-scale rule. */
  positiveRatio: number | null;
  /** True when max is at least 1000x the smallest positive value (3+ orders of magnitude). */
  hugeRange: boolean;
  /** IQR outliers (1.5 x IQR, n >= 4). Reported, never removed or clamped. */
  outliers: EvidenceOutlier[];
  duplicateLabels: string[];
  /** For time series: direction from first to last literal value. */
  trend: 'rising' | 'falling' | 'flat' | 'mixed' | null;
  monotonicIncreasing: boolean;
}

export interface EvidenceAxisDecision {
  scale: 'linear' | 'log';
  /** Value bars/areas are drawn from. Always 0 for bar/compare/share/ratio/area. */
  baseline: number | null;
  /** Exact literal extremes (or 0); no invented padding. Null when there is no axis. */
  domainMin: number | null;
  domainMax: number | null;
  zeroBaseline: boolean;
  /** True only for a line whose domain starts above zero — always labelled and warned. */
  truncated: boolean;
  /** True when the axis must carry an explanatory label (log scale or truncated line). */
  requiresLabel: boolean;
  label: string | null;
  warning: string | null;
}

export interface EvidenceLabelDecision {
  maxLabels: number;
  /** Show every nth label (1 = show all). */
  showEvery: number;
  /** Indices whose labels are shown: thinned evenly, always including first, last and the highlight. */
  visibleIndices: number[];
  density: 'all' | 'thinned';
  valueLabels: 'all' | 'highlight-only' | 'none';
}

export interface EvidenceHighlight {
  index: number;
  label: string;
  value: number;
  reason: 'narrated' | 'max' | 'min';
}

export interface EvidenceAnimationStep {
  /** 0-based build sequence. */
  sequence: number;
  index: number;
  label: string;
}

export interface EvidenceFormattedPoint {
  index: number;
  label: string;
  /** The literal dataset value, unchanged. */
  value: number;
  /** Exact grouped formatting of the literal value (never compacted/rounded away). */
  formatted: string;
  /** value / literal total x 100; only for share charts, otherwise null. */
  sharePercent: number | null;
  /** value / literal reference value; only for ratio charts, otherwise null. */
  ratioToReference: number | null;
}

export interface EvidenceChartDecision {
  kind: EvidenceChartKind;
  shape: EvidenceDatasetShape;
  analysis: EvidenceDatasetAnalysis;
  reasons: string[];
  warnings: string[];
  axis: EvidenceAxisDecision;
  labels: EvidenceLabelDecision;
  highlight: EvidenceHighlight | null;
  animation: {
    mode: 'narration-order' | 'dataset-order';
    /** Point indices in build order. */
    order: number[];
    steps: EvidenceAnimationStep[];
  };
  formatting: {
    numberSystem: EvidenceNumberSystem;
    digitScript: EvidenceDigitScript;
    unit: string;
  };
  /** Literal points that survived validation, in dataset order. */
  points: EvidenceFormattedPoint[];
  /** Literal label of the ratio reference point; null for other kinds. */
  referenceLabel: string | null;
}

/* ------------------------------------------------------------------ */
/* Number formatting: Indian lakh/crore and western, bn/hi digits     */
/* ------------------------------------------------------------------ */

const DIGITS: Record<EvidenceDigitScript, string> = {
  latin: '0123456789',
  bengali: '০১২৩৪৫৬৭৮৯',
  devanagari: '०१२३४५६७८९',
};

const LAKH_WORD: Record<EvidenceDigitScript, string> = {
  latin: 'lakh',
  bengali: 'লাখ',
  devanagari: 'लाख',
};

const CRORE_WORD: Record<EvidenceDigitScript, string> = {
  latin: 'crore',
  bengali: 'কোটি',
  devanagari: 'करोड़',
};

/** Convert ASCII digits in a formatted string to Bengali/Devanagari digits. */
export function convertEvidenceDigits(text: string, script: EvidenceDigitScript): string {
  if (script === 'latin') return text;
  const digits = DIGITS[script];
  return text.replace(/[0-9]/g, (d) => digits[Number(d)]);
}

function trimDecimals(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** Indian grouping: last three digits, then pairs (12,34,567). */
function groupIndian(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const tail = intPart.slice(-3);
  let head = intPart.slice(0, -3);
  const groups: string[] = [];
  while (head.length > 2) {
    groups.unshift(head.slice(-2));
    head = head.slice(0, -2);
  }
  if (head) groups.unshift(head);
  return [...groups, tail].join(',');
}

/** Western grouping: triples (1,234,567). */
function groupWestern(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface EvidenceNumberFormatOptions {
  system?: EvidenceNumberSystem;
  script?: EvidenceDigitScript;
  /**
   * Compact axis style: Indian lakh/crore words, western K/M/B/T.
   * Default true. Pass false for exact grouped value labels.
   */
  compact?: boolean;
  decimals?: number;
  unit?: string;
}

/**
 * Format one literal value. Formatting never changes the value shown beyond
 * the requested decimal places (compact form is for axes; use compact:false
 * for exact evidence labels).
 */
export function formatEvidenceNumber(value: number, options: EvidenceNumberFormatOptions = {}): string {
  const system = options.system ?? 'indian';
  const script = options.script ?? 'latin';
  const compact = options.compact ?? true;
  const decimals = Math.max(0, Math.min(6, options.decimals ?? 2));
  if (!Number.isFinite(value)) return convertEvidenceDigits(String(value), script);

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  let body: string;

  if (compact && system === 'indian' && abs >= 1e7) {
    body = `${trimDecimals((abs / 1e7).toFixed(decimals))} ${CRORE_WORD[script]}`;
  } else if (compact && system === 'indian' && abs >= 1e5) {
    body = `${trimDecimals((abs / 1e5).toFixed(decimals))} ${LAKH_WORD[script]}`;
  } else if (compact && system === 'western' && abs >= 1e12) {
    body = `${trimDecimals((abs / 1e12).toFixed(decimals))}T`;
  } else if (compact && system === 'western' && abs >= 1e9) {
    body = `${trimDecimals((abs / 1e9).toFixed(decimals))}B`;
  } else if (compact && system === 'western' && abs >= 1e6) {
    body = `${trimDecimals((abs / 1e6).toFixed(decimals))}M`;
  } else if (compact && system === 'western' && abs >= 1e3) {
    body = `${trimDecimals((abs / 1e3).toFixed(decimals))}K`;
  } else {
    const fixed = abs.toFixed(decimals);
    const [intPart, fracPart] = fixed.split('.');
    const grouped = system === 'indian' ? groupIndian(intPart) : groupWestern(intPart);
    const frac = fracPart ? trimDecimals(`0.${fracPart}`).slice(1) : '';
    body = grouped + frac;
  }

  const withUnit = options.unit ? `${body} ${options.unit}` : body;
  return sign + convertEvidenceDigits(withUnit, script);
}

/* ------------------------------------------------------------------ */
/* Dataset analysis                                                    */
/* ------------------------------------------------------------------ */

interface CleanEntry {
  label: string;
  value: number;
  time?: number;
  narrationOrder?: number;
  narrated?: boolean;
}

function cleanPoints(input: EvidenceChartInput): { entries: CleanEntry[]; invalidCount: number; fromFlows: boolean } {
  const flows = input.flows ?? [];
  const points = input.points ?? [];
  if (flows.length > 0 && points.length === 0) {
    let invalidCount = 0;
    const entries: CleanEntry[] = [];
    for (const flow of flows) {
      const source = flow.source?.trim();
      const target = flow.target?.trim();
      if (!source || !target || !Number.isFinite(flow.value)) {
        invalidCount += 1;
        continue;
      }
      entries.push({
        label: `${source} → ${target}`,
        value: flow.value,
        narrationOrder: flow.narrationOrder,
        narrated: flow.narrated,
      });
    }
    return { entries, invalidCount, fromFlows: true };
  }
  let invalidCount = 0;
  const entries: CleanEntry[] = [];
  for (const point of points) {
    const label = point.label?.trim();
    if (!label || !Number.isFinite(point.value)) {
      invalidCount += 1;
      continue;
    }
    entries.push({
      label,
      value: point.value,
      time: point.time,
      narrationOrder: point.narrationOrder,
      narrated: point.narrated,
    });
  }
  return { entries, invalidCount, fromFlows: false };
}

/** Labels that are literal years or ISO dates, strictly increasing, mark a time series. */
function labelsAreIncreasingTime(entries: CleanEntry[]): boolean {
  if (entries.length < 3) return false;
  const parsed = entries.map((e) => {
    if (/^\d{4}$/.test(e.label)) return Number(e.label);
    const t = Date.parse(e.label);
    return /^\d{4}-\d{2}-\d{2}/.test(e.label) && Number.isFinite(t) ? t : NaN;
  });
  return parsed.every(Number.isFinite) && parsed.every((v, i) => i === 0 || v > parsed[i - 1]);
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
}

function analyseEntries(
  input: EvidenceChartInput,
  entries: CleanEntry[],
  invalidCount: number,
  fromFlows: boolean,
): EvidenceDatasetAnalysis {
  const values = entries.map((e) => e.value);
  const count = entries.length;
  const min = count ? Math.min(...values) : null;
  const max = count ? Math.max(...values) : null;
  const positives = values.filter((v) => v > 0);
  const positiveRatio = max !== null && positives.length ? max / Math.min(...positives) : null;

  const seen = new Set<string>();
  const duplicateLabels: string[] = [];
  for (const e of entries) {
    if (seen.has(e.label) && !duplicateLabels.includes(e.label)) duplicateLabels.push(e.label);
    seen.add(e.label);
  }

  const outliers: EvidenceOutlier[] = [];
  if (count >= 4) {
    const sorted = [...values].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    if (iqr > 0) {
      entries.forEach((e, index) => {
        if (e.value > q3 + 1.5 * iqr) outliers.push({ index, label: e.label, value: e.value, side: 'high' });
        else if (e.value < q1 - 1.5 * iqr) outliers.push({ index, label: e.label, value: e.value, side: 'low' });
      });
    }
  }

  const hasExplicitTime =
    count >= 2 &&
    entries.every((e) => e.time !== undefined && Number.isFinite(e.time)) &&
    entries.every((e, i) => i === 0 || (e.time as number) > (entries[i - 1].time as number));
  const isTimeSeries =
    !fromFlows &&
    count >= 2 &&
    (input.semantics === 'time-series' || hasExplicitTime || labelsAreIncreasingTime(entries));
  const sum = count ? values.reduce((a, b) => a + b, 0) : null;
  const looksLikePercentShare =
    !fromFlows &&
    count >= 2 &&
    values.every((v) => v >= 0) &&
    sum !== null &&
    sum >= 99 &&
    sum <= 101 &&
    (input.unit === '%' || input.semantics === 'share-of-whole');

  let shape: EvidenceDatasetShape;
  if (count === 0) shape = 'empty';
  else if (count === 1) shape = 'single';
  else if (fromFlows || input.semantics === 'flow') shape = 'flow';
  else if (input.semantics === 'share-of-whole' || looksLikePercentShare) shape = 'share';
  else if (isTimeSeries) shape = 'time-series';
  else shape = 'categories';

  let trend: EvidenceDatasetAnalysis['trend'] = null;
  if (shape === 'time-series' && count >= 2) {
    const diffs = values.slice(1).map((v, i) => v - values[i]);
    if (diffs.every((d) => d === 0)) trend = 'flat';
    else if (diffs.every((d) => d >= 0)) trend = 'rising';
    else if (diffs.every((d) => d <= 0)) trend = 'falling';
    else trend = 'mixed';
  }

  return {
    shape,
    count,
    invalidCount,
    min,
    max,
    range: min !== null && max !== null ? max - min : null,
    sum,
    hasNegatives: values.some((v) => v < 0),
    hasZero: values.some((v) => v === 0),
    negativeCount: values.filter((v) => v < 0).length,
    zeroCount: values.filter((v) => v === 0).length,
    positiveRatio,
    hugeRange: positiveRatio !== null && positiveRatio >= 1000,
    outliers,
    duplicateLabels,
    trend,
    monotonicIncreasing: count >= 2 && values.every((v, i) => i === 0 || v >= values[i - 1]),
  };
}

/** Analyse dataset shape/range/negatives/outliers without choosing a chart. */
export function analyseEvidenceDataset(input: EvidenceChartInput): EvidenceDatasetAnalysis {
  const { entries, invalidCount, fromFlows } = cleanPoints(input);
  return analyseEntries(input, entries, invalidCount, fromFlows);
}

/* ------------------------------------------------------------------ */
/* Chart decision                                                      */
/* ------------------------------------------------------------------ */

const ZERO_BASELINE_KINDS: EvidenceChartKind[] = ['bar', 'compare', 'share', 'ratio', 'area'];

export function decideEvidenceChart(input: EvidenceChartInput): EvidenceChartDecision {
  const numberSystem = input.numberSystem ?? 'indian';
  const digitScript = input.digitScript ?? 'latin';
  const unit = input.unit ?? '';
  const decimals = input.decimals ?? 2;
  const fmt = (v: number) => formatEvidenceNumber(v, { system: numberSystem, script: digitScript, decimals, unit });
  const fmtExact = (v: number) =>
    formatEvidenceNumber(v, { system: numberSystem, script: digitScript, decimals, unit, compact: false });

  const { entries, invalidCount, fromFlows } = cleanPoints(input);
  const analysis = analyseEntries(input, entries, invalidCount, fromFlows);
  const { count, shape } = analysis;
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (invalidCount > 0) {
    warnings.push(
      `${invalidCount} entr${invalidCount === 1 ? 'y was' : 'ies were'} dropped for a missing label or non-finite value; no replacement value was invented.`,
    );
  }
  if (analysis.duplicateLabels.length > 0) {
    warnings.push(`Duplicate labels kept as given: ${analysis.duplicateLabels.join(', ')}.`);
  }
  for (const outlier of analysis.outliers) {
    warnings.push(
      `Outlier kept at its literal value: ${outlier.label} = ${fmtExact(outlier.value)} (${outlier.side} side, IQR rule). It is not clamped or removed.`,
    );
  }
  if (analysis.hugeRange && analysis.positiveRatio !== null) {
    warnings.push(
      `Range spans ${formatEvidenceNumber(analysis.positiveRatio, { system: numberSystem, script: digitScript, decimals: 0 })}x from smallest positive to largest value.`,
    );
  }

  /* ---- choose the kind ---- */
  let kind: EvidenceChartKind;
  let referenceIndex: number | null = null;

  const shareValid = count >= 2 && !analysis.hasNegatives && (analysis.sum ?? 0) > 0;
  const findReference = (): number | null => {
    if (input.referenceLabel !== undefined) {
      const idx = entries.findIndex((e) => e.label === input.referenceLabel);
      if (idx === -1) {
        warnings.push(
          `Reference label "${input.referenceLabel}" is not in the dataset; a ratio against an invented reference was refused.`,
        );
        return null;
      }
      if (entries[idx].value <= 0) {
        warnings.push(
          `Reference "${input.referenceLabel}" is not positive (${fmtExact(entries[idx].value)}); ratios against it would mislead.`,
        );
        return null;
      }
      return idx;
    }
    return entries[0] && entries[0].value > 0 ? 0 : null;
  };

  const autoKind = (): EvidenceChartKind => {
    if (count === 0) {
      reasons.push('No literal data survived validation, so no chart is drawn instead of inventing values.');
      return 'none';
    }
    if (count === 1 || input.intent === 'single-stat') {
      reasons.push(
        count === 1
          ? 'A single literal value is a stat callout, not a chart with invented comparison points.'
          : 'Narration intent is a single statistic.',
      );
      return 'stat-callout';
    }
    if (shape === 'flow') {
      const flows = (input.flows ?? []).filter((f) => f.source?.trim() && f.target?.trim() && Number.isFinite(f.value));
      const sources = new Set(flows.map((f) => f.source.trim()));
      const targets = new Set(flows.map((f) => f.target.trim()));
      if (shareValid && (sources.size === 1 || targets.size === 1) && count <= 8) {
        reasons.push('All flows share one endpoint, so each flow is honestly shown as a share of the literal total flow.');
        return 'share';
      }
      reasons.push(
        count <= 6
          ? 'Flow magnitudes are compared head-to-head on a shared zero baseline.'
          : 'Many flows are compared as bars on a shared zero baseline.',
      );
      return count <= 6 ? 'compare' : 'bar';
    }
    if (input.intent === 'ratio' || input.referenceLabel !== undefined) {
      referenceIndex = findReference();
      if (referenceIndex !== null && !analysis.hasNegatives) {
        reasons.push(`Each value is expressed as a ratio to the literal reference "${entries[referenceIndex].label}".`);
        return 'ratio';
      }
      reasons.push('Ratio was not honest for this dataset, so values are compared directly instead.');
      return count === 2 ? 'compare' : 'bar';
    }
    if (shape === 'share' || input.intent === 'share') {
      if (shareValid && count <= 8) {
        reasons.push('Non-negative parts of a whole are shown as shares of their literal total.');
        return 'share';
      }
      warnings.push(
        analysis.hasNegatives
          ? 'Share chart refused: negative values cannot be parts of a whole.'
          : count > 8
            ? 'Share chart refused: more than 8 parts cannot be read honestly as shares.'
            : 'Share chart refused: the literal total is not positive.',
      );
      reasons.push('Parts are compared as bars on a zero baseline instead.');
      return 'bar';
    }
    if (shape === 'time-series') {
      if (count === 2) {
        reasons.push('Two moments in time are a head-to-head comparison, not a trend line through invented points.');
        return 'compare';
      }
      if (input.cumulative && !analysis.hasNegatives) {
        reasons.push('Cumulative non-negative values over time are shown as an area from a zero baseline.');
        return 'area';
      }
      reasons.push(
        `Ordered time series (${analysis.trend ?? 'mixed'} trend) is shown as a line; no points are interpolated into the data.`,
      );
      return 'line';
    }
    if (count === 2) {
      reasons.push('Two categories are a head-to-head comparison on a shared zero baseline.');
      return 'compare';
    }
    reasons.push(
      analysis.hasNegatives
        ? 'Categories with negative values are diverging bars from a zero baseline.'
        : 'Categories are compared as bars on a shared zero baseline.',
    );
    if (count > 20) warnings.push(`${count} categories: labels are thinned and the chart should be read by value, not by every label.`);
    return 'bar';
  };

  if (input.requestedKind && count > 0) {
    const requested = input.requestedKind;
    const reject = (why: string): EvidenceChartKind => {
      warnings.push(`Requested ${requested} chart refused: ${why}`);
      return autoKind();
    };
    if (requested === 'share' && !shareValid) {
      kind = reject('shares need non-negative parts with a positive literal total.');
    } else if (requested === 'share' && count > 8) {
      kind = reject('more than 8 parts cannot be read honestly as shares.');
    } else if ((requested === 'line' || requested === 'area') && shape !== 'time-series') {
      kind = reject('a line/area implies continuity between points, which categories do not have.');
    } else if (requested === 'area' && analysis.hasNegatives) {
      kind = reject('area fill with negative values misstates magnitude; a line keeps the sign honest.');
    } else if (requested === 'ratio') {
      referenceIndex = findReference();
      if (referenceIndex === null || analysis.hasNegatives || count < 2) {
        kind = reject('a ratio needs a positive literal reference and non-negative values.');
      } else {
        reasons.push(`Requested ratio chart against the literal reference "${entries[referenceIndex].label}".`);
        kind = 'ratio';
      }
    } else if (requested === 'stat-callout' && count > 1 && input.intent !== 'single-stat') {
      kind = reject('a stat callout would hide the other literal values.');
    } else if (requested === 'none') {
      kind = reject('literal data exists and must be shown.');
    } else {
      reasons.push(`Requested ${requested} chart is honest for this ${shape} dataset.`);
      kind = requested;
    }
  } else {
    kind = autoKind();
  }

  /* ---- honest axis ---- */
  const axis: EvidenceAxisDecision = {
    scale: 'linear',
    baseline: null,
    domainMin: null,
    domainMax: null,
    zeroBaseline: false,
    truncated: false,
    requiresLabel: false,
    label: null,
    warning: null,
  };

  if (kind !== 'none' && kind !== 'stat-callout' && analysis.min !== null && analysis.max !== null) {
    const { min, max } = analysis;
    if (ZERO_BASELINE_KINDS.includes(kind)) {
      axis.baseline = 0;
      axis.zeroBaseline = true;
      axis.domainMin = Math.min(0, min);
      axis.domainMax = Math.max(0, max);
      reasons.push(`${kind} lengths/areas are drawn from a zero baseline so proportions stay truthful.`);
      if (input.requestedAxisMin !== undefined && input.requestedAxisMin !== axis.domainMin) {
        axis.warning =
          `Truncated axis refused: starting a ${kind} chart at ${fmtExact(input.requestedAxisMin)} ` +
          `instead of ${fmtExact(axis.domainMin)} would exaggerate differences. The zero baseline is kept.`;
        warnings.push(axis.warning);
      }
      if (analysis.hugeRange) {
        warnings.push(
          'A log scale is not used for bars/areas because bar length must stay proportional; small values will look small because they are small.',
        );
      }
    } else if (kind === 'line') {
      const logJustified =
        analysis.hugeRange && !analysis.hasNegatives && !analysis.hasZero && input.allowLogScale !== false;
      if (logJustified) {
        axis.scale = 'log';
        axis.domainMin = min;
        axis.domainMax = max;
        axis.requiresLabel = true;
        axis.label = 'Log scale';
        axis.warning =
          'Log scale used only because the literal range spans 3+ orders of magnitude; ' +
          'the axis is labelled "Log scale" and equal distances mean equal ratios, not equal differences.';
        warnings.push(axis.warning);
        reasons.push('Huge positive range on a line chart justifies a labelled log scale.');
      } else {
        if (analysis.hugeRange && input.allowLogScale === false) {
          warnings.push('Log scale was forbidden by the caller, so the huge range stays on a linear axis.');
        }
        if (analysis.hugeRange && (analysis.hasNegatives || analysis.hasZero)) {
          warnings.push('Log scale refused: zero or negative literal values have no logarithm.');
        }
        // A line may start above zero only to show small variation, and then
        // it must say so on the axis. Domain ends are literal extremes.
        const smallVariation = min > 0 && max > 0 && min / max >= 0.5;
        const requestedTruncation =
          input.requestedAxisMin !== undefined && input.requestedAxisMin > 0 && input.requestedAxisMin <= min;
        if (smallVariation || requestedTruncation) {
          axis.domainMin = requestedTruncation ? (input.requestedAxisMin as number) : min;
          axis.domainMax = max;
          axis.truncated = axis.domainMin > 0;
          axis.requiresLabel = axis.truncated;
          axis.label = axis.truncated ? `Axis starts at ${fmt(axis.domainMin)}` : null;
          if (axis.truncated) {
            axis.warning =
              `Truncated axis: this line starts at ${fmtExact(axis.domainMin)}, not zero, ` +
              'so the slope exaggerates the change. The axis label states the starting value.';
            warnings.push(axis.warning);
          }
        } else {
          axis.domainMin = Math.min(0, min);
          axis.domainMax = Math.max(0, max);
          axis.zeroBaseline = min >= 0;
          if (input.requestedAxisMin !== undefined && input.requestedAxisMin > min) {
            axis.warning =
              `Requested axis start ${fmtExact(input.requestedAxisMin)} refused: it would cut off literal values ` +
              `down to ${fmtExact(min)}.`;
            warnings.push(axis.warning);
          }
        }
      }
    }
  }

  /* ---- highlight: narrated, else max (min when every value is negative) ---- */
  let highlight: EvidenceHighlight | null = null;
  const highlightMode = input.highlightMode ?? 'auto';
  if (count > 0 && highlightMode !== 'none') {
    const narratedIndex = (() => {
      if (input.narratedLabel !== undefined) {
        const idx = entries.findIndex((e) => e.label === input.narratedLabel);
        if (idx === -1) {
          warnings.push(
            `Narrated label "${input.narratedLabel}" is not in the dataset; no substitute highlight was invented.`,
          );
        }
        return idx;
      }
      const flagged = entries
        .map((e, i) => ({ e, i }))
        .filter(({ e }) => e.narrated)
        .sort((a, b) => (a.e.narrationOrder ?? a.i) - (b.e.narrationOrder ?? b.i) || a.i - b.i);
      return flagged.length ? flagged[0].i : -1;
    })();

    if (highlightMode === 'narrated' || (highlightMode === 'auto' && narratedIndex !== -1)) {
      if (narratedIndex !== -1) {
        highlight = {
          index: narratedIndex,
          label: entries[narratedIndex].label,
          value: entries[narratedIndex].value,
          reason: 'narrated',
        };
        reasons.push(`Highlight is the narrated value: ${highlight.label} = ${fmtExact(highlight.value)}.`);
      }
    } else if (highlightMode === 'min' || (highlightMode === 'auto' && analysis.max !== null && analysis.max < 0)) {
      const idx = entries.reduce((best, e, i) => (e.value < entries[best].value ? i : best), 0);
      highlight = { index: idx, label: entries[idx].label, value: entries[idx].value, reason: 'min' };
      reasons.push(`Highlight is the minimum literal value: ${highlight.label} = ${fmtExact(highlight.value)}.`);
    } else {
      const idx = entries.reduce((best, e, i) => (e.value > entries[best].value ? i : best), 0);
      highlight = { index: idx, label: entries[idx].label, value: entries[idx].value, reason: 'max' };
      reasons.push(`Highlight is the maximum literal value: ${highlight.label} = ${fmtExact(highlight.value)}.`);
    }
  }

  /* ---- label density / thinning ---- */
  const defaultMaxLabels = kind === 'share' ? 8 : kind === 'line' || kind === 'area' ? 8 : 12;
  const maxLabels = Math.max(2, Math.floor(input.maxLabels ?? defaultMaxLabels));
  const showEvery = count > maxLabels ? Math.ceil(count / maxLabels) : 1;
  const visible = new Set<number>();
  for (let i = 0; i < count; i += showEvery) visible.add(i);
  if (count > 0) visible.add(count - 1);
  if (highlight) visible.add(highlight.index);
  const labels: EvidenceLabelDecision = {
    maxLabels,
    showEvery,
    visibleIndices: [...visible].sort((a, b) => a - b),
    density: showEvery > 1 ? 'thinned' : 'all',
    valueLabels: count === 0 ? 'none' : count <= 8 ? 'all' : 'highlight-only',
  };
  if (labels.density === 'thinned') {
    reasons.push(
      `${count} labels thinned to every ${showEvery}th (first, last and highlight always shown) so labels stay readable.`,
    );
  }

  /* ---- animation build order: narration order when given ---- */
  const hasNarrationOrder = entries.some((e) => e.narrationOrder !== undefined && Number.isFinite(e.narrationOrder));
  const order = entries
    .map((e, i) => ({ i, key: hasNarrationOrder ? (e.narrationOrder ?? Number.MAX_SAFE_INTEGER) : i }))
    .sort((a, b) => a.key - b.key || a.i - b.i)
    .map(({ i }) => i);
  if (hasNarrationOrder) reasons.push('Build animation follows narration order, not dataset order.');

  /* ---- formatted literal points ---- */
  const referenceValue = kind === 'ratio' && referenceIndex !== null ? entries[referenceIndex].value : null;
  const points: EvidenceFormattedPoint[] = entries.map((e, index) => ({
    index,
    label: e.label,
    value: e.value,
    formatted: fmtExact(e.value),
    sharePercent: kind === 'share' && analysis.sum ? (e.value / analysis.sum) * 100 : null,
    ratioToReference: referenceValue ? e.value / referenceValue : null,
  }));

  return {
    kind,
    shape,
    analysis,
    reasons,
    warnings,
    axis,
    labels,
    highlight,
    animation: {
      mode: hasNarrationOrder ? 'narration-order' : 'dataset-order',
      order,
      steps: order.map((index, sequence) => ({ sequence, index, label: entries[index].label })),
    },
    formatting: { numberSystem, digitScript, unit },
    points,
    referenceLabel: kind === 'ratio' && referenceIndex !== null ? entries[referenceIndex].label : null,
  };
}
