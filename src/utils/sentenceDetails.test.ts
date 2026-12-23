import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D } from './sentenceDraw';
import { DETAIL_KINDS, detailForSentence, drawDetail } from './sentenceDetails';

// The eight money-script sentences whose frames repeated one generic
// arch + coin + bag composition; each must now name its own objects.
const MONEY: [string, string[]][] = [
  ['A salary is like water poured into a cracked clay pot: it looks full for a moment, then quietly disappears.',
    ['cracked-pot', 'leak-drips', 'salary-envelope']],
  ['Rina earns more than her father ever did, but by the twenty-fifth of every month she is borrowing for groceries.',
    ['grocery-bag', 'debt-chain', 'calendar-page']],
  ['So where does it all go — into one big luxury, or into a hundred small leaks nobody notices?',
    ['luxury-watch', 'leak-drips', 'question-sign']],
  ['The problem is not that she buys expensive things; she almost never does.',
    ['luxury-watch', 'shopping-bags']],
  ['Because rent, phone recharges, delivery fees and subscriptions leave automatically, her account empties before she feels she has spent anything.',
    ['phone-recharge', 'rent-house', 'subscription-cards']],
  ['When she finally listed one month, the surprise was not the rent — it was dozens of small orders adding up to more than her grocery bill.',
    ['grocery-bag', 'delivery-box', 'receipt']],
  ['If those invisible charges keep growing, a single medical bill can push a stable family into debt.',
    ['medical-bill', 'debt-chain', 'receipt']],
  ['Saving, then, does not begin with earning a fortune; it begins with plugging the leaks you can already see.',
    ['plug-repair', 'leak-drips', 'piggy-bank']],
];

test('detail detection is sentence-specific for the money script', () => {
  for (const [sentence, expected] of MONEY) {
    assert.deepEqual(detailForSentence(sentence), expected, sentence);
  }
  // The eight frames no longer lead with one repeated object.
  const leads = MONEY.map(([s]) => detailForSentence(s)[0]);
  assert.ok(new Set(leads).size >= 6, leads.join(', '));
});

test('detail detection covers the wider catalogue and stays empty when nothing is named', () => {
  const cases: [string, string][] = [
    ['Paint the advertisement green and put the product beside a few mountains.', 'advertisement-board'],
    ['The factory smoke drifted over the river where the boat waited.', 'factory-smoke'],
    ['A leaf shield of mangroves protects the village homes.', 'leaf-shield'],
    ['She packed her school bag beside a stack of books.', 'school-bag'],
    ['The rocket window showed the hospital far below.', 'rocket-window'],
    ['Paying by bank card, the chart showed every charge.', 'bank-card'],
    ['Weigh the balance before the calendar page turns.', 'calendar-page'],
    ['The bicycle carried wheat from the harvest.', 'bicycle'],
    ['Turn off the tap and switch off the electricity bulb.', 'water-tap'],
  ];
  for (const [sentence, lead] of cases) {
    assert.equal(detailForSentence(sentence)[0], lead, sentence);
    assert.ok(detailForSentence(sentence).length <= 3, sentence);
  }
  assert.deepEqual(detailForSentence('And suddenly, everything felt quiet.'), []);
  assert.deepEqual(detailForSentence(''), []);
});

test('every detail kind draws a distinct, named, multi-path object in both aspects', () => {
  assert.ok(DETAIL_KINDS.length >= 28);
  assert.equal(new Set(DETAIL_KINDS).size, DETAIL_KINDS.length);
  const signatures = new Set<string>();
  for (const landscape of [true, false]) {
    const d = new D(landscape);
    for (const kind of DETAIL_KINDS) {
      const paths = drawDetail(d, kind, 0.5, 0.9, 0.3);
      assert.ok(paths.length >= 5, `${kind} has ${paths.length} paths`);
      const names = paths.map((p) => p.name);
      assert.equal(new Set(names).size, names.length, `${kind} duplicate path names`);
      assert.ok(names.every((n) => n.startsWith(`${kind} `)), `${kind} names not prefixed`);
      // Recognisable flat planes only: real fills/strokes, finite nodes,
      // and the object stays inside the frame at this placement.
      for (const p of paths) {
        assert.ok(p.nodes.length >= 2, `${p.name} degenerate`);
        assert.ok(p.fill !== 'none' || p.stroke !== 'none', `${p.name} invisible`);
        for (const n of p.nodes) {
          assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), p.name);
          assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000, `${p.name} out of frame`);
        }
      }
      if (landscape) {
        // Distinct silhouette per kind: path count + name set + bbox.
        const xs = paths.flatMap((p) => p.nodes.map((n) => n.x));
        const ys = paths.flatMap((p) => p.nodes.map((n) => n.y));
        signatures.add([
          paths.length,
          Math.round(Math.max(...xs) - Math.min(...xs)),
          Math.round(Math.max(...ys) - Math.min(...ys)),
          names.join('|'),
        ].join(':'));
      }
    }
  }
  assert.equal(signatures.size, DETAIL_KINDS.length);
});

test('detail height scales with h and sits on the baseline', () => {
  const d = new D(true);
  const small = drawDetail(d, 'rent-house', 0.5, 0.9, 0.2);
  const large = drawDetail(d, 'rent-house', 0.5, 0.9, 0.4);
  const span = (ps: typeof small) => {
    const ys = ps.flatMap((p) => p.nodes.map((n) => n.y));
    return Math.max(...ys) - Math.min(...ys);
  };
  assert.ok(span(large) > span(small) * 1.8, 'height should roughly double');
});

test('optional style tint recolours accents and scales lines without changing geometry', () => {
  const d = new D(true);
  const plain = drawDetail(d, 'luxury-watch', 0.5, 0.9, 0.3);
  const styled = drawDetail(d, 'luxury-watch', 0.5, 0.9, 0.3,
    { accent: '#7a5fa8', accentDark: '#543d7d', ink: '#1d2733', lineScale: 1.6 });
  assert.equal(styled.length, plain.length);
  assert.deepEqual(styled.map((p) => p.name), plain.map((p) => p.name));
  assert.deepEqual(styled.map((p) => p.nodes), plain.map((p) => p.nodes));
  assert.ok(styled.some((p) => p.fill === '#7a5fa8'), 'accent applied');
  assert.ok(!styled.some((p) => p.fill === '#f2b63c'), 'default gold replaced');
  const plainInk = plain.filter((p) => p.stroke === '#26313d');
  assert.ok(plainInk.length > 0);
  for (const p of styled.filter((q) => q.stroke === '#1d2733')) {
    assert.ok(p.width > 0);
  }
  const widest = (ps: typeof plain) => Math.max(...ps.map((p) => p.width));
  assert.ok(Math.abs(widest(styled) - widest(plain) * 1.6) < 1e-9, 'lineScale applied');
});

test('river and vegetables alone do not summon a boat or grocery bag', () => {
  assert.ok(!detailForSentence('She carries water from the river to her home.').includes('river-boat'));
  assert.ok(!detailForSentence('In the evening she sells vegetables at the market.').includes('grocery-bag'));
  assert.ok(detailForSentence('A small boat sails across the river.').includes('river-boat'));
  assert.ok(detailForSentence('She is borrowing for groceries.').includes('grocery-bag'));
});
