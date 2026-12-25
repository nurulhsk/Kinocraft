import type { D, Pt } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Sentence-specific secondary objects.
 *
 * The hero carries the sentence's main subject; these smaller details carry
 * what the sentence actually mentions — the rent house, the phone recharge,
 * the cracked pot — so consecutive money frames stop repeating one generic
 * arch + coin + bag composition. Each kind is a distinct flat
 * Illustrator-style silhouette (base colour, one shade plane, one
 * highlight), authored in hero-local units: u across, v up from the
 * baseline, 1 unit = height h. Width stays within u = +/-0.48. No text.
 */

export const DETAIL_KINDS = [
  'salary-envelope', 'cracked-pot', 'grocery-bag', 'luxury-watch', 'leak-drips',
  'rent-house', 'phone-recharge', 'subscription-cards', 'medical-bill', 'debt-chain',
  'plug-repair', 'calendar-page', 'shopping-bags', 'delivery-box', 'receipt',
  'bank-card', 'piggy-bank', 'scale-balance', 'chart-paper', 'factory-smoke',
  'leaf-shield', 'question-sign', 'advertisement-board', 'product-bottle',
  'mountain-flag', 'river-boat', 'school-bag', 'hospital-cross', 'rocket-window',
  'book-stack', 'water-tap', 'electricity-bulb', 'bicycle', 'wheat-sheaf',
] as const;

export type DetailKind = (typeof DETAIL_KINDS)[number];

/* ------------------------------------------------------------------ */
/* Detection: meaning first, most specific object first, max three.    */
/* ------------------------------------------------------------------ */

interface Rule {
  kind: DetailKind;
  re: RegExp;
  /** Higher = more specific to the sentence; ties keep mention order. */
  score: number;
  /** Implied companions (a cracked pot leaks; a medical bill chains debt). */
  also?: DetailKind[];
}

const RULES: Rule[] = [
  { kind: 'cracked-pot', re: /\b(cracked|broken|leaky)\s+(clay\s+)?(pot|pitcher|vessel|jar)\b|\bclay pot\b|\bwater (is )?poured\b/i, score: 100, also: ['leak-drips'] },
  { kind: 'plug-repair', re: /\bplug\w*\b[^.]{0,24}\bleak|\bstop\w*\s+(the\s+)?leaks?\b|\bfix\w*\s+(the\s+)?leaks?\b|\bseal\w*\s+(the\s+)?(leak|crack)/i, score: 100, also: ['leak-drips'] },
  { kind: 'medical-bill', re: /\bmedical (bill|bills|expense|expenses|cost|costs)\b|\bhospital bill\b|\btreatment (bill|cost)\b/i, score: 98, also: ['debt-chain'] },
  { kind: 'phone-recharge', re: /\b(phone|mobile|data|recharge)\w*\b[^.]{0,16}\brecharge|\brecharge\w*\b|\bmobile (bill|plan)\b/i, score: 96 },
  { kind: 'rent-house', re: /\brent\w*\b|\blandlord\b|\bhouse rent\b/i, score: 94 },
  { kind: 'subscription-cards', re: /\bsubscription\w*\b|\bstreaming (plan|service)\b|\bmembership fee\b/i, score: 94 },
  { kind: 'grocery-bag', re: /\bgrocer\w*\b|\bvegetables?\b|\brice and (dal|oil)\b|\bkitchen (supplies|essentials)\b/i, score: 92 },
  { kind: 'luxury-watch', re: /\bluxur\w*\b|\bexpensive (things|items|watch|car|phone)\b|\bdesigner\b|\bgold watch\b/i, score: 90 },
  { kind: 'leak-drips', re: /\bleak\w*\b|\bdrip\w*\b|\bseeps?\b|\btrickl\w*\b/i, score: 88 },
  { kind: 'delivery-box', re: /\bdelivery\b|\bdelivered\b|\border\w*\b|\bparcel\b|\bpackage arrives\b/i, score: 88 },
  { kind: 'debt-chain', re: /\bdebt\w*\b|\bloan\w*\b|\bborrow\w*\b|\binterest (keeps|grows|piles)\b|\bowes?\b/i, score: 86 },
  { kind: 'salary-envelope', re: /\bsalary\b|\bwages?\b|\bpayday\b|\bpay ?slip\b|\bmonthly pay\b/i, score: 86 },
  { kind: 'calendar-page', re: /\bcalendar\b|\bmonth[- ]end\b|\bend of (the|every) month\b|\btwenty[- ]fifth\b|\b\d{1,2}(st|nd|rd|th) of (the|every) month\b|\bevery month\b/i, score: 84 },
  { kind: 'piggy-bank', re: /\bsav(e|es|ed|ing|ings)\b|\bsavings\b|\bset aside\b|\bput aside\b/i, score: 84 },
  { kind: 'receipt', re: /\bcharges?\b|\bfees?\b|\breceipt\w*\b|\bbill\w*\b|\blisted\b|\bitemi[sz]ed\b/i, score: 80 },
  { kind: 'shopping-bags', re: /\bshopping\b|\bbuys?\b|\bbought\b|\bpurchas\w*\b|\bspending\b|\bspent\b/i, score: 76 },
  { kind: 'bank-card', re: /\bbank (account|card)\b|\baccount empties\b|\bdebit card\b|\bcredit card\b|\bauto[- ]?debit\b|\bleave automatically\b|\bemi\b/i, score: 82 },
  { kind: 'scale-balance', re: /\bbalance\b|\bweigh\w*\b|\bversus\b|\bvs\.?\b|\bcompared (to|with)\b|\bmore than\b[^.]{0,30}\bless than\b/i, score: 70 },
  { kind: 'chart-paper', re: /\bchart\b|\bgraph\b|\bstatistics\b|\bdata shows\b|\bfigures show\b|\bpercentage\b/i, score: 78 },
  { kind: 'factory-smoke', re: /\bfactor(y|ies)\b|\bindustr\w*\b|\bchimney\b|\bsmoke\b|\bcorporation\b/i, score: 84 },
  { kind: 'leaf-shield', re: /\bprotect\w*\b[^.]{0,30}\b(village|nature|forest|coast|family|home)|\bmangrove\w*\b|\bshield\b|\bforest\b|\bnature\b/i, score: 80 },
  { kind: 'advertisement-board', re: /\badvertis\w*\b|\bbillboard\b|\bhoarding\b|\bpaint\w*[^.]{0,20}\bgreen\b/i, score: 88 },
  { kind: 'product-bottle', re: /\bproduct\b|\bbottle\b|\bpackaging\b|\bbrand\b/i, score: 82 },
  { kind: 'mountain-flag', re: /\bmountains?\b|\bhills?\b|\bsummit\b|\bpeak\b/i, score: 84 },
  { kind: 'river-boat', re: /\b(?:boats?|sailboats?|ferry|ferries|ships?|canoes?|rowboats?)\b/i, score: 80 },
  { kind: 'school-bag', re: /\bschool\b|\bstudent\w*\b|\bclassroom\b|\bteacher\b/i, score: 84 },
  { kind: 'hospital-cross', re: /\bhospital\b|\bdoctor\b|\bclinic\b|\billness\b|\bsick\b/i, score: 82 },
  { kind: 'rocket-window', re: /\brocket\b|\bspace\b|\bsatellite\b|\bastronaut\b|\borbit\b/i, score: 88 },
  { kind: 'book-stack', re: /\bbooks?\b|\bstudy\w*\b|\bread\w*\b|\blibrary\b|\bknowledge\b/i, score: 78 },
  { kind: 'water-tap', re: /\btap\b|\btubewell\w*\b|\bdrinking water\b|\bfetch water\b/i, score: 84 },
  { kind: 'electricity-bulb', re: /\belectricity\b|\belectric bill\b|\blight bulb\b|\bpower cut\b|\blamp\b/i, score: 84 },
  { kind: 'bicycle', re: /\bbicycle\b|\bcycle\b|\bbike\b/i, score: 86 },
  { kind: 'wheat-sheaf', re: /\bwheat\b|\bharvest\b|\bcrops?\b|\bgrain\b|\bpaddy\b|\bfarmer\b/i, score: 82 },
  { kind: 'question-sign', re: /\bquestion\b|\bwhy\b|\bwhere does\b|\bwhat if\b|\?/i, score: 40 },
  // Weak implications, only when nothing more specific claimed the frame.
  { kind: 'salary-envelope', re: /\bearn\w*\b|\bincome\b|\bfortune\b/i, score: 50 },
  { kind: 'calendar-page', re: /\bone month\b|\bmonthly\b|\bmonth\b/i, score: 46 },
  { kind: 'shopping-bags', re: /\bexpensive\b/i, score: 52 },
];

