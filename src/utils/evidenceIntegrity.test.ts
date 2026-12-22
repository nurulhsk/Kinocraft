import test from 'node:test'; import assert from 'node:assert/strict';
import { extractLiteralNumbers, normalizeDigits, verifyChartValues, decideSourceAttribution,
  extractSourceAttribution, uncertaintyExpression, uncertaintyExpressions,
  auditComparisonFairness, decideGeo, geoBounds, auditEvidence, canonicalUnit, normalizeValue }
  from './evidenceIntegrity';

test('extraction: english digits, grouping, percent, scale and currency', () => {
  const lits = extractLiteralNumbers('About 1,00,000 people, 50% growth and ₹5 lakh in 2020.');
  assert.equal(lits.length, 4);
  assert.equal(lits[0].value, 100000); assert.equal(lits[0].unit, 'people');
  assert.equal(lits[0].approximate, true); assert.equal(lits[0].qualifier, 'approx');
  assert.equal(lits[1].value, 50); assert.equal(lits[1].unit, 'percent');
  assert.equal(lits[2].numericValue, 5); assert.equal(lits[2].value, 500000);
  assert.equal(lits[2].unit, 'rupee'); assert.equal(lits[2].scaleWord, 'lakh');
  assert.equal(lits[3].value, 2020); assert.equal(lits[3].yearLike, true); assert.equal(lits[3].unit, null);
});

test('extraction: bengali and hindi digits with units and qualifiers', () => {
  assert.equal(normalizeDigits('১২৩৪৫ १२३४५'), '12345 12345');
  const bn = extractLiteralNumbers('প্রায় ১০.৫ কিমি পথ, কমপক্ষে ৩ কোটি টাকা।');
  assert.equal(bn[0].value, 10.5); assert.equal(bn[0].unit, 'km'); assert.equal(bn[0].baseValue, 10500);
  assert.equal(bn[0].approximate, true);
  assert.equal(bn[1].value, 3e7); assert.equal(bn[1].unit, 'rupee'); assert.equal(bn[1].qualifier, 'at-least');
  const hi = extractLiteralNumbers('लगभग २० किलोमीटर और ५० प्रतिशत लोग');
  assert.equal(hi[0].value, 20); assert.equal(hi[0].unit, 'km'); assert.equal(hi[0].approximate, true);
  assert.equal(hi[1].value, 50); assert.equal(hi[1].unit, 'percent');
  const post = extractLiteralNumbers('দূরত্ব ১০ কিমি প্রায়।');
  assert.equal(post[0].approximate, true);
});

test('extraction: ranges keep literal bounds only, never a midpoint', () => {
  for (const text of ['10–20 km', '10 to 20 km', 'between 10 and 20 km', '১০ থেকে ২০ কিমি', '10 km to 20 km']) {
    const [lit] = extractLiteralNumbers(text);
    assert.equal(lit.kind, 'range', text); assert.equal(lit.value, 10, text);
    assert.equal(lit.valueHigh, 20, text); assert.equal(lit.unit, 'km', text);
  }
  const [years] = extractLiteralNumbers('in 2020–21');
  assert.equal(years.value, 2020); assert.equal(years.valueHigh, 21); // not expanded to 2021
  assert.deepEqual(extractLiteralNumbers('no numbers here'), []);
  assert.equal(extractLiteralNumbers('temperature -5 °C')[0].value, -5);
  assert.equal(extractLiteralNumbers('temperature -5 °C')[0].unit, 'celsius');
});

test('uncertainty: approx becomes ~ marker, no invented margin', () => {
  const [approx] = uncertaintyExpressions('roughly 10 km');
  assert.equal(approx.display, '~10 km');
  const [range] = uncertaintyExpressions('about 10–20 km');
  assert.equal(range.display, '~10–20 km');
  const [atLeast] = extractLiteralNumbers('at least 5 lakh rupees');
  assert.equal(uncertaintyExpression(atLeast, { asWritten: true }), '≥5 lakh rupee');
  assert.equal(uncertaintyExpression(atLeast), '≥500000 rupee');
  assert.ok(!uncertaintyExpressions('about 10 km')[0].display.includes('±'));
});

