import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectChapters, decideLowerThird, extractLowerThird,
  decideDocumentTreatment, estimateReadingSec,
  parseGivenDate, orderTimelineEntries, parseTimelineEntryLines,
  decideQuoteCard, extractQuotedSpans, decideSourceLine,
  planDocumentaryStructure, literallyPresent,
} from './documentaryStructure';

// ---------------------------------------------------------------- chapters --

const river = [
  { id: 'r1', text: 'The river bends past the fishing village, and boats gather along the muddy river bank at dawn.' },
  { id: 'r2', text: 'Fishing families mend nets beside the river while boats unload the morning catch in the village.' },
  { id: 'r3', text: 'Every monsoon the river rises, flooding village paths and pushing fishing boats toward higher ground.' },
];
const mountains = [
  { id: 'm1', text: 'High in the mountains, pine forests cover steep slopes above terraced fields and stone houses.' },
  { id: 'm2', text: 'Mountain shepherds guide goats across pine slopes, sleeping in stone shelters above the terraced fields.' },
  { id: 'm3', text: 'Snow closes the mountain passes, and pine forests vanish under white slopes for months.' },
];

test('chapters: topic shift opens a chapter, title is never invented', () => {
  const chapters = detectChapters([...river, ...mountains]);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].startSegmentIndex, 0);
  assert.equal(chapters[0].endSegmentIndex, 3);
  assert.equal(chapters[1].startSegmentIndex, 3);
  assert.equal(chapters[1].boundaryReason, 'topic-shift');
  assert.ok((chapters[1].shiftScore ?? 0) > 0.9);
  // No heading was given, so chapters are numbered, not named.
  assert.equal(chapters[0].title, null);
  assert.equal(chapters[1].title, null);
  assert.equal(chapters[1].label, 'Chapter 2');
  assert.ok(chapters[0].keywords.includes('river'));
  assert.deepEqual(chapters[1].segmentIds, ['m1', 'm2', 'm3']);
});

test('chapters: one-segment aside does not split a chapter', () => {
  const aside = { text: 'A distant train whistle echoes across the valley for a moment.' };
  const chapters = detectChapters([river[0], river[1], aside, river[2]]);
  assert.equal(chapters.length, 1);
});

test('chapters: explicit heading and topic label are literal titles', () => {
  const headed = detectChapters([
    ...river,
    { heading: 'The High Valleys', text: mountains[0].text },
    mountains[1],
  ]);
  assert.equal(headed.length, 2);
  assert.equal(headed[1].title, 'The High Valleys');
  assert.equal(headed[1].titleSource, 'explicit-heading');
  assert.equal(headed[1].boundaryReason, 'explicit-heading');

  const inText = detectChapters([
    ...river,
    { text: 'Chapter 2: The High Valleys' },
    mountains[0],
  ]);
  assert.equal(inText[1].title, 'The High Valleys');

  const labelled = detectChapters([
    { text: river[0].text, topic: 'The river' },
    { text: river[1].text, topic: 'The river' },
    { text: mountains[0].text, topic: 'The mountains' },
    { text: mountains[1].text, topic: 'The mountains' },
  ]);
  assert.equal(labelled.length, 2);
  assert.equal(labelled[1].title, 'The mountains');
  assert.equal(labelled[1].boundaryReason, 'topic-label-shift');

  assert.deepEqual(detectChapters([]), []);
  assert.equal(detectChapters([{ text: '  ' }]).length, 0);
});

// ------------------------------------------------------------- lower-third --

test('lower-third: name and role only when literally given', () => {
  const text = 'Asha Rahman, a fisherwoman from the delta, mends her nets at dawn.';
  const extracted = decideLowerThird({ text });
  assert.equal(extracted.show, true);
  assert.equal(extracted.name, 'Asha Rahman');
  assert.equal(extracted.role, 'a fisherwoman from the delta');
  assert.equal(extracted.source, 'extracted');
  assert.ok(extracted.holdSec >= 2.5 && extracted.holdSec <= 6);

  const supplied = decideLowerThird({ text, name: 'Asha Rahman', role: 'fisherwoman' });
  assert.equal(supplied.show, true);
  assert.equal(supplied.role, 'fisherwoman');
  assert.equal(supplied.reason, 'literal-name-and-role');
});

