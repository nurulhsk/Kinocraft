import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditTypeLayout,
  breakBalancedLines,
  chooseAccentColor,
  contrastRatio,
  decideTypeAlignment,
  decideTypeHierarchy,
  detectTypeScript,
  estimateTextWidth,
  fitTypeText,
  planTypeLayout,
  repairTypeLayout,
  spacingForType,
  typeGraphemes,
  type TypeBlock,
} from './typeLayout';

test('script detection covers bn, hi, latin and mixed; conjuncts stay whole', () => {
  assert.equal(detectTypeScript('আমি বাংলায় গান গাই').script, 'bn');
  assert.equal(detectTypeScript('लोग क्या कहेंगे').script, 'hi');
  assert.equal(detectTypeScript('Turn weekly telemetry into decisions').script, 'latin');
  const mixed = detectTypeScript('আমি আজ school যাবো এবং book পড়বো');
  assert.equal(mixed.script, 'mixed');
  assert.equal(mixed.indic, true);
  assert.equal(detectTypeScript('123 !!!').script, 'unknown');
  // Grapheme clusters, not code units: conjuncts/vowel signs are one unit.
  assert.deepEqual(typeGraphemes('কি'), ['কি']);
  assert.ok(typeGraphemes('ক্ষত্রিয়').length < 'ক্ষত্রিয়'.length);
  assert.ok(typeGraphemes('क्षत्रिय').length < 'क्षत्रिय'.length);
});

test('width estimate is script-aware, linear in size, and tracks weight/tracking', () => {
  const bn = estimateTextWidth('কককককককককক', 40);
  const hi = estimateTextWidth('कककककककककक', 40);
  const latin = estimateTextWidth('aaaaaaaaaa', 40);
  assert.equal(bn.graphemeCount, 10);
  assert.ok(bn.width > hi.width && hi.width > latin.width, 'Indic advances wider per grapheme');
  const doubled = estimateTextWidth('aaaaaaaaaa', 80);
  assert.ok(Math.abs(doubled.width - latin.width * 2) < 0.01, 'width scales with font size');
  assert.ok(estimateTextWidth('HELLO WORLD', 40).width > estimateTextWidth('hello world', 40).width);
  assert.ok(
    estimateTextWidth('tracking', 40, { letterSpacingEm: 0.1 }).width >
      estimateTextWidth('tracking', 40).width,
  );
  assert.ok(estimateTextWidth('bold', 40, { weight: 800 }).width > estimateTextWidth('bold', 40).width);
  assert.equal(estimateTextWidth('', 40).width, 0);
});

test('Indic spacing: taller line-height, near-zero tracking, mixed takes strictest', () => {
  for (const role of ['headline', 'support', 'accent'] as const) {
    assert.ok(spacingForType('bn', role).lineHeightRatio > spacingForType('latin', role).lineHeightRatio);
    assert.ok(spacingForType('hi', role).lineHeightRatio > spacingForType('latin', role).lineHeightRatio);
    assert.ok(spacingForType('bn', role).letterSpacingEm <= 0.01, 'tracking never breaks Bengali joining');
    assert.ok(spacingForType('hi', role).letterSpacingEm <= 0.01, 'tracking never breaks the shirorekha');
  }
  assert.ok(spacingForType('latin', 'accent').letterSpacingEm > 0.05, 'latin kickers are tracked out');
  assert.ok(spacingForType('latin', 'headline').letterSpacingEm < 0, 'latin headlines tighten');
  const mixed = spacingForType('mixed', 'support');
  assert.equal(mixed.lineHeightRatio, spacingForType('bn', 'support').lineHeightRatio);
  assert.ok(mixed.letterSpacingEm <= spacingForType('latin', 'support').letterSpacingEm);
});

test('hierarchy ordering headline > support > accent holds across frames and emphasis', () => {
  for (const [frameWidth, frameHeight] of [[1920, 1080], [1080, 1920], [1280, 720], [640, 360], [3840, 2160]]) {
    for (const emphasis of [0, 0.5, 1]) {
      const h = decideTypeHierarchy({ frameWidth, frameHeight, emphasis, headlineText: 'Title', supportText: 'Sub', accentText: 'KICKER' });
      assert.ok(h.headline.fontSize > h.support.fontSize, `${frameWidth}x${frameHeight} @${emphasis}`);
      assert.ok(h.support.fontSize > h.accent.fontSize);
      assert.ok(h.ratios.headlineToSupport > 1.3);
      assert.ok(h.ratios.supportToAccent > 1.1);
      assert.ok(h.headline.weight > h.support.weight);
    }
  }
  const quiet = decideTypeHierarchy({ frameWidth: 1920, frameHeight: 1080, emphasis: 0 });
  const loud = decideTypeHierarchy({ frameWidth: 1920, frameHeight: 1080, emphasis: 1 });
  assert.ok(loud.ratios.headlineToSupport > quiet.ratios.headlineToSupport, 'emphasis widens the ratio');
  const long = decideTypeHierarchy({
    frameWidth: 1920, frameHeight: 1080,
    headlineText: 'একটি অনেক লম্বা শিরোনাম যা পুরো ফ্রেম জুড়ে ছড়িয়ে পড়তে চায় বারবার আরও অনেক কথা নিয়ে',
  });
  const short = decideTypeHierarchy({ frameWidth: 1920, frameHeight: 1080, headlineText: 'ছোট' });
  assert.ok(long.headline.fontSize < short.headline.fontSize, 'long headlines start smaller');
  assert.equal(long.headline.script, 'bn');
  assert.ok(long.headline.lineHeightRatio > short.headline.lineHeightRatio || long.headline.script === 'bn');
});