test('chart integrity: literal and dataset subsets pass, invented values flagged', () => {
  const narration = 'Rainfall was 120 mm in June and 80 mm in July, a range of 10–20 km.';
  const ok = verifyChartValues({ narration, datasetValues: [{ label: 'Aug', value: 95, unit: 'mm' }],
    chartValues: [{ label: 'Jun', value: 120, unit: 'mm' }, { label: 'Aug', value: 95, unit: 'mm' }, 80] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.verdicts.map((v) => v.status), ['literal', 'dataset', 'literal']);
  // 200 is the sum, 15 is a range interior, 100 is a midpoint: all invented.
  const bad = verifyChartValues({ narration, chartValues: [200, 15, 100, Number.NaN] });
  assert.equal(bad.ok, false); assert.equal(bad.invented.length, 4);
  assert.ok(bad.verdicts.every((v) => v.status === 'invented' || v.status === 'invalid'));
  // Range bounds themselves are literal, but warned as bound-as-exact.
  const bound = verifyChartValues({ narration, chartValues: [{ value: 20, unit: 'km' }] });
  assert.equal(bound.ok, true); assert.ok(bound.verdicts[0].warnings.some((w) => w.includes('range bound')));
});

test('chart integrity: unit conversion is exact, unit invention is not', () => {
  const narration = 'The road is 2 km and cost ₹5 lakh.';
  assert.equal(verifyChartValues({ narration, chartValues: [{ value: 2000, unit: 'm' }] }).ok, true);
  assert.equal(verifyChartValues({ narration, chartValues: [{ value: 500000, unit: 'rupees' }] }).ok, true);
  assert.equal(verifyChartValues({ narration, chartValues: [{ value: 5, unit: 'lakh rupees' }] }).ok, true);
  assert.equal(verifyChartValues({ narration, chartValues: [{ value: 2, unit: 'm' }] }).ok, false);
  assert.equal(verifyChartValues({ narration, chartValues: [{ value: 5, unit: 'rupees' }] }).ok, false);
  // A unit asserted by the chart but stated nowhere in the narration fails.
  assert.equal(verifyChartValues({ narration: 'It rose by 50.', chartValues: [{ value: 50, unit: '%' }] }).ok, false);
  // Approximate source carries a ~ warning; rounding needs explicit tolerance.
  const approx = verifyChartValues({ narration: 'about 10 km', chartValues: [{ value: 10, unit: 'km' }] });
  assert.ok(approx.verdicts[0].warnings.some((w) => w.includes('~')));
  assert.equal(verifyChartValues({ narration: '33.33 percent', chartValues: [33.3] }).ok, false);
  assert.equal(verifyChartValues({ narration: '33.33 percent', chartValues: [33.3], relativeTolerance: 0.01 }).ok, true);
  // One-to-one consumption catches a duplicated bar from a single mention.
  assert.equal(verifyChartValues({ narration: '10 km', chartValues: [10, 10] }).ok, true);
  assert.equal(verifyChartValues({ narration: '10 km', chartValues: [10, 10], consumeMatches: true }).ok, false);
  assert.equal(canonicalUnit('কিমি'), 'km');
  assert.deepEqual(normalizeValue(2, 'km'), { value: 2000, baseUnit: 'm', canonicalUnit: 'km' });
});

test('attribution: only supplied or stated sources, missing source flagged', () => {
  assert.deepEqual(decideSourceAttribution({ source: 'Census 2011', hasChart: true }).line, 'Source: Census 2011');
  const missing = decideSourceAttribution({ hasChart: true });
  assert.equal(missing.show, false); assert.equal(missing.line, null); assert.equal(missing.missingSource, true);
  assert.equal(decideSourceAttribution({ source: 'Census 2011' }).show, false); // no evidence, no line
  assert.equal(extractSourceAttribution('Rain fell. Source: IMD district data. More.'), 'IMD district data');
  assert.equal(decideSourceAttribution({ narration: 'Data. সূত্র: জনগণনা ২০১১।', hasGeo: true }).line,
    'Source: জনগণনা ২০১১');
  assert.equal(extractSourceAttribution('according to officials, rain fell'), null); // not an explicit source
});

test('fairness: same unit/baseline/time passes; mismatches fail', () => {
  const fair = auditComparisonFairness([
    { label: 'A', value: 10, unit: 'percent', baseline: '2011 = 100', time: '2020' },
    { label: 'B', value: 12, unit: '%', baseline: '2011 = 100', time: 2020 },
  ]);
  assert.equal(fair.fair, true); assert.equal(fair.commonUnit, 'percent');
  assert.equal(fair.commonBaseline, '2011 = 100'); assert.equal(fair.commonTime, '2020');

  const mixed = auditComparisonFairness([
    { label: 'A', value: 10, unit: 'rupees', baseline: '2011 = 100', time: '2020' },
    { label: 'B', value: 12, unit: 'dollars', baseline: '2020 = 100', time: '2021' },
  ]);
  assert.equal(mixed.fair, false);
  assert.deepEqual(mixed.issues.filter((i) => i.severity === 'error').map((i) => i.code).sort(),
    ['different-baseline', 'different-time', 'mixed-units']);

  // Convertible units are fair only after normalisation.
  const conv = auditComparisonFairness([
    { label: 'A', value: 1, unit: 'km', baseline: 'x', time: '2020' },
    { label: 'B', value: 500, unit: 'm', baseline: 'x', time: '2020' },
  ]);
  assert.equal(conv.fair, true); assert.equal(conv.commonUnit, 'm');
  assert.deepEqual(conv.normalized.map((n) => n.value), [1000, 500]);
  assert.ok(conv.issues.some((i) => i.code === 'unit-conversion-required'));

  const unknown = auditComparisonFairness([{ label: 'A', value: 1 }, { label: 'B', value: 2 }]);
  assert.equal(unknown.fair, true); // warnings only
  assert.ok(unknown.issues.length >= 2);
  assert.equal(auditComparisonFairness([{ label: 'A', value: 1 }, { label: 'B', value: 2 }], { strict: true }).fair, false);
  assert.equal(auditComparisonFairness([{ label: 'A', value: 1 }]).fair, false);
});

test('geo: literal places only; kind from kind/values/order/coords', () => {
  const narration = 'India and Japan signed it; the road from Kolkata to Delhi opened.';
  const choropleth = decideGeo({ narration, places: [
    { name: 'India', kind: 'country', value: 10 }, { name: 'Japan', kind: 'country', value: 20 },
    { name: 'Brazil', kind: 'country', value: 30 },
  ] });
  // Brazil is not literally named; 10/20 are not in this narration either.
  assert.equal(choropleth.excluded[0].name, 'Brazil');
  assert.equal(choropleth.kind, 'highlight'); assert.equal(choropleth.suggestedKind, 'highlight');
  assert.ok(choropleth.issues.some((i) => i.includes('not literal')));

  const withValues = decideGeo({ narration: 'India had 10 units and Japan had 20 units.', places: [
    { name: 'India', kind: 'country', value: 10 }, { name: 'Japan', kind: 'country', value: 20 }] });
  assert.equal(withValues.kind, 'choropleth');
  assert.equal(withValues.centerLon, null); assert.equal(withValues.zoom, null); // no coords, none invented

  const route = decideGeo({ narration, ordered: true, places: [
    { name: 'Kolkata', kind: 'city', lon: 88.36, lat: 22.57 },
    { name: 'Delhi', kind: 'city', lon: 77.21, lat: 28.61 }] });
  assert.equal(route.kind, 'route'); assert.equal(route.segments.length, 1);
  assert.ok(Math.abs((route.centerLon ?? 0) - 82.785) < 1e-9);
  assert.ok((route.zoom ?? 0) >= 1 && (route.zoom ?? 0) <= 6);

  const markers = decideGeo({ narration, places: [
    { name: 'Kolkata', kind: 'city', lon: 88.36, lat: 22.57 },
    { name: 'Delhi', kind: 'city', lon: 77.21, lat: 28.61 }] });
  assert.equal(markers.kind, 'markers');

  // Requested kind unsupported by literal evidence -> none + suggestion.
  const infeasible = decideGeo({ narration, intent: 'choropleth', places: [
    { name: 'Kolkata', kind: 'city', lon: 88.36, lat: 22.57 }] });
  assert.equal(infeasible.kind, 'none'); assert.equal(infeasible.suggestedKind, 'markers');

  // No narration: unattested places are excluded, attested ones used.
  const attested = decideGeo({ places: [
    { name: 'India', kind: 'country' }, { name: 'Japan', kind: 'country', literal: true }] });
  assert.deepEqual(attested.places.map((p) => p.name), ['Japan']);
  assert.equal(attested.kind, 'highlight');

  const invalid = decideGeo({ narration: 'Kolkata and Delhi', places: [
    { name: 'Kolkata', lon: 200, lat: 22 }, { name: 'Delhi', lon: 77, lat: 28 }] });
  assert.deepEqual(invalid.places.map((p) => p.name), ['Delhi']);
  assert.equal(decideGeo({ narration: 'nothing named', places: [{ name: 'India', kind: 'country' }] }).kind, 'none');
});

test('geo bounds: antimeridian-safe minimal arc, centre and zoom', () => {
  const b = geoBounds([[170, 20], [-170, 30]]);
  assert.ok(b); assert.equal(b.spanLon, 20); assert.equal(b.west, 170);
  assert.equal(b.east, 190); assert.equal(b.eastNormalized, -170);
  assert.equal(b.crossesAntimeridian, true); assert.equal(b.spanLat, 10);

  const plain = geoBounds([[70, 10], [90, 30], [80, 20]]);
  assert.ok(plain); assert.equal(plain.spanLon, 20); assert.equal(plain.crossesAntimeridian, false);
  assert.equal(geoBounds([[200, 0]]), null);
  assert.equal(geoBounds([]), null);

  const decision = decideGeo({ narration: 'Suva to Apia', ordered: true, places: [
    { name: 'Suva', kind: 'city', lon: 178.44, lat: -18.14 },
    { name: 'Apia', kind: 'city', lon: -171.75, lat: -13.83 }] });
  assert.equal(decision.kind, 'route');
  assert.ok(Math.abs((decision.bounds?.spanLon ?? 0) - 9.81) < 1e-9);
  assert.equal(decision.segments[0].crossesAntimeridian, true);
  assert.ok(Math.abs(decision.segments[0].deltaLon - 9.81) < 1e-9);
  assert.ok(Math.abs(Math.abs(decision.centerLon ?? 0) - 176.655) < 1e-9 || (decision.centerLon ?? 0) < -170);

  const single = decideGeo({ narration: 'Kolkata', places: [{ name: 'Kolkata', lon: 88.36, lat: 22.57 }] });
  assert.equal(single.kind, 'markers'); assert.equal(single.zoom, 6);
  assert.equal(single.centerLon, 88.36); assert.equal(single.bounds?.spanLon, 0);
});

test('auditEvidence aggregates without inventing anything', () => {
  const audit = auditEvidence({
    narration: 'India recorded about 10 percent and Japan 20 percent. Source: Example dataset.',
    chartValues: [{ label: 'India', value: 10, unit: '%' }, { label: 'Japan', value: 25, unit: '%' }],
    comparison: [
      { label: 'India', value: 10, unit: '%', baseline: '2011 = 100', time: '2020' },
      { label: 'Japan', value: 20, unit: '%', baseline: '2011 = 100', time: '2020' }],
    places: [{ name: 'India', kind: 'country', value: 10 }, { name: 'Japan', kind: 'country', value: 20 }],
  });
  assert.equal(audit.ok, false); // 25 was invented
  assert.equal(audit.chart?.invented[0].value, 25);
  assert.equal(audit.attribution.line, 'Source: Example dataset');
  assert.equal(audit.fairness?.fair, true);
  assert.equal(audit.geo?.kind, 'choropleth');
  assert.ok(audit.uncertainty.some((u) => u.display === '~10%'));
  assert.ok(audit.issues.some((i) => i.includes('invented chart value')));
});
