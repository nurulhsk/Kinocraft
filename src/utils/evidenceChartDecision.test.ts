import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyseEvidenceDataset,
  convertEvidenceDigits,
  decideEvidenceChart,
  formatEvidenceNumber,
} from './evidenceChartDecision';

const pts = (pairs: [string, number][]) => pairs.map(([label, value]) => ({ label, value }));

/* ---- chart-kind choice rules ---- */

test('single literal value is a stat callout; empty data draws nothing', () => {
  const single = decideEvidenceChart({ points: pts([['Rainfall', 42]]) });
  assert.equal(single.kind, 'stat-callout');
  assert.equal(single.shape, 'single');
  assert.equal(single.highlight?.label, 'Rainfall');

  const empty = decideEvidenceChart({ points: [] });
  assert.equal(empty.kind, 'none');
  assert.equal(empty.highlight, null);
  assert.equal(empty.points.length, 0);
  assert.match(empty.reasons.join(' '), /inventing/);
});

test('two categories compare head-to-head; three or more are bars', () => {
  assert.equal(decideEvidenceChart({ points: pts([['A', 10], ['B', 25]]) }).kind, 'compare');
  assert.equal(decideEvidenceChart({ points: pts([['A', 10], ['B', 25], ['C', 7]]) }).kind, 'bar');
});

test('time series by year labels, explicit time and semantics all choose line', () => {
  const byYear = decideEvidenceChart({ points: pts([['2020', 10], ['2021', 14], ['2022', 9], ['2023', 20]]) });
  assert.equal(byYear.shape, 'time-series');
  assert.equal(byYear.kind, 'line');
  assert.equal(byYear.analysis.trend, 'mixed');

  const byTime = decideEvidenceChart({
    points: [
      { label: 'Jan', value: 3, time: 1 },
      { label: 'Feb', value: 5, time: 2 },
      { label: 'Mar', value: 8, time: 3 },
    ],
  });
  assert.equal(byTime.kind, 'line');
  assert.equal(byTime.analysis.trend, 'rising');

  const cumulative = decideEvidenceChart({
    semantics: 'time-series',
    cumulative: true,
    points: pts([['Week 1', 10], ['Week 2', 25], ['Week 3', 45]]),
  });
  assert.equal(cumulative.kind, 'area');
  assert.equal(cumulative.axis.zeroBaseline, true);
});

test('two moments in time compare instead of drawing a trend through nothing', () => {
  const d = decideEvidenceChart({ semantics: 'time-series', points: pts([['Before', 10], ['After', 30]]) });
  assert.equal(d.kind, 'compare');
});

test('share of whole: declared, percent-detected, and refused with negatives', () => {
  const declared = decideEvidenceChart({
    semantics: 'share-of-whole',
    points: pts([['A', 50], ['B', 30], ['C', 20]]),
  });
  assert.equal(declared.kind, 'share');
  const total = declared.points.reduce((s, p) => s + (p.sharePercent ?? 0), 0);
  assert.ok(Math.abs(total - 100) < 1e-9);
  assert.deepEqual(declared.points.map((p) => p.sharePercent), [50, 30, 20]);

  const percent = decideEvidenceChart({ unit: '%', points: pts([['A', 60], ['B', 40]]) });
  assert.equal(percent.kind, 'share');

  const negative = decideEvidenceChart({
    semantics: 'share-of-whole',
    points: pts([['A', 60], ['B', -10], ['C', 50]]),
  });
  assert.equal(negative.kind, 'bar');
  assert.match(negative.warnings.join(' '), /negative values cannot be parts of a whole/);
});

test('ratio needs a positive literal reference; missing reference is never invented', () => {
  const ratio = decideEvidenceChart({
    referenceLabel: 'Base',
    points: pts([['Base', 20], ['Double', 40], ['Half', 10]]),
  });
  assert.equal(ratio.kind, 'ratio');
  assert.equal(ratio.referenceLabel, 'Base');
  assert.deepEqual(ratio.points.map((p) => p.ratioToReference), [1, 2, 0.5]);

  const missing = decideEvidenceChart({ referenceLabel: 'Ghost', points: pts([['A', 10], ['B', 20], ['C', 30]]) });
  assert.notEqual(missing.kind, 'ratio');
  assert.equal(missing.referenceLabel, null);
  assert.match(missing.warnings.join(' '), /not in the dataset/);
});