test('balanced line breaking evens widths, preserves words, never splits a word', () => {
  const text = 'the river bends around the quiet village fields';
  const broken = breakBalancedLines(text, { fontSize: 32, maxWidth: 340 });
  assert.equal(broken.lines.join(' '), text);
  assert.ok(broken.widestWidth <= 340);
  assert.ok(broken.balanceScore >= 0.9, `balanced, got ${broken.balanceScore}`);
  const [a, b] = broken.lineWidths;
  assert.ok(Math.abs(a - b) / Math.max(a, b) < 0.25, 'no ragged short last line');

  const bn = breakBalancedLines('আমি বাংলায় গান গাই প্রতিদিন সকালে নদীর ধারে', { fontSize: 36, maxWidth: 380 });
  assert.equal(bn.script, 'bn');
  assert.ok(bn.widestWidth <= 380);
  assert.equal(bn.lines.join(' '), 'আমি বাংলায় গান গাই প্রতিদিন সকালে নদীর ধারে');

  const explicit = breakBalancedLines('first line\nsecond line here', { fontSize: 24, maxWidth: 600 });
  assert.deepEqual(explicit.lines, ['first line', 'second line here']);

  // DP line widths must agree with whole-line estimates even with tracking,
  // or audit would re-break a line that fitting already accepted.
  const tracked = breakBalancedLines('Village mornings', {
    fontSize: 82.6, maxWidth: 622.23, maxLines: 3, letterSpacingEm: -0.02, weight: 800,
  });
  assert.deepEqual(tracked.lines, ['Village mornings']);
  assert.ok(Math.abs(tracked.lineWidths[0] -
    estimateTextWidth('Village mornings', 82.6, { letterSpacingEm: -0.02, weight: 800 }).width) < 0.01);

  const unbreakable = breakBalancedLines('antidisestablishmentarianism rules', { fontSize: 40, maxWidth: 200 });
  assert.equal(unbreakable.overflow, true);
  assert.ok(unbreakable.lines.includes('antidisestablishmentarianism'), 'word kept whole, overflow reported');
});

test('shrink-to-fit stays inside [minSize, preferredSize] and honours every bound', () => {
  const cases = [
    { text: 'Short title', maxWidth: 800, maxLines: 2, preferredSize: 84, minSize: 30 },
    { text: 'A considerably longer headline that has to wrap and shrink to fit', maxWidth: 640, maxLines: 3, preferredSize: 84, minSize: 28 },
    { text: 'আমি বাংলায় গান গাই প্রতিদিন সকালে নদীর ধারে হাঁটি আর ভাবি', maxWidth: 560, maxLines: 3, preferredSize: 76, minSize: 26 },
    { text: 'लोग क्या कहेंगे यह सवाल हर दिन मन में उठता है', maxWidth: 560, maxHeight: 220, maxLines: 3, preferredSize: 72, minSize: 24 },
  ];
  for (const input of cases) {
    const fit = fitTypeText({ ...input, role: 'headline' });
    assert.ok(fit.fontSize >= input.minSize, `floor respected: ${fit.fontSize}`);
    assert.ok(fit.fontSize <= input.preferredSize, 'never grows past preferred');
    assert.equal(fit.fits, true, `fits: ${input.text.slice(0, 24)}`);
    assert.ok(fit.width <= input.maxWidth + 0.5);
    assert.ok(fit.lines.length <= input.maxLines);
    if (input.maxHeight) assert.ok(fit.height <= input.maxHeight + 0.5);
    assert.equal(fit.lines.join(' '), input.text);
  }
  const untouched = fitTypeText({ text: 'Hi', maxWidth: 800, preferredSize: 64, minSize: 24 });
  assert.equal(untouched.fontSize, 64);
  assert.equal(untouched.shrunk, false);

  const impossible = fitTypeText({
    text: 'far too much text for this tiny box no matter how small it gets',
    maxWidth: 160, maxLines: 1, preferredSize: 64, minSize: 32,
  });
  assert.equal(impossible.fontSize, 32, 'stops at the floor');
  assert.equal(impossible.fits, false, 'overflow is reported, not hidden');
});

