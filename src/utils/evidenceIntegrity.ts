/**
 * Evidence integrity / QC intelligence.
 *
 * Pure and deterministic. HARD RULE: nothing here invents data, places,
 * sources, margins, exchange rates or coordinates. A value is usable only
 * when it is literally present in the narration or in a supplied dataset;
 * a place is usable only when it is literally named (or explicitly
 * attested literal by the caller when no narration is supplied); a source
 * line is produced only from a supplied / explicitly stated source.
 * Derived figures (sums, differences, percentages of a range, fractions)
 * are therefore flagged, not silently accepted.
 */

// ---------------------------------------------------------------- digits --
const DIGIT_CLASS = '[0-9\\u09E6-\\u09EF\\u0966-\\u096F]'; // ASCII, Bengali, Devanagari
/** Normalise Bengali (০-৯) and Devanagari (०-९) digits to ASCII. */
export function normalizeDigits(text: string): string {
  return text.replace(/[\u09E6-\u09EF\u0966-\u096F]/g, (ch) => {
    const code = ch.codePointAt(0) ?? 48;
    const base = code >= 0x09e6 && code <= 0x09ef ? 0x09e6 : 0x0966;
    return String(code - base);
  });
}

// ----------------------------------------------------------------- units --
export interface UnitInfo {
  /** Canonical unit name, e.g. 'km', 'percent', 'rupee'. */
  canonical: string;
  /** Convertible family ('length' | 'mass' | 'volume'), if any. */
  family: string | null;
  /** Multiply a value in this unit by this to get `baseUnit`. */
  factorToBase: number;
  baseUnit: string;
}
interface UnitDef extends UnitInfo { aliases: string[] }
const U = (canonical: string, aliases: string[], family: string | null = null,
  factorToBase = 1, baseUnit = canonical): UnitDef =>
  ({ canonical, aliases, family, factorToBase, baseUnit });

