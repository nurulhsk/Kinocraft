import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTypographicScript,
  typographicElements,
  typographicEnginePlan,
  typographicTemplateFor,
} from './typographicStyle';

const LAUNCH_SCRIPT = [
  'Claude 4.5 just launched, and it changes everything for AI work.',
  'The new model is 30% faster on coding benchmarks than the last version.',
  'It includes longer context, better tools, and built-in file editing.',
  'Claude versus GPT on the leaderboard: 92 points against 88 points.',
  'Pricing is simple: the Pro plan is $20 per month, Team is $100 per month.',
  'There is also a free tier, plus a gift of extra usage this calendar month.',
  'Accuracy score of 94% on the hardest benchmark suite.',
  'Comment CLAUDE and try it today, link in bio.',
];

const SEA_SCRIPT = [
  'We begin at the surface of the sea, where sunlight still reaches.',
  'Going deeper, the ocean turns dark and the pressure grows.',
  'At the bottom of the abyss, almost nothing can survive.',
  'The deep sea keeps its secrets in silence.',
];

const VILLAGE_SCRIPT = [
  'In the village, mother wakes before the sun over the river.',
  'She walks past the forest with the goats, remembering childhood.',
  'The wedding songs still echo near the old house.',
  'Tears come when she thinks of the memories left behind.',
];

const MONEY_LEAKS_SCRIPT = [
  'Your money is leaking every month without you noticing.',
  'Subscriptions you forgot still take $15 a month from your salary.',
  'Rent, groceries and small expenses quietly eat your savings.',
  'Comment BUDGET if your wallet feels empty before month end.',
];

const EMOTIONAL_SCRIPT = [
  'I miss you in every quiet moment of the day.',
  'Goodbye was never said, and the memories remain.',
  'A broken heart learns to live with lonely evenings.',
  'Some people only miss the attention you gave them.',
];

const CLEAN_SCRIPT = [
  'Clean energy is the clean word for a sustainable future.',
  'Our corporate platform reduces carbon for stakeholders.',
  'Synergy and sustainability guide every clean decision.',
  'Together we build a greener tomorrow for everyone.',
];