test('alignment and anchoring follow the composition', () => {
  const centre = decideTypeAlignment({ composition: 'center' });
  assert.equal(centre.align, 'center');
  assert.equal(centre.anchor, 'middle-center');
  assert.deepEqual(centre.anchorPoint, { x: 0.5, y: 0.5 });

  const lower = decideTypeAlignment({ composition: 'lower-third' });
  assert.equal(lower.align, 'left');
  assert.equal(lower.vertical, 'bottom');
  assert.ok(lower.anchorPoint.y > 0.85);

  const leftRail = decideTypeAlignment({ composition: 'left-rail' });
  assert.equal(leftRail.horizontal, 'left');
  assert.ok(leftRail.maxWidthRatio < centre.maxWidthRatio, 'rails keep type in its column');

  const splitSubjectLeft = decideTypeAlignment({ composition: 'split', subjectSide: 'left' });
  assert.equal(splitSubjectLeft.horizontal, 'right', 'type takes the side opposite the subject');
  const splitSubjectRight = decideTypeAlignment({ composition: 'split', subjectSide: 'right' });
  assert.equal(splitSubjectRight.horizontal, 'left');

  const upper = decideTypeAlignment({ composition: 'upper-third' });
  assert.equal(upper.vertical, 'top');
  assert.equal(upper.align, 'center');
});

test('contrast ratio matches WCAG anchors', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.equal(contrastRatio('not-a-colour', '#ffffff'), 1);
  assert.ok(contrastRatio('#767676', '#ffffff') >= 4.5);
  assert.ok(contrastRatio('#777777', '#ffffff') < 4.5);
});

test('accent choice: palette priority, foreground avoidance, repair when nothing passes', () => {
  const brand = chooseAccentColor({ palette: ['#ff784b', '#ffffff'], background: '#101418' });
  assert.equal(brand.color, '#ff784b', 'first passing palette entry wins over max contrast');
  assert.equal(brand.adjusted, false);
  assert.ok(brand.contrast >= 4.5 && brand.meets);

  const distinct = chooseAccentColor({
    palette: ['#ffffff', '#ffd166'], background: '#101418', foreground: '#ffffff',
  });
  assert.equal(distinct.color, '#ffd166', 'accent does not duplicate the foreground');

  const repaired = chooseAccentColor({ palette: ['#777777', '#888888'], background: '#ffffff' });
  assert.equal(repaired.adjusted, true);
  assert.equal(repaired.original, '#777777');
  assert.ok(repaired.contrast >= 4.5 && repaired.meets, `repaired to ${repaired.color} @ ${repaired.contrast}`);

  const empty = chooseAccentColor({ palette: ['junk', ''], background: '#808080' });
  assert.ok(empty.meets && empty.contrast >= 4.5, 'fallback still passes');

  const largeText = chooseAccentColor({ palette: ['#949494'], background: '#ffffff', minContrast: 3 });
  assert.equal(largeText.color, '#949494', 'large-display floor is honoured as given');
  assert.equal(largeText.adjusted, false);
});

test('audit flags overflow, outside-frame, low contrast and hierarchy inversion', () => {
  const blocks: TypeBlock[] = [
    { id: 'h', role: 'headline', text: 'antidisestablishmentarianism', x: -20, y: 10, width: 220, height: 40, fontSize: 40, color: '#777777', background: '#ffffff' },
    { id: 's', role: 'support', text: 'support line', x: 40, y: 100, width: 400, height: 60, fontSize: 52 },
  ];
  const audit = auditTypeLayout(blocks, { width: 1280, height: 720, safeMargin: 32 });
  assert.equal(audit.ok, false);
  const headline = audit.blocks.find((b) => b.id === 'h')!;
  assert.ok(headline.issues.includes('line-overflow'));
  assert.ok(headline.issues.includes('outside-frame'));
  assert.ok(headline.issues.includes('low-contrast'));
  assert.ok(headline.issues.includes('hierarchy-inversion'), 'headline smaller than support');
  assert.ok(headline.overflowX > 0);
});

