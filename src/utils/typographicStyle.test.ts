import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTypographicScript,
  typographicElements,
  typographicEnginePlan,
  typographicTemplateFor,
  extractTypographicSubject,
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
    assert.ok(result.elements.length >= 4, caption);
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
  const cards = result.elements.filter(e => e.label === 'MotionForge / list build card');
  assert.ok(cards.length >= 3);
  const delays = cards.map(e => e.delay);
  for (let i = 1; i < delays.length; i += 1) assert.ok(delays[i] > delays[i - 1]);
  assert.ok(delays[delays.length - 1] <= 4 * 0.7 + 0.01);
  // No icon circles with tiny text: numbered nodes carry the order.
  assert.equal(result.elements.filter(e => e.type === 'vector-icon').length, 0);
  assert.ok(result.elements.filter(e => e.label === 'Scene Template / list node').length >= 3);
});

test('chart bars are separate layers and the top value counts via clipWindow slices', () => {
  const result = build('Benchmark results: 92 points against 88 points, 30% faster');
  const bars = result.elements.filter(e => e.label === 'Evidence / chart bar');
  assert.ok(bars.length >= 2);
  assert.ok(bars.every(e => e.fullBleed && e.chartValues?.length === 1));
  const slices = result.elements.filter(e => e.label === 'Evidence / counting value');
  assert.ok(slices.length >= 3);
  assert.ok(slices.every(e => e.clipWindow));
  const starts = slices.map(e => e.clipWindow!.start);
  for (let i = 1; i < starts.length; i += 1) assert.ok(starts[i] > starts[i - 1]);
  const values = slices.map(e => Number((e.text ?? '').replace(/[^0-9.]/g, '')));
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i] >= values[i - 1]);
  assert.match(slices[slices.length - 1].text ?? '', /92/);
  assert.ok(slices[slices.length - 1].clipWindow!.end >= 4);
});

test('pricing cards show literal prices only, pulled from the whole script', () => {
  const result = build('Pricing is simple for every team');
  const texts = result.elements.map(e => e.text ?? '').join(' ');
  assert.match(texts, /\$20/);
  assert.match(texts, /\$100/);
  const shown = [...texts.matchAll(/\$(\d+)/g)].map(m => m[1]);
  for (const amount of shown) assert.ok(['20', '100'].includes(amount), amount);
  const values = result.elements.filter(e => e.label === 'Evidence / pricing value');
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
  const segments = result.elements.filter(e => e.label === 'Evidence / gauge arc segment');
  assert.ok(segments.length >= 5);
  assert.ok(segments.every(e => e.clipWindow && e.clipWindow.end === 4));
  const starts = segments.map(e => e.clipWindow!.start);
  for (let i = 1; i < starts.length; i += 1) assert.ok(starts[i] > starts[i - 1]);
  const counting = result.elements.filter(e => e.label === 'Evidence / counting value');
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
    const names = scene.engines.map(e => e.engine);
    for (const required of ['PulseCut', 'Type Motion', 'Scene Template', 'Caption Studio',
      'MotionForge', 'Camera Motion', 'ChromaCraft', 'Audio Engine']) { // VectorForge OFF
      assert.ok(names.includes(required), `${scene.template} missing ${required}`);
    }
    assert.ok(!scene.engines.some(e => e.engine === 'Vector Forge'), 'VectorForge OFF');
    assert.equal(scene.considered.find(e => e.engine === 'Vector Forge')!.selected, false);
    const camera = scene.engines.find(e => e.engine === 'Camera Motion');
    assert.match(camera!.role, /locked|restraint/);
  }
  const chart = plan.find(s => s.template === 'chart-bars');
  assert.ok(chart?.engines.some(e => e.engine === 'Evidence'));
  const pricing = plan.find(s => s.template === 'pricing-cards');
  assert.ok(pricing?.engines.some(e => e.engine === 'Evidence'));
  const launch = plan[0];
  assert.ok(launch.engines.some(e => e.engine === 'Documentary Studio'));
  const cta = plan[plan.length - 1];
  assert.equal(cta.template, 'cta-comment');
  assert.ok(!cta.engines.some(e => e.engine === 'Evidence'));
});