const UNIT_DEFS: UnitDef[] = [
  U('percent', ['%', 'percent', 'per cent', 'শতাংশ', 'प्रतिशत', 'फ़ीसदी', 'फीसदी']),
  U('km', ['km', 'kilometre', 'kilometres', 'kilometer', 'kilometers', 'কিলোমিটার', 'কিমি', 'किलोमीटर', 'किमी'], 'length', 1000, 'm'),
  U('cm', ['cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters', 'সেন্টিমিটার', 'सेंटीमीटर'], 'length', 0.01, 'm'),
  U('mm', ['mm', 'millimetre', 'millimetres', 'millimeter', 'millimeters', 'মিলিমিটার', 'मिलीमीटर'], 'length', 0.001, 'm'),
  U('m', ['m', 'metre', 'metres', 'meter', 'meters', 'মিটার', 'मीटर'], 'length', 1, 'm'),
  U('kg', ['kg', 'kilogram', 'kilograms', 'কিলোগ্রাম', 'কেজি', 'किलोग्राम', 'किलो'], 'mass', 1000, 'g'),
  U('tonne', ['tonne', 'tonnes', 'ton', 'tons', 'টন', 'टन'], 'mass', 1_000_000, 'g'),
  U('g', ['g', 'gram', 'grams', 'গ্রাম', 'ग्राम'], 'mass', 1, 'g'),
  U('litre', ['litre', 'litres', 'liter', 'liters', 'লিটার', 'लीटर'], 'volume', 1000, 'ml'),
  U('ml', ['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'মিলিলিটার', 'मिलीलीटर'], 'volume', 1, 'ml'),
  U('hectare', ['hectare', 'hectares', 'হেক্টর', 'हेक्टेयर']),
  U('acre', ['acre', 'acres', 'একর', 'एकड़']),
  U('sq-km', ['sq km', 'square kilometre', 'square kilometres', 'square kilometer', 'square kilometers', 'বর্গকিলোমিটার', 'वर्ग किलोमीटर']),
  U('rupee', ['rupee', 'rupees', 'rs', 'rs.', 'টাকা', 'रुपये', 'रुपया', 'रुपए']),
  U('dollar', ['dollar', 'dollars', 'usd', 'ডলার', 'डॉलर']),
  U('euro', ['euro', 'euros', 'eur', 'ইউরো', 'यूरो']),
  U('people', ['people', 'person', 'persons', 'জন', 'लोग', 'व्यक्ति']),
  U('household', ['household', 'households', 'পরিবার', 'परिवार']),
  U('year', ['year', 'years', 'বছর', 'साल', 'वर्ष']),
  U('month', ['month', 'months', 'মাস', 'महीने', 'महीना', 'माह']),
  U('day', ['day', 'days', 'দিন', 'दिन']),
  U('hour', ['hour', 'hours', 'ঘণ্টা', 'घंटे', 'घंटा']),
  U('minute', ['minute', 'minutes', 'মিনিট', 'मिनट']),
  U('second', ['second', 'seconds', 'সেকেন্ড', 'सेकंड']),
  U('celsius', ['°c', 'celsius', 'ডিগ্রি সেলসিয়াস', 'डिग्री सेल्सियस']),
];
const ALIAS_TO_UNIT = new Map<string, UnitDef>();
for (const def of UNIT_DEFS) for (const a of def.aliases) ALIAS_TO_UNIT.set(a.toLowerCase(), def);

/** Scale words multiply the written number; they are not a unit by themselves. */
export const SCALE_WORDS: Readonly<Record<string, number>> = {
  thousand: 1e3, 'হাজার': 1e3, 'हज़ार': 1e3, 'हजार': 1e3,
  lakh: 1e5, 'লক্ষ': 1e5, 'লাখ': 1e5, 'लाख': 1e5,
  million: 1e6, 'মিলিয়ন': 1e6, 'मिलियन': 1e6,
  crore: 1e7, 'কোটি': 1e7, 'करोड़': 1e7,
  billion: 1e9, 'বিলিয়ন': 1e9, 'बिलियन': 1e9,
  trillion: 1e12, 'ট্রিলিয়ন': 1e12, 'ट्रिलियन': 1e12,
};
const CURRENCY_PREFIX: Readonly<Record<string, string>> = { '₹': 'rupee', $: 'dollar', '€': 'euro', '£': 'pound-sterling' };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const byLengthDesc = (a: string, b: string) => b.length - a.length;
const UNIT_ALT = [...ALIAS_TO_UNIT.keys()].sort(byLengthDesc).map(esc).join('|');
const SCALE_ALT = Object.keys(SCALE_WORDS).sort(byLengthDesc).map(esc).join('|');
const NOT_LETTER_BEFORE = '(?<![\\p{L}\\p{N}])';
const NOT_LETTER_AFTER = '(?![\\p{L}\\p{N}])';

/** Canonicalise a free-form unit ('Kilometres', 'কিমি', '%') or return null. */
export function canonicalUnit(unit: string | null | undefined): string | null {
  if (!unit) return null;
  const key = unit.trim().toLowerCase().replace(/\s+/g, ' ');
  if (CURRENCY_PREFIX[key]) return CURRENCY_PREFIX[key];
  return ALIAS_TO_UNIT.get(key)?.canonical ?? (key || null);
}
export function unitInfo(unit: string | null | undefined): UnitInfo | null {
  const canonical = canonicalUnit(unit);
  if (!canonical) return null;
  const def = UNIT_DEFS.find((d) => d.canonical === canonical);
  return def ? { canonical: def.canonical, family: def.family, factorToBase: def.factorToBase, baseUnit: def.baseUnit }
    : { canonical, family: null, factorToBase: 1, baseUnit: canonical };
}

/**
 * Normalise `value` in `unit` to a comparable base. Handles compound scale
 * units ('lakh rupees', 'crore') and convertible families (km→m, kg→g).
 * Non-convertible units (currencies, percent) keep their own base — no
 * exchange rate or fraction conversion is ever invented.
 */
export function normalizeValue(value: number, unit?: string | null):
  { value: number; baseUnit: string | null; canonicalUnit: string | null } {
  if (!unit?.trim()) return { value, baseUnit: null, canonicalUnit: null };
  const parts = unit.trim().toLowerCase().replace(/\s+/g, ' ').split(' ');
  let scale = 1; let rest = parts.join(' ');
  if (parts.length > 1 && SCALE_WORDS[parts[0]] !== undefined) {
    scale = SCALE_WORDS[parts[0]]; rest = parts.slice(1).join(' ');
  } else if (parts.length === 1 && SCALE_WORDS[parts[0]] !== undefined) {
    return { value: value * SCALE_WORDS[parts[0]], baseUnit: null, canonicalUnit: parts[0] };
  }
  const info = unitInfo(rest);
  if (!info) return { value: value * scale, baseUnit: null, canonicalUnit: null };
  return { value: value * scale * info.factorToBase, baseUnit: info.baseUnit, canonicalUnit: info.canonical };
}

// ------------------------------------------------------------- extraction --
export type Qualifier = 'exact' | 'approx' | 'at-least' | 'at-most' | 'over' | 'under';
export const APPROX_WORDS = ['about', 'around', 'approximately', 'approx', 'approx.', 'nearly', 'almost',
  'roughly', 'প্রায়', 'আনুমানিক', 'लगभग', 'करीब', 'तकरीबन'] as const;
const QUALIFIER_WORDS: ReadonlyArray<readonly [Qualifier, string]> = [
  ['at-least', 'at least'], ['at-least', 'কমপক্ষে'], ['at-least', 'অন্তত'], ['at-least', 'कम से कम'],
  ['at-most', 'at most'], ['at-most', 'up to'], ['at-most', 'সর্বোচ্চ'], ['at-most', 'अधिकतम'],
  ['over', 'more than'], ['over', 'over'], ['over', 'এর বেশি'], ['over', 'से अधिक'], ['over', 'से ज़्यादा'],
  ['under', 'less than'], ['under', 'under'], ['under', 'এর কম'], ['under', 'से कम'],
  ...APPROX_WORDS.map((w) => ['approx', w] as const),
];
const QUALIFIER_ALT = [...QUALIFIER_WORDS].sort((a, b) => b[1].length - a[1].length)
  .map(([, w]) => esc(w)).join('|');

export interface LiteralNumber {
  /** Exact matched text from the narration. */
  raw: string;
  /** Start/end offsets (JS string indices) in the narration. */
  index: number; end: number;
  kind: 'single' | 'range';
  /** Number as written (before scale), ASCII-normalised. Low bound for a range. */
  numericValue: number;
  /** numericValue × scale. Low bound for a range. */
  value: number;
  /** High bound of a range (× scale); null for a single value. Never expanded (2020–21 stays 21). */
  valueHigh: number | null;
  scale: number;
  scaleWord: string | null;
  /** Canonical unit or null when the narration states none. */
  unit: string | null;
  /** value converted to the family base unit (km→m); equals value otherwise. */
  baseValue: number; baseValueHigh: number | null; baseUnit: string | null;
  qualifier: Qualifier;
  approximate: boolean;
  /** Integer 1000–2999 with no unit/scale: probably a year, still literal. */
  yearLike: boolean;
}

const NUM = `-?${DIGIT_CLASS}+(?:,${DIGIT_CLASS}+)*(?:\\.${DIGIT_CLASS}+)?`;
const LITERAL_RE = new RegExp(
  `${NOT_LETTER_BEFORE}` +
  `(?:(?<qual>${QUALIFIER_ALT}|~|≈)\\s*)?` +
  `(?<currency>[₹$€£])?\\s*` +
  `(?<num>${NUM})` +
  // Range branch first: optional groups alone would never backtrack to
  // extend '10 km' into the range '10 km to 20 km'.
  `(?:(?:\\s*(?<scaleBefore>${SCALE_ALT})${NOT_LETTER_AFTER})?` +
  `(?:\\s*(?<unitBefore>${UNIT_ALT})${NOT_LETTER_AFTER})?` +
  `\\s*(?:–|—|-|\\bto\\b|থেকে|से)\\s*(?<numHigh>${NUM})` +
  `(?:\\s*(?<scaleR>${SCALE_ALT})${NOT_LETTER_AFTER})?` +
  `(?:\\s*(?<unitR>${UNIT_ALT})${NOT_LETTER_AFTER})?` +
  `|(?:\\s*(?<scale>${SCALE_ALT})${NOT_LETTER_AFTER})?` +
  `(?:\\s*(?<unit>${UNIT_ALT})${NOT_LETTER_AFTER})?)?` +
  `(?:\\s+(?<postApprox>প্রায়)${NOT_LETTER_AFTER})?`,
  'giu',
);

const parseNum = (s: string) => Number(normalizeDigits(s).replace(/,/g, ''));

/**
 * Extract every literal number (with unit, scale, qualifier and range) from
 * narration in English / Bengali / Hindi digits. Word-numbers are NOT parsed
 * (only digits), and no value is derived: '10–20' yields bounds 10 and 20,
 * never a midpoint.
 */
export function extractLiteralNumbers(narration: string): LiteralNumber[] {
  if (!narration) return [];
  // Normalise 'between A and B' to 'A – B' in a same-length copy so the
  // range alternative matches and offsets/raw slices stay valid.
  const betweenRe = new RegExp(`\\bbetween(\\s+${NUM}(?:\\s*(?:${SCALE_ALT}|${UNIT_ALT}))?\\s+)and(\\s+)`, 'giu');
  const text = narration.replace(betweenRe,
    (_m, mid: string, sp: string) => ' '.repeat(7) + mid + ' \u2013 ' + sp);
  const out: LiteralNumber[] = [];
  for (const m of text.matchAll(LITERAL_RE)) {
    const g = m.groups ?? {};
    if (!g.num) continue;
    // A bare '-' range whose high side was swallowed as a negative single is
    // impossible here (range alternative is tried first); guard NaN anyway.
    const numericValue = parseNum(g.num);
    if (!Number.isFinite(numericValue)) continue;
    const scaleWordRaw = g.scaleR ?? g.scale ?? g.scaleBefore;
    const scaleWord = scaleWordRaw ? scaleWordRaw.toLowerCase() : null;
    const scale = scaleWord ? (SCALE_WORDS[scaleWord] ?? 1) : 1;
    const unit = canonicalUnit(g.unitR ?? g.unit ?? g.unitBefore) ?? (g.currency ? CURRENCY_PREFIX[g.currency] : null);
    const info = unitInfo(unit);
    const factor = info?.factorToBase ?? 1;
    const value = numericValue * scale;
    const numericHigh = g.numHigh !== undefined ? parseNum(g.numHigh) : null;
    const valueHigh = numericHigh !== null && Number.isFinite(numericHigh) ? numericHigh * scale : null;
    let qualifier: Qualifier = 'exact';
    if (g.qual) {
      const q = g.qual.toLowerCase();
      qualifier = q === '~' || q === '≈' ? 'approx'
        : (QUALIFIER_WORDS.find(([, w]) => w === q)?.[0] ?? 'exact');
    }
    if (g.postApprox && qualifier === 'exact') qualifier = 'approx';
    const raw = narration.slice(m.index, m.index + m[0].length);
    out.push({
      raw, index: m.index, end: m.index + m[0].length,
      kind: valueHigh !== null ? 'range' : 'single',
      numericValue, value, valueHigh, scale, scaleWord, unit,
      baseValue: value * factor,
      baseValueHigh: valueHigh !== null ? valueHigh * factor : null,
      baseUnit: info?.baseUnit ?? null,
      qualifier, approximate: qualifier === 'approx',
      yearLike: unit === null && scale === 1 && valueHigh === null
        && Number.isInteger(value) && value >= 1000 && value <= 2999,
    });
  }
  return out;
}

// ------------------------------------------------------- uncertainty text --
const QUALIFIER_MARKER: Record<Qualifier, string> = {
  exact: '', approx: '~', 'at-least': '≥', 'at-most': '≤', over: '>', under: '<',
};
const fmtNum = (v: number) => {
  if (!Number.isFinite(v)) return String(v);
  const s = String(Math.round(v * 1e10) / 1e10);
  return s;
};
const unitSuffix = (unit: string | null) =>
  !unit ? '' : unit === 'percent' ? '%' : ` ${unit}`;

/**
 * Display expression for a literal: '~10 km', '10–20 km', '≥5 lakh'-style
 * (scaled value shown, e.g. '≥500000 rupee' unless `asWritten`). An
 * approximate word becomes a '~' marker only — no ± margin is invented.
 */
export function uncertaintyExpression(
  lit: Pick<LiteralNumber, 'value' | 'valueHigh' | 'unit' | 'qualifier' | 'numericValue' | 'scaleWord'>,
  opts: { asWritten?: boolean } = {},
): string {
  const marker = QUALIFIER_MARKER[lit.qualifier];
  if (opts.asWritten) {
    const high = lit.valueHigh !== null
      ? `–${fmtNum(lit.valueHigh / (lit.scaleWord ? SCALE_WORDS[lit.scaleWord] ?? 1 : 1))}` : '';
    const scale = lit.scaleWord ? ` ${lit.scaleWord}` : '';
    return `${marker}${fmtNum(lit.numericValue)}${high}${scale}${unitSuffix(lit.unit)}`;
  }
  const high = lit.valueHigh !== null ? `–${fmtNum(lit.valueHigh)}` : '';
  return `${marker}${fmtNum(lit.value)}${high}${unitSuffix(lit.unit)}`;
}
/** Uncertainty expressions for every literal in a narration, in order. */
export function uncertaintyExpressions(narration: string, opts?: { asWritten?: boolean }):
  Array<{ literal: LiteralNumber; display: string }> {
  return extractLiteralNumbers(narration).map((literal) => ({
    literal, display: uncertaintyExpression(literal, opts),
  }));
}

// --------------------------------------------------------- chart integrity --
export interface ChartValue { label?: string; value: number; unit?: string | null }
export interface DatasetValue { label?: string; value: number; unit?: string | null }
export interface ChartValueVerdict {
  chart: ChartValue;
  status: 'literal' | 'dataset' | 'literal+dataset' | 'invented' | 'invalid';
  /** Human-readable provenance; for invented values, why it failed. */
  detail: string;
  warnings: string[];
}
export interface ChartIntegrity {
  ok: boolean;
  verdicts: ChartValueVerdict[];
  invented: ChartValue[];
  literals: LiteralNumber[];
}
const close = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Verify every chart value is a subset member of the literal narration
 * values ∪ supplied dataset values (unit-normalised, so 2 km ≡ 2000 m and
 * 5 lakh rupees ≡ 500000 rupees). Anything else — including range
 * interiors, midpoints, sums and percent-changes — is flagged invented.
 * `relativeTolerance` defaults to exact (1e-9); pass e.g. 0.005 only when
 * the caller deliberately accepts rounding. `consumeMatches` additionally
 * requires one source occurrence per chart occurrence.
 */
export function verifyChartValues(input: {
  narration?: string;
  literals?: LiteralNumber[];
  datasetValues?: Array<number | DatasetValue>;
  chartValues: Array<number | ChartValue>;
  relativeTolerance?: number;
  consumeMatches?: boolean;
}): ChartIntegrity {
  const literals = input.literals ?? extractLiteralNumbers(input.narration ?? '');
  const tol = input.relativeTolerance ?? 1e-9;
  interface Source { baseValue: number; baseUnit: string | null; origin: 'literal' | 'dataset'; note: string; used: boolean }
  const sources: Source[] = [];
  for (const lit of literals) {
    const bounds: Array<[number, number, string]> = [[lit.baseValue, lit.value,
      lit.kind === 'range' ? `low bound of literal range "${lit.raw.trim()}"` : `literal "${lit.raw.trim()}"`]];
    if (lit.baseValueHigh !== null && lit.valueHigh !== null) bounds.push([lit.baseValueHigh, lit.valueHigh,
      `high bound of literal range "${lit.raw.trim()}"`]);
    for (const [base, asWritten, note] of bounds) {
      sources.push({ baseValue: base, baseUnit: lit.baseUnit, origin: 'literal', used: false, note });
      // As-written representation (2 for "2 km") vouches only for a unitless
      // chart value or one stating that same unit — never for 2 m.
      if (asWritten !== base) sources.push({ baseValue: asWritten, baseUnit: lit.unit,
        origin: 'literal', used: false, note: `${note} (as written)` });
    }
  }
  for (const d of input.datasetValues ?? []) {
    const entry: DatasetValue = typeof d === 'number' ? { value: d } : d;
    if (!Number.isFinite(entry.value)) continue;
    const n = normalizeValue(entry.value, entry.unit);
    const note = entry.label ? `dataset "${entry.label}"` : 'dataset value';
    sources.push({ baseValue: n.value, baseUnit: n.baseUnit, origin: 'dataset', used: false, note });
    if (entry.value !== n.value) sources.push({ baseValue: entry.value,
      baseUnit: canonicalUnit(entry.unit), origin: 'dataset', used: false, note: `${note} (as supplied)` });
  }

  const verdicts: ChartValueVerdict[] = [];
  const invented: ChartValue[] = [];
  for (const c of input.chartValues) {
    const chart: ChartValue = typeof c === 'number' ? { value: c } : c;
    if (!Number.isFinite(chart.value)) {
      verdicts.push({ chart, status: 'invalid', detail: 'non-finite chart value', warnings: [] });
      invented.push(chart); continue;
    }
    const n = normalizeValue(chart.value, chart.unit);
    // Units must agree when the chart states one: a unitless source cannot
    // vouch for a unit the chart asserts. A unitless chart value (axis unit
    // carried elsewhere) may match a unit-bearing literal numerically.
    const usable = sources.filter((s) => close(s.baseValue, n.value, tol)
      && (n.baseUnit === null || s.baseUnit === n.baseUnit)
      && !(input.consumeMatches && s.used));
    if (!usable.length) {
      const unitNote = chart.unit ? ` ${chart.unit}` : '';
      verdicts.push({ chart, status: 'invented', warnings: [],
        detail: `${chart.value}${unitNote} is not a literal narration value or a supplied dataset value` });
      invented.push(chart); continue;
    }
    if (input.consumeMatches) usable[0].used = true;
    const origins = new Set(usable.map((s) => s.origin));
    const status = origins.size > 1 ? 'literal+dataset'
      : origins.has('literal') ? 'literal' as const : 'dataset' as const;
    const warnings: string[] = [];
    const litMatch = literals.find((l) => [l.baseValue, l.value, l.baseValueHigh, l.valueHigh]
      .some((v) => v !== null && close(v, n.value, tol)));
    if (litMatch?.approximate) warnings.push(`source literal is approximate — display with ~ (${uncertaintyExpression(litMatch, { asWritten: true })})`);
    if (litMatch?.kind === 'range') warnings.push('chart uses a range bound as an exact value');
    if (litMatch && litMatch.qualifier !== 'exact' && !litMatch.approximate)
      warnings.push(`source literal is qualified (${litMatch.qualifier}) — keep the qualifier on screen`);
    verdicts.push({ chart, status, detail: usable.map((s) => s.note).join('; '), warnings });
  }
  return { ok: invented.length === 0, verdicts, invented, literals };
}

// ------------------------------------------------------------ attribution --
/** Explicit 'Source: …' / 'সূত্র: …' / 'स्रोत: …' stated in the narration, verbatim. */
export function extractSourceAttribution(narration: string): string | null {
  const m = /(?:^|[.!?।\n]\s*)(?:source|সূত্র|स्रोत)\s*[:：]\s*([^\n.!?।]+)/i.exec(narration ?? '');
  const source = m?.[1]?.trim().replace(/\s+/g, ' ');
  return source ? source.slice(0, 160) : null;
}
export interface AttributionDecision {
  show: boolean;
  /** 'Source: X' built only from a supplied/stated source, else null. */
  line: string | null;
  placement: 'footer' | 'none';
  missingSource: boolean;
  reason: string;
}
/**
 * Decide the source-attribution line. Never fabricates a source: evidence
 * without a supplied/stated source yields `missingSource: true` and no line
 * (the caller must ask for / supply one), and no evidence means no line.
 */
export function decideSourceAttribution(input: {
  source?: string | null;
  narration?: string;
  hasChart?: boolean;
  hasGeo?: boolean;
  hasDataset?: boolean;
  /** Show the line even without chart/geo/dataset evidence. */
  alwaysShow?: boolean;
}): AttributionDecision {
  const source = (input.source?.trim() || extractSourceAttribution(input.narration ?? '') || '')
    .replace(/\s+/g, ' ').replace(/[.।\s]+$/, '').slice(0, 160);
  const hasEvidence = Boolean(input.hasChart || input.hasGeo || input.hasDataset);
  if (!hasEvidence && !input.alwaysShow)
    return { show: false, line: null, placement: 'none', missingSource: false,
      reason: 'no chart, geo or dataset evidence to attribute' };
  if (!source)
    return { show: false, line: null, placement: 'none', missingSource: true,
      reason: 'evidence present but no source supplied or stated — do not invent one' };
  return { show: true, line: `Source: ${source}`, placement: 'footer', missingSource: false,
    reason: input.source?.trim() ? 'supplied source' : 'source stated in narration' };
}

// ------------------------------------------------------- comparison audit --
export interface ComparisonEntry {
  label: string; value: number; unit?: string | null;
  /** Index/base definition, e.g. '2011 = 100' or 2011. */
  baseline?: string | number | null;
  /** Time period, e.g. '2020', '2020-21', 2020. */
  time?: string | number | null;
}
export interface FairnessIssue { code: string; severity: 'error' | 'warning'; message: string; labels: string[] }
export interface ComparisonFairness {
  fair: boolean;
  issues: FairnessIssue[];
  commonUnit: string | null;
  commonBaseline: string | null;
  commonTime: string | null;
  /** Values normalised to the common base unit (only where convertible). */
  normalized: Array<{ label: string; value: number; baseUnit: string | null; converted: boolean }>;
}
const normMeta = (v: string | number | null | undefined) =>
  v === null || v === undefined || String(v).trim() === '' ? null
    : String(v).trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Audit whether comparison entries may fairly share one chart: same (or
 * unit-convertible) unit, same baseline, same time period. Different
 * currencies are unfair — no exchange rate is invented. Missing metadata
 * is a warning, or an error with `strict: true`.
 */
export function auditComparisonFairness(entries: ComparisonEntry[],
  opts: { strict?: boolean } = {}): ComparisonFairness {
  const issues: FairnessIssue[] = [];
  const missingSeverity = opts.strict ? 'error' as const : 'warning' as const;
  const normalized = entries.map((e) => {
    const n = normalizeValue(e.value, e.unit);
    return { label: e.label, value: n.value, baseUnit: n.baseUnit,
      converted: n.baseUnit !== null && canonicalUnit(e.unit) !== n.baseUnit };
  });
  if (entries.length < 2)
    issues.push({ code: 'too-few-entries', severity: 'error',
      message: 'a comparison needs at least two entries', labels: entries.map((e) => e.label) });
  for (const e of entries) if (!Number.isFinite(e.value))
    issues.push({ code: 'non-finite-value', severity: 'error',
      message: `"${e.label}" has a non-finite value`, labels: [e.label] });

  const baseUnits = new Set(normalized.map((n) => n.baseUnit));
  const statedUnits = entries.filter((e) => e.unit?.trim());
  if (baseUnits.size > 1 && !(baseUnits.size === 2 && baseUnits.has(null)))
    issues.push({ code: 'mixed-units', severity: 'error',
      message: `entries use incompatible units: ${[...baseUnits].filter(Boolean).join(', ')}`,
      labels: entries.map((e) => e.label) });
  if (statedUnits.length > 0 && statedUnits.length < entries.length)
    issues.push({ code: 'missing-unit', severity: missingSeverity,
      message: 'some entries state a unit and others do not — sameness cannot be verified',
      labels: entries.filter((e) => !e.unit?.trim()).map((e) => e.label) });
  if (normalized.some((n) => n.converted) && !issues.some((i) => i.code === 'mixed-units'))
    issues.push({ code: 'unit-conversion-required', severity: 'warning',
      message: 'units differ but are convertible — chart the normalised values, not the raw ones',
      labels: normalized.filter((n) => n.converted).map((n) => n.label) });

  const auditMeta = (field: 'baseline' | 'time', code: string) => {
    const values = entries.map((e) => normMeta(e[field]));
    const present = new Set(values.filter(Boolean));
    if (present.size > 1)
      issues.push({ code: `different-${code}`, severity: 'error',
        message: `entries use different ${field}s: ${[...present].join(', ')}`,
        labels: entries.map((e) => e.label) });
    else if (present.size === 1 && values.some((v) => v === null))
      issues.push({ code: `missing-${code}`, severity: missingSeverity,
        message: `some entries state a ${field} and others do not`,
        labels: entries.filter((_, i) => values[i] === null).map((e) => e.label) });
    else if (present.size === 0 && entries.length >= 2)
      issues.push({ code: `missing-${code}`, severity: missingSeverity,
        message: `no entry states a ${field} — fairness cannot be verified`,
        labels: entries.map((e) => e.label) });
    return present.size === 1 ? [...present][0] : null;
  };
  const commonBaseline = auditMeta('baseline', 'baseline');
  const commonTime = auditMeta('time', 'time');
  const nonNullUnits = [...baseUnits].filter(Boolean) as string[];
  return {
    fair: !issues.some((i) => i.severity === 'error'),
    issues,
    commonUnit: nonNullUnits.length === 1 ? nonNullUnits[0] : null,
    commonBaseline, commonTime, normalized,
  };
}

// -------------------------------------------------------------------- geo --
export type GeoDecisionKind = 'highlight' | 'choropleth' | 'route' | 'markers' | 'none';
export interface GeoPlace {
  name: string;
  kind?: 'country' | 'region' | 'city' | 'point';
  lon?: number | null; lat?: number | null;
  value?: number | null; unit?: string | null;
  /** Caller attestation that this place is literally named; required when no narration is given. */
  literal?: boolean;
}
export interface GeoBounds {
  west: number; /** East may exceed 180 when the minimal arc crosses the antimeridian. */
  east: number; eastNormalized: number;
  south: number; north: number;
  spanLon: number; spanLat: number;
  crossesAntimeridian: boolean;
}
export interface GeoDecision {
  kind: GeoDecisionKind;
  /** Feasible kind under 'auto' rules when a requested kind is infeasible. */
  suggestedKind: GeoDecisionKind;
  /** Literal, valid places actually used, in supplied order. */
  places: GeoPlace[];
  /** Candidate places rejected as not literal / invalid / duplicate. */
  excluded: Array<{ name: string; reason: string }>;
  issues: string[];
  /** Exact data bounds from given coordinates only; null without coordinates. */
  bounds: GeoBounds | null;
  /** Padded view bounds used for centre/zoom. */
  viewBounds: GeoBounds | null;
  centerLon: number | null; centerLat: number | null;
  /** Deterministic zoom in [1, maxZoom]; null when no coordinates were given. */
  zoom: number | null;
  /** Consecutive route segments (route kind only), shortest longitude delta. */
  segments: Array<{ from: string; to: string; deltaLon: number; crossesAntimeridian: boolean }>;
}
const normLon = (lon: number) => ((lon + 540) % 360) - 180;
const roundGeo = (v: number) => Math.round(v * 1e10) / 1e10;

/** Minimal antimeridian-safe bounds for given [lon, lat] points. */
export function geoBounds(points: Array<readonly [number, number]>): GeoBounds | null {
  const valid = points.filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat)
    && Math.abs(lon) <= 180 && Math.abs(lat) <= 90);
  if (!valid.length) return null;
  const lons = valid.map(([lon]) => normLon(lon)).sort((a, b) => a - b);
  // Largest empty longitude gap is excluded; the covering arc is the rest.
  let largestGap = -1; let arcStart = lons[0];
  for (let i = 0; i < lons.length; i++) {
    const next = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360;
    const gap = next - lons[i];
    if (gap > largestGap) { largestGap = gap; arcStart = next; }
  }
  const spanLon = 360 - largestGap;
  const west = normLon(arcStart);
  const east = west + spanLon;
  const lats = valid.map(([, lat]) => lat);
  const south = Math.min(...lats); const north = Math.max(...lats);
  return { west: roundGeo(west), east: roundGeo(east), eastNormalized: roundGeo(normLon(east)),
    south, north, spanLon: roundGeo(spanLon), spanLat: roundGeo(north - south),
    crossesAntimeridian: east > 180 };
}