test('lower-third: non-literal name/role are dropped, never inferred', () => {
  const text = 'Asha Rahman mends her nets at dawn beside the boats.';
  // Role is plausible from context but not literally stated: not shown.
  const roleInvented = decideLowerThird({ text, name: 'Asha Rahman', role: 'fisherwoman' });
  assert.equal(roleInvented.show, true);
  assert.equal(roleInvented.name, 'Asha Rahman');
  assert.equal(roleInvented.role, null);
  assert.deepEqual(roleInvented.rejected, ['role']);
  assert.equal(roleInvented.reason, 'role-not-literal');

  const nameInvented = decideLowerThird({ text, name: 'Asha Begum', role: 'fisherwoman' });
  assert.equal(nameInvented.show, false);
  assert.equal(nameInvented.name, null);
  assert.equal(nameInvented.reason, 'name-not-literal');

  // No appositive, no supplied name: nothing to show.
  assert.equal(decideLowerThird({ text }).show, false);
  assert.equal(decideLowerThird({ text }).reason, 'no-literal-name');
  // A name inside a larger word is not a literal occurrence.
  assert.equal(literallyPresent('The annual report arrived.', 'Ann'), false);
  assert.equal(extractLowerThird('The river, wide and slow, bends east.'), null);
});

test('lower-third: repeat introduction is suppressed unless gap allows', () => {
  const text = 'Asha Rahman, a fisherwoman, returns to the boats.';
  const repeat = decideLowerThird({ text, seenNames: ['asha rahman'] });
  assert.equal(repeat.show, false);
  assert.equal(repeat.reason, 'already-introduced');
  const later = decideLowerThird({
    text, seenNames: ['Asha Rahman'],
    startSec: 600, lastShownAtSec: 10, repeatAfterSec: 300,
  });
  assert.equal(later.show, true);
});

// ---------------------------------------------------- document / archival --

test('document treatment: cue, paper, designated highlight, pacing', () => {
  const lines = [
    'The committee met on the first morning of the season.',
    'Water levels were recorded at every station along the bank.',
    'The report was signed and sealed by the district office.',
  ];
  const d = decideDocumentTreatment({
    text: 'The old letter describes the flood in careful detail.',
    lines, highlightLine: 2,
  });
  assert.equal(d.show, true);
  assert.equal(d.treatment, 'archival');
  assert.equal(d.paper, 'aged-paper');
  assert.equal(d.ageClaim, null);
  assert.equal(d.highlightLine, 2);
  assert.equal(d.highlightReason, 'designated-line');
  assert.equal(d.revealMode, 'line-by-line');
  assert.equal(d.lines.length, 3);
  // Reveal offsets increase; total covers reading the lines.
  assert.ok(d.lines[1].startOffsetSec > d.lines[0].startOffsetSec);
  assert.ok(d.lines[2].startOffsetSec > d.lines[1].startOffsetSec);
  assert.ok(d.totalSec >= d.readingSec);
  assert.equal(d.recommendedDurationSec, d.totalSec);
});

test('document treatment: reveal pacing grows with reading time', () => {
  const short = decideDocumentTreatment({
    text: 'The report is brief.', lines: ['Water rose.'],
  });
  const long = decideDocumentTreatment({
    text: 'The report is long.',
    lines: [
      'Water levels were recorded at every station along the northern bank of the river.',
      'Each village reported the height of the flood and the condition of its embankments.',
      'The committee compared the figures with earlier seasons before signing the report.',
    ],
    availableDurationSec: 3,
  });
  assert.ok(long.totalSec > short.totalSec);
  assert.ok(long.readingSec > short.readingSec);
  assert.ok(long.lines[2].startOffsetSec > long.lines[1].startOffsetSec);
  // Too-short slot is flagged, not sped past reading speed.
  assert.equal(long.fitsAvailable, false);
  assert.equal(short.fitsAvailable, null);
  assert.ok(estimateReadingSec('x '.repeat(60)) > estimateReadingSec('x '.repeat(5)));
  assert.equal(estimateReadingSec(''), 0);
});

