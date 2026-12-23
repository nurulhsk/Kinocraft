import type { CanvasElement } from '../types/studio';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';

/**
 * Typographic motion-graphics style (PulseCut-selectable).
 *
 * For tech / news / product / launch / comparison / pricing / benchmark
 * scripts only: huge bold headlines, diagonal-stripe / dot / grid pattern
 * grounds, colour-block sections, pill badges, icon cards and list builds
 * synced to the narration, split comparisons, animated counting bar
 * charts, pricing cards, gauges, a not-equal scene and a comment CTA,
 * with the karaoke caption pill kept clear at the bottom. This is NOT an
 * illustration style. The owner's reference video is an example of the
 * genre only — nothing here copies its text or design; every word,
 * number, price and item shown is taken literally from the script, and
 * when a figure is absent the caption's own words carry the scene.
 *
 * PulseCut directs all engines together here (see typographicEnginePlan):
 * Type Motion headlines, Evidence figures, Scene Template layout/cards,
 * Caption Studio karaoke, MotionForge builds, locked Camera Motion,
 * ChromaCraft colour, Audio Engine build sync, Documentary Studio
 * news/launch badges — Vector Forge only for icons, shapes and pattern.
 *
 * Artwork follows the existing full-bleed convention: vector graphics on
 * the 1000x1000 canvas, composed inside the visible centre slice
 * (x 219..781 for 9:16, y 219..781 for 16:9), emitted as fullBleed image
 * elements with diagram:true. Text and icons are ordinary stage-%
 * heading / body / callout / vector-icon elements. Deterministic and
 * offline: same script + scene index always yields the same scene.
 */

export type TypographicTemplate =
  | 'headline' | 'number-badge' | 'split-comparison' | 'list-build'
  | 'chart-bars' | 'pricing-cards' | 'gauge' | 'icon-grid'
  | 'not-equal' | 'cta-comment';

export interface TypographicScriptAnalysis {
  enabled: boolean;
  score: number;
  accent: string;
  subject: string;
  reasons: string[];
}

type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

// ---------------------------------------------------------------------
// Script analysis: weighted multi-signal detection
// ---------------------------------------------------------------------

interface SignalGroup { name: string; weight: number; terms: RegExp[]; reason: string }

const term = (source: string) => new RegExp(`\\b(?:${source})\\b`, 'i');

const SIGNAL_GROUPS: SignalGroup[] = [
  {
    name: 'launch', weight: 3, reason: 'launch / release language',
    terms: [
      term('launch(?:ed|es|ing)?'), term('release[ds]?'), term('introducing'),
      term('announc(?:e[ds]?|ing|ement)'), term('unveil(?:ed|s)?'),
      term('new (?:model|version|app|update|feature|phone|device|tool|plan)'),
      term('version'), term('update[ds]?'), term('upgrade[ds]?'),
      term('roll(?:ed|ing)? out'), term('available now'), term('just dropped'),
      term('is here'), term('arrives?'), term('debut'),
    ],
  },
  {
    name: 'product', weight: 2, reason: 'product / model / app subject',
    terms: [
      term('model'), term('app'), term('platform'), term('software'),
      term('device'), term('phone'), term('laptop'), term('chip'),
      term('ai'), term('artificial intelligence'), term('chatbot'),
      term('assistant'), term('tool'), term('gadget'), term('operating system'),
    ],
  },
  {
    name: 'benchmark', weight: 3, reason: 'benchmark / performance figures',
    terms: [
      term('benchmarks?'), term('scores?'), term('faster'), term('slower'),
      term('performance'), term('accuracy'), term('tokens?'),
      term('context window'), term('leaderboard'), term('ranked'),
      /\d+(?:\.\d+)?\s*%/i, /\d+(?:\.\d+)?\s*(?:x|×|times)\b/i,
    ],
  },
  {
    name: 'pricing', weight: 2.5, reason: 'pricing / plans',
    terms: [
      /[$₹€£]\s?\d/i, term('price[ds]?'), term('pricing'), term('plans?'),
      term('per month'), term('monthly'), term('subscription'),
      term('free tier'), term('costs?'), term('paid'), term('discount'),
      term('offer'), term('deal'),
    ],
  },
  {
    name: 'comparison', weight: 2, reason: 'comparison framing',
    terms: [
      term('vs\\.?'), term('versus'), term('compare[ds]?'), term('comparison'),
      term('better than'), term('against'), term('rival'), term('competitor'),
      term('alternative'),
    ],
  },
  {
    name: 'features', weight: 2, reason: 'feature / inclusion list',
    terms: [
      term('features?'), term('includes?'), term('comes with'),
      term('built[- ]in'), term('supports?'), term('tools?'),
      term('capabilit(?:y|ies)'), term('what you get'), term('perks?'),
    ],
  },
  {
    name: 'cta', weight: 1.5, reason: 'comment / subscribe call to action',
    terms: [
      term('comment'), term('subscribe'), term('try it'),
      term('link in (?:bio|description)'), term('sign up'),
      term('download'), term('follow for'), term('join now'),
    ],
  },
];

/** Narrative / personal / corporate contexts that must not be hijacked:
 * a sea-depth journey, a village or emotional story, a personal-finance
 * "money leaks" talk or a clean-word corporate script may borrow a word
 * or two above, but they are not product motion graphics. */
const NEGATIVE_TERMS: RegExp[] = [
  term('sea'), term('ocean'), term('underwater'), term('abyss'),
  term('village'), term('river'), term('forest'), term('goats?'),
  term('mother'), term('grandmother'), term('childhood'), term('tears?'),
  term('wedding'), term('lonely'), term('goodbye'), term('memories'),
  term('miss you'), term('broken heart'), term('salary'), term('rent'),
  term('groceries'), term('leak(?:s|ing)?'), term('budget'),
  term('savings'), term('debt'), term('expenses'), term('broke'),
  term('clean energy'), term('clean word'), term('sustainability'),
  term('carbon'), term('stakeholders'), term('synergy'),
];

const cleanText = (text: string) => text.replace(/\s+/g, ' ').trim();

const SUBJECT_STOPWORDS = new Set([
  'the', 'this', 'that', 'it', 'and', 'but', 'for', 'with', 'from', 'you',
  'your', 'we', 'they', 'he', 'she', 'what', 'when', 'why', 'how', 'one',
  'two', 'three', 'new', 'now', 'today', 'here', 'there', 'then', 'than',
  'into', 'over', 'under', 'after', 'before', 'first', 'second', 'third',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'i', 'a', 'an',
]);

const KNOWN_SUBJECTS = [
  'ChatGPT', 'Claude', 'Anthropic', 'OpenAI', 'GPT', 'Gemini', 'Copilot',
  'Llama', 'Grok', 'iPhone', 'Android', 'Pixel', 'Galaxy', 'Tesla',
  'Netflix', 'Spotify', 'YouTube', 'Instagram', 'WhatsApp', 'Google',
  'Microsoft', 'Apple', 'Amazon', 'Meta', 'Samsung', 'Nvidia',
];

/** The script's own subject: a capitalised product / model name (with its
 * version when the script gives one), else a topic noun from the script.
 * Never invented. */
export function extractTypographicSubject(captions: readonly string[]): string {
  const text = captions.join(' ');
  const scores = new Map<string, number>();
  const add = (raw: string, points: number) => {
    const name = cleanText(raw).replace(/[.,:;!?]+$/, '');
    if (!name) return;
    const first = name.split(' ')[0].toLowerCase();
    if (SUBJECT_STOPWORDS.has(first)) return;
    scores.set(name, (scores.get(name) ?? 0) + points);
  };
  // Brand / model with optional version: "Claude 4.5", "GPT-5", "iPhone 17".
  for (const match of text.matchAll(/\b([A-Z][A-Za-z]+(?:-[A-Z]?\d+(?:\.\d+)?)?(?:\s\d+(?:\.\d+)?)?)\b/g)) {
    const name = match[1];
    const known = KNOWN_SUBJECTS.some(k => name.toLowerCase().startsWith(k.toLowerCase()));
    add(name, 2 + (/\d/.test(name) ? 2 : 0) + (known ? 3 : 0));
  }
  // Two-word capitalised names: "Claude Sonnet", "Pixel Watch".
  for (const match of text.matchAll(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)+)\b/g)) {
    const words = match[1].split(' ');
    if (words.some(w => SUBJECT_STOPWORDS.has(w.toLowerCase()))) continue;
    add(words.slice(0, 2).join(' '), 3);
  }
  // Acronyms: "AI", "LLM".
  for (const match of text.matchAll(/\b([A-Z]{2,}(?:-\d+)?)\b/g)) add(match[1], 1.5);

  let best = '';
  let bestScore = 0;
  for (const [name, score] of scores) {
    // Prefer the fuller name on ties ("Claude 4.5" over "Claude").
    if (score > bestScore || (score === bestScore && name.length > best.length)) {
      best = name; bestScore = score;
    }
  }
  if (best) return best;
  const topic = text.match(/\b(model|app|phone|platform|tool|plan|device|software)\b/i);
  return topic ? topic[1] : '';
}

// ---------------------------------------------------------------------
// Accent families: colour follows the subject, not one fixed palette
// ---------------------------------------------------------------------

interface Theme {
  accent: string; accent2: string;
  bgLight: string; bgDark: string; ink: string; muted: string;
}

const THEMES: Record<string, Theme> = {
  violet: { accent: '#7c3aed', accent2: '#f59e0b', bgLight: '#f4f0ff', bgDark: '#17102b', ink: '#1b1035', muted: '#5b4a86' },
  orange: { accent: '#e86a2c', accent2: '#7c3aed', bgLight: '#fff4ec', bgDark: '#241209', ink: '#2b1608', muted: '#8a5a3a' },
  green: { accent: '#16a34a', accent2: '#f59e0b', bgLight: '#edf9f0', bgDark: '#0a2016', ink: '#0c2417', muted: '#3f6b4f' },
  teal: { accent: '#0d9488', accent2: '#38bdf8', bgLight: '#eaf7f5', bgDark: '#06231f', ink: '#07231f', muted: '#38655e' },
  blue: { accent: '#2563eb', accent2: '#f97316', bgLight: '#eef4ff', bgDark: '#0a1730', ink: '#0b1b3a', muted: '#42598a' },
  red: { accent: '#dc2626', accent2: '#f59e0b', bgLight: '#fff1f1', bgDark: '#260d0d', ink: '#2b0b0b', muted: '#7d4444' },
  amber: { accent: '#d97706', accent2: '#2563eb', bgLight: '#fff7e8', bgDark: '#241806', ink: '#2a1a05', muted: '#7d5c2e' },
  cyan: { accent: '#0891b2', accent2: '#f97316', bgLight: '#eaf8fc', bgDark: '#06222b', ink: '#062a33', muted: '#35616e' },
  pink: { accent: '#db2777', accent2: '#7c3aed', bgLight: '#fdf0f6', bgDark: '#270a1a', ink: '#2b0a1c', muted: '#7d3a5c' },
};

function themeForScript(text: string, subject: string): Theme {
  const lower = ` ${text.toLowerCase()} `;
  const has = (re: RegExp) => re.test(lower);
  if (has(/\b(claude|anthropic)\b/)) return THEMES.orange;
  if (has(/\b(openai|chatgpt|gpt)\b/)) return THEMES.teal;
  if (has(/\b(gemini|google|meta|facebook|microsoft|copilot)\b/)) return THEMES.blue;
  if (has(/\b(ai|artificial intelligence|model|llm|chatbot|neural)\b/)) return THEMES.violet;
  if (has(/\b(bank|finance|money|stock|crypto|invest|trading|payment|wallet)\b/)) return THEMES.green;
  if (has(/\b(health|fitness|medical|doctor|workout|nutrition|sleep)\b/)) return THEMES.teal;
  if (has(/\b(phone|iphone|android|laptop|chip|device|gadget|camera)\b/)) return THEMES.blue;
  if (has(/\b(food|restaurant|recipe|coffee|delivery|kitchen)\b/)) return THEMES.red;
  if (has(/\b(course|learn|education|school|class|study|exam)\b/)) return THEMES.amber;
  if (has(/\b(travel|flight|hotel|trip|tour|holiday)\b/)) return THEMES.cyan;
  if (has(/\b(beauty|fashion|makeup|skincare|style)\b/)) return THEMES.pink;
  const families = [THEMES.violet, THEMES.blue, THEMES.green, THEMES.orange, THEMES.teal, THEMES.amber];
  const hash = [...(subject || text)].reduce((n, ch) => (n * 31 + ch.codePointAt(0)!) >>> 0, 7);
  return families[hash % families.length];
}