const hasCoords = (p: GeoPlace) => typeof p.lon === 'number' && typeof p.lat === 'number'
  && Number.isFinite(p.lon) && Number.isFinite(p.lat) && Math.abs(p.lon) <= 180 && Math.abs(p.lat) <= 90;
const isArea = (p: GeoPlace) => p.kind === 'country' || p.kind === 'region';
const nameInNarration = (name: string, narration: string) => {
  const escaped = esc(name.trim());
  return new RegExp(`${NOT_LETTER_BEFORE}${escaped}${NOT_LETTER_AFTER}`, 'iu').test(narration);
};

/**
 * Decide highlight / choropleth / route / markers from literal places only.
 * Places not literally named in the narration (or not attested literal when
 * no narration is supplied) are excluded and reported — never mapped.
 * Centre/zoom/bounds come solely from given coordinates; with none, they
 * are null rather than invented. Choropleth values, when a narration is
 * supplied, must also pass chart-integrity verification.
 */
export function decideGeo(input: {
  places: GeoPlace[];
  narration?: string;
  intent?: GeoDecisionKind | 'auto';
  /** Places are in travel order (enables route under 'auto'). */
  ordered?: boolean;
  datasetValues?: Array<number | DatasetValue>;
  paddingFraction?: number;
  maxZoom?: number;
}): GeoDecision {
  const issues: string[] = [];
  const excluded: GeoDecision['excluded'] = [];
  const seen = new Set<string>();
  const places: GeoPlace[] = [];
  for (const p of input.places) {
    const name = p.name?.trim();
    if (!name) { excluded.push({ name: String(p.name ?? ''), reason: 'empty place name' }); continue; }
    const literal = input.narration !== undefined
      ? nameInNarration(name, input.narration) : p.literal === true;
    if (!literal) {
      excluded.push({ name, reason: input.narration !== undefined
        ? 'not literally named in the narration' : 'not attested literal and no narration supplied' });
      continue;
    }
    if (seen.has(name.toLowerCase())) { excluded.push({ name, reason: 'duplicate place' }); continue; }
    if ((p.lon != null || p.lat != null) && !hasCoords(p)) {
      excluded.push({ name, reason: 'invalid or incomplete coordinates' }); continue;
    }
    seen.add(name.toLowerCase());
    places.push({ ...p, name });
  }
  if (excluded.length) issues.push(`${excluded.length} candidate place(s) excluded: `
    + excluded.map((e) => `${e.name} (${e.reason})`).join('; '));

  const withCoords = places.filter(hasCoords);
  const withValues = places.filter((p) => typeof p.value === 'number' && Number.isFinite(p.value));
  let valuesInvented = false;
  if (input.narration !== undefined && withValues.length) {
    const audit = verifyChartValues({ narration: input.narration, datasetValues: input.datasetValues,
      chartValues: withValues.map((p) => ({ label: p.name, value: p.value as number, unit: p.unit })) });
    if (!audit.ok) {
      valuesInvented = true;
      issues.push(`geo value(s) not literal/dataset: ${audit.invented.map((v) => `${v.label ?? ''}=${v.value}`).join(', ')}`);
    }
  }

  const feasible = (kind: GeoDecisionKind): boolean => {
    switch (kind) {
      case 'highlight': return places.length >= 1 && places.every(isArea);
      case 'choropleth': return places.length >= 2 && places.every(isArea)
        && withValues.length === places.length && !valuesInvented;
      case 'route': return places.length >= 2 && withCoords.length === places.length;
      case 'markers': return places.length >= 1 && withCoords.length === places.length;
      default: return true;
    }
  };
  const auto = (): GeoDecisionKind => {
    if (!places.length) return 'none';
    if (input.ordered && feasible('route')) return 'route';
    if (feasible('choropleth')) return 'choropleth';
    if (places.length >= 2 && withCoords.length === places.length) return 'markers';
    if (feasible('highlight')) return 'highlight';
    if (feasible('markers')) return 'markers';
    return 'none';
  };
  const suggestedKind = auto();
  const intent = input.intent ?? 'auto';
  let kind: GeoDecisionKind;
  if (intent === 'auto') kind = suggestedKind;
  else if (feasible(intent)) kind = intent;
  else {
    kind = 'none';
    issues.push(`requested geo kind "${intent}" is not supported by the literal places/values; suggested "${suggestedKind}"`);
  }
  if (places.length && kind === 'none' && intent === 'auto')
    issues.push('literal places lack the kind/coordinates/values needed for any geo graphic — nothing invented to fill the gap');
  if (withValues.length && withValues.length < places.length)
    issues.push('some places have no value — choropleth would require inventing the missing values');

  const bounds = geoBounds(withCoords.map((p) => [p.lon as number, p.lat as number] as const));
  let viewBounds: GeoBounds | null = null;
  let centerLon: number | null = null; let centerLat: number | null = null; let zoom: number | null = null;
  if (bounds) {
    const pad = Math.max(0, Math.min(1, input.paddingFraction ?? 0.1));
    const padLon = bounds.spanLon * pad; const padLat = bounds.spanLat * pad;
    const west = bounds.west - padLon; const east = bounds.east + padLon;
    viewBounds = { west, east, eastNormalized: normLon(east),
      south: Math.max(-90, bounds.south - padLat), north: Math.min(90, bounds.north + padLat),
      spanLon: east - west, spanLat: Math.min(90, bounds.north + padLat) - Math.max(-90, bounds.south - padLat),
      crossesAntimeridian: east > 180 || west < -180 };
    centerLon = roundGeo(normLon((bounds.west + bounds.east) / 2));
    centerLat = roundGeo((bounds.south + bounds.north) / 2);
    const maxZoom = Math.max(1, input.maxZoom ?? 6);
    const effectiveSpan = Math.max(viewBounds.spanLon, viewBounds.spanLat * 2);
    zoom = effectiveSpan <= 0 ? maxZoom
      : Math.round(Math.max(1, Math.min(maxZoom, Math.log2(360 / effectiveSpan))) * 100) / 100;
  } else if (places.length) {
    issues.push('no coordinates given — centre/zoom/bounds left null, not invented');
  }

  const segments = kind === 'route' ? places.slice(1).map((p, i) => {
    const from = places[i];
    const deltaLon = roundGeo(normLon((p.lon as number) - (from.lon as number)));
    return { from: from.name, to: p.name, deltaLon,
      crossesAntimeridian: Math.abs((p.lon as number) - (from.lon as number)) > 180 };
  }) : [];

  return { kind, suggestedKind, places, excluded, issues, bounds, viewBounds,
    centerLon, centerLat, zoom, segments };
}