test('detection enables a model launch script with pricing, benchmarks, features', () => {
  const analysis = analyzeTypographicScript(LAUNCH_SCRIPT);
  assert.equal(analysis.enabled, true);
  assert.ok(analysis.score >= 12);
  assert.match(analysis.subject, /Claude/);
  assert.ok(analysis.reasons.length >= 3);
  assert.match(analysis.accent, /^#[0-9a-f]{6}$/i);
});

test('detection rejects sea, village, money-leaks, emotional and clean scripts', () => {
  for (const script of [SEA_SCRIPT, VILLAGE_SCRIPT, MONEY_LEAKS_SCRIPT, EMOTIONAL_SCRIPT, CLEAN_SCRIPT]) {
    const analysis = analyzeTypographicScript(script);
    assert.equal(analysis.enabled, false, JSON.stringify(analysis));
  }
});

test('accent follows the subject family, not one fixed palette', () => {
  const ai = analyzeTypographicScript(LAUNCH_SCRIPT);
  const finance = analyzeTypographicScript([
    'NovaBank just launched its new banking app for investors.',
    'The platform tracks stocks and crypto, 2x faster than before.',
    'Premium plan pricing is $12 per month with trading features included.',
    'Comment BANK to try it, download now.',
  ]);
  const health = analyzeTypographicScript([
    'PulseFit released a new fitness model with sleep tracking features.',
    'Accuracy score of 96% on health benchmarks, 40% faster sync.',
    'Pro plan is $9 per month, free tier included.',
    'Subscribe and comment FIT to try it today.',
  ]);
  assert.equal(finance.enabled, true);
  assert.equal(health.enabled, true);
  assert.notEqual(ai.accent, finance.accent);
  assert.notEqual(finance.accent, health.accent);
});

test('each template classifies from its caption cues', () => {
  const cases: [string, string][] = [
    ['Claude 4.5 just launched for everyone', 'headline'],
    ['3 reasons this update matters', 'number-badge'],
    ['Claude versus GPT, side by side', 'split-comparison'],
    ['It includes search, files, and code editing', 'list-build'],
    ['It includes longer context, better tools, and built-in file editing', 'list-build'],
    ['Benchmark results: 92 points against 88 points, 30% faster', 'chart-bars'],
    ['The Pro plan is $20 per month', 'pricing-cards'],
    ['Accuracy score of 94% on the hardest suite', 'gauge'],
    ['You get a gift, a calendar invite, and laptop access', 'icon-grid'],
    ['This is not just a chatbot, it is a work partner', 'not-equal'],
    ['Comment CLAUDE below and subscribe', 'cta-comment'],
  ];
  for (const [caption, expected] of cases) {
    assert.equal(typographicTemplateFor(caption, 1, LAUNCH_SCRIPT), expected, caption);
  }
});

const build = (caption: string, sceneIndex = 1, aspect: '9:16' | '16:9' = '9:16') =>
  typographicElements(caption, sceneIndex, 'scene', 10, aspect, {
    captions: LAUNCH_SCRIPT, index: sceneIndex, duration: 4,
  });

test('every template builds non-empty full-bleed scenes above the caption safe area', () => {
  const captions = [
    'Claude 4.5 just launched for everyone',
    '3 reasons this update matters',
    'Claude versus GPT, side by side',
    'It includes search, files, and code editing',
    'Benchmark results: 92 points against 88 points, 30% faster',
    'Pricing: Pro plan $20 per month, Team plan $100 per month',
    'Accuracy score of 94% on the hardest suite',
    'You get a gift, a calendar invite, and laptop access',
    'This is not just a chatbot, it is a work partner',
    'Comment CLAUDE below and subscribe',
  ];
  for (const caption of captions) {
    const result = build(caption);
    assert.ok(result.elements.length >= 5, caption);
    assert.equal(result.family, `typographic-${result.template}`);
    assert.match(result.signature, new RegExp(`^typographic\\|${result.template}\\|`));
    assert.ok(result.elements.some(e => e.fullBleed && e.diagram && e.vectorGraphic), caption);
    assert.ok(result.elements.some(e => e.type === 'heading'), caption);
    for (const element of result.elements) {
      assert.ok(element.id.startsWith('scene-typo-'));
      assert.ok(element.zIndex > 10);
      if (!element.fullBleed) {
        assert.ok(element.y + element.height <= 80, `${caption}: ${element.label} ends ${element.y + element.height}`);
      }
      if (element.vectorGraphic) {
        assert.ok(element.imageUrl?.startsWith('data:image/svg+xml'));
        for (const path of element.vectorGraphic.paths) {
          for (const node of path.nodes) {
            assert.ok(node.x >= 0 && node.x <= 1000 && node.y >= 0 && node.y <= 1000);
          }
        }
      }
    }
  }
});

test('list build items are separate cards with staggered delays synced to duration', () => {
  const result = build('It includes search, files, code editing, and web browsing');
  const cards = result.elements.filter(e => e.label.startsWith('MotionForge / list build card'));
  assert.ok(cards.length >= 3);
  const delays = cards.map(e => e.delay);
  for (let i = 1; i < delays.length; i += 1) assert.ok(delays[i] > delays[i - 1]);
  assert.ok(delays[delays.length - 1] <= 4 * 0.7 + 0.01);
  const icons = result.elements.filter(e => e.type === 'vector-icon');
  assert.ok(icons.length >= 3);
  assert.ok(icons.every(e => e.lucideIconName));
});

test('chart bars are separate layers and the top value counts via clipWindow slices', () => {
  const result = build('Benchmark results: 92 points against 88 points, 30% faster');
  const bars = result.elements.filter(e => e.label.startsWith('Evidence / chart bar'));
  assert.ok(bars.length >= 2);
  assert.ok(bars.every(e => e.fullBleed && e.chartValues?.length === 1));
  const slices = result.elements.filter(e => e.label.startsWith('Evidence / counting value'));
  assert.ok(slices.length >= 3);
  assert.ok(slices.every(e => e.clipWindow));
  const starts = slices.map(e => e.clipWindow!.start);
  for (let i = 1; i < starts.length; i += 1) assert.ok(starts[i] > starts[i - 1]);
  const values = slices.map(e => Number((e.text ?? '').replace(/[^0-9.]/g, '')));
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i] >= values[i - 1]);
  assert.match(slices[slices.length - 1].text ?? '', /92/);
  assert.equal(slices[slices.length - 1].clipWindow!.end, 4);
});