export function analyzeTypographicScript(captions: readonly string[]): TypographicScriptAnalysis {
  const text = captions.join(' ');
  const reasons: string[] = [];
  let score = 0;
  let groupsPresent = 0;
  const present = new Set<string>();
  for (const group of SIGNAL_GROUPS) {
    const hits = group.terms.filter(re => re.test(text)).length;
    if (!hits) continue;
    groupsPresent += 1;
    present.add(group.name);
    score += Math.min(hits, 3) * group.weight;
    reasons.push(group.reason);
  }
  // Literal figures in the script are themselves a motion-graphics cue.
  const figureKinds = [/\d+(?:\.\d+)?\s*%/, /[$₹€£]\s?\d/, /\d+(?:\.\d+)?\s*(?:x|×)\b/i]
    .filter(re => re.test(text)).length;
  if (figureKinds) {
    score += figureKinds;
    reasons.push('literal figures in script');
  }
  const negatives = NEGATIVE_TERMS.filter(re => re.test(text)).length;
  if (negatives) {
    score -= Math.min(negatives, 4) * 2.5;
    reasons.push('narrative / personal context weighs against');
  }
  score = Math.round(score * 10) / 10;
  // Strong multi-signal gate: several independent signal families, and
  // either a launch/benchmark core or a broad product/pricing/comparison
  // spread. A single borrowed word never enables the style.
  const enabled = score >= 12 && groupsPresent >= 3
    && (present.has('launch') || present.has('benchmark') || groupsPresent >= 4);
  const subject = extractTypographicSubject(captions);
  return { enabled, score, accent: themeForScript(text, subject).accent, subject, reasons };
}

// ---------------------------------------------------------------------
// Literal extraction: numbers, prices, items — only what the script says
// ---------------------------------------------------------------------

interface LiteralStat {
  raw: string; value: number; prefix: string; suffix: string;
  decimals: number; index: number; source: string;
}

const STAT_PATTERN = /([$₹€£])\s?(\d[\d,]*(?:\.\d+)?)(\s*(?:\/\s*(?:month|mo|year|yr)|per\s+(?:month|year)|a\s+(?:month|year)|monthly|yearly))?|(\d[\d,]*(?:\.\d+)?)\s*(%|percent|x|×|times|tokens?|seconds?|ms|minutes?|hours?|users?|points?|million|billion|crore|lakh)?/gi;

function statsIn(text: string): LiteralStat[] {
  const stats: LiteralStat[] = [];
  for (const match of text.matchAll(STAT_PATTERN)) {
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 24), index);
    // A version or year is a name/date, not a chartable figure.
    if (/\bversion\s*$/i.test(before)) continue;
    if (match[4] !== undefined && !match[5]) {
      const value = Number(match[4].replace(/,/g, ''));
      if (/^\d{4}$/.test(match[4]) && value >= 1900 && value <= 2099) continue;
      if (/\.\d/.test(match[4]) && /[A-Z][A-Za-z]*\s$/.test(before)) continue; // "Claude 4.5"
    }
    const numberText = (match[2] ?? match[4]).replace(/,/g, '');
    const value = Number(numberText);
    if (!Number.isFinite(value)) continue;
    let suffix = match[1]
      ? cleanText(match[3] ?? '')
      : (match[5] ? (match[5] === '%' || match[5] === 'x' || match[5] === '×' ? match[5] : ` ${match[5]}`) : '');
    let raw = cleanText(match[0]);
    // Compact magnitudes the pattern cannot see past: "400K tokens".
    if (!match[1] && !match[5]) {
      const compact = text.slice(index + match[0].length)
        .match(/^([KMB])(\s+tokens?)?\b/);
      if (compact) {
        suffix = `${compact[1]}${compact[2] ?? ''}`;
        raw = `${raw}${suffix}`;
      }
    }
    stats.push({
      raw,
      value,
      prefix: match[1] ?? '',
      suffix,
      decimals: numberText.includes('.') ? numberText.split('.')[1].length : 0,
      index,
      source: text,
    });
  }
  return stats;
}

interface LiteralPrice { raw: string; amount: string; plan: string; period: string; source: string }

const PLAN_NAMES = ['free', 'starter', 'basic', 'plus', 'pro', 'premium', 'team', 'teams', 'business', 'enterprise', 'max', 'ultra'];

/** The plan name belonging to ONE price, never a neighbouring card's.
 * "$8 a month for Starter, $20 for Pro, and $60 for Teams" must label
 * its cards Starter / Pro / Teams: the name syntactically attached to
 * this price ("for X" after it, "X plan is" before it) wins, and the
 * fallback is the NEAREST plan word — not the first in a fixed list,
 * which labelled every card with the first plan in the caption. */
function planForPrice(caption: string, stat: LiteralStat): string {
  const after = caption.slice(stat.index + stat.raw.length);
  const before = caption.slice(0, stat.index);
  const attachedAfter = after.match(
    /^\s*(?:a\s+(?:month|year)|per\s+(?:month|year)|\/\s*(?:month|mo|year|yr)|monthly|yearly)?\s+for\s+(?:the\s+)?([A-Z][A-Za-z]+)\b/,
  )?.[1];
  if (attachedAfter && !SUBJECT_STOPWORDS.has(attachedAfter.toLowerCase())) {
    return attachedAfter;
  }
  const attachedBefore = before.match(
    /\b([A-Z][A-Za-z]+)\s+(?:plan\s+)?(?:is\s+|costs\s+|starts\s+(?:at\s+)?|:|-)?\s*$/,
  )?.[1];
  if (attachedBefore && !SUBJECT_STOPWORDS.has(attachedBefore.toLowerCase())
    && !/^(pricing|price|plan|plans)$/i.test(attachedBefore)) {
    return attachedBefore;
  }
  // Nearest plan word by character distance to this price.
  let best = '';
  let bestDistance = Infinity;
  for (const name of PLAN_NAMES) {
    for (const match of caption.matchAll(new RegExp(`\\b${name}\\b`, 'gi'))) {
      const start = match.index ?? 0;
      const distance = start >= stat.index + stat.raw.length
        ? start - (stat.index + stat.raw.length)
        : stat.index - (start + match[0].length);
      if (distance >= 0 && distance < bestDistance) {
        bestDistance = distance;
        best = caption.slice(start, start + match[0].length);
      }
    }
  }
  if (best && bestDistance <= 32) {
    return best[0].toUpperCase() + best.slice(1);
  }
  return '';
}