/**
 * Up to three secondary objects the sentence mentions or clearly implies,
 * most specific first. Empty when the sentence names nothing drawable —
 * the caller then keeps the hero alone rather than inventing clutter.
 */
export function detailForSentence(text: string): DetailKind[] {
  const found = new Map<DetailKind, { score: number; at: number }>();
  const offer = (kind: DetailKind, score: number, at: number) => {
    const prev = found.get(kind);
    if (!prev || score > prev.score) found.set(kind, { score, at });
  };
  // An ordinary deposit, loan origination or repayment is not an
  // imprisonment/financial-distress claim. Keep the literal financial hero;
  // the shackled-ball metaphor requires actual hardship evidence.
  const neutralBanking = /\b(?:bank|account|lender)\b/i.test(text) && /\b(?:deposit\w*|receiv\w*|issu\w*|approv\w*|repay\w*|transfer\w*)\b/i.test(text)
    && !/\b(?:burden\w*|trap\w*|struggl\w*|unpayable|overdue|default\w*|cannot pay|unable to pay|debt crisis|interest piles)\b/i.test(text);
  for (const rule of RULES) {
    if (neutralBanking && rule.kind === 'debt-chain') continue;
    const m = rule.re.exec(text);
    if (!m) continue;
    // "the surprise was not the rent" — a negated mention is background,
    // not the object the sentence is about.
    const negated = /\bnot the\s*$/i.test(text.slice(Math.max(0, m.index - 12), m.index));
    offer(rule.kind, negated ? rule.score - 50 : rule.score, m.index);
    // Companions sit just under their parent so pairs stay adjacent.
    rule.also?.forEach((k, i) => offer(k, rule.score - 1 - i, m.index));
  }
  return [...found.entries()]
    .sort((a, b) => b[1].score - a[1].score || a[1].at - b[1].at)
    .slice(0, 3)
    .map(([kind]) => kind);
}

/* ------------------------------------------------------------------ */
/* Drawing kit (same hero-local convention as sentenceHeroesA/B/C).    */
/* ------------------------------------------------------------------ */

type UV = [number, number];

function fr(d: D, cx: number, baseY: number, h: number) {
  const k = (h * d.H) / d.W;
  const X = (u: number) => cx + u * k;
  const Y = (v: number) => baseY - v * h;
  const R = (r: number) => (r * h * d.H) / d.S;
  const P = (u: number, v: number): Pt => [X(u), Y(v)];
  const pts = (a: UV[]): Pt[] => a.map(([u, v]) => P(u, v));
  return {
    d, X, Y, R, P,
    poly: (n: string, a: UV[], fill: string) => d.poly(n, pts(a), fill),
    blob: (n: string, a: UV[], fill: string) => d.blob(n, pts(a), fill),
    ell: (n: string, u: number, v: number, ru: number, rv: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(ru), R(rv), fill, stroke, R(w)),
    circ: (n: string, u: number, v: number, r: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(r), R(r), fill, stroke, R(w)),
    /** u = left edge, v = top edge, w/hh in hero units. */
    rect: (n: string, u: number, v: number, w: number, hh: number, r: number, fill: string) =>
      d.rect(n, X(u), Y(v), w * k, hh * h, r * k, fill),
    line: (n: string, a: UV[], stroke: string, w: number) => d.line(n, pts(a), stroke, R(w)),
    spark: (n: string, u: number, v: number, r: number, fill: string) =>
      d.sparkle(n, X(u), Y(v), R(r), fill),
  };
}
type F = ReturnType<typeof fr>;
type Painter = (f: F) => VectorPath[];

const INK = '#26313d';
const CREAM = '#f6ecd9';
const PAPER = '#fdf6e3';
const GOLD = '#f2b63c';
const GOLD_D = '#c98a1e';
const TEAL = '#2e8b8b';
const TEAL_D = '#1f6464';
const RED = '#c9503c';
const RED_D = '#9c3a2b';
const GREEN = '#5d9c59';
const GREEN_D = '#3f7339';
const BLUE = '#4a7fb5';
const BLUE_D = '#33597f';
const CLAY = '#b06a3b';
const CLAY_D = '#8a4f28';
const WOOD = '#8a6844';
const WOOD_D = '#6b4a35';

const shadow = (f: F, w = 0.4) => f.ell('Ground shadow', 0, 0.012, w, 0.03, '#c3cfd8');
const drop = (f: F, n: string, u: number, v: number, s: number, fill: string) =>
  f.blob(n, [[u, v + s], [u + s * 0.62, v + s * 0.1], [u + s * 0.5, v - s * 0.55],
    [u, v - s * 0.78], [u - s * 0.5, v - s * 0.55], [u - s * 0.62, v + s * 0.1]], fill);
const cross = (f: F, n: string, u: number, v: number, s: number, fill: string) =>
  f.poly(n, [[u - s * 0.34, v + s], [u + s * 0.34, v + s], [u + s * 0.34, v + s * 0.34],
    [u + s, v + s * 0.34], [u + s, v - s * 0.34], [u + s * 0.34, v - s * 0.34],
    [u + s * 0.34, v - s], [u - s * 0.34, v - s], [u - s * 0.34, v - s * 0.34],
    [u - s, v - s * 0.34], [u - s, v + s * 0.34], [u - s * 0.34, v + s * 0.34]], fill);