test('pricing cards show literal prices only, pulled from the whole script', () => {
  const result = build('Pricing is simple for every team');
  const texts = result.elements.map(e => e.text ?? '').join(' ');
  assert.match(texts, /\$20/);
  assert.match(texts, /\$100/);
  const shown = [...texts.matchAll(/\$(\d+)/g)].map(m => m[1]);
  for (const amount of shown) assert.ok(['20', '100'].includes(amount), amount);
  const values = result.elements.filter(e => e.label.startsWith('Evidence / pricing value'));
  assert.ok(values.length >= 2);
  assert.ok(values.every(e => e.accentValue));
});

test('headline template invents no numbers', () => {
  const result = typographicElements('A brand new model just launched for everyone', 0, 's', 0, '9:16', {
    captions: ['A brand new model just launched for everyone'], duration: 3,
  });
  assert.equal(result.template, 'headline');
  for (const element of result.elements) {
    assert.doesNotMatch(element.text ?? '', /\d/, element.label);
  }
  const headline = result.elements.find(e => e.label === 'Type Motion / headline');
  assert.ok(headline);
  assert.ok(headline.fontSize >= 90);
  assert.equal(headline.typeMotion?.effect, 'rise');
  assert.equal(headline.typeMotion?.split, 'word');
});

test('gauge arc segments reveal sequentially with clipWindows', () => {
  const result = build('Accuracy score of 94% on the hardest suite');
  const segments = result.elements.filter(e => e.label.startsWith('Evidence / gauge arc segment'));
  assert.ok(segments.length >= 5);
  assert.ok(segments.every(e => e.clipWindow && e.clipWindow.end === 4));
  const starts = segments.map(e => e.clipWindow!.start);
  for (let i = 1; i < starts.length; i += 1) assert.ok(starts[i] > starts[i - 1]);
  const counting = result.elements.filter(e => e.label.startsWith('Evidence / counting value'));
  assert.match(counting[counting.length - 1].text ?? '', /94%/);
});

test('9:16 and 16:9 both build, and signature rotates with scene index', () => {
  const caption = 'It includes search, files, and code editing';
  const portrait = build(caption, 1, '9:16');
  const landscape = build(caption, 1, '16:9');
  assert.ok(portrait.elements.length > 0 && landscape.elements.length > 0);
  const signatures = [0, 1, 2, 3].map(i => build(caption, i).signature);
  assert.equal(new Set(signatures.slice(0, 3)).size, 3);
  assert.notEqual(signatures[0], signatures[1]);
  const otherTemplate = build('Comment CLAUDE below and subscribe', 1);
  assert.notEqual(otherTemplate.signature, portrait.signature);
});

test('engine plan: PulseCut directs all engines, Evidence and Documentary where relevant', () => {
  const plan = typographicEnginePlan(LAUNCH_SCRIPT);
  assert.equal(plan.length, LAUNCH_SCRIPT.length);
  for (const scene of plan) {
    const names:string[] = scene.operations.map(e=>e.operation);
    assert.deepEqual(scene.engines.map(e=>e.engine),['PulseCut','VectorForge','VoxScore','KinetiFoley']);
    for (const required of ['kinetic-type','scene-composition','captions','layer-motion','camera-framing','color-grade','audio-mix','vector-illustration','music-source','foley-source']) {
      assert.ok(names.includes(required), `${scene.template} missing ${required}`);
    }
    const vectorForge = scene.operations.find(e=>e.operation==='vector-illustration');
    assert.match(vectorForge!.role, /only/);
    const camera = scene.operations.find(e=>e.operation==='camera-framing');
    assert.match(camera!.role, /locked|restraint/);
  }
  const chart = plan.find(s => s.template === 'chart-bars');
  assert.ok(chart?.operations.some(e=>e.operation==='evidence'));
  const pricing = plan.find(s => s.template === 'pricing-cards');
  assert.ok(pricing?.operations.some(e=>e.operation==='evidence'));
  const launch = plan[0];
  assert.ok(launch.operations.some(e=>e.operation==='documentary'));
  const cta = plan[plan.length - 1];
  assert.equal(cta.template, 'cta-comment');
  assert.ok(!cta.operations.some(e=>e.operation==='evidence'));
});