function pricesIn(captions: readonly string[]): LiteralPrice[] {
  const prices: LiteralPrice[] = [];
  const seen = new Set<string>();
  for (const caption of captions) {
    for (const stat of statsIn(caption)) {
      if (!stat.prefix) continue;
      const plan = planForPrice(caption, stat);
      const key = `${stat.raw}|${plan}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prices.push({
        raw: stat.raw,
        amount: `${stat.prefix}${stat.raw.replace(/^[$₹€£]\s?/, '').replace(/\s*(?:\/.*|per\s+.*|a\s+(?:month|year)|monthly|yearly)$/i, '')}`,
        plan, period: stat.suffix, source: caption,
      });
    }
    // A literal free tier is a pricing card too — words only, no figure.
    if (/\bfree\b/i.test(caption) && /\b(plan|tier|version|forever|trial)\b/i.test(caption)
      && !prices.some(p => p.plan === 'Free')) {
      prices.push({ raw: 'Free', amount: 'Free', plan: 'Free', period: '', source: caption });
    }
  }
  return prices.slice(0, 3);
}

/** List items exactly as the caption enumerates them.
 * A colon introduces the list itself ("plugs into your tools: calendar,
 * email, docs, code" -> calendar/email/docs/code, never the intro glued
 * onto the first item), and a capability intro is not an item either
 * ("It can write, code, reason, plan, and search the web for you" ->
 * write/code/reason/plan/search). */
function itemsIn(caption: string): string[] {
  let text = cleanText(caption).replace(/[.!?]+$/, '');
  const colonList = text.match(/:\s*([^:]*,[^:]*)$/);
  if (colonList) {
    text = colonList[1];
  } else {
    text = text.replace(/^.*?(?:includes?|features?|comes with|you get|adds?|brings?|offers?|plugs into|connects (?:to|with)|works with)\s*:?\s*/i, '');
    text = text.replace(/^(?:it|they|you|we|this)\s+(?:can|could|will|lets you|helps you)\s+/i, '');
  }
  const parts = text
    .split(/\s*(?:,|;|•|\band\b|\bplus\b|\+)\s*/i)
    .map(part => cleanText(part)
      .replace(/^(?:it|they|you|the|a|an)\s+/i, '')
      .replace(/^(?:can|could|will)\s+/i, '')
      .replace(/\s+for\s+(?:you|us|everyone|everybody)$/i, '')
      .replace(/\s+the\s+web$/i, '')
      .replace(/[.!?]+$/, ''))
    .filter(part => part.length >= 2 && part.split(' ').length <= 7);
  const unique = [...new Set(parts.map(p => p.toLowerCase()))]
    .map(lower => parts.find(p => p.toLowerCase() === lower)!);
  if (unique.length >= 2) return unique.slice(0, 5);
  // Single phrase: split its own words into two cards rather than invent.
  const words = cleanText(caption).replace(/[.!?]+$/, '').split(' ');
  if (words.length >= 6) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  return unique.length ? unique : [cleanText(caption).replace(/[.!?]+$/, '')];
}

function headlinePhrase(caption: string): string {
  const text = cleanText(caption).replace(/[.!?]+$/, '');
  const clause = text.split(/\s*(?:,|;|—|–|:)\s*/)[0];
  const words = (clause.split(' ').length >= 3 ? clause : text).split(' ');
  return words.slice(0, 7).join(' ');
}

function remainderAfter(caption: string, phrase: string): string {
  const text = cleanText(caption);
  if (text.toLowerCase().startsWith(phrase.toLowerCase())) {
    return cleanText(text.slice(phrase.length).replace(/^[\s,;:—–-]+/, ''));
  }
  return text === phrase ? '' : text;
}

const titleCase = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text;
const truncateWords = (text: string, maxWords: number) => text.split(' ').slice(0, maxWords).join(' ');

// ---------------------------------------------------------------------
// Per-caption template classification
// ---------------------------------------------------------------------

export function typographicTemplateFor(
  caption: string,
  index: number,
  captions: readonly string[],
): TypographicTemplate {
  void index; void captions; // classification is per caption; rotation is visual
  const lower = ` ${caption.toLowerCase()} `;
  const has = (re: RegExp) => re.test(lower);
  const stats = statsIn(caption);

  if (has(/\b(comments?|subscribe|link in (?:bio|description)|sign up|download now|try it (?:now|today|free)|join now|click the link)\b/)
    || has(/\btell (?:us|me) in the comments\b/)) {
    return 'cta-comment';
  }
  if (caption.includes('≠') || has(/\b(not equal|does not equal|doesn'?t equal|is not|isn'?t|aren'?t|not just|more than (?:just|a)|no longer|never again)\b/)) {
    return 'not-equal';
  }
  // Pricing only when THIS caption is about pricing: a price figure,
  // price/pricing wording, a billing period, a free tier, or "plan" as
  // a pricing noun ("Pro plan", "plan is $20", "plans start at…").
  // "plan" as a verb in a capability list ("write, code, reason, plan,
  // and search") is not pricing, and pricing later in the script must
  // not pull an earlier caption into pricing cards.
  const pricingCaption = has(/[$₹€£]\s?\d/)
    || has(/\b(pricing|prices?|per month|a month|monthly|subscription|free (?:tier|plan|trial|version|forever))\b/)
    || has(/\b(?:free|starter|basic|plus|pro|premium|team|business|enterprise|paid)\s+plans?\b/)
    || has(/\bplans?\s+(?:is|are|costs?|starts?|from|:)\b/);
  if (pricingCaption) {
    return 'pricing-cards';
  }
  const percentStats = stats.filter(s => s.suffix === '%' || s.suffix.trim() === 'percent');
  const gaugeSignal = has(/\b(gauge|score of|rating|accuracy|efficiency|battery health|capacity|usage|limit|context(?:\s+(?:limit|window))?|tokens?|out of \d)\b/);
  const benchmarkComparison = has(/\bbenchmarks?\b/)
    && (percentStats.length >= 2 || has(/\b(up|down) from\b/));
  if (stats.length && gaugeSignal && !benchmarkComparison
    && (percentStats.length >= 1 || has(/\b(out of \d|score of|gauge)\b/))) {
    return 'gauge';
  }
  const chartSignal = has(/\b(benchmarks?|leaderboard|chart|graph|growth|faster|slower)\b/)
    || stats.some(s => s.suffix === '%' || s.suffix.trim() === 'percent'
      || s.suffix === 'x' || s.suffix === '×');
  if (chartSignal && (has(/\bbenchmarks?\b/) || stats.length >= 2)) return 'chart-bars';
  if (has(/\b(vs\.?|versus|compared? to|comparison|better than|against|before and after)\b/)) {
    return 'split-comparison';
  }
  if (chartSignal && stats.length) return 'chart-bars';
  const colonList = /:\s*[^.!?]*,/.test(caption);
  if (!colonList && (has(/^\s*(?:#\d+|step \d+|\d+[.)]|first|second|third|fourth|fifth)\b/)
    || has(/\b\d+\s+(?:reasons|ways|features|tips|things|steps|tools|apps|benefits)\b/)
    || (stats.length === 1 && caption.split(' ').length <= 6))) {
    return 'number-badge';
  }
  if (has(/\b(gift|bonus|calendar|schedule|laptop|everything you get|what you get|perks|inside the box)\b/)
    || (has(/\b(tools|apps)\b/) && (caption.match(/,/g) ?? []).length >= 2
      && !has(/\b(includes?|features?|comes with)\b/))) {
    return 'icon-grid';
  }
  if (colonList || has(/\b(includes?|features?|comes with|plus|also|adds|added|brings)\b/)
    || (caption.match(/,/g) ?? []).length >= 2) {
    return 'list-build';
  }
  return 'headline';
}

// ---------------------------------------------------------------------
// Engine plan: PulseCut directs ALL engines together in this style.
// Vector Forge is only the icon / shape / pattern hand; Type Motion owns
// headlines, Evidence owns figures, Scene Template owns layout and
// cards, Caption Studio owns the karaoke pill, MotionForge owns builds,
// Camera Motion stays locked, ChromaCraft owns colour, the Audio Engine
// syncs builds under narration, Documentary Studio badges news/launch.
// ---------------------------------------------------------------------

export interface TypographicEngineAssignment { engine: string; role: string }

export interface TypographicEngineConsideration {
  /** One of the 11 merged engines, by slug. */
  slug: string;
  engine: string;
  selected: boolean;
  /** Role when selected; why it is not needed when not. */
  reason: string;
}

export interface TypographicSceneEnginePlan {
  index: number;
  template: TypographicTemplate;
  /** Selected engines with roles (PulseCut directing, plus the 11 as needed). */
  engines: TypographicEngineAssignment[];
  /** All 11 engines considered for this scene, selected or not, with reasons. */
  considered: TypographicEngineConsideration[];
  /** New capability this style needs, as a sub-module — not a 12th engine:
   * it is coordination logic inside Type Motion + Scene Template, directed
   * by PulseCut, so the 11-engine merge stays intact. */
  subModule: string;
}

const EVIDENCE_TEMPLATES: ReadonlySet<TypographicTemplate> = new Set([
  'chart-bars', 'pricing-cards', 'gauge', 'number-badge', 'split-comparison',
]);

/** Templates whose scenes place icons, so Asset Vault selects them. */
const ICON_TEMPLATES: ReadonlySet<TypographicTemplate> = new Set([
  'headline', 'list-build', 'icon-grid', 'split-comparison', 'pricing-cards', 'cta-comment',
]);

function enginePlanForScene(
  caption: string,
  index: number,
  captions: readonly string[],
): TypographicSceneEnginePlan {
  const template = typographicTemplateFor(caption, index, captions);
  const script = captions.join(' ');
  const newsOrLaunch = /\b(launch\w*|release\w*|announc\w*|introducing|news|report\w*|unveil\w*|debut|available now)\b/i
    .test(caption) || (template === 'headline' && /\b(launch\w*|announc\w*|news|report\w*)\b/i.test(script));
  const evidence = EVIDENCE_TEMPLATES.has(template);
  const icons = ICON_TEMPLATES.has(template);

  // Every one of the 11 engines is considered per scene; selection follows
  // what this scene actually needs, never a fixed subset.
  const considered: TypographicEngineConsideration[] = [
    {
      slug: 'asset-vault', engine: 'Asset Vault', selected: icons,
      reason: icons
        ? 'selects the lucide icons placed in this scene'
        : 'no icon or stock asset in this scene — figures and type carry it',
    },
    {
      slug: 'vector-forge', engine: 'Vector Forge', selected: true,
      reason: 'icons, pill/card shapes and pattern ground only',
    },
    {
      slug: 'scene-template', engine: 'Scene Template', selected: true,
      reason: 'colour-block layout, cards and pill badges',
    },
    {
      slug: 'evidence', engine: 'Evidence', selected: evidence,
      reason: evidence
        ? (template === 'chart-bars' ? 'literal figures as counting bars with chart data'
          : template === 'pricing-cards' ? 'literal prices and plans as pricing cards'
          : template === 'gauge' ? 'literal score as a segmented gauge'
          : template === 'number-badge' ? 'literal figure as the number badge'
          : 'two literal sides as a split comparison')
        : 'no literal figure, price or comparison to evidence in this scene',
    },
    {
      slug: 'motion-forge', engine: 'MotionForge', selected: true,
      reason: 'staggered pop / slide builds for cards, bars and badges',
    },
    {
      slug: 'camera-motion', engine: 'Camera Motion', selected: true,
      reason: 'locked frame, restraint — type moves, camera does not',
    },
    {
      slug: 'documentary-studio', engine: 'Documentary Studio', selected: newsOrLaunch,
      reason: newsOrLaunch
        ? 'news / launch subject badge, lower-third style'
        : 'not a news or launch moment — no lower-third badge needed',
    },
    {
      slug: 'caption-studio', engine: 'Caption Studio', selected: true,
      reason: 'karaoke caption pill in the bottom safe area',
    },
    {
      slug: 'type-motion', engine: 'Type Motion', selected: true,
      reason: 'kinetic headline reveal, word-staggered',
    },
    {
      slug: 'chroma-craft', engine: 'ChromaCraft', selected: true,
      reason: 'subject accent colour and block grading',
    },
    {
      slug: 'audio-engine', engine: 'Audio Engine', selected: true,
      reason: 'build ticks synced to item entrances, ducked under narration',
    },
  ];

  const engines: TypographicEngineAssignment[] = [
    {
      engine: 'PulseCut',
      role: 'directs the typographic style via the typographic-director sub-module, chooses the template and syncs builds to narration',
    },
    ...considered.filter(c => c.selected).map(c => ({ engine: c.engine, role: c.reason })),
  ];
  return {
    index, template, engines, considered,
    subModule: 'typographic-director (sub-module of type-motion + scene-template, directed by PulseCut)',
  };
}

export function typographicEnginePlan(
  captions: readonly string[],
): TypographicSceneEnginePlan[] {
  return captions.map((caption, index) => enginePlanForScene(caption, index, captions));
}

// ---------------------------------------------------------------------
// Scene builder: stage-% design space, vector art in the visible slice
// ---------------------------------------------------------------------

const PATTERNS = ['diagonal-stripes', 'dots', 'grid'] as const;
type PatternKind = typeof PATTERNS[number];

interface Layout {
  bg: string; ink: string; muted: string; paper: string; cardInk: string;
  pattern: string; patternOpacity: number; block: string;
  badgeBg: string; badgeInk: string;
}

function layoutFor(theme: Theme, variant: number): Layout {
  if (variant === 1) {
    // Pattern tinted with the accent itself: the secondary (orange)
    // at low opacity over the dark ground turned brown and muddy.
    return {
      bg: theme.bgDark, ink: '#ffffff', muted: '#d9d9e4', paper: '#ffffff',
      cardInk: theme.ink, pattern: theme.accent, patternOpacity: 0.13,
      block: theme.accent, badgeBg: theme.accent, badgeInk: '#ffffff',
    };
  }
  if (variant === 2) {
    return {
      bg: theme.accent, ink: '#ffffff', muted: '#ffffff', paper: '#ffffff',
      cardInk: theme.ink, pattern: '#ffffff', patternOpacity: 0.07,
      block: theme.bgDark, badgeBg: '#ffffff', badgeInk: theme.accent,
    };
  }
  return {
    bg: theme.bgLight, ink: theme.ink, muted: theme.muted, paper: '#ffffff',
    cardInk: theme.ink, pattern: theme.accent, patternOpacity: 0.07,
    block: theme.accent, badgeBg: theme.accent, badgeInk: '#ffffff',
  };
}

const ICON_RULES: [RegExp, string][] = [
  [/\bgift|bonus|free\b/i, 'Gift'],
  [/\bwrite|writing|pen|draft\b/i, 'PenLine'],
  [/\bcode|coding|developer\b/i, 'Code'],
  [/\breason|think|logic\b/i, 'Brain'],
  [/\bplan|planning|steps\b/i, 'ListChecks'],
  [/\bsearch|web|browse\b/i, 'Search'],
  [/\bemail|mail|inbox\b/i, 'Mail'],
  [/\bdocs?|documents?|files?\b/i, 'FileText'],
  [/\bcalendar|schedule|date|deadline\b/i, 'Calendar'],
  [/\blaptop|computer|desktop\b/i, 'Laptop'],
  [/\bphone|mobile|smartphone\b/i, 'Smartphone'],
  [/\bfast|speed|instant|zap|performance\b/i, 'Zap'],
  [/\bai|smart|magic|spark|generate|creative\b/i, 'Sparkles'],
  [/\bprice|money|pay|wallet|cost\b/i, 'Wallet'],
  [/\bsecure|privacy|shield|safe\b/i, 'ShieldCheck'],
  [/\bstar|best|top|rated\b/i, 'Star'],
  [/\blaunch|rocket|release|new\b/i, 'Rocket'],
  [/\bchip|cpu|processor|hardware\b/i, 'Cpu'],
  [/\bdownload|install\b/i, 'Download'],
  [/\bsubscribe|bell|notify\b/i, 'Bell'],
  [/\bcomment|message|chat|tell\b/i, 'MessageCircle'],
  [/\bscore|gauge|rating|accuracy\b/i, 'Gauge'],
  [/\bgrowth|chart|benchmark|faster|trend\b/i, 'TrendingUp'],
  [/\bplay|watch|video|try\b/i, 'Play'],
  [/\bcheck|included|done|yes\b/i, 'Check'],
];

function iconFor(text: string, fallback = 'Sparkles'): string {
  return ICON_RULES.find(([re]) => re.test(text))?.[1] ?? fallback;
}

interface BuilderOptions {
  caption: string;
  captions: readonly string[];
  sceneIndex: number;
  idPrefix: string;
  baseZIndex: number;
  aspectRatio: AspectRatio;
  duration: number;
  theme: Theme;
  subject: string;
  pattern: PatternKind;
  variant: number;
}

type Anim = CanvasElement['animation'];

function createBuilder(opts: BuilderOptions) {
  const { theme, aspectRatio, duration } = opts;
  const layout = layoutFor(theme, opts.variant);
  const portrait = aspectRatio === '9:16' || aspectRatio === '4:5';
  const landscape = aspectRatio === '16:9';
  const ar = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '16:9' ? 16 / 9
    : aspectRatio === '4:5' ? 4 / 5 : 1;
  const stageWidthPx = landscape ? 1920 : 1080;
  // Visible centre slice of the 1000x1000 vector canvas (existing convention).
  const frame = aspectRatio === '9:16' ? { x: 219, y: 0, w: 562, h: 1000 }
    : aspectRatio === '16:9' ? { x: 0, y: 219, w: 1000, h: 562 }
    : aspectRatio === '4:5' ? { x: 100, y: 0, w: 800, h: 1000 }
    : { x: 0, y: 0, w: 1000, h: 1000 };
  const vx = (p: number) => frame.x + (p / 100) * frame.w;
  const vy = (p: number) => frame.y + (p / 100) * frame.h;
  const vw = (p: number) => (p / 100) * frame.w;
  const margin = portrait ? 6 : 5;
  const safeBottom = portrait ? 78 : 82;

  const elements: CanvasElement[] = [];
  let counter = 0;
  const push = (partial: Partial<CanvasElement> & Pick<CanvasElement, 'type' | 'label' | 'x' | 'y' | 'width' | 'height'>) => {
    counter += 1;
    const slug = partial.label.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    elements.push({
      id: `${opts.idPrefix}-typo-${counter}-${slug}`,
      color: layout.ink, fontSize: 42, opacity: 1,
      animation: 'pop', easing: 'spring', animDuration: 0.5, delay: 0,
      zIndex: opts.baseZIndex + counter,
      ...partial,
    } as CanvasElement);
  };

  // ---- vector path helpers (design % -> canvas units) ----
  const clampUnit = (n: number) => Math.max(0, Math.min(1000, Math.round(n * 10) / 10));
  const node = (x: number, y: number) => ({ x: clampUnit(vx(x)), y: clampUnit(vy(y)) });
  const pathStyle = (fill: string, opacity?: number): Partial<VectorPath> => ({
    fill, stroke: 'none', width: 0,
    ...(opacity !== undefined ? { appearance: { opacity } } : {}),
  });
  const rectPath = (name: string, x: number, y: number, w: number, h: number,
    radiusPct: number, fill: string, opacity?: number): VectorPath => {
    const r = Math.min(vw(radiusPct), vw(w) / 2, (h / 100) * frame.h / 2);
    const x0 = vx(x), y0 = vy(y), x1 = vx(x + w), y1 = vy(y + h);
    const pts: [number, number][] = [];
    const corner = (cx: number, cy: number, from: number) => {
      for (let i = 0; i <= 4; i += 1) {
        const a = ((from + i * 22.5) * Math.PI) / 180;
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
    };
    if (r < 1) {
      pts.push([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
    } else {
      corner(x1 - r, y0 + r, -90); corner(x1 - r, y1 - r, 0);
      corner(x0 + r, y1 - r, 90); corner(x0 + r, y0 + r, 180);
    }
    return {
      name, closed: true,
      nodes: pts.map(([px, py]) => ({ x: clampUnit(px), y: clampUnit(py) })),
      ...pathStyle(fill, opacity),
    } as VectorPath;
  };
  const circlePath = (name: string, cx: number, cy: number, radiusPct: number,
    fill: string, opacity?: number): VectorPath => {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      pts.push(node(cx + radiusPct * Math.cos(a), cy + radiusPct * ar * Math.sin(a)));
    }
    return { name, closed: true, nodes: pts, ...pathStyle(fill, opacity) } as VectorPath;
  };
  const polyPath = (name: string, points: [number, number][], fill: string,
    opacity?: number): VectorPath => ({
    name, closed: true, nodes: points.map(([x, y]) => node(x, y)),
    ...pathStyle(fill, opacity),
  } as VectorPath);
  const linePath = (name: string, points: [number, number][], color: string,
    width: number, opacity?: number): VectorPath => ({
    name, closed: false, nodes: points.map(([x, y]) => node(x, y)),
    fill: 'none', stroke: color, width,
    strokeStyle: { cap: 'round', join: 'round' },
    ...(opacity !== undefined ? { appearance: { opacity } } : {}),
  } as VectorPath);
  const arcPath = (name: string, cx: number, cy: number, radiusPct: number,
    fromDeg: number, toDeg: number, color: string, width: number,
    opacity?: number): VectorPath => {
    const pts: [number, number][] = [];
    // Capped so a full ring stays within the 48-node path limit.
    const steps = Math.min(40, Math.max(2, Math.ceil(Math.abs(toDeg - fromDeg) / 6)));
    for (let i = 0; i <= steps; i += 1) {
      const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
      pts.push([cx + radiusPct * Math.cos(a), cy - radiusPct * ar * Math.sin(a)]);
    }
    return linePath(name, pts, color, width, opacity);
  };

  // ---- element factories ----
  const graphic = (label: string, paths: VectorPath[], extra: Partial<CanvasElement> = {}) => {
    const art: VectorGraphic = { title: label, paths };
    push({
      type: 'image', label, x: 0, y: 0, width: 100, height: 100,
      vectorGraphic: art, imageUrl: vectorDataUrl(art), diagram: true, fullBleed: true,
      animation: 'fade', easing: 'ease-out', animDuration: 0.45,
      ...extra,
    });
  };
  const text = (label: string, type: 'heading' | 'body' | 'callout', value: string,
    x: number, y: number, w: number, h: number, fontSize: number, color: string,
    extra: Partial<CanvasElement> = {}) => {
    push({
      type, label, text: value, x, y, width: w, height: h, fontSize, color,
      fontFamily: type === 'body' ? 'sans' : 'display',
      ...extra,
    });
  };
  /** Headline owned by Type Motion: kinetic word-staggered reveal. */
  const headline = (label: string, value: string, x: number, y: number, w: number,
    h: number, fontSize: number, color: string, delay = 0.15,
    animation: Anim = 'slide-up') => {
    text(label, 'heading', value, x, y, w, h, fontSize, color, {
      delay, animation, easing: 'ease-out', animDuration: 0.72,
      typeMotion: {
        effect: 'rise', split: 'word', duration: 0.72, stagger: 0.06,
        distance: 42, reverse: false, accent: theme.accent2, startValue: 0,
      },
    });
  };
  const icon = (name: string, x: number, y: number, w: number, color: string,
    delay: number, badgeStyle: 'minimal' | 'solid' = 'minimal',
    animation: Anim = 'pop') => {
    push({
      type: 'vector-icon', label: 'Vector Forge / icon', x, y, width: w,
      height: Math.round(w * ar * 10) / 10, lucideIconName: name, color,
      badgeStyle, delay, animation, easing: 'spring', animDuration: 0.62,
      fontSize: 32,
    });
  };
  /** Rendered text width in stage %. Character-weighted (capitals and
   * digits are wide, spaces and punctuation narrow) and scaled by the
   * exporter's heading factor (fontSize x1.15 at stage width, bold).
   * The old flat 0.62-per-character estimate ignored that factor and
   * under-measured by ~20%, which clipped pill-badge text at the
   * pill's right edge and let headlines wrap past their box. */
  const textWidthPct = (value: string, fontSize: number) => {
    let units = 0;
    for (const ch of value) {
      if (ch === ' ') units += 0.34;
      else if ('ilj.,:;!|\''.includes(ch)) units += 0.36;
      else if ('mwMW'.includes(ch)) units += 0.98;
      else if (ch >= 'A' && ch <= 'Z') units += 0.76;
      else if (ch >= '0' && ch <= '9') units += 0.64;
      else if ('%@$#≠'.includes(ch)) units += 0.92;
      else if ('-–—/()'.includes(ch)) units += 0.45;
      else units += 0.64;
    }
    return (units * fontSize * 1.15 * 1.04) / stageWidthPx * 100;
  };
  /** Pill badge: Vector Forge shape + Type Motion text. Returns its width %.
   * The pill is sized from the measured text plus real padding, and the
   * font shrinks rather than letting the label clip. */
  const badge = (value: string, x: number, y: number, delay: number,
    opts2: { bg?: string; ink?: string; fontSize?: number; label?: string; center?: boolean } = {}) => {
    let fontSize = opts2.fontSize ?? 36;
    const label = value.toUpperCase();
    const maxW = 100 - margin * 2;
    while (fontSize > 26 && textWidthPct(label, fontSize) + 11 > maxW) fontSize -= 2;
    const tw = textWidthPct(label, fontSize);
    const w = Math.min(maxW, Math.max(24, tw + 11));
    const h = portrait ? 6 : 9;
    const bx = opts2.center ? (100 - w) / 2 : x;
    graphic(opts2.label ?? 'Vector Forge / pill badge shape',
      [rectPath('Pill badge', bx, y, w, h, 50, opts2.bg ?? layout.badgeBg)],
      { delay, animation: 'pop', easing: 'spring', animDuration: 0.5 });
    text('Type Motion / badge text', 'heading', label,
      bx + (w - tw) / 2, y + h * 0.22, tw + 6, h * 0.7,
      fontSize, opts2.ink ?? layout.badgeInk,
      { delay: delay + 0.06, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
    return w;
  };
  /** Delays spread across the narration: first build early, last by ~70%. */
  const spread = (count: number, start = 0.15): number[] => {
    if (count <= 1) return [start + 0.1];
    const end = Math.max(start + 0.2, Math.min(duration * 0.7, start + (count - 1) * 0.55));
    return Array.from({ length: count }, (_, i) =>
      Math.round((start + ((end - start) * i) / (count - 1)) * 100) / 100);
  };
  /** Narration-synced build delays: an item whose words sit late in the
   * caption builds late, proportional to its word position, inside the
   * same build window spread() uses (done by ~70% of the scene so the
   * last build is readable before the caption ends). Items not found
   * in the caption (pulled from another scene) fall back to spread(). */
  const wordDelays = (texts: readonly string[], caption: string,
    start = 0.35): number[] => {
    const fallback = spread(texts.length, start);
    const words = caption.toLowerCase().split(/[^a-z0-9$%]+/).filter(Boolean)
      .map(w => w.replace(/%+$/, ''));
    if (words.length < 2) return fallback;
    const end = Math.max(start + 0.2, duration * 0.66);
    let searchFrom = 0;
    const delays = texts.map((value, i) => {
      const tokens = value.toLowerCase().split(/[^a-z0-9$%]+/).filter(Boolean)
        .map(t => t.replace(/%+$/, ''));
      // First significant token; skip articles that occur everywhere.
      const token = tokens.find(t => !['the', 'a', 'an', 'it'].includes(t)) ?? tokens[0];
      if (!token) return fallback[i];
      let at = words.indexOf(token, searchFrom);
      if (at < 0) at = words.indexOf(token);
      if (at < 0) return fallback[i];
      searchFrom = at + 1;
      const fraction = at / (words.length - 1);
      return Math.round((start + fraction * (end - start)) * 100) / 100;
    });
    // Builds land in reading order even when positions bunch up.
    for (let i = 1; i < delays.length; i += 1) {
      delays[i] = Math.max(delays[i], Math.round((delays[i - 1] + 0.09) * 100) / 100);
    }
    return delays;
  };
  /** One coherent entrance direction per template — list/pricing/chart
   * rise, split sides come from their own side, grids pop. The old
   * per-index rotation mixed directions inside one build. */
  const buildAnim = (template: TypographicTemplate, i = 0): Anim => {
    switch (template) {
      case 'split-comparison':
      case 'not-equal':
        return i === 0 ? 'slide-left' : 'slide-right';
      case 'icon-grid':
      case 'number-badge':
      case 'cta-comment':
        return 'pop';
      default:
        return 'slide-up';
    }
  };
  const headlineSize = (value: string, cap = 156) => {
    const base = value.length <= 14 ? 152 : value.length <= 24 ? 130
      : value.length <= 36 ? 110 : 98;
    return Math.min(cap, landscape ? Math.round(base * 0.84) : base);
  };
  /** Largest headline size (up to cap) whose wrapped lines actually fit
   * the box height — a long title shrinks instead of clipping. */
  const lineHeightPct = (fontSize: number) =>
    (fontSize * 1.15 * 1.18) / (stageWidthPx / ar) * 100;
  const wrappedLineCount = (value: string, fontSize: number, widthPct: number) => {
    let lines = 1;
    let line = '';
    for (const word of value.split(/\s+/).filter(Boolean)) {
      const trial = line ? `${line} ${word}` : word;
      if (line && textWidthPct(trial, fontSize) > widthPct) {
        lines += 1;
        line = word;
      } else {
        line = trial;
      }
    }
    return lines;
  };
  const fitHeadlineSize = (value: string, widthPct: number,
    maxHeightPct: number, cap: number, min = 40) => {
    let size = headlineSize(value, cap);
    while (size > min
      && wrappedLineCount(value, size, widthPct) * lineHeightPct(size) > maxHeightPct) {
      size -= 4;
    }
    return size;
  };
  /** Counting value: fine clipWindow slices (~60ms apart, capped) with
   * an easeOutExpo fraction curve, so the figure rolls smoothly and
   * settles on the exact literal instead of jumping in five steps. */
  const countingText = (label: string, stat: LiteralStat, x: number, y: number,
    w: number, h: number, fontSize: number, color: string, startAt = 0.35) => {
    const window = Math.max(0.45, Math.min(1.8, duration - startAt - 0.05));
    const count = Math.max(10, Math.min(32, Math.round(window / 0.06) + 1));
    const format = (value: number) => {
      const fixed = value.toFixed(stat.decimals);
      const grouped = stat.raw.includes(',')
        ? Number(fixed).toLocaleString('en-US', {
          minimumFractionDigits: stat.decimals, maximumFractionDigits: stat.decimals,
        })
        : fixed;
      return `${stat.prefix}${grouped}${stat.suffix}`;
    };
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 1 : i / (count - 1);
      const fraction = i === count - 1 ? 1 : 1 - Math.pow(2, -7 * t);
      const start = Math.round((startAt + t * window) * 1000) / 1000;
      const end = i === count - 1
        ? duration
        : Math.round((startAt + ((i + 1) / (count - 1)) * window) * 1000) / 1000;
      const sliceText = i === count - 1 ? stat.raw : format(stat.value * fraction);
      const sliceWidth = textWidthPct(sliceText, fontSize);
      text(label, 'heading', sliceText,
        x + Math.max(0, (w - sliceWidth) / 2), y, sliceWidth + 6, h, fontSize, color, {
          delay: 0, animation: 'none', animDuration: 0.45,
          clipWindow: { start, end }, accentValue: stat.raw,
        });
    }
  };

  /** Card with soft shadow + subtle border under the fill, so cards sit
   * on the ground instead of floating flat. Shadow first (offset,
   * low opacity), then a slightly larger border plate, then the card. */
  const cardPaths = (name: string, x: number, y: number, w: number, h: number,
    radius: number, fill: string): VectorPath[] => {
    const dy = portrait ? 0.9 : 1.6;
    return [
      rectPath(`${name} shadow`, x + 0.6, y + dy, w, h, radius, '#000000',
        layout.bg === theme.bgDark ? 0.32 : 0.13),
      rectPath(`${name} border`, x - 0.35, y - (portrait ? 0.35 : 0.6),
        w + 0.7, h + (portrait ? 0.7 : 1.2), radius + 0.4,
        layout.bg === theme.accent ? '#ffffff' : theme.accent, 0.28),
      rectPath(name, x, y, w, h, radius, fill),
    ];
  };

  // ---- ground: Scene Template colour block + Vector Forge pattern ----
  const ground = () => {
    const blockPaths: VectorPath[] = [
      rectPath('Ground', -2, -2, 104, 104, 0, layout.bg),
    ];
    // Corner accent is a subtle ring, not a filled disc: a big solid
    // orange circle in the corner dominated every scene it appeared in.
    if (opts.variant === 0) {
      blockPaths.push(arcPath('Colour block ring', 99, 1, 13, 0, 360, theme.accent2, 5, 0.3));
      blockPaths.push(rectPath('Colour block band', 0, safeBottom + 2, 100, 24, 0, layout.block, 0.88));
    } else if (opts.variant === 1) {
      // Slim, softened corner wedge — the old full diagonal slab was harsh.
      blockPaths.push(polyPath('Colour block diagonal',
        [[76, 0], [100, 0], [100, 15], [88, 15]], layout.block, 0.5));
      blockPaths.push(arcPath('Colour block ring', 0, safeBottom, 11, 0, 360, theme.accent2, 5, 0.28));
    } else {
      blockPaths.push(rectPath('Colour block band', 0, 0, 100, portrait ? 13 : 18, 0, layout.block, 0.92));
      blockPaths.push(arcPath('Colour block ring', 100, safeBottom - 2, 11, 0, 360, theme.accent2, 5, 0.32));
    }
    graphic('Scene Template / colour-block ground', blockPaths, { delay: 0 });

    const patternPaths: VectorPath[] = [];
    // Pattern lives in a corner clear of the badge/headline/text zone,
    // at whisper opacity — texture at the edge, never noise behind type.
    const zone = opts.variant === 0 ? { x: 68, y: 0, w: 32, h: 17 }
      : opts.variant === 1 ? { x: 0, y: safeBottom - 15, w: 26, h: 14 }
      : { x: 72, y: safeBottom - 19, w: 28, h: 17 };
    if (opts.pattern === 'diagonal-stripes') {
      for (let i = 0; i < 9; i += 1) {
        const sx = zone.x + i * (zone.w / 8);
        patternPaths.push(linePath('Diagonal stripe',
          [[sx, zone.y + zone.h], [sx + zone.h * ar * 0.7, zone.y]],
          layout.pattern, 3.5, layout.patternOpacity));
      }
    } else if (opts.pattern === 'dots') {
      const cols = 6; const rows = 5;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          patternPaths.push(circlePath('Pattern dot',
            zone.x + 4 + c * ((zone.w - 8) / (cols - 1)),
            zone.y + 4 + r * ((zone.h - 8) / (rows - 1)),
            1.0, layout.pattern, Math.min(0.16, layout.patternOpacity + 0.03)));
        }
      }
    } else {
      for (let i = 0; i <= 6; i += 1) {
        const gx = zone.x + (zone.w * i) / 6;
        patternPaths.push(linePath('Grid vertical', [[gx, zone.y], [gx, zone.y + zone.h]],
          layout.pattern, 2, layout.patternOpacity));
      }
      for (let i = 0; i <= 5; i += 1) {
        const gy = zone.y + (zone.h * i) / 5;
        patternPaths.push(linePath('Grid horizontal', [[zone.x, gy], [zone.x + zone.w, gy]],
          layout.pattern, 2, layout.patternOpacity));
      }
    }
    graphic('Vector Forge / pattern ground', patternPaths,
      { delay: 0.05, animation: 'fade' });
  };

  /** Badge + title header shared by build templates. Returns content top %. */
  const header = (title: string, badgeText: string, titleCap = 84) => {
    const badgeY = portrait ? 6 : 5;
    if (badgeText) badge(badgeText, margin, badgeY, 0.1);
    const titleY = badgeY + (portrait ? 9 : 13);
    const titleWidth = 100 - margin * 2;
    const titleSize = fitHeadlineSize(
      title.toUpperCase(), titleWidth, portrait ? 13 : 15, titleCap);
    headline('Type Motion / headline', title.toUpperCase(), margin, titleY,
      titleWidth, portrait ? 13 : 15, titleSize, layout.ink, 0.2);
    // Content starts after the title's actual lines: a one-line title
    // ("IT CAN", "VERSUS") must not leave a dead gap above the build.
    const titleLines = wrappedLineCount(title.toUpperCase(), titleSize, titleWidth);
    return Math.min(
      titleY + (portrait ? 14 : 17),
      titleY + titleLines * lineHeightPct(titleSize) + 2,
    );
  };

  return {
    opts, theme, layout, portrait, landscape, ar, margin, safeBottom,
    elements, ground, header, badge, headline, text, icon, graphic,
    rectPath, circlePath, polyPath, linePath, arcPath,
    spread, wordDelays, buildAnim, headlineSize, fitHeadlineSize, countingText,
    textWidthPct, cardPaths, lineHeightPct, wrappedLineCount,
  };
}

type Builder = ReturnType<typeof createBuilder>;

// ---------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------

function badgeTextFor(b: Builder, caption: string): string {
  if (b.opts.subject) return truncateWords(b.opts.subject, 3);
  const keyword = caption.match(/\b(new|launch|update|pricing|benchmark|features|free|offer)\b/i)?.[1];
  return keyword ?? truncateWords(headlinePhrase(caption), 2);
}

function buildHeadline(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const phrase = headlinePhrase(caption);
  const rest = remainderAfter(caption, phrase);
  const news = /\b(launch\w*|release\w*|announc\w*|introducing|news|report\w*|unveil\w*)\b/i.test(caption);
  b.badge(badgeTextFor(b, caption), margin, portrait ? 7 : 6, 0.1, {
    label: news ? 'Documentary Studio / subject badge' : 'Vector Forge / pill badge shape',
  });
  // Type fills the frame: fitted as large as the box allows, and the
  // rule/subline/icon stack follows the headline's actual line count
  // into the lower third instead of leaving the bottom half dead.
  const headW = 100 - margin * 2;
  const headY = portrait ? 16 : 19;
  const headH = portrait ? 33 : 36;
  const size = b.fitHeadlineSize(phrase.toUpperCase(), headW, headH, portrait ? 156 : 132);
  b.headline('Type Motion / headline', phrase.toUpperCase(), margin, headY,
    headW, headH, size, layout.ink, 0.22);
  const headLines = b.wrappedLineCount(phrase.toUpperCase(), size, headW);
  const ruleY = Math.min(portrait ? 56 : 60,
    headY + headLines * b.lineHeightPct(size) + 3.5);
  b.graphic('Scene Template / accent rule',
    [b.rectPath('Accent rule', margin, ruleY, 34, portrait ? 1.6 : 2.4, 50, theme.accent2)],
    { delay: 0.55, animation: 'slide-left', easing: 'ease-out', animDuration: 0.7 });
  if (rest) {
    b.text('Type Motion / subline', 'body', titleCase(truncateWords(rest, 14)),
      margin, ruleY + 3.5, portrait ? 56 : 58, portrait ? 13 : 16,
      portrait ? 44 : 38, layout.muted,
      { delay: 0.68, animation: 'slide-up', easing: 'ease-out', animDuration: 0.7 });
  }
  // Icon tile in the lower third: Vector Forge icon on a Scene disc.
  const cx = portrait ? 79 : 84;
  const cy = portrait ? 67 : 63;
  const r = portrait ? 14 : 10;
  b.graphic('Scene Template / icon disc',
    [b.circlePath('Icon disc', cx, cy, r,
      layout.bg === theme.accent ? theme.bgDark : theme.accent)],
    { delay: 0.8, animation: 'pop', easing: 'spring', animDuration: 0.65 });
  const iconW = r * 1.05;
  b.icon(iconFor(caption, 'Rocket'), cx - iconW / 2, cy - (iconW * b.ar) / 2,
    iconW, '#ffffff', 0.8);
}

function buildNumberBadge(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const stat = statsIn(caption)[0];
  const ordinal = caption.match(/\b(first|second|third|fourth|fifth)\b/i)?.[1];
  const badgeValue = stat?.raw ?? (ordinal ? titleCase(ordinal) : headlinePhrase(caption));
  const phrase = headlinePhrase(
    caption.replace(stat?.raw ?? '', '').replace(ordinal ?? '', ''),
  ) || headlinePhrase(caption);
  const rest = remainderAfter(caption, headlinePhrase(caption));
  const cx = portrait ? 50 : 25;
  const cy = portrait ? 33 : 46;
  const r = portrait ? 19 : 13;
  b.graphic('Evidence / number badge disc',
    [b.circlePath('Number badge disc', cx, cy, r,
       layout.bg === theme.accent ? theme.bgDark : theme.accent),
     b.arcPath('Number badge ring', cx, cy, r + 3.5, 0, 360, theme.accent2, 8, 0.7)],
    {
      delay: 0.2, animation: 'pop', easing: 'spring', animDuration: 0.55,
      ...(stat ? { chartValues: [stat.value], chartLabels: [stat.raw], accentValue: stat.raw } : {}),
    });
  const size = badgeValue.length <= 3 ? 150 : badgeValue.length <= 6 ? 112 : 84;
  const tw = b.textWidthPct(badgeValue, size);
  b.text('Evidence / number badge value', 'heading', badgeValue,
    cx - tw / 2, cy - (portrait ? 5.5 : 8), Math.max(tw + 6, 30), portrait ? 11 : 16,
    size, '#ffffff',
    {
      delay: 0.32, animation: 'pop', easing: 'spring', animDuration: 0.5,
      ...(stat ? { accentValue: stat.raw } : {}),
    });
  const textX = portrait ? margin : 46;
  const textY = portrait ? 52 : 30;
  b.headline('Type Motion / headline', phrase.toUpperCase(), textX, textY,
    100 - textX - margin, portrait ? 16 : 26, b.headlineSize(phrase, 96), layout.ink, 0.55);
  if (rest && rest.toLowerCase() !== phrase.toLowerCase()) {
    b.text('Type Motion / subline', 'body', titleCase(truncateWords(rest, 12)),
      textX, textY + (portrait ? 15 : 24), 100 - textX - margin, 10,
      portrait ? 40 : 36, layout.muted,
      { delay: 0.72, animation: 'slide-up', easing: 'ease-out', animDuration: 0.5 });
  }
}

function buildList(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const colonTitle = caption.includes(':') ? caption.split(':')[0] : '';
  // Capability / inclusion intro is the title ("It can", "It includes"),
  // not the first item repeated ("It can write" over a Write card).
  const introTitle = caption.match(
    /^(.{0,40}?\b(?:can|could|includes?|features?|comes with))\b/i,
  )?.[1];
  const title = colonTitle && colonTitle.split(' ').length <= 6
    ? colonTitle
    : introTitle && introTitle.split(' ').length <= 5
      ? introTitle
      : truncateWords(headlinePhrase(caption), 5);
  const top = b.header(title, badgeTextFor(b, caption));
  const items = itemsIn(caption);
  const delays = b.wordDelays(items, caption, 0.35);
  // Rows shrink to fit every enumerated item above the caption pill:
  // five capability cards must all show, not four plus a dropped fifth.
  const gap = items.length > 4 ? 1.2 : (portrait ? 1.7 : 1.6);
  const available = b.safeBottom - 1 - (top + 2);
  const rowH = Math.min(portrait ? 9.5 : 9,
    (available - gap * (items.length - 1)) / Math.max(1, items.length));
  items.forEach((item, i) => {
    const y = top + 2 + i * (rowH + gap);
    if (y + rowH > b.safeBottom) return;
    b.graphic('MotionForge / list build card', [
      ...b.cardPaths('List card', margin, y, 100 - margin * 2, rowH, 3.5, layout.paper),
      b.rectPath('List card stripe', margin, y, 2.2, rowH, 1, i % 2 ? theme.accent2 : theme.accent),
    ], { delay: delays[i], animation: b.buildAnim('list-build', i), easing: 'ease-out', animDuration: 0.72 });
    const iconW = Math.min(portrait ? 10.5 : 6.5, (rowH * 0.82) / b.ar);
    b.icon(iconFor(item, 'Check'), margin + 4.5, y + (rowH - iconW * b.ar) / 2,
      iconW, theme.accent, delays[i] + 0.1);
    const itemFont = portrait ? (rowH < 8.8 ? 42 : 46) : 42;
    const itemText = titleCase(truncateWords(item, 7));
    const itemW = 100 - margin * 2 - (portrait ? 21 : 16);
    const itemLines = b.wrappedLineCount(itemText, itemFont, itemW);
    b.text('Type Motion / list item', 'heading', itemText,
      margin + (portrait ? 18 : 13.5),
      y + Math.max(0.4, (rowH - itemLines * b.lineHeightPct(itemFont)) / 2),
      itemW, itemLines * b.lineHeightPct(itemFont), itemFont, layout.cardInk,
      { delay: delays[i] + 0.07, animation: 'slide-up', easing: 'ease-out', animDuration: 0.65 });
  });
}

function buildIconGrid(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const top = b.header(truncateWords(headlinePhrase(caption), 5), badgeTextFor(b, caption));
  let items = itemsIn(caption);
  if (items.length < 3) {
    const nouns = [...caption.matchAll(/\b(gift|calendar|laptop|phone|tools?|apps?|bonus|perks?)\b/gi)]
      .map(m => titleCase(m[1]));
    items = [...new Set([...items, ...nouns])].slice(0, 4);
  }
  items = items.slice(0, 4);
  const delays = b.wordDelays(items, caption, 0.35);
  const gridGap = portrait ? 3.5 : 2.5;
  items.forEach((item, i) => {
    let x: number; let y: number; let w: number; let h: number;
    if (portrait) {
      const wide = items.length === 3 && i === 2;
      w = wide ? 100 - margin * 2 : (100 - margin * 2 - gridGap) / 2;
      h = 19;
      x = wide ? margin : margin + (i % 2) * (w + gridGap);
      y = top + 2 + Math.floor(i / 2) * (h + gridGap);
    } else {
      w = (100 - margin * 2 - (items.length - 1) * gridGap) / items.length;
      h = 34;
      x = margin + i * (w + gridGap);
      y = top + 3;
    }
    if (y + h > b.safeBottom + 2) return;
    b.graphic('Scene Template / icon card',
      b.cardPaths('Icon card', x, y, w, h, 4, layout.paper),
      { delay: delays[i], animation: b.buildAnim('icon-grid', i), easing: 'spring', animDuration: 0.65 });
    const iconW = portrait ? 14 : 8.5;
    b.icon(iconFor(item), x + 4, y + 2.5, iconW, theme.accent, delays[i] + 0.08, 'solid');
    b.text('Type Motion / icon card label', 'heading', titleCase(truncateWords(item, 5)),
      x + 4, y + (portrait ? 11.5 : 20), w - 8, h * 0.36,
      portrait ? 40 : 36, layout.cardInk,
      { delay: delays[i] + 0.14, animation: 'slide-up', easing: 'ease-out', animDuration: 0.65 });
  });
}

function splitSides(caption: string): [string, string] {
  const match = caption.match(/^(.*?)\s+(?:vs\.?|versus|compared? to|better than|against)\s+(.*)$/i);
  if (match) {
    // A colon after a side introduces commentary, not part of the side:
    // "the previous version: clearer answers…" -> "the previous version".
    const side = (text: string) => truncateWords(
      cleanText(text.split(':')[0]).replace(/[.!?,]+$/, ''), 5);
    return [side(match[1]), side(match[2])];
  }
  const words = headlinePhrase(caption).split(' ');
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ') || words[0]];
}

function buildSplit(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const versusWord = caption.match(/\b(vs\.?|versus)\b/i)?.[1];
  const top = b.header(
    versusWord ? versusWord.replace(/\.$/, '') : (b.opts.subject || truncateWords(headlinePhrase(caption), 4)),
    badgeTextFor(b, caption));
  const [left, right] = splitSides(caption);
  const delays = b.wordDelays([left, right], caption, 0.35);
  const blocks = portrait
    ? [{ x: margin, y: top + 2, w: 100 - margin * 2, h: 19 },
       { x: margin, y: top + 26, w: 100 - margin * 2, h: 19 }]
    : [{ x: margin, y: top + 3, w: 42, h: 34 },
       { x: 53, y: top + 3, w: 42, h: 34 }];
  const onAccentGround = layout.bg === theme.accent;
  const onDarkGround = layout.bg === theme.bgDark;
  [left, right].forEach((side, i) => {
    const block = blocks[i];
    // Second block is paper on dark/accent grounds — a dark block on
    // the dark ground was invisible, text floating on the background.
    const fill = onAccentGround
      ? (i === 0 ? theme.bgDark : layout.paper)
      : onDarkGround
        ? (i === 0 ? theme.accent : layout.paper)
        : (i === 0 ? theme.accent : theme.bgDark);
    const ink = (onAccentGround || onDarkGround) && i === 1
      ? layout.cardInk : '#ffffff';
    b.graphic('Evidence / comparison side',
      b.cardPaths('Comparison block', block.x, block.y, block.w, block.h, 4, fill),
      {
        delay: delays[i], animation: b.buildAnim('split-comparison', i),
        easing: 'ease-out', animDuration: 0.75,
        chartLabels: [left, right],
      });
    // Icon and text sit side by side, vertically centred in the block:
    // text under a top-left icon overlapped it and sat low in the block.
    const iconW = portrait ? 9 : 6.5;
    const iconH = iconW * b.ar;
    b.icon(iconFor(side, i === 0 ? 'Zap' : 'Star'),
      block.x + 4, block.y + (block.h - iconH) / 2,
      iconW, ink, delays[i] + 0.1);
    const textX = block.x + 4 + iconW + 3;
    const textW = block.x + block.w - 4 - textX;
    const textH = block.h - 5;
    const sideSize = b.fitHeadlineSize(
      side.toUpperCase(), textW, textH, portrait ? 56 : 52);
    const sideLines = Math.max(1,
      Math.ceil(b.textWidthPct(side.toUpperCase(), sideSize) / textW));
    const sideTextH = sideLines * sideSize * (portrait ? 0.0707 : 0.1257);
    b.headline('Type Motion / comparison side', side.toUpperCase(),
      textX, block.y + Math.max(2, (block.h - sideTextH) / 2), textW, textH,
      sideSize,
      ink, delays[i] + 0.14, b.buildAnim('split-comparison', i));
  });
  const cx = 50;
  const cy = portrait ? top + 23.5 : top + 20;
  const r = portrait ? 8.5 : 6;
  b.graphic('Scene Template / versus badge',
    [b.circlePath('Versus disc', cx, cy, r, theme.accent2)],
    { delay: 0.95, animation: 'pop', easing: 'spring', animDuration: 0.5 });
  const tw = b.textWidthPct('VS', 52);
  b.text('Type Motion / versus text', 'heading', 'VS', cx - tw / 2,
    cy - (portrait ? 2.6 : 4.5), tw + 6, portrait ? 5.5 : 9, 52, '#ffffff',
    { delay: 1.02, animation: 'pop', easing: 'spring', animDuration: 0.45 });
  void layout;
}

const LABEL_STOPWORDS = new Set([
  ...SUBJECT_STOPWORDS,
  'on', 'in', 'at', 'of', 'to', 'up', 'down', 'from', 'against', 'than',
  'benchmark', 'benchmarks', 'results', 'result', 'score', 'scores',
  'scored', 'percent', 'points', 'faster', 'slower', 'more', 'better',
  'our', 'its', 'it', 'the', 'a', 'an', 'and', 'with', 'for',
]);

function labelForStat(stat: LiteralStat, subject: string): string {
  const before = stat.source.slice(0, stat.index);
  // Capitalised words after the sentence opener only: "On our hardest
  // reasoning benchmark it scores 87…" must not label a bar "On".
  const capitalised = [...before.matchAll(/\b([A-Z][A-Za-z]+)\b/g)]
    .filter(m => (m.index ?? 0) > 0)
    .map(m => m[1]).filter(w => !LABEL_STOPWORDS.has(w.toLowerCase()));
  if (capitalised.length) return capitalised[capitalised.length - 1];
  const after = stat.source.slice(stat.index + stat.raw.length)
    .match(/^\s*(?:faster|slower|more|better)?\s*([A-Za-z]+)/)?.[1];
  if (after && !LABEL_STOPWORDS.has(after.toLowerCase())) return titleCase(after);
  return subject ? truncateWords(subject, 2) : '';
}

/** "87 percent" displays as "87%" on bars and gauges — same figure,
 * short enough to sit over a bar without wrapping. */
function displayStat(stat: LiteralStat): LiteralStat {
  if (stat.suffix.trim() !== 'percent') return stat;
  return { ...stat, raw: `${stat.value}%`, suffix: '%' };
}

interface ChartBar { stat: LiteralStat; label: string; accent: boolean }

/** Bars in reading order with labels from the caption's own context.
 * "scores 87 percent, up from 64 percent" is a before/now pair: the
 * 64 bar comes first labelled BEFORE, the current 87 second labelled
 * NOW and accented, counting up to 87 — not caption order with the
 * accent bar invisible and the old figure counting. */
function chartBars(b: Builder, caption: string): ChartBar[] {
  const own = statsIn(caption).filter(s => s.value > 0 && !s.prefix);
  const fromMatch = caption.match(/\b(up|down)\s+from\b/i);
  if (fromMatch && own.length >= 2) {
    const fromIndex = fromMatch.index ?? 0;
    const previous = own.find(s => s.index > fromIndex);
    const current = [...own].reverse().find(s => s.index < fromIndex);
    if (previous && current && previous !== current) {
      const labels: [string, string] = /\bprevious\b/i.test(caption)
        ? ['PREVIOUS', 'NOW']
        : /\bold\b/i.test(caption) ? ['OLD', 'NEW'] : ['BEFORE', 'NOW'];
      return [
        { stat: displayStat(previous), label: labels[0], accent: false },
        { stat: displayStat(current), label: labels[1], accent: true },
      ];
    }
  }
  let stats = own;
  if (stats.length < 2) {
    const seen = new Set(stats.map(s => s.raw));
    for (const other of b.opts.captions) {
      for (const stat of statsIn(other)) {
        if (stat.value > 0 && !stat.prefix && !seen.has(stat.raw)) {
          stats.push(stat); seen.add(stat.raw);
        }
      }
    }
  }
  stats = stats.slice(0, 5);
  const maxValue = Math.max(...stats.map(s => s.value), 0);
  const labels = stats.map(s => labelForStat(s, b.opts.subject));
  return stats.map((stat, i) => ({
    stat: displayStat(stat),
    // A repeated label ("Benchmark" on every bar) says nothing.
    label: labels.filter(l => l === labels[i]).length > 1 ? '' : labels[i],
    accent: stat.value === maxValue,
  }));
}

function buildChart(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  // Short title from the caption's own benchmark phrase, fitted by the
  // header: "Reasoning benchmark", not a five-word clause that wraps
  // to three lines and clips.
  const colonTitle = caption.includes(':') ? caption.split(':')[0] : '';
  const benchmarkTitle = caption.match(/\b(\w+\s+benchmarks?)\b/i)?.[1];
  const title = colonTitle && colonTitle.split(' ').length <= 5
    ? colonTitle
    : benchmarkTitle ?? truncateWords(headlinePhrase(caption), 4);
  const top = b.header(title, badgeTextFor(b, caption));
  const bars = chartBars(b, caption);
  const baseline = portrait ? 72 : 74;
  const maxBarH = portrait ? 30 : 28;
  b.graphic('Evidence / chart baseline', [
    b.linePath('Chart baseline', [[margin, baseline], [100 - margin, baseline]], layout.muted, 5, 0.7),
    b.linePath('Chart gridline', [[margin, baseline - maxBarH / 2], [100 - margin, baseline - maxBarH / 2]], layout.muted, 2.5, 0.3),
    b.linePath('Chart gridline', [[margin, baseline - maxBarH], [100 - margin, baseline - maxBarH]], layout.muted, 2.5, 0.3),
  ], {
    delay: 0.3, animation: 'fade', easing: 'ease-out', animDuration: 0.45,
    chartValues: bars.map(bar => bar.stat.value),
    chartLabels: bars.map(bar => bar.label),
  });
  if (!bars.length) {
    b.headline('Type Motion / headline', headlinePhrase(caption).toUpperCase(),
      margin, top + 6, 100 - margin * 2, 20, b.headlineSize(caption, 96), layout.ink, 0.4);
    return;
  }
  const maxValue = Math.max(...bars.map(bar => bar.stat.value));
  const slot = (100 - margin * 2) / bars.length;
  const barW = Math.min(20, slot * 0.52);
  // Bars build when their figure is spoken (stat position in caption);
  // before/now pairs keep reading order via the monotonic clamp.
  const delays = b.wordDelays(
    bars.map(bar => bar.stat.source === caption ? bar.stat.raw : bar.label || bar.stat.raw),
    caption, 0.4);
  // Bar fills must contrast with the ground: on the accent-coloured
  // ground an accent bar is invisible, leaving only the grey bar.
  const onAccentGround = layout.bg === theme.accent;
  const accentFill = onAccentGround ? '#ffffff' : theme.accent;
  const plainFill = onAccentGround ? theme.bgDark
    : b.opts.variant === 1 ? '#8b8fa3' : theme.muted;
  bars.forEach((bar, i) => {
    const { stat } = bar;
    const barH = Math.max(4, (stat.value / maxValue) * maxBarH);
    const x = margin + slot * i + (slot - barW) / 2;
    const centre = x + barW / 2;
    b.graphic('Evidence / chart bar',
      [b.rectPath('Chart bar', x, baseline - barH, barW, barH, 2.5,
        bar.accent ? accentFill : plainFill)],
      {
        delay: delays[i], animation: b.buildAnim('chart-bars', i),
        easing: 'ease-out', animDuration: 0.75,
        chartValues: [stat.value], chartLabels: [bar.label],
        accentValue: stat.raw,
      });
    const labelY = baseline - barH - (portrait ? 7 : 10);
    if (bar.accent) {
      b.countingText('Evidence / counting value', stat, centre - slot / 2, labelY,
        slot, portrait ? 6.5 : 9, portrait ? 56 : 50, accentFill, delays[i] + 0.1);
    } else {
      const tw = b.textWidthPct(stat.raw, portrait ? 48 : 44);
      b.text('Evidence / chart value', 'heading', stat.raw, centre - tw / 2, labelY,
        tw + 6, portrait ? 6.5 : 9, portrait ? 48 : 44, layout.ink,
        { delay: delays[i] + 0.12, animation: 'pop', easing: 'spring', animDuration: 0.45, accentValue: stat.raw });
    }
    if (bar.label) {
      const tw = b.textWidthPct(bar.label, portrait ? 32 : 30);
      b.text('Evidence / chart label', 'heading', bar.label, centre - tw / 2,
        baseline + 1.5, tw + 6, 4.5, portrait ? 32 : 30, layout.muted,
        { delay: delays[i] + 0.18, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
    }
  });
}

function buildPricing(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const top = b.header(truncateWords(headlinePhrase(caption), 5), badgeTextFor(b, caption));
  // Prices in this caption are the cards; only a pricing caption with
  // no figures of its own pulls the script's prices in.
  const ownPrices = pricesIn([caption]);
  let prices = ownPrices.length ? ownPrices : pricesIn(b.opts.captions);
  if (!prices.length) {
    const planWords = [...new Set(b.opts.captions.join(' ').toLowerCase()
      .match(/\b(free|starter|basic|plus|pro|premium|team|enterprise)\b/g) ?? [])];
    prices = planWords.slice(0, 3).map(word => ({
      raw: titleCase(word), amount: titleCase(word), plan: titleCase(word),
      period: '', source: caption,
    }));
  }
  if (!prices.length) {
    prices = [{ raw: headlinePhrase(caption), amount: headlinePhrase(caption), plan: '', period: '', source: caption }];
  }
  const highlight = prices.findIndex(p => /\b(popular|best|recommended)\b/i.test(p.source));
  const highlightIndex = highlight >= 0 ? highlight : (prices.length === 3 ? 1 : 0);
  const delays = b.wordDelays(
    prices.map(price => price.amount), caption, 0.35);
  const cardGap = portrait ? 3 : 2.5;
  prices.forEach((price, i) => {
    const active = i === highlightIndex;
    let x: number; let y: number; let w: number; let h: number;
    if (portrait && prices.length === 3) {
      x = margin; w = 100 - margin * 2; h = 13.5; y = top + 2 + i * (h + cardGap - 0.5);
    } else if (portrait) {
      w = (100 - margin * 2 - cardGap * (prices.length - 1)) / Math.max(1, prices.length);
      x = margin + i * (w + cardGap); y = top + 3; h = 36;
    } else {
      w = (100 - margin * 2 - (prices.length - 1) * cardGap) / prices.length;
      x = margin + i * (w + cardGap); y = top + 3; h = 40;
    }
    if (y + h > b.safeBottom + 4) return;
    const activeFill = layout.bg === theme.accent ? theme.bgDark : theme.accent;
    b.graphic('Scene Template / pricing card',
      b.cardPaths('Pricing card', x, y, w, h, 4, active ? activeFill : layout.paper),
      { delay: delays[i], animation: b.buildAnim('pricing-cards', i), easing: 'ease-out', animDuration: 0.75 });
    const ink = active ? '#ffffff' : layout.cardInk;
    const subInk = active ? '#ffffff' : theme.accent;
    const stacked = portrait && prices.length === 3;
    if (price.plan) {
      b.text('Evidence / pricing plan', 'heading', price.plan.toUpperCase(),
        x + 4, y + 2, w - 8, 5, 36, subInk,
        { delay: delays[i] + 0.08, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
    }
    const numeric = Number(price.amount.replace(/[^0-9.]/g, ''));
    const priceFont = stacked ? 72 : (price.amount.length <= 5 ? 96 : 72);
    const priceY = y + (stacked ? 6 : h * 0.3);
    b.text('Evidence / pricing value', 'heading', price.amount,
      x + 4, priceY, w - 8, stacked ? 7 : 12,
      priceFont, ink,
      {
        delay: delays[i] + 0.14, animation: 'pop', easing: 'spring', animDuration: 0.5,
        accentValue: price.raw,
        ...(Number.isFinite(numeric) && numeric > 0
          ? { chartValues: [numeric], chartLabels: [price.plan || price.amount] } : {}),
      });
    if (price.period) {
      // Period sits on the price baseline: beside the amount on stacked
      // cards, directly under it (same left edge) on tall cards — never
      // floating at the card's right edge.
      const periodFont = 34;
      const baselineDrop = (priceFont - periodFont) * b.lineHeightPct(1) * 0.85;
      b.text('Evidence / pricing period', 'body', price.period,
        stacked ? x + 4 + b.textWidthPct(price.amount, priceFont) + 2.5 : x + 4,
        stacked ? priceY + baselineDrop
          : priceY + b.lineHeightPct(priceFont) * 0.95,
        w - 8, 5, periodFont, subInk,
        { delay: delays[i] + 0.22, animation: 'fade', easing: 'ease-out', animDuration: 0.6 });
    }
    const iconW = portrait ? 8 : 5.5;
    b.icon('Check', x + w - iconW - 3, y + h - iconW * b.ar - 2.5,
      iconW, active ? '#ffffff' : theme.accent, delays[i] + 0.24);
  });
}

function buildGauge(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const gaugeTitle = caption.match(
    /\b(context\s+(?:limit|window)|[\w-]+\s+(?:limit|capacity|usage|accuracy|rating|efficiency))\b/i,
  )?.[1];
  const top = b.header(
    gaugeTitle ?? truncateWords(headlinePhrase(caption), 4),
    badgeTextFor(b, caption));
  // The gauge value is the caption's percentage, not its first figure:
  // "400K tokens, roughly 92 percent of a long novel" gauges 92%.
  const ownStats = statsIn(caption).filter(s => !s.prefix);
  const picked = ownStats.find(s => s.suffix === '%' || s.suffix.trim() === 'percent')
    ?? ownStats.find(s => s.value <= 100)
    ?? ownStats[0]
    ?? b.opts.captions.flatMap(c => statsIn(c)).find(s => !s.prefix);
  const stat = picked ? displayStat(picked) : undefined;
  const outOf = caption.match(/out of\s+(\d+(?:\.\d+)?)/i);
  let proportion = 0;
  if (stat) {
    if (outOf && stat.value <= Number(outOf[1])) proportion = stat.value / Number(outOf[1]);
    else if (stat.suffix === '%') proportion = stat.value / 100;
    else if (stat.value <= 100) proportion = stat.value / 100;
    else proportion = 1;
  }
  proportion = Math.max(0, Math.min(1, proportion));
  const cx = 50;
  const cy = portrait ? Math.max(top + 24, 58) : 64;
  const radius = portrait ? 34 : 18.5;
  const segments = 10;
  const track: VectorPath[] = [];
  for (let i = 0; i < segments; i += 1) {
    const from = 180 - (i * 180) / segments;
    const to = 180 - ((i + 1) * 180) / segments;
    track.push(b.arcPath('Gauge track segment', cx, cy, radius, from - 1.5, to + 1.5,
      layout.muted, 26, 0.35));
  }
  b.graphic('Evidence / gauge track', track, {
    delay: 0.3, animation: 'fade', easing: 'ease-out', animDuration: 0.45,
    chartValues: [Math.round(proportion * 100)],
    chartLabels: stat ? [stat.raw] : [],
  });
  const filled = Math.round(proportion * segments);
  // Segment reveals follow the same easeOutExpo curve as the counting
  // value (fast start, gentle settle) over the counting window, so arc
  // and number move together instead of jumping in even steps.
  const gaugeWindow = Math.max(0.45, Math.min(1.8, b.opts.duration - 0.6));
  const segStart = (i: number) => {
    const f = filled <= 1 ? 0 : i / filled;
    const t = f >= 1 ? 1 : -Math.log2(1 - f * (1 - Math.pow(2, -7))) / 7;
    return Math.round((0.4 + t * gaugeWindow) * 1000) / 1000;
  };
  for (let i = 0; i < filled; i += 1) {
    const from = 180 - (i * 180) / segments;
    const to = 180 - ((i + 1) * 180) / segments;
    const start = segStart(i);
    b.graphic('Evidence / gauge arc segment',
      [b.arcPath('Gauge arc segment', cx, cy, radius, from - 1.5, to + 1.5,
        i === filled - 1 ? theme.accent2
          : layout.bg === theme.accent ? '#ffffff' : theme.accent, 26)],
      {
        delay: 0, animation: 'none', animDuration: 0.45,
        clipWindow: { start, end: b.opts.duration },
      });
  }
  const needleAngle = ((180 - proportion * 180) * Math.PI) / 180;
  b.graphic('Evidence / gauge needle', [
    b.linePath('Gauge needle',
      [[cx, cy], [cx + radius * 0.72 * Math.cos(needleAngle),
        cy - radius * 0.72 * b.ar * Math.sin(needleAngle)]],
      layout.ink, 10),
    b.circlePath('Gauge hub', cx, cy, 3.2, theme.accent),
  ], {
    delay: segStart(Math.max(0, filled - 1)) + 0.15, animation: 'pop', easing: 'spring', animDuration: 0.6,
  });
  if (stat) {
    const size = stat.raw.length <= 4 ? 128 : 96;
    b.countingText('Evidence / counting value', stat, cx - 25,
      cy + (portrait ? 1.5 : 0), 50, portrait ? 10 : 11, size, layout.ink, 0.4);
    // Label from the caption: the token figure it gauges against, or
    // the measured quality word.
    const tokenFigure = caption.match(/\b\d[\d,]*(?:\.\d+)?[KMB]?\s+tokens?\b/i)?.[0];
    const labelWord = caption.match(/\b(accuracy|score|rating|efficiency|capacity|usage|limit)\b/i)?.[1];
    const label = tokenFigure ?? (labelWord ? titleCase(labelWord) : '');
    if (label) {
      const tw = b.textWidthPct(label, 36);
      b.text('Evidence / gauge label', 'body', label,
        cx - tw / 2, cy + (portrait ? 12 : 11), tw + 6, 5, 36, layout.muted,
        { delay: 0.9, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
    }
  }
  void margin;
}

function buildNotEqual(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  b.badge(badgeTextFor(b, caption), margin, portrait ? 6 : 5, 0.1);
  const match = caption.match(/^(.*?)\s*(?:≠|is not|isn'?t|aren'?t|not just|more than (?:just|a)?|no longer)\s*(.*)$/i);
  const left = match ? truncateWords(cleanText(match[1]), 6) : headlinePhrase(caption);
  const right = (match && match[2]
    ? truncateWords(cleanText(match[2]).replace(/[.!?]+$/, ''), 6)
    : truncateWords(remainderAfter(caption, headlinePhrase(caption)) || caption, 6))
    .replace(/^and\s+/i, '');
  const blocks = portrait
    ? [{ x: margin, y: 16, w: 100 - margin * 2, h: 17 },
       { x: margin, y: 57, w: 100 - margin * 2, h: 17 }]
    : [{ x: margin, y: 30, w: 38, h: 36 },
       { x: 57, y: 30, w: 38, h: 36 }];
  const onAccentGround = layout.bg === theme.accent;
  const onDarkGround = layout.bg === theme.bgDark;
  const sideDelays = b.wordDelays([left, right], caption, 0.3);
  [left, right].forEach((side, i) => {
    const block = blocks[i];
    const fill = onAccentGround
      ? (i === 0 ? theme.bgDark : layout.paper)
      : onDarkGround
        ? (i === 0 ? theme.accent : layout.paper)
        : (i === 0 ? theme.accent : theme.bgDark);
    const ink = (onAccentGround || onDarkGround) && i === 1
      ? layout.cardInk : '#ffffff';
    b.graphic('Scene Template / not-equal block',
      b.cardPaths('Not-equal block', block.x, block.y, block.w, block.h, 4, fill),
      {
        delay: sideDelays[i], animation: b.buildAnim('not-equal', i),
        easing: 'ease-out', animDuration: 0.75,
      });
    const textH = block.h - 5;
    const sideSize = b.fitHeadlineSize(
      side.toUpperCase(), block.w - 8, textH, portrait ? 58 : 54);
    const sideLines = Math.max(1,
      Math.ceil(b.textWidthPct(side.toUpperCase(), sideSize) / (block.w - 8)));
    const sideTextH = sideLines * sideSize * (portrait ? 0.0707 : 0.1257);
    b.headline('Type Motion / not-equal side', side.toUpperCase(),
      block.x + 4, block.y + Math.max(2, (block.h - sideTextH) / 2),
      block.w - 8, textH, sideSize,
      ink, sideDelays[i] + 0.12, b.buildAnim('not-equal', i));
  });
  // The symbol is the scene: huge and dead centre between the blocks,
  // not a small glyph floating off-centre.
  const symbolSize = portrait ? 320 : 260;
  const symbolW = b.textWidthPct('≠', symbolSize);
  const symbolH = portrait ? 20 : 26;
  const symbolCy = portrait ? 45 : 48;
  b.text('Type Motion / not-equal symbol', 'heading', '≠',
    50 - symbolW / 2, symbolCy - symbolH / 2, symbolW + 2, symbolH,
    symbolSize, theme.accent2,
    { delay: 0.6, animation: 'pop', easing: 'spring', animDuration: 0.55 });
  void layout;
}

function buildCta(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  // "Tell us in the comments which job you would hand it first": the
  // question is the headline, the comment ask is the pill.
  const commentAsk = caption.match(/\btell (?:us|me) in the comments\b/i)
    ?? caption.match(/\bin the comments\b/i);
  const question = commentAsk
    ? cleanText(caption.slice((commentAsk.index ?? 0) + commentAsk[0].length))
      .replace(/[.!?]+$/, '')
    : '';
  const phrase = question.split(' ').length >= 3 ? question : headlinePhrase(caption);
  const ctaText = commentAsk
    ? 'in the comments'
    : caption.match(/\b(comment\s+["']?\w+|subscribe|sign up|download now|try it (?:now|today|free)|link in (?:bio|description)|join now)\b/i)?.[1]
      ?? truncateWords(phrase, 3);
  const cx = portrait ? 50 : 22;
  const cy = portrait ? 28 : 44;
  const r = portrait ? 15 : 11;
  b.graphic('Scene Template / cta disc',
    [b.arcPath('CTA ring', cx, cy, r + 3.5, 0, 360, theme.accent2, 8, 0.75),
     b.circlePath('CTA disc', cx, cy, r,
      layout.bg === theme.accent ? theme.bgDark : theme.accent)],
    { delay: 0.2, animation: 'pop', easing: 'spring', animDuration: 0.55 });
  const iconW = r * 1.1;
  b.icon(iconFor(caption, 'MessageCircle'), cx - iconW / 2, cy - (iconW * b.ar) / 2,
    iconW, '#ffffff', 0.32);
  const textX = portrait ? margin : 42;
  const headlineW = 100 - textX - margin;
  const headlineH = portrait ? 15 : 24;
  b.headline('Type Motion / headline', phrase.toUpperCase(), textX,
    portrait ? 45 : 26, headlineW, headlineH,
    b.fitHeadlineSize(phrase.toUpperCase(), headlineW, headlineH, 104), layout.ink, 0.5);
  b.badge(ctaText, textX, portrait ? 62 : 56, 0.85, {
    bg: theme.accent, ink: '#ffffff', fontSize: 44, center: portrait,
    label: 'Scene Template / cta pill',
  });
  const rest = question ? '' : remainderAfter(caption, phrase);
  if (rest && rest.toLowerCase() !== ctaText.toLowerCase()) {
    b.text('Type Motion / subline', 'body', titleCase(truncateWords(rest, 12)),
      textX, portrait ? 70 : 68, 100 - textX - margin, 7,
      portrait ? 38 : 34, layout.muted,
      { delay: 1.0, animation: 'slide-up', easing: 'ease-out', animDuration: 0.5 });
  }
}

// ---------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------

export function typographicElements(
  caption: string,
  sceneIndex: number,
  idPrefix: string,
  baseZIndex: number,
  aspectRatio: AspectRatio,
  ctx: { captions?: readonly string[]; index?: number; duration?: number } = {},
): {
  family: string; template: TypographicTemplate; elements: CanvasElement[];
  background: string; signature: string; accent: string;
  enginePlan: TypographicSceneEnginePlan;
} {
  const captions = ctx.captions?.length ? ctx.captions : [caption];
  const index = ctx.index ?? sceneIndex;
  const duration = Math.max(1, ctx.duration ?? 3);
  const analysis = analyzeTypographicScript(captions);
  const theme = themeForScript(captions.join(' '), analysis.subject);
  const template = typographicTemplateFor(caption, index, captions);
  const pattern = PATTERNS[((sceneIndex % 3) + 3) % 3];
  const variant = ((sceneIndex + 1) % 3 + 3) % 3;
  const b = createBuilder({
    caption, captions, sceneIndex, idPrefix, baseZIndex, aspectRatio,
    duration, theme, subject: analysis.subject, pattern, variant,
  });
  b.ground();
  switch (template) {
    case 'headline': buildHeadline(b, caption); break;
    case 'number-badge': buildNumberBadge(b, caption); break;
    case 'list-build': buildList(b, caption); break;
    case 'icon-grid': buildIconGrid(b, caption); break;
    case 'split-comparison': buildSplit(b, caption); break;
    case 'chart-bars': buildChart(b, caption); break;
    case 'pricing-cards': buildPricing(b, caption); break;
    case 'gauge': buildGauge(b, caption); break;
    case 'not-equal': buildNotEqual(b, caption); break;
    case 'cta-comment': buildCta(b, caption); break;
  }
  return {
    family: `typographic-${template}`,
    template,
    elements: b.elements,
    background: b.layout.bg,
    signature: `typographic|${template}|${pattern}`,
    accent: theme.accent,
    enginePlan: enginePlanForScene(caption, index, captions),
  };
}