test('flow shape: one shared endpoint is a share, many-to-many compares magnitudes', () => {
  const share = decideEvidenceChart({
    flows: [
      { source: 'River', target: 'Fields', value: 60 },
      { source: 'River', target: 'Town', value: 40 },
    ],
  });
  assert.equal(share.shape, 'flow');
  assert.equal(share.kind, 'share');
  assert.equal(share.points[0].label, 'River → Fields');

  const compare = decideEvidenceChart({
    flows: [
      { source: 'A', target: 'X', value: 10 },
      { source: 'B', target: 'Y', value: 30 },
      { source: 'C', target: 'Z', value: 20 },
    ],
  });
  assert.equal(compare.kind, 'compare');
});

test('dishonest requested kinds are refused with a warning and a safe fallback', () => {
  const lineOverCategories = decideEvidenceChart({
    requestedKind: 'line',
    points: pts([['Apples', 10], ['Pears', 20], ['Plums', 15]]),
  });
  assert.equal(lineOverCategories.kind, 'bar');
  assert.match(lineOverCategories.warnings.join(' '), /continuity/);

  const areaNegative = decideEvidenceChart({
    requestedKind: 'area',
    semantics: 'time-series',
    points: pts([['Q1', 10], ['Q2', -5], ['Q3', 12]]),
  });
  assert.equal(areaNegative.kind, 'line');
});

/* ---- axis honesty ---- */

test('bars always keep a zero baseline; a truncated request is refused and warned', () => {
  const d = decideEvidenceChart({
    requestedAxisMin: 90,
    points: pts([['A', 95], ['B', 100], ['C', 92]]),
  });
  assert.equal(d.kind, 'bar');
  assert.equal(d.axis.baseline, 0);
  assert.equal(d.axis.domainMin, 0);
  assert.equal(d.axis.truncated, false);
  assert.match(d.axis.warning ?? '', /Truncated axis refused/);
});

test('negative categories diverge from zero and the domain ends at literal extremes', () => {
  const d = decideEvidenceChart({ points: pts([['Gain', 30], ['Loss', -12], ['Flat', 0]]) });
  assert.equal(d.kind, 'bar');
  assert.equal(d.axis.baseline, 0);
  assert.equal(d.axis.domainMin, -12);
  assert.equal(d.axis.domainMax, 30);
  assert.equal(d.analysis.hasNegatives, true);
  assert.equal(d.analysis.negativeCount, 1);
});

test('a line with small variation may truncate only with a label and warning', () => {
  const d = decideEvidenceChart({
    semantics: 'time-series',
    points: pts([['Mon', 98], ['Tue', 100], ['Wed', 99], ['Thu', 101]]),
  });
  assert.equal(d.kind, 'line');
  assert.equal(d.axis.truncated, true);
  assert.equal(d.axis.domainMin, 98);
  assert.equal(d.axis.requiresLabel, true);
  assert.match(d.axis.label ?? '', /Axis starts at/);
  assert.match(d.axis.warning ?? '', /exaggerates/);
});

test('a line with wide variation keeps zero and refuses to cut off literal values', () => {
  const d = decideEvidenceChart({
    semantics: 'time-series',
    requestedAxisMin: 50,
    points: pts([['2020', 10], ['2021', 90], ['2022', 40]]),
  });
  assert.equal(d.axis.domainMin, 0);
  assert.equal(d.axis.truncated, false);
  assert.match(d.axis.warning ?? '', /cut off literal values/);
});

test('log scale only for a huge positive line range, always labelled', () => {
  const huge = decideEvidenceChart({
    semantics: 'time-series',
    points: pts([['2020', 10], ['2021', 1000], ['2022', 100000]]),
  });
  assert.equal(huge.kind, 'line');
  assert.equal(huge.axis.scale, 'log');
  assert.equal(huge.axis.requiresLabel, true);
  assert.equal(huge.axis.label, 'Log scale');
  assert.equal(huge.axis.domainMin, 10);
  assert.equal(huge.axis.domainMax, 100000);

  const forbidden = decideEvidenceChart({
    semantics: 'time-series',
    allowLogScale: false,
    points: pts([['2020', 10], ['2021', 1000], ['2022', 100000]]),
  });
  assert.equal(forbidden.axis.scale, 'linear');
  assert.match(forbidden.warnings.join(' '), /forbidden/);

  const withZero = decideEvidenceChart({
    semantics: 'time-series',
    points: pts([['2020', 0], ['2021', 10], ['2022', 100000]]),
  });
  assert.equal(withZero.axis.scale, 'linear');
  assert.match(withZero.warnings.join(' '), /no logarithm/);

  const modest = decideEvidenceChart({
    semantics: 'time-series',
    points: pts([['2020', 10], ['2021', 50], ['2022', 90]]),
  });
  assert.equal(modest.axis.scale, 'linear');
});