const PAINTERS: Record<DetailKind, Painter> = {
  'salary-envelope': (f) => [
    shadow(f, 0.44),
    f.rect('Envelope body', -0.44, 0.78, 0.88, 0.62, 0.03, CREAM),
    f.poly('Envelope shade', [[0.08, 0.16], [0.44, 0.16], [0.44, 0.78], [0.08, 0.52]], '#e8d9b8'),
    f.poly('Envelope flap', [[-0.44, 0.78], [0.44, 0.78], [0, 0.42]], '#e2cfa3'),
    f.line('Envelope flap edge', [[-0.44, 0.78], [0, 0.42], [0.44, 0.78]], GOLD_D, 0.018),
    f.circ('Envelope seal', 0, 0.44, 0.085, RED),
    f.spark('Envelope seal star', 0, 0.44, 0.045, '#f6c9b8'),
    // Banknotes peeking from the top.
    f.rect('Banknote left', -0.3, 1.0, 0.34, 0.3, 0.02, GREEN),
    f.rect('Banknote right', 0.02, 0.96, 0.34, 0.26, 0.02, '#79b873'),
    f.circ('Banknote medallion', -0.13, 0.88, 0.055, PAPER),
  ],

  'cracked-pot': (f) => [
    shadow(f, 0.36),
    f.blob('Pot body', [[-0.2, 0.86], [-0.36, 0.62], [-0.34, 0.3], [-0.18, 0.08],
      [0.18, 0.08], [0.34, 0.3], [0.36, 0.62], [0.2, 0.86]], CLAY),
    f.blob('Pot shade', [[0.06, 0.86], [0.3, 0.6], [0.3, 0.3], [0.16, 0.09],
      [0.02, 0.09], [0.1, 0.45]], CLAY_D),
    f.rect('Pot rim', -0.24, 0.98, 0.48, 0.13, 0.04, CLAY_D),
    f.ell('Pot water surface', 0, 0.95, 0.19, 0.045, BLUE),
    f.line('Pot crack', [[-0.08, 0.84], [-0.02, 0.66], [-0.12, 0.52], [-0.03, 0.36], [-0.1, 0.2]], INK, 0.02),
    f.line('Pot crack branch', [[-0.02, 0.66], [0.12, 0.56], [0.2, 0.6]], INK, 0.014),
    f.line('Pot painted band', [[-0.35, 0.55], [-0.18, 0.5], [0, 0.55], [0.18, 0.5], [0.35, 0.55]], CREAM, 0.03),
    drop(f, 'Pot escaping drop', -0.16, 0.14, 0.07, BLUE),
    f.ell('Pot puddle', -0.05, 0.03, 0.3, 0.035, '#9fc3dd'),
  ],

  'grocery-bag': (f) => [
    shadow(f, 0.36),
    // Greens and a bottle neck rising out of the bag.
    f.blob('Leafy greens', [[-0.26, 0.78], [-0.34, 0.94], [-0.16, 1.0], [-0.04, 0.9], [-0.08, 0.76]], GREEN),
    f.blob('Leafy greens light', [[-0.2, 0.84], [-0.24, 0.96], [-0.1, 0.96], [-0.08, 0.84]], '#7fb877'),
    f.rect('Oil bottle neck', 0.14, 0.98, 0.11, 0.24, 0.03, GOLD_D),
    f.circ('Tomato', 0.02, 0.84, 0.09, RED),
    f.poly('Tomato stem', [[-0.03, 0.92], [0.02, 0.98], [0.07, 0.92]], GREEN_D),
    f.poly('Bag body', [[-0.34, 0.8], [0.34, 0.8], [0.28, 0.04], [-0.28, 0.04]], '#d9b380'),
    f.poly('Bag shade', [[0.1, 0.8], [0.34, 0.8], [0.28, 0.04], [0.08, 0.04]], '#bd945e'),
    f.rect('Bag folded rim', -0.35, 0.86, 0.7, 0.09, 0.02, '#c8a26c'),
    f.line('Bag handle', [[-0.16, 0.86], [-0.16, 0.68], [0.16, 0.68], [0.16, 0.86]], WOOD_D, 0.022),
    f.ell('Bag rice patch', -0.1, 0.34, 0.13, 0.16, CREAM),
  ],

  'luxury-watch': (f) => [
    shadow(f, 0.3),
    f.rect('Watch strap top', -0.11, 1.0, 0.22, 0.34, 0.05, INK),
    f.rect('Watch strap bottom', -0.11, 0.36, 0.22, 0.34, 0.05, INK),
    f.line('Strap stitching top', [[0, 0.99], [0, 0.7]], GOLD, 0.014),
    f.line('Strap stitching bottom', [[0, 0.33], [0, 0.05]], GOLD, 0.014),
    f.circ('Watch case', 0, 0.52, 0.27, GOLD),
    f.circ('Watch face', 0, 0.52, 0.225, PAPER),
    f.circ('Watch inner ring', 0, 0.52, 0.17, 'none', GOLD_D, 0.014),
    f.line('Hour hand', [[0, 0.52], [0.09, 0.62]], INK, 0.03),
    f.line('Minute hand', [[0, 0.52], [-0.13, 0.46]], INK, 0.022),
    f.circ('Watch centre pin', 0, 0.52, 0.03, RED),
    f.rect('Watch crown', 0.26, 0.57, 0.07, 0.1, 0.02, GOLD_D),
    f.spark('Watch glint', 0.3, 0.86, 0.09, GOLD),
    f.spark('Watch glint small', -0.32, 0.72, 0.055, '#ffe3a1'),
  ],

  'leak-drips': (f) => [
    shadow(f, 0.38),
    // A pipe elbow across the top, dripping from its joint.
    f.rect('Pipe horizontal', -0.46, 0.98, 0.72, 0.16, 0.05, BLUE_D),
    f.rect('Pipe vertical', 0.1, 0.98, 0.16, 0.34, 0.05, BLUE_D),
    f.rect('Pipe joint band', -0.06, 1.0, 0.12, 0.2, 0.03, INK),
    f.line('Pipe shine', [[-0.42, 0.92], [0.2, 0.92]], '#bcd6ec', 0.025),
    drop(f, 'Falling drop large', 0, 0.6, 0.11, BLUE),
    drop(f, 'Falling drop medium', 0.18, 0.44, 0.085, '#6fa3cf'),
    drop(f, 'Falling drop small', -0.14, 0.3, 0.065, '#9fc3dd'),
    f.ell('Drip puddle', 0.02, 0.045, 0.36, 0.05, '#9fc3dd'),
    f.ell('Puddle ripple', 0.02, 0.05, 0.2, 0.028, 'none', BLUE, 0.016),
    f.ell('Puddle ripple inner', 0.02, 0.05, 0.1, 0.016, 'none', BLUE_D, 0.012),
  ],

  'rent-house': (f) => [
    shadow(f, 0.46),
    f.rect('House wall', -0.34, 0.58, 0.68, 0.54, 0.02, CREAM),
    f.poly('House wall shade', [[0.12, 0.04], [0.34, 0.04], [0.34, 0.58], [0.12, 0.58]], '#e8d9b8'),
    f.poly('House roof', [[-0.46, 0.56], [0, 0.94], [0.46, 0.56], [0.36, 0.56], [0, 0.82], [-0.36, 0.56]], RED),
    f.poly('Roof shade', [[0, 0.94], [0.46, 0.56], [0.36, 0.56], [0, 0.82]], RED_D),
    f.rect('Chimney', 0.2, 0.92, 0.12, 0.24, 0.02, CLAY_D),
    f.rect('House door', -0.11, 0.42, 0.22, 0.38, 0.03, TEAL_D),
    f.circ('Door knob', 0.06, 0.22, 0.025, GOLD),
    f.rect('Window left', -0.28, 0.5, 0.14, 0.16, 0.02, BLUE),
    f.rect('Window right', 0.16, 0.5, 0.14, 0.16, 0.02, BLUE),
    f.line('Window cross left', [[-0.21, 0.5], [-0.21, 0.34]], CREAM, 0.014),
    f.line('Window cross right', [[0.23, 0.5], [0.23, 0.34]], CREAM, 0.014),
    // Rent envelope tucked at the doorstep.
    f.rect('Doorstep envelope', 0.14, 0.16, 0.3, 0.13, 0.02, PAPER),
    f.line('Doorstep envelope flap', [[0.14, 0.16], [0.29, 0.08], [0.44, 0.16]], GOLD_D, 0.014),
  ],

  'phone-recharge': (f) => [
    shadow(f, 0.28),
    f.rect('Phone body', -0.21, 0.96, 0.42, 0.9, 0.07, INK),
    f.rect('Phone screen', -0.165, 0.88, 0.33, 0.68, 0.04, '#bfe3e0'),
    f.rect('Screen header bar', -0.165, 0.88, 0.33, 0.12, 0.03, TEAL),
    f.circ('Recharge bolt badge', 0, 0.58, 0.13, GOLD),
    f.poly('Recharge bolt', [[0.035, 0.68], [-0.06, 0.55], [-0.005, 0.55], [-0.035, 0.46], [0.06, 0.59], [0.005, 0.59]], INK),
    f.rect('Balance bar full', -0.12, 0.38, 0.24, 0.055, 0.025, GREEN),
    f.rect('Balance bar track', -0.12, 0.3, 0.24, 0.055, 0.025, '#d8e6e2'),
    f.circ('Phone home dot', 0, 0.13, 0.032, '#5a6a76'),
    f.line('Signal arc one', [[0.3, 0.82], [0.38, 0.9], [0.46, 0.82]], TEAL, 0.028),
    f.line('Signal arc two', [[0.26, 0.72], [0.38, 0.84], [0.5, 0.72]], TEAL_D, 0.028),
    f.spark('Recharge spark', -0.34, 0.86, 0.07, GOLD),
  ],

  'subscription-cards': (f) => [
    shadow(f, 0.44),
    f.rect('Card back', -0.42, 0.86, 0.68, 0.44, 0.05, BLUE_D),
    f.rect('Card middle', -0.34, 0.76, 0.68, 0.44, 0.05, TEAL),
    f.rect('Card front', -0.26, 0.64, 0.68, 0.44, 0.05, '#7a5fa8'),
    f.rect('Card front stripe', -0.26, 0.64, 0.68, 0.11, 0.03, INK),
    f.rect('Card chip', -0.14, 0.42, 0.15, 0.11, 0.02, GOLD),
    f.line('Card number dots', [[0.08, 0.36], [0.34, 0.36]], PAPER, 0.035),
    f.line('Card name line', [[-0.14, 0.27], [0.12, 0.27]], '#d9cdf0', 0.028),
    // Renewal arrows circling above the stack.
    f.line('Renewal arrow arc', [[-0.3, 0.9], [-0.12, 1.0], [0.12, 1.0], [0.3, 0.9]], GOLD_D, 0.03),
    f.poly('Renewal arrow head', [[0.2, 0.98], [0.34, 0.86], [0.18, 0.84]], GOLD_D),
    f.circ('Card play badge', 0.3, 0.42, 0.075, PAPER),
    f.poly('Card play triangle', [[0.27, 0.47], [0.27, 0.37], [0.36, 0.42]], RED),
  ],

  'medical-bill': (f) => [
    shadow(f, 0.34),
    f.poly('Bill sheet', [[-0.3, 0.96], [0.22, 0.96], [0.3, 0.86], [0.3, 0.08], [-0.3, 0.08]], PAPER),
    f.poly('Bill folded corner', [[0.22, 0.96], [0.3, 0.86], [0.22, 0.86]], '#e8d9b8'),
    f.poly('Bill shade edge', [[0.18, 0.08], [0.3, 0.08], [0.3, 0.86], [0.18, 0.78]], '#f0e4c8'),
    cross(f, 'Bill medical cross', -0.16, 0.8, 0.09, RED),
    f.line('Bill title line', [[-0.02, 0.84], [0.2, 0.84]], INK, 0.03),
    f.line('Bill row one', [[-0.2, 0.66], [0.2, 0.66]], '#b9c4cc', 0.026),
    f.line('Bill row two', [[-0.2, 0.56], [0.12, 0.56]], '#b9c4cc', 0.026),
    f.line('Bill row three', [[-0.2, 0.46], [0.2, 0.46]], '#b9c4cc', 0.026),
    f.line('Bill total rule', [[-0.2, 0.34], [0.2, 0.34]], INK, 0.018),
    f.line('Bill total amount', [[0.02, 0.26], [0.2, 0.26]], RED, 0.045),
    f.circ('Bill stamp ring', -0.13, 0.2, 0.085, 'none', RED, 0.02),
    f.line('Bill stamp slash', [[-0.19, 0.14], [-0.07, 0.26]], RED, 0.018),
  ],

  'debt-chain': (f) => [
    shadow(f, 0.42),
    // A heavy iron ball shackled to a chain of links.
    f.circ('Debt ball', 0.16, 0.26, 0.24, '#4a5560'),
    f.circ('Debt ball shade', 0.24, 0.2, 0.17, '#39434d'),
    f.ell('Debt ball shine', 0.06, 0.38, 0.07, 0.045, '#8fa0ae'),
    f.ell('Ball shackle', 0.02, 0.48, 0.07, 0.09, 'none', INK, 0.035),
    f.ell('Chain link one', -0.12, 0.56, 0.11, 0.07, 'none', '#6b7a86', 0.04),
    f.ell('Chain link two', -0.28, 0.66, 0.11, 0.07, 'none', '#4a5560', 0.04),
    f.ell('Chain link three', -0.4, 0.8, 0.1, 0.065, 'none', '#6b7a86', 0.038),
    f.rect('Ankle cuff', -0.46, 0.98, 0.2, 0.13, 0.05, INK),
    f.circ('Cuff rivet', -0.36, 0.915, 0.028, GOLD),
    f.line('Ground drag mark', [[-0.3, 0.04], [0.34, 0.04]], '#9db0bd', 0.02),
  ],

  'plug-repair': (f) => [
    shadow(f, 0.38),
    // Cracked pot wall section with a cork plug hammered into the crack.
    f.blob('Cracked wall', [[-0.42, 0.9], [-0.1, 0.98], [0.3, 0.92], [0.44, 0.6],
      [0.38, 0.16], [0.05, 0.05], [-0.34, 0.1], [-0.46, 0.5]], CLAY),
    f.blob('Wall shade', [[0.14, 0.94], [0.4, 0.62], [0.36, 0.16], [0.1, 0.07], [0.16, 0.5]], CLAY_D),
    f.line('Wall crack upper', [[-0.05, 0.95], [0.02, 0.74], [-0.06, 0.6]], INK, 0.02),
    f.line('Wall crack lower', [[0.0, 0.38], [-0.08, 0.22], [-0.02, 0.08]], INK, 0.02),
    f.poly('Cork plug', [[-0.16, 0.62], [0.14, 0.62], [0.09, 0.36], [-0.11, 0.36]], '#d9b380'),
    f.rect('Cork cap', -0.19, 0.7, 0.36, 0.1, 0.03, '#bd945e'),
    f.line('Cork grain', [[-0.05, 0.6], [-0.03, 0.4]], WOOD_D, 0.016),
    f.line('Cork grain two', [[0.06, 0.6], [0.05, 0.42]], WOOD_D, 0.016),
    // Wrench resting against the repair.
    f.line('Wrench handle', [[0.3, 0.08], [0.42, 0.42]], '#6b7a86', 0.055),
    f.circ('Wrench head', 0.44, 0.48, 0.075, '#8fa0ae'),
    f.poly('Wrench jaw notch', [[0.44, 0.48], [0.52, 0.56], [0.4, 0.58]], CLAY),
    f.spark('Repair spark', -0.3, 0.84, 0.06, GOLD),
  ],

  'calendar-page': (f) => [
    shadow(f, 0.38),
    f.rect('Calendar sheet', -0.36, 0.92, 0.72, 0.84, 0.04, PAPER),
    f.rect('Calendar header', -0.36, 0.92, 0.72, 0.2, 0.04, RED),
    f.circ('Binder ring left', -0.2, 0.95, 0.045, 'none', INK, 0.028),
    f.circ('Binder ring right', 0.2, 0.95, 0.045, 'none', INK, 0.028),
    ...[0.58, 0.42, 0.26].flatMap((v, r) =>
      [-0.22, -0.07, 0.08, 0.23].map((u, c) =>
        f.rect(`Calendar day ${r}-${c}`, u - 0.045, v + 0.05, 0.09, 0.09, 0.015,
          r === 2 && c === 3 ? RED : '#dfe7ec'))),
    f.circ('Circled month end', 0.23, 0.26, 0.085, 'none', RED, 0.022),
    f.poly('Calendar curled corner', [[0.36, 0.08], [0.36, 0.24], [0.2, 0.08]], '#e8d9b8'),
  ],

  'shopping-bags': (f) => [
    shadow(f, 0.46),
    f.poly('Bag left body', [[-0.44, 0.66], [-0.06, 0.66], [-0.1, 0.05], [-0.4, 0.05]], TEAL),
    f.poly('Bag left shade', [[-0.16, 0.66], [-0.06, 0.66], [-0.1, 0.05], [-0.18, 0.05]], TEAL_D),
    f.line('Bag left handle', [[-0.34, 0.66], [-0.34, 0.82], [-0.16, 0.82], [-0.16, 0.66]], TEAL_D, 0.028),
    f.poly('Bag right body', [[0.02, 0.78], [0.44, 0.78], [0.4, 0.05], [0.06, 0.05]], RED),
    f.poly('Bag right shade', [[0.3, 0.78], [0.44, 0.78], [0.4, 0.05], [0.28, 0.05]], RED_D),
    f.line('Bag right handle', [[0.14, 0.78], [0.14, 0.96], [0.32, 0.96], [0.32, 0.78]], RED_D, 0.028),
    f.circ('Bag right badge', 0.23, 0.44, 0.1, CREAM),
    f.spark('Bag badge star', 0.23, 0.44, 0.06, GOLD_D),
    f.line('Bag left stripe', [[-0.38, 0.3], [-0.12, 0.3]], CREAM, 0.04),
  ],

  'delivery-box': (f) => [
    shadow(f, 0.44),
    f.poly('Box front', [[-0.4, 0.62], [0.24, 0.62], [0.24, 0.05], [-0.4, 0.05]], '#d9b380'),
    f.poly('Box side', [[0.24, 0.62], [0.46, 0.78], [0.46, 0.2], [0.24, 0.05]], '#bd945e'),
    f.poly('Box top', [[-0.4, 0.62], [-0.18, 0.78], [0.46, 0.78], [0.24, 0.62]], '#e6c893'),
    f.line('Box tape seam', [[-0.08, 0.62], [0.14, 0.78]], '#a87f4c', 0.045),
    f.line('Box tape front', [[-0.08, 0.62], [-0.08, 0.05]], '#a87f4c', 0.045),
    f.rect('Shipping label', -0.3, 0.5, 0.3, 0.2, 0.02, PAPER),
    f.line('Label line one', [[-0.24, 0.44], [-0.06, 0.44]], '#9db0bd', 0.026),
    f.line('Label line two', [[-0.24, 0.37], [-0.12, 0.37]], '#9db0bd', 0.026),
    f.poly('Fragile arrow up', [[0.3, 0.52], [0.36, 0.62], [0.42, 0.52], [0.385, 0.52], [0.385, 0.4], [0.335, 0.4], [0.335, 0.52]], RED_D),
    f.line('Speed line one', [[-0.48, 0.84], [-0.28, 0.84]], TEAL, 0.03),
    f.line('Speed line two', [[-0.44, 0.74], [-0.3, 0.74]], TEAL_D, 0.03),
  ],

  'receipt': (f) => [
    shadow(f, 0.3),
    f.poly('Receipt sheet', [[-0.26, 0.98], [0.26, 0.98], [0.26, 0.14],
      [0.18, 0.06], [0.09, 0.14], [0, 0.06], [-0.09, 0.14], [-0.18, 0.06], [-0.26, 0.14]], PAPER),
    f.poly('Receipt shade edge', [[0.16, 0.98], [0.26, 0.98], [0.26, 0.14], [0.18, 0.06], [0.16, 0.2]], '#f0e4c8'),
    f.circ('Receipt shop mark', 0, 0.86, 0.07, TEAL),
    f.spark('Receipt mark star', 0, 0.86, 0.04, PAPER),
    ...[0.72, 0.62, 0.52, 0.42].map((v, i) =>
      f.line(`Receipt row ${i + 1}`, [[-0.18, v], [i % 2 ? 0.08 : 0.18, v]], '#b9c4cc', 0.026)),
    f.line('Receipt total rule', [[-0.18, 0.32], [0.18, 0.32]], INK, 0.016),
    f.line('Receipt total', [[-0.02, 0.24], [0.18, 0.24]], RED, 0.05),
    f.line('Receipt barcode', [[-0.14, 0.16], [0.14, 0.16]], INK, 0.05),
  ],

  'bank-card': (f) => [
    shadow(f, 0.46),
    f.rect('Card body', -0.46, 0.76, 0.92, 0.58, 0.06, BLUE_D),
    f.poly('Card wave shade', [[-0.46, 0.3], [-0.1, 0.5], [0.2, 0.34], [0.46, 0.52], [0.46, 0.18], [-0.46, 0.18]], BLUE),
    f.rect('Card stripe', -0.46, 0.76, 0.92, 0.12, 0.03, INK),
    f.rect('Card chip', -0.34, 0.52, 0.17, 0.13, 0.025, GOLD),
    f.line('Chip cross', [[-0.34, 0.455], [-0.17, 0.455]], GOLD_D, 0.014),
    f.line('Card digits', [[-0.34, 0.32], [0.14, 0.32]], PAPER, 0.04),
    f.circ('Card logo left', 0.28, 0.3, 0.07, RED),
    f.circ('Card logo right', 0.37, 0.3, 0.07, GOLD),
    f.line('Contactless arc', [[0.3, 0.52], [0.38, 0.58], [0.3, 0.64]], PAPER, 0.024),
  ],

  'piggy-bank': (f) => [
    shadow(f, 0.42),
    f.ell('Pig body', -0.02, 0.44, 0.38, 0.3, '#e8a2b4'),
    f.ell('Pig belly shade', 0.08, 0.34, 0.3, 0.2, '#d98aa0'),
    f.ell('Pig snout', 0.34, 0.46, 0.11, 0.13, '#f2c3d0'),
    f.circ('Pig nostril left', 0.31, 0.46, 0.02, RED_D),
    f.circ('Pig nostril right', 0.39, 0.46, 0.02, RED_D),
    f.poly('Pig ear', [[0.12, 0.68], [0.2, 0.84], [0.28, 0.66]], '#d98aa0'),
    f.circ('Pig eye', 0.2, 0.56, 0.028, INK),
    f.rect('Pig leg front', 0.16, 0.18, 0.1, 0.16, 0.03, '#d98aa0'),
    f.rect('Pig leg back', -0.3, 0.18, 0.1, 0.16, 0.03, '#d98aa0'),
    f.line('Pig curly tail', [[-0.4, 0.52], [-0.48, 0.6], [-0.42, 0.68], [-0.36, 0.62]], '#d98aa0', 0.03),
    f.line('Coin slot', [[-0.16, 0.72], [0.06, 0.74]], INK, 0.03),
    f.circ('Coin dropping in', -0.05, 0.88, 0.11, GOLD),
    f.circ('Coin inner ring', -0.05, 0.88, 0.075, 'none', GOLD_D, 0.016),
    f.spark('Coin glint', 0.12, 0.96, 0.05, GOLD),
  ],

  'scale-balance': (f) => [
    shadow(f, 0.46),
    f.poly('Scale base', [[-0.2, 0.05], [0.2, 0.05], [0.12, 0.16], [-0.12, 0.16]], WOOD_D),
    f.rect('Scale pillar', -0.035, 0.86, 0.07, 0.72, 0.02, WOOD),
    f.circ('Scale pivot', 0, 0.88, 0.06, GOLD),
    f.line('Scale beam', [[-0.38, 0.8], [0.38, 0.92]], INK, 0.035),
    f.line('Left pan strings', [[-0.38, 0.8], [-0.47, 0.56]], INK, 0.016),
    f.line('Left pan string right', [[-0.38, 0.8], [-0.29, 0.56]], INK, 0.016),
    f.blob('Left pan', [[-0.48, 0.56], [-0.28, 0.56], [-0.33, 0.44], [-0.43, 0.44]], GOLD),
    f.circ('Left pan coin pile', -0.38, 0.6, 0.08, GOLD_D),
    f.line('Right pan strings', [[0.38, 0.92], [0.29, 0.68]], INK, 0.016),
    f.line('Right pan string right', [[0.38, 0.92], [0.47, 0.68]], INK, 0.016),
    f.blob('Right pan', [[0.28, 0.68], [0.48, 0.68], [0.43, 0.56], [0.33, 0.56]], GOLD),
    f.blob('Right pan feather', [[0.34, 0.68], [0.39, 0.84], [0.47, 0.86], [0.44, 0.7]], PAPER),
  ],

  'chart-paper': (f) => [
    shadow(f, 0.38),
    f.rect('Chart sheet', -0.38, 0.94, 0.76, 0.86, 0.03, PAPER),
    f.poly('Chart shade edge', [[0.26, 0.08], [0.38, 0.08], [0.38, 0.94], [0.26, 0.94]], '#f0e4c8'),
    f.line('Chart axis vertical', [[-0.26, 0.2], [-0.26, 0.82]], INK, 0.024),
    f.line('Chart axis horizontal', [[-0.26, 0.2], [0.28, 0.2]], INK, 0.024),
    f.rect('Chart bar one', -0.2, 0.42, 0.11, 0.22, 0.015, TEAL),
    f.rect('Chart bar two', -0.04, 0.56, 0.11, 0.36, 0.015, BLUE),
    f.rect('Chart bar three', 0.12, 0.74, 0.11, 0.54, 0.015, RED),
    f.line('Chart trend line', [[-0.15, 0.46], [0.02, 0.6], [0.18, 0.8]], GOLD_D, 0.03),
    f.poly('Chart trend arrow', [[0.1, 0.84], [0.24, 0.86], [0.18, 0.74]], GOLD_D),
    f.circ('Chart point', 0.02, 0.6, 0.03, PAPER),
  ],

  'factory-smoke': (f) => [
    shadow(f, 0.46),
    f.rect('Factory hall', -0.44, 0.52, 0.62, 0.47, 0.02, '#9db0bd'),
    f.poly('Factory sawtooth roof', [[-0.44, 0.52], [-0.24, 0.66], [-0.24, 0.52],
      [-0.04, 0.66], [-0.04, 0.52], [0.18, 0.66], [0.18, 0.52]], '#7d929f'),
    f.rect('Factory chimney', 0.24, 0.86, 0.16, 0.81, 0.02, CLAY_D),
    f.rect('Chimney band', 0.24, 0.86, 0.16, 0.09, 0.02, RED_D),
    f.circ('Smoke puff one', 0.32, 0.94, 0.09, '#cfd8de'),
    f.circ('Smoke puff two', 0.42, 1.02, 0.12, '#dde5ea'),
    f.circ('Smoke puff three', 0.24, 1.04, 0.1, '#e8eef2'),
    ...[-0.36, -0.18, 0.0].map((u, i) =>
      f.rect(`Factory window ${i + 1}`, u, 0.4, 0.12, 0.14, 0.015, GOLD)),
    f.rect('Factory door', -0.12, 0.26, 0.18, 0.21, 0.02, INK),
    f.line('Factory ground line', [[-0.46, 0.05], [0.46, 0.05]], '#7d929f', 0.025),
  ],

  'leaf-shield': (f) => [
    shadow(f, 0.36),
    f.blob('Shield body', [[-0.34, 0.92], [0, 1.0], [0.34, 0.92], [0.34, 0.5],
      [0.2, 0.18], [0, 0.04], [-0.2, 0.18], [-0.34, 0.5]], GREEN_D),
    f.blob('Shield inner', [[-0.26, 0.86], [0, 0.93], [0.26, 0.86], [0.26, 0.52],
      [0.15, 0.24], [0, 0.13], [-0.15, 0.24], [-0.26, 0.52]], GREEN),
    f.blob('Shield leaf', [[-0.16, 0.34], [-0.18, 0.62], [0.02, 0.8], [0.18, 0.76],
      [0.16, 0.46], [0.02, 0.32]], '#a8d8a0'),
    f.line('Leaf vein', [[-0.12, 0.38], [0.02, 0.56], [0.14, 0.72]], GREEN_D, 0.022),
    f.line('Leaf stem', [[-0.12, 0.38], [-0.18, 0.26]], WOOD_D, 0.026),
    f.spark('Shield glint', -0.26, 0.82, 0.055, '#dff2d8'),
    f.circ('Shield rivet left', -0.26, 0.6, 0.025, GOLD),
    f.circ('Shield rivet right', 0.26, 0.6, 0.025, GOLD),
  ],

  'question-sign': (f) => [
    shadow(f, 0.3),
    f.circ('Question disc', 0, 0.58, 0.34, GOLD),
    f.circ('Question disc shade', 0.08, 0.5, 0.28, '#e0a02e'),
    f.circ('Question disc face', -0.02, 0.6, 0.29, GOLD),
    // Question mark drawn as strokes, not type.
    f.line('Question hook', [[-0.11, 0.72], [-0.1, 0.82], [0.02, 0.86], [0.12, 0.8],
      [0.1, 0.68], [0.0, 0.6], [0.0, 0.52]], PAPER, 0.075),
    f.circ('Question dot', 0, 0.4, 0.045, PAPER),
    f.rect('Sign post', -0.04, 0.26, 0.08, 0.22, 0.02, WOOD_D),
    f.poly('Sign base mound', [[-0.24, 0.04], [0.24, 0.04], [0.12, 0.12], [-0.12, 0.12]], GREEN_D),
    f.spark('Question spark left', -0.4, 0.88, 0.06, GOLD),
    f.spark('Question spark right', 0.42, 0.8, 0.045, '#ffe3a1'),
  ],

  'advertisement-board': (f) => [
    shadow(f, 0.46),
    f.rect('Board post left', -0.32, 0.34, 0.09, 0.3, 0.02, WOOD_D),
    f.rect('Board post right', 0.24, 0.34, 0.09, 0.3, 0.02, WOOD_D),
    f.rect('Board frame', -0.47, 0.98, 0.94, 0.66, 0.04, INK),
    f.rect('Board face', -0.42, 0.93, 0.84, 0.56, 0.03, '#bfe3c8'),
    f.circ('Board painted sun', -0.26, 0.76, 0.11, GOLD),
    f.poly('Board painted hills', [[-0.42, 0.37], [-0.2, 0.62], [-0.02, 0.44],
      [0.16, 0.66], [0.42, 0.37]], GREEN),
    f.poly('Board hill shade', [[0.16, 0.66], [0.42, 0.37], [0.2, 0.37]], GREEN_D),
    // Paint roller mid-stroke: the green is being applied.
    f.rect('Paint roller', 0.18, 0.94, 0.24, 0.11, 0.04, GREEN_D),
    f.line('Roller handle', [[0.3, 0.83], [0.3, 0.72], [0.42, 0.66]], INK, 0.028),
    f.blob('Wet paint drip', [[0.22, 0.83], [0.27, 0.83], [0.26, 0.7], [0.23, 0.7]], GREEN_D),
  ],

  'product-bottle': (f) => [
    shadow(f, 0.28),
    f.blob('Bottle body', [[-0.13, 0.78], [-0.24, 0.62], [-0.24, 0.14], [-0.16, 0.05],
      [0.16, 0.05], [0.24, 0.14], [0.24, 0.62], [0.13, 0.78]], TEAL),
    f.blob('Bottle shade', [[0.06, 0.74], [0.22, 0.6], [0.22, 0.14], [0.14, 0.06], [0.04, 0.06], [0.08, 0.4]], TEAL_D),
    f.rect('Bottle neck', -0.09, 0.88, 0.18, 0.14, 0.02, TEAL_D),
    f.rect('Bottle cap', -0.11, 0.98, 0.22, 0.11, 0.03, GOLD),
    f.line('Cap ridges', [[-0.05, 0.98], [-0.05, 0.89]], GOLD_D, 0.016),
    f.line('Cap ridges two', [[0.05, 0.98], [0.05, 0.89]], GOLD_D, 0.016),
    f.rect('Bottle label', -0.24, 0.52, 0.48, 0.3, 0.02, PAPER),
    f.blob('Label leaf mark', [[-0.1, 0.3], [-0.11, 0.44], [0.02, 0.5], [0.11, 0.46], [0.09, 0.32], [0.0, 0.28]], GREEN),
    f.line('Label line', [[-0.14, 0.26], [0.14, 0.26]], '#b9c4cc', 0.024),
    f.line('Bottle shine', [[-0.16, 0.6], [-0.16, 0.2]], '#bfe3e0', 0.035),
  ],

  'mountain-flag': (f) => [
    shadow(f, 0.48),
    f.poly('Mountain back', [[-0.48, 0.05], [-0.14, 0.72], [0.2, 0.05]], '#7d929f'),
    f.poly('Mountain front', [[-0.2, 0.05], [0.16, 0.88], [0.48, 0.05]], BLUE_D),
    f.poly('Mountain shade face', [[0.16, 0.88], [0.48, 0.05], [0.16, 0.05]], '#2a4a68'),
    f.poly('Snow cap', [[0.05, 0.66], [0.16, 0.88], [0.27, 0.66], [0.2, 0.72], [0.13, 0.64]], PAPER),
    f.poly('Back snow cap', [[-0.22, 0.56], [-0.14, 0.72], [-0.06, 0.56], [-0.12, 0.6]], '#dde5ea'),
    f.line('Flag pole', [[0.16, 0.86], [0.16, 1.02]], INK, 0.022),
    f.poly('Summit flag', [[0.16, 1.02], [0.38, 0.97], [0.16, 0.9]], RED),
    f.poly('Pine silhouette left', [[-0.4, 0.05], [-0.34, 0.26], [-0.28, 0.05]], GREEN_D),
    f.poly('Pine silhouette right', [[0.34, 0.05], [0.4, 0.24], [0.46, 0.05]], GREEN_D),
  ],

  'river-boat': (f) => [
    shadow(f, 0.48),
    f.ell('River band', 0, 0.08, 0.48, 0.07, '#9fc3dd'),
    f.line('River ripple one', [[-0.4, 0.1], [-0.24, 0.13], [-0.08, 0.1]], BLUE, 0.02),
    f.line('River ripple two', [[0.14, 0.06], [0.3, 0.09], [0.44, 0.06]], BLUE, 0.02),
    f.poly('Boat hull', [[-0.44, 0.34], [0.44, 0.34], [0.32, 0.14], [-0.3, 0.14]], CLAY_D),
    f.poly('Boat hull stripe', [[-0.44, 0.34], [0.44, 0.34], [0.4, 0.27], [-0.4, 0.27]], GOLD),
    f.line('Mast', [[0.0, 0.34], [0.0, 0.96]], WOOD_D, 0.03),
    f.poly('Main sail', [[0.03, 0.94], [0.03, 0.42], [0.34, 0.42]], CREAM),
    f.poly('Sail shade', [[0.03, 0.94], [0.2, 0.42], [0.34, 0.42]], '#e8d9b8'),
    f.poly('Fore sail', [[-0.03, 0.86], [-0.03, 0.42], [-0.28, 0.42]], PAPER),
    f.poly('Boat flag', [[0.0, 0.96], [0.16, 0.92], [0.0, 0.87]], RED),
    f.circ('Boat lantern', -0.38, 0.42, 0.045, GOLD),
  ],

  'school-bag': (f) => [
    shadow(f, 0.36),
    f.blob('Bag body', [[-0.32, 0.14], [-0.34, 0.62], [-0.2, 0.84], [0.2, 0.84],
      [0.34, 0.62], [0.32, 0.14], [0.18, 0.05], [-0.18, 0.05]], BLUE),
    f.blob('Bag shade', [[0.1, 0.82], [0.32, 0.6], [0.3, 0.14], [0.16, 0.06], [0.08, 0.4]], BLUE_D),
    f.line('Bag top handle', [[-0.12, 0.84], [-0.12, 0.96], [0.12, 0.96], [0.12, 0.84]], BLUE_D, 0.035),
    f.rect('Front pocket', -0.2, 0.46, 0.4, 0.32, 0.06, TEAL),
    f.line('Pocket zip', [[-0.16, 0.42], [0.16, 0.42]], INK, 0.02),
    f.circ('Zip pull', 0.18, 0.4, 0.03, GOLD),
    f.rect('Side bottle pocket', 0.3, 0.36, 0.13, 0.26, 0.04, TEAL_D),
    f.rect('Bottle in pocket', 0.33, 0.46, 0.08, 0.18, 0.03, RED),
    f.spark('Bag badge star', 0, 0.66, 0.07, GOLD),
    f.line('Shoulder strap', [[-0.34, 0.6], [-0.44, 0.34], [-0.34, 0.14]], BLUE_D, 0.04),
  ],

  'hospital-cross': (f) => [
    shadow(f, 0.44),
    f.rect('Hospital block', -0.4, 0.78, 0.8, 0.73, 0.03, PAPER),
    f.poly('Hospital shade', [[0.18, 0.05], [0.4, 0.05], [0.4, 0.78], [0.18, 0.78]], '#e2e8ec'),
    f.rect('Hospital roof band', -0.44, 0.86, 0.88, 0.1, 0.03, TEAL_D),
    cross(f, 'Hospital cross sign', 0, 0.64, 0.13, RED),
    ...[-0.3, -0.12, 0.12, 0.28].map((u, i) =>
      f.rect(`Hospital window ${i + 1}`, u - 0.05, 0.42, 0.1, 0.12, 0.015, BLUE)),
    f.rect('Hospital door', -0.1, 0.28, 0.2, 0.23, 0.03, TEAL),
    f.line('Door split', [[0, 0.28], [0, 0.05]], TEAL_D, 0.018),
    f.poly('Ambulance hint', [[0.26, 0.05], [0.26, 0.18], [0.4, 0.18], [0.46, 0.11], [0.46, 0.05]], CREAM),
    cross(f, 'Ambulance cross', 0.33, 0.115, 0.04, RED),
  ],

  'rocket-window': (f) => [
    shadow(f, 0.3),
    f.blob('Rocket body', [[-0.2, 0.3], [-0.22, 0.62], [-0.1, 0.88], [0, 1.0],
      [0.1, 0.88], [0.22, 0.62], [0.2, 0.3], [0.1, 0.24], [-0.1, 0.24]], PAPER),
    f.blob('Rocket shade', [[0.06, 0.9], [0.2, 0.62], [0.18, 0.3], [0.08, 0.25], [0.06, 0.55]], '#dde5ea'),
    f.poly('Rocket nose band', [[-0.13, 0.82], [0, 1.0], [0.13, 0.82], [0.08, 0.78], [-0.08, 0.78]], RED),
    f.circ('Rocket window rim', 0, 0.62, 0.115, GOLD),
    f.circ('Rocket window glass', 0, 0.62, 0.09, BLUE),
    f.ell('Window shine', -0.03, 0.66, 0.035, 0.02, '#bcd6ec'),
    f.poly('Fin left', [[-0.2, 0.44], [-0.38, 0.18], [-0.18, 0.24]], RED),
    f.poly('Fin right', [[0.2, 0.44], [0.38, 0.18], [0.18, 0.24]], RED_D),
    f.blob('Exhaust flame', [[-0.1, 0.24], [0, 0.02], [0.1, 0.24], [0.05, 0.18], [-0.05, 0.18]], GOLD),
    f.blob('Flame core', [[-0.05, 0.22], [0, 0.1], [0.05, 0.22]], '#f6c453'),
    f.spark('Star left', -0.4, 0.86, 0.055, GOLD),
    f.spark('Star right', 0.42, 0.74, 0.045, '#ffe3a1'),
  ],

  'book-stack': (f) => [
    shadow(f, 0.42),
    f.rect('Book bottom', -0.4, 0.24, 0.8, 0.19, 0.03, RED_D),
    f.rect('Book bottom pages', -0.34, 0.2, 0.74, 0.11, 0.02, PAPER),
    f.rect('Book middle', -0.34, 0.46, 0.72, 0.18, 0.03, TEAL_D),
    f.rect('Book middle pages', -0.28, 0.42, 0.66, 0.1, 0.02, PAPER),
    f.rect('Book top', -0.28, 0.68, 0.62, 0.18, 0.03, BLUE_D),
    f.rect('Book top pages', -0.22, 0.64, 0.56, 0.1, 0.02, PAPER),
    f.line('Top book spine band', [[-0.2, 0.68], [-0.2, 0.5]], GOLD, 0.03),
    f.line('Middle spine band', [[0.3, 0.46], [0.3, 0.28]], GOLD, 0.03),
    f.poly('Bookmark ribbon', [[0.18, 0.68], [0.26, 0.68], [0.26, 0.4], [0.22, 0.46], [0.18, 0.4]], RED),
    // Open book resting on top.
    f.poly('Open page left', [[-0.3, 0.78], [0, 0.7], [0, 0.88], [-0.3, 0.96]], PAPER),
    f.poly('Open page right', [[0.3, 0.78], [0, 0.7], [0, 0.88], [0.3, 0.96]], '#f0e4c8'),
    f.line('Open page text left', [[-0.24, 0.86], [-0.06, 0.8]], '#b9c4cc', 0.02),
    f.line('Open page text right', [[0.06, 0.8], [0.24, 0.86]], '#b9c4cc', 0.02),
  ],

  'water-tap': (f) => [
    shadow(f, 0.4),
    f.rect('Tap riser pipe', -0.36, 0.92, 0.14, 0.87, 0.04, BLUE_D),
    f.rect('Tap horizontal pipe', -0.36, 0.92, 0.56, 0.14, 0.05, BLUE_D),
    f.poly('Tap spout', [[0.08, 0.8], [0.24, 0.8], [0.2, 0.6], [0.12, 0.6]], BLUE_D),
    f.rect('Tap mouth', 0.1, 0.64, 0.14, 0.07, 0.02, INK),
    f.line('Pipe shine', [[-0.3, 0.88], [0.14, 0.88]], '#bcd6ec', 0.025),
    f.circ('Tap wheel hub', -0.06, 0.98, 0.045, RED_D),
    f.ell('Tap wheel', -0.06, 0.98, 0.13, 0.045, 'none', RED, 0.035),
    f.line('Tap wheel spoke', [[-0.06, 0.98], [-0.06, 0.9]], RED_D, 0.03),
    f.line('Water stream', [[0.17, 0.57], [0.17, 0.2]], BLUE, 0.045),
    drop(f, 'Tap stray drop', 0.28, 0.4, 0.055, '#6fa3cf'),
    f.poly('Bucket', [[-0.02, 0.2], [0.38, 0.2], [0.33, 0.04], [0.03, 0.04]], TEAL),
    f.ell('Bucket water', 0.18, 0.2, 0.19, 0.035, BLUE),
    f.line('Bucket handle', [[0.0, 0.2], [0.18, 0.34], [0.36, 0.2]], TEAL_D, 0.02),
  ],

  'electricity-bulb': (f) => [
    shadow(f, 0.3),
    f.line('Bulb cord', [[0, 1.02], [0, 0.86]], INK, 0.028),
    f.rect('Bulb socket', -0.09, 0.88, 0.18, 0.13, 0.03, '#6b7a86'),
    f.line('Socket thread', [[-0.09, 0.82], [0.09, 0.82]], INK, 0.018),
    f.blob('Bulb glass', [[-0.1, 0.76], [-0.26, 0.62], [-0.26, 0.4], [-0.12, 0.24],
      [0.12, 0.24], [0.26, 0.4], [0.26, 0.62], [0.1, 0.76]], '#f6d67c'),
    f.blob('Bulb glow shade', [[0.08, 0.74], [0.24, 0.6], [0.24, 0.42], [0.12, 0.26], [0.06, 0.5]], '#eec14e'),
    f.line('Filament', [[-0.08, 0.34], [-0.04, 0.52], [0.0, 0.4], [0.04, 0.52], [0.08, 0.34]], GOLD_D, 0.024),
    f.line('Filament stem', [[0, 0.34], [0, 0.26]], GOLD_D, 0.02),
    ...[[-0.42, 0.66], [0.42, 0.66], [-0.36, 0.34], [0.36, 0.34]].map(([u, v], i) =>
      f.spark(`Bulb ray ${i + 1}`, u, v, 0.05, GOLD)),
    f.ell('Bulb light pool', 0, 0.05, 0.34, 0.045, '#f6e3a8'),
  ],

  'bicycle': (f) => [
    shadow(f, 0.48),
    f.circ('Rear wheel', -0.29, 0.24, 0.19, 'none', INK, 0.035),
    f.circ('Front wheel', 0.3, 0.24, 0.18, 'none', INK, 0.035),
    f.circ('Rear hub', -0.3, 0.24, 0.035, GOLD_D),
    f.circ('Front hub', 0.3, 0.24, 0.035, GOLD_D),
    f.line('Rear spokes', [[-0.47, 0.24], [-0.11, 0.24]], '#9db0bd', 0.014),
    f.line('Front spokes', [[0.13, 0.24], [0.47, 0.24]], '#9db0bd', 0.014),
    f.line('Frame top tube', [[-0.16, 0.62], [0.22, 0.62]], RED, 0.04),
    f.line('Frame down tube', [[0.22, 0.62], [-0.02, 0.26]], RED, 0.04),
    f.line('Frame seat tube', [[-0.16, 0.62], [-0.02, 0.26]], RED_D, 0.035),
    f.line('Frame chain stay', [[-0.3, 0.24], [-0.02, 0.26]], RED_D, 0.028),
    f.line('Frame fork', [[0.22, 0.62], [0.3, 0.24]], RED, 0.032),
    f.line('Seat post', [[-0.16, 0.62], [-0.19, 0.72]], INK, 0.03),
    f.ell('Saddle', -0.2, 0.74, 0.11, 0.035, WOOD_D),
    f.line('Handlebar stem', [[0.22, 0.62], [0.26, 0.74]], INK, 0.03),
    f.line('Handlebar', [[0.16, 0.76], [0.26, 0.74], [0.34, 0.78]], INK, 0.03),
    f.circ('Pedal crank', -0.02, 0.26, 0.06, 'none', GOLD_D, 0.025),
    f.poly('Front basket', [[0.29, 0.62], [0.46, 0.62], [0.42, 0.46], [0.32, 0.46]], '#d9b380'),
  ],

  'wheat-sheaf': (f) => [
    shadow(f, 0.34),
    ...[-0.22, -0.11, 0, 0.11, 0.22].flatMap((u, i) => {
      const lean = u * 0.55;
      return [
        f.line(`Wheat stalk ${i + 1}`, [[u * 0.35, 0.05], [u + lean, 0.62]], '#c8a23c', 0.028),
        f.ell(`Wheat ear ${i + 1}`, u + lean, 0.76, 0.055, 0.17, i % 2 ? GOLD : '#e0aa34'),
        f.line(`Wheat awns ${i + 1}`, [[u + lean, 0.9], [u + lean * 1.6, 1.02]], '#c8a23c', 0.012),
      ];
    }),
    f.poly('Sheaf bundle base', [[-0.16, 0.3], [0.16, 0.3], [0.11, 0.04], [-0.11, 0.04]], '#d9b380'),
    f.rect('Sheaf twine', -0.17, 0.34, 0.34, 0.09, 0.03, RED_D),
    f.line('Twine knot', [[0, 0.34], [0.08, 0.24]], RED_D, 0.025),
    f.blob('Loose leaf', [[-0.3, 0.18], [-0.42, 0.3], [-0.28, 0.38], [-0.18, 0.26]], GREEN),
  ],
};