// ------------------------------------------------------------- aggregate --
export interface EvidenceAudit {
  ok: boolean;
  literals: LiteralNumber[];
  uncertainty: Array<{ literal: LiteralNumber; display: string }>;
  chart: ChartIntegrity | null;
  attribution: AttributionDecision;
  fairness: ComparisonFairness | null;
  geo: GeoDecision | null;
  issues: string[];
}
/** One-call QC over narration + chart + source + comparison + geo. */
export function auditEvidence(input: {
  narration: string;
  chartValues?: Array<number | ChartValue>;
  datasetValues?: Array<number | DatasetValue>;
  source?: string | null;
  comparison?: ComparisonEntry[];
  places?: GeoPlace[];
  geoIntent?: GeoDecisionKind | 'auto';
  orderedPlaces?: boolean;
  strictFairness?: boolean;
}): EvidenceAudit {
  const literals = extractLiteralNumbers(input.narration);
  const chart = input.chartValues?.length
    ? verifyChartValues({ literals, datasetValues: input.datasetValues, chartValues: input.chartValues })
    : null;
  const geo = input.places?.length
    ? decideGeo({ places: input.places, narration: input.narration, intent: input.geoIntent,
        ordered: input.orderedPlaces, datasetValues: input.datasetValues })
    : null;
  const fairness = input.comparison?.length
    ? auditComparisonFairness(input.comparison, { strict: input.strictFairness }) : null;
  const attribution = decideSourceAttribution({ source: input.source, narration: input.narration,
    hasChart: Boolean(chart), hasGeo: Boolean(geo && geo.kind !== 'none'),
    hasDataset: Boolean(input.datasetValues?.length) });
  const issues: string[] = [
    ...(chart?.verdicts.filter((v) => v.status === 'invented' || v.status === 'invalid')
      .map((v) => `invented chart value: ${v.detail}`) ?? []),
    ...(chart?.verdicts.flatMap((v) => v.warnings) ?? []),
    ...(attribution.missingSource ? [attribution.reason] : []),
    ...(fairness?.issues.map((i) => `${i.severity}: ${i.message}`) ?? []),
    ...(geo?.issues ?? []),
  ];
  const ok = (chart?.ok ?? true) && !attribution.missingSource
    && (fairness?.fair ?? true) && !(geo && geo.kind === 'none' && input.places?.length);
  return { ok, literals,
    uncertainty: literals.map((literal) => ({ literal, display: uncertaintyExpression(literal, { asWritten: true }) })),
    chart, attribution, fairness, geo, issues };
}