test('huge-range bars stay linear and proportional, with the reason stated', () => {
  const d = decideEvidenceChart({ points: pts([['Small', 5], ['Mid', 500], ['Huge', 50000]]) });
  assert.equal(d.kind, 'bar');
  assert.equal(d.axis.scale, 'linear');
  assert.equal(d.axis.baseline, 0);
  assert.match(d.warnings.join(' '), /bar length must stay proportional/);
});

/* ---- analysis: range, outliers, duplicates ---- */

test('analysis reports count, range, negatives and IQR outliers without removing them', () => {
  const input = { points: pts([['A', 10], ['B', 11], ['C', 12], ['D', 13], ['E', 14], ['F', 200]]) };
  const a = analyseEvidenceDataset(input);
  assert.equal(a.count, 6);
  assert.equal(a.min, 10);
  assert.equal(a.max, 200);
  assert.equal(a.range, 190);
  assert.deepEqual(a.outliers.map((o) => o.label), ['F']);

  const d = decideEvidenceChart(input);
  assert.equal(d.points.length, 6, 'outlier stays in the chart at its literal value');
  assert.equal(d.points[5].value, 200);
  assert.match(d.warnings.join(' '), /not clamped or removed/);
});

test('duplicate labels are reported and kept; invalid entries are dropped, never repaired', () => {
  const d = decideEvidenceChart({
    points: [
      { label: 'A', value: 10 },
      { label: 'A', value: 20 },
      { label: '', value: 30 },
      { label: 'B', value: Number.NaN },
      { label: 'C', value: 5 },
    ],
  });
  assert.equal(d.analysis.count, 3);
  assert.equal(d.analysis.invalidCount, 2);
  assert.deepEqual(d.analysis.duplicateLabels, ['A']);
  assert.deepEqual(d.points.map((p) => p.value), [10, 20, 5]);
});

/* ---- highlight and animation order ---- */

test('highlight is the narrated value when named, else the literal max/min', () => {
  const narrated = decideEvidenceChart({
    narratedLabel: 'B',
    points: pts([['A', 100], ['B', 40], ['C', 60]]),
  });
  assert.deepEqual(narrated.highlight, { index: 1, label: 'B', value: 40, reason: 'narrated' });

  const flagged = decideEvidenceChart({
    points: [
      { label: 'A', value: 100 },
      { label: 'B', value: 40, narrated: true },
      { label: 'C', value: 60 },
    ],
  });
  assert.equal(flagged.highlight?.reason, 'narrated');

  const max = decideEvidenceChart({ points: pts([['A', 100], ['B', 40], ['C', 60]]) });
  assert.deepEqual(max.highlight, { index: 0, label: 'A', value: 100, reason: 'max' });

  const allNegative = decideEvidenceChart({ points: pts([['A', -5], ['B', -40], ['C', -12]]) });
  assert.deepEqual(allNegative.highlight, { index: 1, label: 'B', value: -40, reason: 'min' });

  const ghost = decideEvidenceChart({ narratedLabel: 'Ghost', highlightMode: 'narrated', points: pts([['A', 1], ['B', 2]]) });
  assert.equal(ghost.highlight, null, 'a missing narrated label gets no invented substitute');
});

test('animation builds in narration order when given, else dataset order', () => {
  const narrated = decideEvidenceChart({
    points: [
      { label: 'Third', value: 3, narrationOrder: 2 },
      { label: 'First', value: 1, narrationOrder: 0 },
      { label: 'Second', value: 2, narrationOrder: 1 },
    ],
  });
  assert.equal(narrated.animation.mode, 'narration-order');
  assert.deepEqual(narrated.animation.steps.map((s) => s.label), ['First', 'Second', 'Third']);
  assert.deepEqual(narrated.animation.order, [1, 2, 0]);

  const plain = decideEvidenceChart({ points: pts([['A', 1], ['B', 2], ['C', 3]]) });
  assert.equal(plain.animation.mode, 'dataset-order');
  assert.deepEqual(plain.animation.order, [0, 1, 2]);
});