test('elements carry owning-engine labels and the scene engine plan', () => {
  const result = build('Benchmark results: 92 points against 88 points, 30% faster');
  assert.equal(result.enginePlan.template, 'chart-bars');
  assert.ok(result.enginePlan.operations.some(e=>e.operation==='evidence'));
  const prefixes = new Set(result.elements.map(e => e.label.split(' / ')[0]));
  for (const prefix of ['Type Motion', 'Evidence', 'Scene Template', 'Vector Forge']) {
    assert.ok(prefixes.has(prefix), prefix);
  }
  for (const element of result.elements) {
    assert.match(element.label, /^(PulseCut|Type Motion|Evidence|Scene Template|Caption Studio|MotionForge|Camera Motion|ChromaCraft|Audio Engine|Documentary Studio|Vector Forge) \/ /);
  }
});

test('deterministic: same input builds the same scene', () => {
  const a = build('It includes search, files, and code editing', 2);
  const b = build('It includes search, files, and code editing', 2);
  assert.deepEqual(
    a.elements.map(e => [e.id, e.label, e.text, e.delay, e.zIndex]),
    b.elements.map(e => [e.id, e.label, e.text, e.delay, e.zIndex]),
  );
  assert.equal(a.signature, b.signature);
  assert.equal(a.accent, b.accent);
});

test('operation plan considers all 13 operations per scene, selected by need', () => {
  const plan = typographicEnginePlan(LAUNCH_SCRIPT);
  const slugs=['asset-selection','vector-illustration','scene-composition','evidence','layer-motion','camera-framing','documentary','captions','kinetic-type','color-grade','audio-mix','music-source','foley-source'];
  for (const scene of plan) {
    assert.deepEqual(scene.considered.map(c => c.slug), slugs);
    for (const entry of scene.considered) assert.ok(entry.reason.length > 8);
    const selected=scene.considered.filter(c=>c.selected).map(c=>c.slug);
    assert.deepEqual(scene.operations.map(e=>e.operation),selected);
    assert.equal(scene.engines[0].engine, 'PulseCut');
    assert.match(scene.subModule, /typographic-director/);
    assert.match(scene.subModule, /sub-module/);
  }
  const iconScene = typographicEnginePlan([
    'You get a gift, a calendar invite, and laptop access',
  ])[0];
  assert.equal(iconScene.template, 'icon-grid');
  assert.equal(iconScene?.considered.find(c => c.slug === 'asset-selection')?.selected, true);
  const chartScene = plan.find(s => s.template === 'chart-bars');
  assert.equal(chartScene?.considered.find(c => c.slug === 'asset-selection')?.selected, false);
  assert.equal(chartScene?.considered.find(c => c.slug === 'evidence')?.selected, true);
  const ctaScene = plan[plan.length - 1];
  assert.equal(ctaScene.considered.find(c => c.slug === 'evidence')?.selected, false);
  assert.match(ctaScene.considered.find(c => c.slug === 'evidence')!.reason, /no literal/);
});

// ---------------------------------------------------------------------
// Proof-script regressions (contact sheet judged 2026-12-22): each
// scene of the launch proof must classify and extract as intended,
// with pricing later in the script not contaminating earlier scenes.
// ---------------------------------------------------------------------

const PROOF_SCRIPT = [
  'Today we are launching Lumen, a brand new AI model built for real work.',
  'This is version 2.5, and it is twice as fast as the one before it.',
  'It can write, code, reason, plan, and search the web for you.',
  'Lumen 2.5 versus the previous version: clearer answers, far fewer mistakes.',
  'On our hardest reasoning benchmark it scores 87 percent, up from 64 percent.',
  'Pricing stays simple: $8 a month for Starter, $20 for Pro, and $60 for Teams.',
  'The context limit stretches to 400K tokens, roughly 92 percent of a long novel.',
  'Faster does not equal sloppier, and bigger does not equal smarter.',
  'It plugs into your tools: calendar, email, docs, code, sheets, and chat.',
  'Tell us in the comments which job you would hand it first.',
];

const proofBuild = (index: number) =>
  typographicElements(PROOF_SCRIPT[index], index, `proof${index}`, 0, '9:16', {
    captions: PROOF_SCRIPT, index, duration: 3,
  });