test('repair fixes clamp/contrast/height/hierarchy without mutating or truncating', () => {
  const blocks: TypeBlock[] = [
    {
      id: 'h', role: 'headline',
      text: 'A long documentary headline that wraps across the frame',
      x: -60, y: 24, width: 2000, height: 70, fontSize: 72, maxLines: 3,
      color: '#777777', background: '#ffffff',
    },
    { id: 's', role: 'support', text: 'supporting line', x: 60, y: 420, width: 700, height: 90, fontSize: 80 },
  ];
  const snapshot = JSON.parse(JSON.stringify(blocks)) as TypeBlock[];
  const result = repairTypeLayout(blocks, { width: 1280, height: 720, safeMargin: 40 }, {
    palette: ['#777777', '#111111'],
  });
  assert.deepEqual(blocks, snapshot, 'input untouched');
  const actions = result.repairs.map((r) => r.action);
  assert.ok(actions.includes('clamp-width'));
  assert.ok(actions.includes('clamp-position'));
  assert.ok(actions.includes('contrast-repair'));
  assert.ok(actions.includes('restore-hierarchy'));
  const [headline, support] = result.blocks;
  assert.equal(headline.text, snapshot[0].text, 'words never truncated');
  assert.ok(headline.x >= 40 && headline.x + headline.width <= 1240);
  assert.ok(contrastRatio(headline.color!, '#ffffff') >= 4.5);
  assert.ok(headline.fontSize > support.fontSize, 'ordering restored');
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.audit.ok, true);
});

test('repair reports unresolved overflow at the size floor instead of hiding it', () => {
  const result = repairTypeLayout(
    [{
      id: 'h', role: 'headline',
      text: 'far too many words for one line in a tiny frame',
      x: 20, y: 20, width: 280, height: 50, fontSize: 40, minFontSize: 36, maxLines: 1,
    }],
    { width: 320, height: 180, safeMargin: 20 },
  );
  assert.deepEqual(result.unresolved, ['h']);
  assert.ok(result.blocks[0].fontSize >= 36, 'never shrinks below the floor');
  assert.equal(result.blocks[0].text, 'far too many words for one line in a tiny frame');
});

test('planTypeLayout stacks a fitted, audited Bengali layout with a safe accent', () => {
  const plan = planTypeLayout({
    accent: 'নদীর গল্প',
    headline: 'আমি বাংলায় গান গাই',
    support: 'প্রতিদিন সকালে নদীর ধারে হাঁটি',
    frameWidth: 1920,
    frameHeight: 1080,
    palette: ['#ff784b', '#ffd166'],
    background: '#101418',
  });
  assert.equal(plan.script, 'bn');
  assert.deepEqual(plan.blocks.map((b) => b.role), ['accent', 'headline', 'support']);
  const byRole = Object.fromEntries(plan.blocks.map((b) => [b.role, b]));
  assert.ok(byRole.headline.fontSize > byRole.support.fontSize);
  assert.ok(byRole.support.fontSize > byRole.accent.fontSize);
  assert.ok(byRole.headline.lineHeight > byRole.headline.fontSize * 1.3, 'Indic line-height applied');
  assert.ok(plan.accentColor.contrast >= 4.5 && plan.accentColor.meets);
  assert.equal(byRole.accent.color, plan.accentColor.color);
  for (const block of plan.blocks) {
    assert.equal(block.fits, true);
    assert.ok(block.x >= 0 && block.x + block.width <= 1920);
    assert.ok(block.y >= 0 && block.y + (block.height ?? 0) <= 1080);
    assert.equal(block.align, 'center');
  }
  assert.equal(plan.audit.ok, true);
});

test('planTypeLayout honours lower-third and split anchoring', () => {
  const lower = planTypeLayout({
    headline: 'Village mornings',
    support: 'A quiet documentary opening',
    frameWidth: 1920, frameHeight: 1080,
    composition: 'lower-third', background: '#101418',
  });
  assert.equal(lower.alignment.vertical, 'bottom');
  for (const block of lower.blocks) {
    assert.equal(block.align, 'left');
    assert.ok(block.y > 540, 'stack sits in the lower half');
  }
  assert.equal(lower.audit.ok, true);

  const split = planTypeLayout({
    headline: 'The turn',
    frameWidth: 1920, frameHeight: 1080,
    composition: 'split', subjectSide: 'left', background: '#101418',
  });
  assert.equal(split.blocks[0].x + split.blocks[0].width > 960, true);
  assert.ok(split.blocks[0].width <= 1920 * 0.44 + 0.5);
});

test('layout decisions are deterministic', () => {
  const input = {
    accent: 'EPISODE 4',
    headline: 'लोग क्या कहेंगे',
    support: 'एक सवाल जो हर दिन उठता है',
    frameWidth: 1080, frameHeight: 1920,
    composition: 'center' as const,
    palette: ['#ffd166', '#7bd3f7'],
    background: '#14100c',
  };
  assert.deepEqual(planTypeLayout(input), planTypeLayout(input));
  assert.deepEqual(
    fitTypeText({ text: input.headline, maxWidth: 700, preferredSize: 90, minSize: 30, role: 'headline' }),
    fitTypeText({ text: input.headline, maxWidth: 700, preferredSize: 90, minSize: 30, role: 'headline' }),
  );
});