test('document treatment: highlight by literal overlap, none without cue', () => {
  const overlap = decideDocumentTreatment({
    text: 'The report records that water levels rose at every station.',
    lines: [
      'The committee met in the district office that morning.',
      'Water levels rose at every station along the bank.',
    ],
  });
  assert.equal(overlap.highlightLine, 2);
  assert.equal(overlap.highlightReason, 'narration-overlap');
  assert.equal(overlap.paper, 'clean-paper');

  const designatedText = decideDocumentTreatment({
    text: 'A document is shown.', lines: ['First line here.', 'Second line here.'],
    highlightText: 'Second line',
  });
  assert.equal(designatedText.highlightLine, 2);
  assert.equal(designatedText.highlightReason, 'designated-text');

  // Out-of-range designation highlights nothing rather than guessing.
  const badLine = decideDocumentTreatment({
    text: 'A document is shown.', lines: ['Only line.'], highlightLine: 9,
  });
  assert.equal(badLine.highlightLine, null);

  const none = decideDocumentTreatment({ text: 'Boats cross the wide river at dawn.' });
  assert.equal(none.show, false);
  assert.equal(none.treatment, 'none');
  assert.equal(none.paper, 'none');

  const news = decideDocumentTreatment({ text: 'The newspaper headline announced the flood.' });
  assert.equal(news.paper, 'newsprint');
  assert.equal(news.kind, 'newspaper');

  const many = decideDocumentTreatment({
    text: 'The document continues.',
    lines: Array.from({ length: 11 }, (_, i) => `Line ${i + 1} of the excerpt.`),
  });
  assert.equal(many.lines.length, 8);
  assert.equal(many.omittedLineCount, 3);
});

// ---------------------------------------------------------------- timeline --

test('timeline: orders by given dates only, stable for equal dates', () => {
  const { ordered, undated, reordered } = orderTimelineEntries([
    { label: 'Later event', dateText: '12 March 1960' },
    { label: 'First event', dateText: '1945' },
    { label: 'Middle event', dateText: 'March 1952' },
    { label: 'Same year event', dateText: '1945' },
  ]);
  assert.deepEqual(ordered.map((e) => e.label),
    ['First event', 'Same year event', 'Middle event', 'Later event']);
  assert.equal(reordered, true);
  assert.deepEqual(undated, []);
  assert.equal(ordered[0].parsedDate.precision, 'year');
  assert.equal(ordered[0].parsedDate.month, null); // month never invented
  assert.equal(ordered[0].sameDateAsNeighbour, true);
  assert.deepEqual(ordered.map((e) => e.position), [0, 1, 2, 3]);
});

test('timeline: undated, relative and ambiguous entries are never dated', () => {
  const { ordered, undated } = orderTimelineEntries([
    { label: 'Dated', dateText: '1971-12-16' },
    { label: 'No date at all' },
    { label: 'Relative', dateText: 'three years later' },
    { label: 'Ambiguous', dateText: '03/04/1971' },
    { label: 'Invalid', dateText: '31 February 1971' },
  ]);
  assert.deepEqual(ordered.map((e) => e.label), ['Dated']);
  assert.deepEqual(undated.map((u) => u.reason), [
    'no-date-given', 'relative-date-not-resolved',
    'ambiguous-numeric-date', 'invalid-given-date',
  ]);
});

test('timeline: date parsing is literal across formats and scripts', () => {
  assert.deepEqual(parseGivenDate('১৬ ডিসেম্বর ১৯৭১')?.year, 1971);
  assert.equal(parseGivenDate('১৬ ডিসেম্বর ১৯৭১')?.month, 12);
  assert.equal(parseGivenDate('December 16, 1971')?.day, 16);
  assert.equal(parseGivenDate('44 BC')?.year, -44);
  assert.equal(parseGivenDate('44 BC')?.era, 'BCE');
  assert.equal(parseGivenDate('29 February 2024')?.day, 29);
  assert.equal(parseGivenDate('29 February 2023'), null);
  assert.equal(parseGivenDate('the following year'), null);
  assert.equal(parseGivenDate(''), null);

  const fromLines = orderTimelineEntries(parseTimelineEntryLines(
    '1960 | Later\n১৯৪৫ | Earlier\nUndated note | No date given',
  ));
  assert.deepEqual(fromLines.ordered.map((e) => e.detail), ['Earlier', 'Later']);
  assert.equal(fromLines.undated.length, 1);

  // Input order/objects are not mutated.
  const input = [
    { label: 'B', dateText: '1960' },
    { label: 'A', dateText: '1945' },
  ];
  orderTimelineEntries(input);
  assert.deepEqual(input.map((e) => e.label), ['B', 'A']);
});

// -------------------------------------------------------------- quote card --