/* ---- label density ---- */

test('labels thin evenly and always keep first, last and highlight', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ label: `Item ${i}`, value: i === 17 ? 999 : i + 1 }));
  const d = decideEvidenceChart({ points: many, maxLabels: 6 });
  assert.equal(d.labels.density, 'thinned');
  assert.equal(d.labels.showEvery, 5);
  assert.ok(d.labels.visibleIndices.includes(0));
  assert.ok(d.labels.visibleIndices.includes(29));
  assert.ok(d.labels.visibleIndices.includes(17), 'highlight label survives thinning');
  assert.equal(d.labels.valueLabels, 'highlight-only');

  const few = decideEvidenceChart({ points: pts([['A', 1], ['B', 2], ['C', 3]]) });
  assert.equal(few.labels.density, 'all');
  assert.deepEqual(few.labels.visibleIndices, [0, 1, 2]);
  assert.equal(few.labels.valueLabels, 'all');
});

/* ---- number formatting ---- */

test('Indian formatting uses lakh/crore compactly and Indian grouping exactly', () => {
  assert.equal(formatEvidenceNumber(150000), '1.5 lakh');
  assert.equal(formatEvidenceNumber(25000000), '2.5 crore');
  assert.equal(formatEvidenceNumber(100000), '1 lakh');
  assert.equal(formatEvidenceNumber(1234567, { compact: false }), '12,34,567');
  assert.equal(formatEvidenceNumber(12345, { compact: false }), '12,345');
  assert.equal(formatEvidenceNumber(-150000), '-1.5 lakh');
});

test('western formatting uses K/M/B compactly and triple grouping exactly', () => {
  assert.equal(formatEvidenceNumber(1500, { system: 'western' }), '1.5K');
  assert.equal(formatEvidenceNumber(1500000, { system: 'western' }), '1.5M');
  assert.equal(formatEvidenceNumber(2500000000, { system: 'western' }), '2.5B');
  assert.equal(formatEvidenceNumber(1234567, { system: 'western', compact: false }), '1,234,567');
});

test('Bengali and Devanagari digit options convert digits and lakh/crore words', () => {
  assert.equal(formatEvidenceNumber(150000, { script: 'bengali' }), '১.৫ লাখ');
  assert.equal(formatEvidenceNumber(25000000, { script: 'devanagari' }), '२.५ करोड़');
  assert.equal(formatEvidenceNumber(1234, { script: 'bengali', compact: false }), '১,২৩৪');
  assert.equal(convertEvidenceDigits('2026', 'devanagari'), '२०२६');
  assert.equal(convertEvidenceDigits('2026', 'latin'), '2026');
});

test('decimals are kept without trailing zeros and units are appended literally', () => {
  assert.equal(formatEvidenceNumber(2.5, { compact: false }), '2.5');
  assert.equal(formatEvidenceNumber(2.567, { compact: false }), '2.57');
  assert.equal(formatEvidenceNumber(42, { unit: 'kg' }), '42 kg');
  assert.equal(formatEvidenceNumber(0), '0');
});

/* ---- no invented values, determinism ---- */

test('decision values are exactly the literal dataset values, in order', () => {
  const input = { points: pts([['X', 123456], ['Y', 789], ['Z', 45.6]]) };
  const d = decideEvidenceChart(input);
  assert.deepEqual(d.points.map((p) => p.value), [123456, 789, 45.6]);
  assert.deepEqual(d.points.map((p) => p.label), ['X', 'Y', 'Z']);
  assert.equal(d.points[0].formatted, '1,23,456', 'value labels stay exact, never compacted');
  assert.ok(d.highlight && input.points.some((p) => p.label === d.highlight?.label && p.value === d.highlight?.value));
  assert.equal(d.axis.domainMax, 123456);
  assert.equal(d.axis.domainMin, 0);
});

test('decisions are deterministic and JSON-serializable', () => {
  const input = {
    semantics: 'time-series' as const,
    points: pts([['2020', 10], ['2021', 1000], ['2022', 100000]]),
  };
  const a = decideEvidenceChart(input);
  const b = decideEvidenceChart(input);
  assert.deepEqual(a, b);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.ok(a.reasons.length > 0, 'every decision explains itself');
});