const textsOf = (result: ReturnType<typeof proofBuild>, label: string) =>
  result.elements.filter(e => e.label === label || e.label.startsWith(`${label}: `)).map(e => e.text ?? '');

test('proof script: every scene classifies to its intended template', () => {
  assert.deepEqual(
    PROOF_SCRIPT.map((caption, i) => typographicTemplateFor(caption, i, PROOF_SCRIPT)),
    ['headline', 'headline', 'list-build', 'split-comparison', 'chart-bars',
      'pricing-cards', 'gauge', 'not-equal', 'icon-grid', 'cta-comment'],
  );
});

test('pricing template only when the caption itself is about pricing', () => {
  // "plan" as a verb in a capability list is not pricing, even though
  // pricing appears later in the same script.
  assert.equal(
    typographicTemplateFor(PROOF_SCRIPT[2], 2, PROOF_SCRIPT), 'list-build');
  assert.notEqual(
    typographicTemplateFor('It helps you plan your week, write, and search', 0, PROOF_SCRIPT),
    'pricing-cards');
  assert.equal(
    typographicTemplateFor('The Pro plan is $20 per month', 0, PROOF_SCRIPT),
    'pricing-cards');
  assert.equal(
    typographicTemplateFor('There is a free tier for everyone', 0, PROOF_SCRIPT),
    'pricing-cards');
  assert.equal(
    typographicTemplateFor('Pricing stays simple for every team', 0, PROOF_SCRIPT),
    'pricing-cards');
});

test('proof list build: five capability cards, all above the caption pill', () => {
  const result = proofBuild(2);
  assert.equal(result.template, 'list-build');
  assert.deepEqual(textsOf(result, 'Type Motion / list item'),
    ['Write', 'Code', 'Reason', 'Plan', 'Search']);
  const cards = result.elements.filter(e => e.label.startsWith('MotionForge / list build card'));
  assert.equal(cards.length, 5);
  for (const element of result.elements) {
    if (!element.fullBleed) {
      assert.ok(element.y + element.height <= 80,
        `${element.label} ends ${element.y + element.height}`);
    }
  }
});

test('proof split comparison: clean sides, text beside the icon, no overlap', () => {
  const result = proofBuild(3);
  assert.equal(result.template, 'split-comparison');
  assert.deepEqual(textsOf(result, 'Type Motion / comparison side'),
    ['LUMEN 2.5', 'THE PREVIOUS VERSION']);
  const icons = result.elements.filter(e => e.type === 'vector-icon');
  const sides = result.elements.filter(e => e.label.startsWith('Type Motion / comparison side'));
  assert.equal(icons.length, 2);
  sides.forEach((side, i) => {
    assert.ok(side.x >= icons[i].x + icons[i].width - 0.01,
      `side ${i} text x=${side.x} overlaps icon ending ${icons[i].x + icons[i].width}`);
    assert.ok(side.y + side.height <= 80);
  });
});

test('proof chart: 64 before, 87 now, accent bar visible, counting to 87', () => {
  const result = proofBuild(4);
  assert.equal(result.template, 'chart-bars');
  const bars = result.elements.filter(e => e.label.startsWith('Evidence / chart bar'));
  assert.deepEqual(bars.map(e => e.chartValues), [[64], [87]]);
  assert.deepEqual(bars.map(e => e.chartLabels), [['BEFORE'], ['NOW']]);
  assert.deepEqual(textsOf(result, 'Evidence / chart label'), ['BEFORE', 'NOW']);
  const fills = bars.map(e => e.vectorGraphic!.paths[0].fill);
  assert.notEqual(fills[0], fills[1]);
  for (const fill of fills) assert.notEqual(fill, result.background);
  const counting = result.elements.filter(e => e.label.startsWith('Evidence / counting value'));
  assert.equal(counting[counting.length - 1].text, '87%');
  assert.equal(textsOf(result, 'Evidence / chart value')[0], '64%');
  const headline = result.elements.find(e => e.label === 'Type Motion / headline');
  assert.equal(headline?.text, 'REASONING BENCHMARK');
  assert.ok((headline?.fontSize ?? 999) <= 84);
});