test('quote card: only quoted text, literal attribution', () => {
  const text = 'Asha Rahman said, "The river gives us everything we need to live."';
  const card = decideQuoteCard({ text });
  assert.equal(card.show, true);
  assert.equal(card.quote, 'The river gives us everything we need to live.');
  assert.equal(card.attribution, 'Asha Rahman');
  assert.ok(card.holdSec >= 3);

  const after = decideQuoteCard({
    text: '“We built the embankment with our own hands,” said Karim Uddin.',
  });
  assert.equal(after.attribution, 'Karim Uddin');

  // Indirect speech is not a quote.
  const indirect = decideQuoteCard({ text: 'She said that the river gives them everything.' });
  assert.equal(indirect.show, false);
  assert.equal(indirect.reason, 'no-quoted-text');

  // A supplied quote must be inside actually-quoted text.
  const unquoted = decideQuoteCard({
    text: 'The river gives us everything we need to live, she explained.',
    quote: 'The river gives us everything we need to live',
  });
  assert.equal(unquoted.show, false);
  assert.equal(unquoted.reason, 'quote-not-literal');

  const supplied = decideQuoteCard({ text, quote: 'The river gives us everything' });
  assert.equal(supplied.show, true);
  assert.equal(supplied.reason, 'supplied-quote-literal');

  // Invented attribution is dropped; the quote itself still shows.
  const invented = decideQuoteCard({ text, attribution: 'A Famous Poet' });
  assert.equal(invented.show, true);
  assert.equal(invented.attribution, 'Asha Rahman');

  assert.equal(decideQuoteCard({ text: 'He shouted "Run!" and left.' }).reason,
    'quote-too-short');
  assert.equal(extractQuotedSpans(text).length, 1);
});

// ------------------------------------------------------------- source line --

test('source line: supplied parts only, placeholders rejected', () => {
  const full = decideSourceLine({
    source: 'District flood report', publisher: 'District office', dateText: 'March 1952',
  });
  assert.equal(full.show, true);
  assert.equal(full.line, 'Source: District flood report · District office · March 1952');
  assert.equal(full.verification, 'not-verified');

  // Documentary Studio placeholder defaults never reach the screen.
  const placeholder = decideSourceLine({ source: 'Add source / attribution', dateText: 'Add date' });
  assert.equal(placeholder.show, false);
  assert.equal(placeholder.line, null);
  assert.equal(placeholder.reason, 'placeholder-only');

  assert.equal(decideSourceLine({}).reason, 'no-source-given');

  const stated = decideSourceLine({ text: 'Boats gathered.\nSource: Village council minutes' });
  assert.equal(stated.line, 'Source: Village council minutes');
  assert.equal(stated.reason, 'stated-in-text');

  const deduped = decideSourceLine({ source: 'River archive', publisher: 'river archive' });
  assert.equal(deduped.line, 'Source: River archive');
  assert.deepEqual(deduped.rejected, ['publisher-duplicate']);

  const fromUrl = decideSourceLine({ url: 'https://www.example.org/report' });
  assert.equal(fromUrl.line, 'Source: example.org');
  assert.equal(decideSourceLine({ url: 'not a url' }).show, false);
});

// -------------------------------------------------------------------- plan --

test('plan: chapters, per-segment decisions and timeline together', () => {
  const plan = planDocumentaryStructure({
    segments: [
      { id: 's1', text: 'Asha Rahman, a fisherwoman from the delta, mends nets beside the river boats.' },
      { id: 's2', text: 'Fishing families unload the river catch while Asha Rahman sorts the nets in the village.' },
      { id: 's3', text: 'Monsoon water floods village paths and fishing boats move toward higher river ground.' },
      ...mountains,
    ],
    segmentDetails: {
      0: { source: 'Village council minutes', dateText: '1952' },
    },
    timelineEntries: [
      { label: 'Later', dateText: '1960' },
      { label: 'Earlier', dateText: '1945' },
    ],
  });
  assert.equal(plan.chapters.length, 2);
  assert.equal(plan.segments[0].chapterIndex, 1);
  assert.equal(plan.segments[5].chapterIndex, 2);
  assert.equal(plan.segments[0].lowerThird.show, true);
  // Second mention of the same person: no repeat lower-third.
  assert.equal(plan.segments[1].lowerThird.show, false);
  assert.equal(plan.segments[0].sourceLine.line,
    'Source: Village council minutes · 1952');
  assert.deepEqual(plan.timeline.ordered.map((e) => e.label), ['Earlier', 'Later']);
});