/**
 * Optional per-script style tint. There is no fixed house style: the
 * integration layer derives these from the script/audio style profile and
 * passes them in; omitting them keeps the default palette and line weight.
 * `accent`/`accentDark` replace the gold highlight pair, `ink` replaces the
 * near-black ink, and `lineScale` multiplies every stroke width.
 */
export interface DetailStyle {
  accent?: string;
  accentDark?: string;
  ink?: string;
  lineScale?: number;
}

/**
 * Draw one detail centred at cx, standing on baseY, height h (fraction of
 * frame height). Path names are prefixed with the kind so layers stay
 * identifiable when several details share a frame.
 */
export function drawDetail(
  d: D, kind: DetailKind, cx: number, baseY: number, h: number, style?: DetailStyle,
): VectorPath[] {
  const f = fr(d, cx, baseY, h);
  const remap = (c: string): string => {
    if (!style) return c;
    switch (c.toLowerCase()) {
      case GOLD: return style.accent ?? c;
      case GOLD_D: return style.accentDark ?? style.accent ?? c;
      case INK: return style.ink ?? c;
      default: return c;
    }
  };
  const lineScale = style?.lineScale ?? 1;
  return PAINTERS[kind](f).map((p) => ({
    ...p,
    name: `${kind} ${p.name}`,
    fill: remap(p.fill),
    stroke: remap(p.stroke),
    width: p.width * lineScale,
  }));
}