test('proof pricing: each card gets its own plan name', () => {
  const result = proofBuild(5);
  assert.equal(result.template, 'pricing-cards');
  assert.deepEqual(textsOf(result, 'Evidence / pricing plan'),
    ['STARTER', 'PRO', 'TEAMS']);
  assert.deepEqual(textsOf(result, 'Evidence / pricing value'),
    ['$8', '$20', '$60']);
  assert.ok(textsOf(result, 'Evidence / pricing period').includes('a month'));
  // The "X plan is $…" phrasing attaches the same way.
  const other = typographicElements(
    'Pricing is simple: the Starter plan is $9 per month, Pro is $29 per month, and Team is $79 per month.',
    5, 'p', 0, '9:16', { captions: PROOF_SCRIPT, index: 5, duration: 3 });
  assert.deepEqual(textsOf(other, 'Evidence / pricing plan'),
    ['STARTER', 'PRO', 'TEAM']);
});

test('proof gauge: context limit gauges 92%, not the 400K token figure', () => {
  const result = proofBuild(6);
  assert.equal(result.template, 'gauge');
  const track = result.elements.find(e => e.label === 'Evidence / gauge track');
  assert.deepEqual(track?.chartValues, [92]);
  const counting = result.elements.filter(e => e.label.startsWith('Evidence / counting value'));
  assert.equal(counting[counting.length - 1].text, '92%');
  assert.deepEqual(textsOf(result, 'Evidence / gauge label'), ['400K tokens']);
  const segments = result.elements.filter(e => e.label.startsWith('Evidence / gauge arc segment'));
  assert.equal(segments.length, 9);
  assert.equal(
    typographicTemplateFor('Accuracy score of 94% on the hardest suite', 0, PROOF_SCRIPT),
    'gauge');
});

test('proof not-equal: symbol is huge and centred between the blocks', () => {
  const result = proofBuild(7);
  assert.equal(result.template, 'not-equal');
  const symbol = result.elements.find(e => e.label === 'Type Motion / not-equal symbol');
  assert.ok(symbol);
  assert.equal(symbol.text, '≠');
  assert.ok(symbol.fontSize >= 300, `symbol fontSize ${symbol.fontSize}`);
  assert.ok(Math.abs(symbol.x + symbol.width / 2 - 50) <= 1.5,
    `symbol centre x ${symbol.x + symbol.width / 2}`);
  assert.ok(Math.abs(symbol.y + symbol.height / 2 - 45) <= 1.5,
    `symbol centre y ${symbol.y + symbol.height / 2}`);
});

test('proof icon grid: colon list items only, no intro glued to first card', () => {
  const result = proofBuild(8);
  assert.equal(result.template, 'icon-grid');
  assert.deepEqual(textsOf(result, 'Type Motion / icon card label'),
    ['Calendar', 'Email', 'Docs', 'Code']);
});

test('proof CTA: tell us in the comments is a comment CTA', () => {
  const result = proofBuild(9);
  assert.equal(result.template, 'cta-comment');
  assert.equal(
    typographicTemplateFor('Tell me in the comments what you think', 0, PROOF_SCRIPT),
    'cta-comment');
  const headline = result.elements.find(e => e.label === 'Type Motion / headline');
  assert.match(headline?.text ?? '', /WHICH JOB/);
  assert.deepEqual(textsOf(result, 'Type Motion / badge text'), ['IN THE COMMENTS']);
});

test('subject pill badge is wide enough for its text with real padding', () => {
  const result = proofBuild(0);
  const badgeText = result.elements.find(e => e.label === 'Type Motion / badge text');
  assert.equal(badgeText?.text, 'LUMEN 2.5');
  const pill = result.elements.find(e =>
    e.vectorGraphic?.paths.some(p => p.name === 'Pill badge'));
  assert.ok(pill?.vectorGraphic);
  // The pill is its own object layer: its element box is the pill itself.
  const pillLeft = pill.x;
  const pillWidth = pill.width;
  assert.ok(pillWidth >= 33, `pill width ${pillWidth}% clips "LUMEN 2.5"`);
  assert.ok(badgeText!.x - pillLeft >= 4,
    `badge text starts only ${badgeText!.x - pillLeft}% inside the pill`);
});

