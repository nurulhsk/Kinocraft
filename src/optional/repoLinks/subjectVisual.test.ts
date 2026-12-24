import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectArtSvg, subjectsForCaption } from './subjectVisual';

const cornerDisc = (svg: string) =>
  [...svg.matchAll(/<circle cx="(\d+(?:\.\d+)?)" cy="(\d+(?:\.\d+)?)" r="(\d+(?:\.\d+)?)"/g)]
    .some(([, cx, cy, r]) => +cy <= 82 && +r >= 20 && (+cx <= 115 || +cx >= 365));

test('staged scenes: no baked corner sun on indoor/city subjects, sun kept in sun worlds', () => {
  for (const kind of ['pottery', 'city', 'spinningwheel'] as const) {
    const svg = subjectArtSvg(kind, '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
    assert.equal(cornerDisc(svg), false, `${kind} must not carry a random corner sun`);
  }
  const farm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
  assert.equal(cornerDisc(farm), true, 'farm keeps its sun');
  const darkFarm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9', light: 'dark' });
  assert.equal(cornerDisc(darkFarm), false, 'no sun at dark light even outdoors');
});

test('staged backdrop fades to the ground, no hard bottom edge, shadow stays under subject', () => {
  for (const stage of ['poster', 'hero-right', 'close'] as const) {
    const svg = subjectArtSvg('pottery', '#B56545', '#A79CA3', { fullFrame: true, stage, aspect: '16:9' });
    // backdrop is a gradient fading to transparent at its base
    assert.match(svg, /linearGradient id="bd-pottery-/, `${stage} backdrop gradient`);
    assert.match(svg, /offset="1"[^>]*stop-opacity="0"/, `${stage} backdrop fades out`);
    // backdrop opacity capped so the disc/arch never dominates
    const op = Number(svg.match(/offset="0"[^>]*stop-opacity="([\d.]+)"/)?.[1] ?? 1);
    assert.ok(op <= 0.44, `${stage} backdrop opacity ${op} too strong`);
    // ground shadow narrower than the subject art (~58% frame):
    // rx in canvas units must stay under 70 of 480 wide
    const shadow = svg.match(/<ellipse cx="[\d.]+" cy="[\d.]+" rx="([\d.]+)" ry="[\d.]+" fill="#000" opacity="\.13"\/>/);
    assert.ok(shadow, `${stage} shadow present`);
    assert.ok(Number(shadow![1]) <= 70, `${stage} shadow rx ${shadow![1]} too wide`);
  }
});

test('wrong-art guards: finance market is not a festival, emotion is not a heart', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  assert.ok(!kinds('The market crashed on Monday morning').includes('market'));
  assert.ok(kinds('The market crashed on Monday morning').includes('chart'));
  assert.ok(kinds('Interest rates rose again this month').includes('chart'));
  assert.ok(!kinds('Time flies when you are happy').includes('heart'));
  assert.ok(kinds('She fell in love with all her heart').includes('heart'));
  assert.ok(kinds('Joy and happy celebration filled the market street').includes('market'));
  // city art carries no baked accent sun on any path
  assert.equal(cornerDisc(subjectArtSvg('city', '#57A773', '#BFD8C8', {})), false);
});

test('metaphor objects draw no literal art, literal controls stay', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  assert.ok(!kinds('A wave of anger spread through the crowd').includes('sea'));
  assert.ok(!kinds('A flood of messages arrived overnight').includes('rain'));
  assert.ok(!kinds('He planted the idea in their minds').includes('farm'));
  assert.ok(!kinds('The bridge between the two families broke').includes('bridge'));
  assert.ok(!kinds('The window of opportunity is closing').includes('home'));
  assert.ok(!kinds('The heart of the problem is money').includes('heart'));
  assert.ok(!kinds('The job market is tough for graduates').includes('market'));
  assert.ok(kinds('She planted seeds in the garden').includes('farm'));
  assert.ok(kinds('The bridge connects two villages').includes('bridge'));
  assert.ok(kinds('She sells vegetables at the morning market').includes('market'));
});

test('relevance gate: metaphor/verb/abstract words draw no unrelated object', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  // Owner verdict 2026-12-24: many illogical objects unrelated to
  // the audio/script — honest typography instead of wrong art.
  assert.ok(!kinds("There's a beautiful word that corporations have for firing people").includes('city'));
  assert.ok(!kinds('Energy flows where attention goes').includes('solar'));
  assert.ok(!kinds('Power corrupts even good people').includes('solar'));
  assert.ok(!kinds('Train your mind to stay calm').includes('train'));
  assert.ok(!kinds('Train your mind to stay calm').includes('transport'));
  assert.ok(!kinds('The key to success is consistency').includes('home'));
  assert.ok(!kinds('A mountain of debt followed him for years').includes('mountain'));
  assert.ok(!kinds('An ocean of data surrounds every decision').includes('sea'));
  assert.ok(!kinds('A sea of faces filled the hall').includes('sea'));
  assert.ok(!kinds('A cloud of doubt hung over the plan').includes('rain'));
  assert.ok(!kinds('A river of people filled the street').includes('rain'));
  assert.ok(!kinds('Words can build bridges between strangers').includes('bridge'));
  assert.ok(!kinds('Your goal is to learn one thing deeply').includes('sport'));
  assert.ok(!kinds('Match made in heaven, they said').includes('sport'));
  assert.ok(!kinds('Book a flight before prices rise').includes('school'));
  assert.ok(!kinds('Leaf through the book slowly').includes('forest'));
  assert.ok(!kinds('The price of convenience is your privacy').includes('money'));
  assert.ok(!kinds('The body of work speaks for itself').includes('health'));
  assert.ok(!kinds('Brain of the computer failed').includes('health'));
  assert.ok(!kinds('The market rewards patience').includes('market'));
  assert.ok(kinds('The market rewards patience').includes('chart'));
  // Literal controls keep their illustration.
  assert.ok(kinds('The solar panel powers the home all day').includes('solar'));
  assert.ok(kinds('The price of rice rose again').includes('money'));
  assert.ok(kinds('He scored a goal in the final match').includes('sport'));
  assert.ok(kinds('The train crossed the river at dawn').includes('train'));
  assert.ok(kinds('She turned the key to the door').includes('home'));
  assert.ok(kinds('The bridge over the river connects two villages').includes('bridge'));
  assert.ok(kinds('City buildings and traffic filled the street').includes('city'));
  assert.ok(kinds('A wave crashed on the shore').includes('sea'));
});