test('elements carry owning-engine labels and the scene engine plan', () => {
  const result = build('Benchmark results: 92 points against 88 points, 30% faster');
  assert.equal(result.enginePlan.template, 'chart-bars');
  assert.ok(result.enginePlan.engines.some(e => e.engine === 'Evidence'));
  const prefixes = new Set(result.elements.map(e => e.label.split(' / ')[0]));
  for (const prefix of ['Type Motion', 'Evidence', 'Scene Template']) { // VectorForge OFF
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

test('engine plan considers all 11 engines per scene, selected by need', () => {
  const plan = typographicEnginePlan(LAUNCH_SCRIPT);
  const slugs = ['asset-vault', 'vector-forge', 'scene-template', 'evidence',
    'motion-forge', 'camera-motion', 'documentary-studio', 'caption-studio',
    'type-motion', 'chroma-craft', 'audio-engine'];
  for (const scene of plan) {
    assert.deepEqual(scene.considered.map(c => c.slug), slugs);
    for (const entry of scene.considered) assert.ok(entry.reason.length > 8);
    const selected = scene.considered.filter(c => c.selected).map(c => c.engine);
    assert.deepEqual(scene.engines.slice(1).map(e => e.engine), selected);
    assert.equal(scene.engines[0].engine, 'PulseCut');
    assert.match(scene.subModule, /typographic-director/);
    assert.match(scene.subModule, /sub-module/);
  }
  const iconScene = typographicEnginePlan([
    'You get a gift, a calendar invite, and laptop access',
  ])[0];
  assert.equal(iconScene.template, 'icon-grid');
  assert.equal(iconScene?.considered.find(c => c.slug === 'asset-vault')?.selected, false); // no icon circles
  const chartScene = plan.find(s => s.template === 'chart-bars');
  assert.equal(chartScene?.considered.find(c => c.slug === 'asset-vault')?.selected, false);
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
  result.elements.filter(e => e.label === label).map(e => e.text ?? '');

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
  const cards = result.elements.filter(e => e.label === 'MotionForge / list build card');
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
  assert.equal(textsOf(result, 'Type Motion / comparison side').join(' '),
    'LUMEN 2.5 THE PREVIOUS VERSION');
  assert.equal(result.elements.filter(e => e.type === 'vector-icon').length, 0);
  for (const side of result.elements.filter(e => e.label === 'Type Motion / comparison side')) {
    assert.ok(side.x + side.width <= 100, 'side text fits frame');
    assert.ok(side.y + side.height <= 80);
  }
});

test('proof chart: 64 before, 87 now, accent bar visible, counting to 87', () => {
  const result = proofBuild(4);
  assert.equal(result.template, 'chart-bars');
  const bars = result.elements.filter(e => e.label === 'Evidence / chart bar');
  assert.deepEqual(bars.map(e => e.chartValues), [[64], [87]]);
  assert.deepEqual(bars.map(e => e.chartLabels), [['BEFORE'], ['NOW']]);
  assert.deepEqual(textsOf(result, 'Evidence / chart label'), ['BEFORE', 'NOW']);
  const fills = bars.map(e => e.vectorGraphic!.paths[0].fill);
  assert.notEqual(fills[0], fills[1]);
  for (const fill of fills) assert.notEqual(fill, result.background);
  const counting = result.elements.filter(e => e.label === 'Evidence / counting value');
  assert.equal(counting[counting.length - 1].text, '87%');
  assert.equal(textsOf(result, 'Evidence / chart value')[0], '64%');
  assert.equal(textsOf(result, 'Type Motion / headline').join(' '), 'REASONING BENCHMARK');
  assert.ok(result.elements.filter(e => e.label === 'Type Motion / headline')
    .every(e => e.fontSize <= 84 && e.x + e.width <= 100));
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
  const counting = result.elements.filter(e => e.label === 'Evidence / counting value');
  assert.equal(counting[counting.length - 1].text, '92%');
  assert.deepEqual(textsOf(result, 'Evidence / gauge label'), ['400K tokens']);
  const segments = result.elements.filter(e => e.label === 'Evidence / gauge arc segment');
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
  const nodes = pill.vectorGraphic.paths.find(p => p.name === 'Pill badge')!.nodes;
  const xs = nodes.map(n => n.x);
  // Vector canvas centre slice for 9:16 is x 219..781 (562 units = 100%).
  const pillLeft = (Math.min(...xs) - 219) / 562 * 100;
  const pillWidth = (Math.max(...xs) - Math.min(...xs)) / 562 * 100;
  assert.ok(pillWidth >= 33, `pill width ${pillWidth}% clips "LUMEN 2.5"`);
  assert.ok(badgeText!.x - pillLeft >= 4,
    `badge text starts only ${badgeText!.x - pillLeft}% inside the pill`);
});

test('clean ground: no corner ring, diagonal or pattern (owner 2026-12-23)', () => {
  const result = proofBuild(0);
  assert.equal(result.elements.find(e => e.label === 'Vector Forge / pattern ground'), undefined);
  const ground = result.elements.find(e => e.label === 'Scene Template / colour-block ground');
  assert.ok(ground?.vectorGraphic);
  assert.equal(ground.vectorGraphic.paths.length, 1);
});

// ---------------------------------------------------------------------
// Quality round (Alisha verdict 2026-12-23: smoothness/quality not
// good): fine counting slices, narration-timed builds, whisper
// pattern, card shadow/border, coherent entrance direction.
// ---------------------------------------------------------------------

test('counting value rolls in many fine monotonic slices to the exact literal', () => {
  const result = proofBuild(4); // chart, counting to 87%
  const slices = result.elements.filter(e => e.label === 'Evidence / counting value');
  assert.ok(slices.length > 10, `only ${slices.length} counting slices`);
  const values = slices.map(e => Number((e.text ?? '').replace(/[^0-9.]/g, '')));
  for (let i = 1; i < values.length; i += 1) {
    assert.ok(values[i] >= values[i - 1], `value drops at slice ${i}`);
    const gap = slices[i].clipWindow!.start - slices[i - 1].clipWindow!.start;
    assert.ok(gap > 0 && gap <= 0.09, `slice gap ${gap}s is jerky`);
  }
  assert.equal(slices[slices.length - 1].text, '87%');
  assert.ok(slices[slices.length - 1].clipWindow!.end >= 3);
  // Ease-out: early slices cover more ground than late ones.
  assert.ok(values[2] - values[0] > values[values.length - 1] - values[values.length - 3]);
});

test('build delays follow word position in the caption, in order', () => {
  const result = proofBuild(2); // "It can write, code, reason, plan, and search…"
  const cards = result.elements.filter(e => e.label === 'MotionForge / list build card');
  const delays = cards.map(e => e.delay);
  for (let i = 1; i < delays.length; i += 1) assert.ok(delays[i] > delays[i - 1]);
  // "search" is spoken well after "write" — its card must land later,
  // not on an even spread tick.
  assert.ok(delays[delays.length - 1] - delays[0] > 0.5,
    `delays ${delays} do not track narration`);
  assert.ok(delays[delays.length - 1] <= 3 * 0.7 + 0.1);
  const pricing = proofBuild(5);
  const priceCards = pricing.elements.filter(e => e.label === 'Scene Template / pricing card');
  const priceDelays = priceCards.map(e => e.delay);
  for (let i = 1; i < priceDelays.length; i += 1) {
    assert.ok(priceDelays[i] > priceDelays[i - 1], `pricing delays ${priceDelays}`);
  }
});

test('no pattern ground in any variant (owner 2026-12-23)', () => {
  for (const index of [0, 1, 2]) {
    const result = typographicElements(PROOF_SCRIPT[index], index, 'p', 0, '9:16', {
      captions: PROOF_SCRIPT, index, duration: 3,
    });
    assert.equal(result.elements.find(e => e.label === 'Vector Forge / pattern ground'), undefined);
  }
});

test('cards are clean flat fills — no black shadow/border shade', () => {
  const result = proofBuild(5);
  const cards = result.elements.filter(e => e.label === 'Scene Template / pricing card');
  assert.equal(cards.length, 3);
  for (const card of cards) {
    assert.deepEqual(card.vectorGraphic!.paths.map(p => p.name), ['Pricing card']);
    assert.notEqual(card.vectorGraphic!.paths[0].fill, '#000000');
  }
});

test('one coherent entrance direction per template, ease-out settle', () => {
  const list = proofBuild(2);
  const cards = list.elements.filter(e => e.label === 'MotionForge / list build card');
  assert.ok(cards.every(e => e.animation === 'slide-up'));
  assert.ok(cards.every(e => e.easing === 'ease-out'));
  assert.ok(cards.every(e => (e.animDuration ?? 0) >= 0.65 && (e.animDuration ?? 9) <= 0.8));
  const pricing = proofBuild(5);
  const priceCards = pricing.elements.filter(e => e.label === 'Scene Template / pricing card');
  assert.ok(priceCards.every(e => e.animation === 'slide-up' && e.easing === 'ease-out'));
  const split = proofBuild(3);
  const sides = split.elements.filter(e => e.label === 'Evidence / comparison side');
  assert.deepEqual(sides.map(e => e.animation), ['slide-left', 'slide-right']);
});

test('pricing period sits on the price baseline, not floating right', () => {
  const result = proofBuild(5); // stacked cards, "$8 a month"
  const amount = result.elements.find(e => e.label === 'Evidence / pricing value');
  const period = result.elements.find(e => e.label === 'Evidence / pricing period');
  assert.ok(amount && period);
  assert.ok(period.x > amount.x && period.x < amount.x + 25,
    `period x=${period.x} vs amount x=${amount.x}`);
  assert.ok(period.y > amount.y && period.y < amount.y + 4,
    `period y=${period.y} vs amount y=${amount.y}`);
});

test('tier prices in words are pricing; from-to percent is chart not gauge', () => {
  assert.equal(typographicTemplateFor('Compare basic at 10 dollars and pro at 25 dollars.', 0, []), 'pricing-cards');
  assert.equal(typographicTemplateFor('Rendering grew from 40 percent to 85 percent efficiency.', 0, []), 'chart-bars');
  assert.equal(extractTypographicSubject(['Introducing a faster editor for small creators.', 'Rotate the product model to see every side.']), '');
});

test('tech loop regressions: fitted stacked headlines, ladder chart/pricing, subject palettes, no icons', () => {
  const tech = ['Introducing a faster editor for small creators.',
    'Rendering grew from 40 percent to 85 percent efficiency.',
    'Compare basic at 10 dollars and pro at 25 dollars.',
    'Rotate the product model to see every side in depth.',
    'The timeline stays smooth at sixty frames per second.',
    'Upgrade today and finish the film tonight.'];
  const scenes = tech.map((c, i) => typographicElements(c, i, 's', 0, '16:9',
    { captions: tech, index: i, duration: 4 }));
  for (const scene of scenes) {
    assert.equal(scene.elements.filter(e => e.type === 'vector-icon').length, 0);
    for (const e of scene.elements.filter(e => e.text)) {
      assert.ok(e.x >= 0 && e.x + e.width <= 101, `${e.label} "${e.text}" x+w=${e.x + e.width}`);
    }
  }
  // Chart: both values, BEFORE/AFTER pills, title without figures.
  const chart = scenes[1];
  assert.deepEqual(chart.elements.filter(e => e.label === 'Evidence / chart bar')
    .map(e => e.chartValues), [[40], [85]]);
  assert.deepEqual(textsOf(chart as never, 'Evidence / chart label'), ['BEFORE', 'AFTER']);
  assert.equal(chart.elements.find(e => e.label === 'Evidence / chart value')?.text, '40%');
  assert.equal(chart.elements.filter(e => e.label === 'Evidence / counting value').at(-1)?.text, '85%');
  assert.doesNotMatch(textsOf(chart as never, 'Type Motion / headline').join(' '), /40|85/);
  const barFills = chart.elements.filter(e => e.label === 'Evidence / chart bar')
    .map(e => e.vectorGraphic!.paths[0].fill);
  assert.ok(barFills.every(f => f !== '#ffffff' && f !== chart.background));
  // Pricing: fitted $10/$25, tier title, no clipped caption headline.
  const pricing = scenes[2];
  assert.deepEqual(textsOf(pricing as never, 'Evidence / pricing value'), ['$10', '$25']);
  assert.match(textsOf(pricing as never, 'Type Motion / headline').join(' '), /BASIC VS PRO/);
  // Headlines stack in fitted lines with a labelled diagram motif.
  for (const i of [3, 4, 5]) {
    const lines = scenes[i].elements.filter(e => e.label === 'Type Motion / headline');
    assert.ok(lines.length >= 2, `scene ${i + 1} headline lines`);
    assert.ok(lines.every(e => e.width <= 59), 'headline column fits');
    assert.ok(scenes[i].elements.some(e => e.label.startsWith('Scene Template / diagram ')));
    assert.ok(scenes[i].elements.some(e => e.label === 'Type Motion / diagram label'));
  }
  assert.match(scenes[3].signature, /zoom-map/);
  assert.match(scenes[4].signature, /timeline-track/); // rotated: editor scene already drew node-link
  assert.match(scenes[5].signature, /comparison-pair/); // rotated: ladder+trend already drawn
  // Different subjects, different grounds — no purple/black cycle.
  const grounds = new Set(scenes.slice(1).map(s => s.background));
  assert.ok(grounds.size >= 4, [...grounds].join(','));
  assert.ok(![...grounds].includes('#7c3aed'));
});

test('headline keeps grouped number intact (40,000 not split at comma)', () => {
  const caption = 'A village clinic receives 40,000 taka for new equipment.';
  const scene = typographicElements(caption, 0, 's', 0, '16:9',
    { captions: [caption], index: 0, duration: 5 });
  const headline = scene.elements
    .filter(e => e.label === 'Type Motion / headline')
    .map(e => e.text).join(' ');
  assert.match(headline, /40,000/);
  assert.doesNotMatch(headline, /\b40\s+000\b/);
});