test('dark ground: accent-tinted stripes, corner accent is a ring not a disc', () => {
  const result = proofBuild(0); // dark variant, diagonal stripes
  const pattern = result.elements.find(e => e.label === 'Vector Forge / pattern ground');
  assert.ok(pattern?.vectorGraphic);
  for (const path of pattern.vectorGraphic.paths) {
    assert.equal(path.stroke, result.accent);
    assert.ok((path.appearance?.opacity ?? 1) <= 0.35);
  }
  const ground = result.elements.find(e => e.label === 'Scene Template / colour-block ground');
  assert.ok(ground?.vectorGraphic);
  for (const path of ground.vectorGraphic.paths) {
    assert.notEqual(path.fill, '#f59e0b', 'filled orange disc on the ground');
  }
  const ring = ground.vectorGraphic.paths.find(p => p.name === 'Colour block ring');
  assert.ok(ring);
  assert.equal(ring.fill, 'none');
  assert.ok((ring.appearance?.opacity ?? 1) <= 0.5);
});

test('owner verdict: typographic objects are separate own-box layers, only grounds are full-frame', () => {
  // Background and object are different things: the colour-block ground
  // (still background) and pattern ground (effect over it) are the only
  // full-frame graphics. Badge, disc, card and chart bar each carry
  // their own transparent box, so pop/slide animates the object in its
  // own place and it can be selected/dragged without moving the frame.
  for (const aspect of ['16:9', '9:16'] as const) {
    const headline = typographicElements(
      'Introducing Lumen 2.5, our fastest AI model for coding teams',
      0, 'arch', 10, aspect,
      { captions: LAUNCH_SCRIPT, index: 0, duration: 4 });
    const graphics = headline.elements.filter(e => e.vectorGraphic);
    const grounds = graphics.filter(e =>
      e.label === 'Scene Template / colour-block ground'
      || e.label === 'Vector Forge / pattern ground');
    assert.equal(grounds.length, 2, aspect);
    for (const ground of grounds) {
      assert.deepEqual([ground.x, ground.y, ground.width, ground.height],
        [0, 0, 100, 100], `${aspect} ${ground.label}`);
      assert.ok(!ground.motionTracks && !ground.loopAnimation,
        `${aspect} ${ground.label} must stay still`);
    }
    const objects = graphics.filter(e => !grounds.includes(e));
    assert.ok(objects.length >= 3, aspect);
    for (const object of objects) {
      assert.ok(object.width < 100 && object.height < 100,
        `${aspect} ${object.label} still full-frame ${object.width}x${object.height}`);
    }
    const disc = objects.find(e => e.label === 'Scene Template / icon disc');
    assert.ok(disc, aspect);
    // Disc centre stays where it was composed (right side, below middle),
    // now as the box centre its pop animation scales around.
    assert.ok(disc.x + disc.width / 2 > 65, `${aspect} disc centre x`);
    assert.ok(disc.y + disc.height / 2 > 50, `${aspect} disc centre y`);
    const chart = typographicElements(
      'Benchmark results: 92 points against 88 points, 30% faster',
      1, 'arch', 10, aspect,
      { captions: LAUNCH_SCRIPT, index: 1, duration: 4 });
    const bars = chart.elements.filter(e => e.label.startsWith('Evidence / chart bar'));
    assert.ok(bars.length >= 2, aspect);
    for (const bar of bars) {
      assert.ok(bar.width < 40 && bar.height < 60,
        `${aspect} bar box ${bar.width}x${bar.height}`);
    }
    // Bars sit at different x positions as separate layers.
    assert.notEqual(bars[0].x, bars[1].x, aspect);
  }
});

test('owner verdict: sentence-initial grammar word is not the typography subject', () => {
  // Live 9638a16 verdict class: typography randomly picked, unrelated to
  // the scene. A capital that only opens a sentence is grammar.
  for (const script of [
    ['The boat crossed the river past the lighthouse at dawn.', 'No boat came that winter.'],
    ['She threaded the needle and mended the torn shirt.', 'Her daughter watched and learned.'],
    ['Clean energy reached the village at last.', 'Solar panels lit every home.'],
    ['Forty taka bought the whole basket of mangoes.', 'Prices doubled by the next summer.'],
  ]) {
    const subject = analyzeTypographicScript(script).subject;
    assert.ok(!['No', 'Her', 'Clean', 'Prices', 'Solar', 'Forty'].includes(subject),
      `${script[0]} -> subject ${subject}`);
  }
  // Real names still win: known subject, internal capital, and a name
  // capitalised mid-sentence as well as at a sentence start.
  assert.match(analyzeTypographicScript(LAUNCH_SCRIPT).subject, /Claude/);
  assert.equal(analyzeTypographicScript([
    'NovaBank just launched its new banking app for investors.',
    'The platform tracks stocks and crypto, 2x faster than before.',
  ]).subject, 'NovaBank');
  assert.equal(analyzeTypographicScript([
    'Greenwashing is the word corporations invented for this.',
    'They call the practice Greenwashing in every report.',
  ]).subject, 'Greenwashing');
});

test('owner verdict: title-case run is not a brand, fuller known name wins', () => {
  // The capitalised run opening a sentence is grammar / title case as
  // a whole: its later words must not become the subject either.
  for (const [script, banned] of [
    [['Clean Energy reached the village this winter.',
      'Solar panels now power forty homes.'], ['Clean', 'Energy', 'Clean Energy']],
    [['New York launched a new app today.',
      'The app is faster and the pricing plan is free.'], ['York', 'New York']],
    [['January Sales launched a new phone.',
      'It is faster, with pricing plans and features.'], ['Sales', 'January Sales']],
    [['OK the new model launched today.',
      'It is faster with pricing plans.'], ['OK']],
  ] as const) {
    const subject = analyzeTypographicScript(script).subject;
    assert.ok(!banned.includes(subject as never),
      `${script[0]} -> subject ${subject}`);
  }
  // The fuller model name the script named carries the badge, not
  // just its first word; a lowercase-start known brand is seen at all.
  assert.equal(analyzeTypographicScript([
    'Claude Sonnet is here.',
    'Claude Sonnet scores 40% faster on benchmarks.',
  ]).subject, 'Claude Sonnet');
  assert.equal(analyzeTypographicScript([
    'Pixel Watch is here.',
    'Pixel Watch pricing starts at $20 per month.',
  ]).subject, 'Pixel Watch');
  assert.equal(analyzeTypographicScript([
    'iPhone 17 launched today.',
    'Pricing plans and benchmark scores are here.',
  ]).subject, 'iPhone 17');
});

test('owner verdict: repeated typographic parts own distinct layer identities', () => {
  // Background and object are separate, and every object layer is
  // individually editable — but comparison sides, chart bars, list
  // cards, pricing cards and icons all shared one label, so the
  // Layers panel showed indistinguishable rows and label targeting
  // could only mean the first. First keeps the exact label (her
  // existing manual edits still match it); later parts carry their
  // own content or an ordinal. No label repeats in any template.
  const captions = [
    'Clean energy for every home',
    'Prices rose 40 percent this year',
    'First the boat, then the lighthouse, then the market',
    'Coal versus solar',
    'Only 3 rupees a day',
    'Growth reached 90 percent of villages',
    'The old way is not the new way',
    'Step one, step two, step three, step four',
    'It includes maps, charts, photos and songs',
    'Basic 10 dollars, pro 25 dollars, team 60 dollars',
    'The score reached 8 out of 10',
  ];
  for (const aspect of ['16:9', '9:16'] as const) {
    captions.forEach((caption, i) => {
      const { elements } = typographicElements(caption, i, `id${i}`, 0, aspect,
        { captions, index: i, duration: 4 });
      const labels = elements.map(e => e.label);
      assert.equal(new Set(labels).size, labels.length,
        `${aspect} "${caption}" duplicate labels: ${labels.filter((l, j) => labels.indexOf(l) !== j)}`);
    });
  }
  const split = typographicElements('Coal versus solar', 3, 'id', 0, '16:9',
    { captions, index: 3, duration: 4 });
  const sides = split.elements.filter(e => e.label.startsWith('Type Motion / comparison side'));
  assert.equal(sides.length, 2);
  assert.equal(sides[0].label, 'Type Motion / comparison side');
  assert.match(sides[1].label, /SOLAR/i);
  const list = typographicElements('It includes maps, charts, photos and songs', 8, 'id', 0, '9:16',
    { captions, index: 8, duration: 4 });
  const items = list.elements.filter(e => e.label.startsWith('Type Motion / list item'));
  assert.ok(items.length >= 3);
  assert.equal(new Set(items.map(e => e.label)).size, items.length);
});
