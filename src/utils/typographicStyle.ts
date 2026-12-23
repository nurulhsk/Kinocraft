import type { CanvasElement } from '../types/studio';
import { VECTOR_FORGE_ENABLED } from './vectorForgeSwitch';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import { selectDiagram, selectDiagramRotated, priorDiagramKinds, scaleLadderSteps, nodeLinkPoints, zoomMapFrames, labelPillFit, wrapBalanced } from './diagramComponents';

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
  | 'not-equal' | 'cta-comment' | 'journey';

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
    // Sentence-initial capitalisation is grammar, not a product name
    // ("Introducing a faster editor" must not badge every scene).
    const before = text.slice(0, match.index).trimEnd();
    const sentenceStart = before === '' || /[.!?]$/.test(before);
    if (sentenceStart && !known && !/\d/.test(name)) continue;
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
  // No generic topic badge ("MODEL" on every scene is junk); the
  // per-caption badge falls back to that caption's own keyword.
  return '';
}

// ---------------------------------------------------------------------
// Accent families: colour follows the subject, not one fixed palette
// ---------------------------------------------------------------------

interface Theme {
  accent: string; accent2: string;
  bgLight: string; bgDark: string; ink: string; muted: string;
}

const THEMES: Record<string, Theme> = {
  violet: { accent: '#7c3aed', accent2: '#f59e0b', bgLight: '#f4f0ff', bgDark: '#2a2140', ink: '#1b1035', muted: '#5b4a86' },
  orange: { accent: '#e86a2c', accent2: '#7c3aed', bgLight: '#fff4ec', bgDark: '#241209', ink: '#2b1608', muted: '#8a5a3a' },
  green: { accent: '#16a34a', accent2: '#f59e0b', bgLight: '#edf9f0', bgDark: '#0a2016', ink: '#0c2417', muted: '#3f6b4f' },
  teal: { accent: '#0d9488', accent2: '#38bdf8', bgLight: '#eaf7f5', bgDark: '#0f3a34', ink: '#07231f', muted: '#38655e' },
  blue: { accent: '#2563eb', accent2: '#f97316', bgLight: '#eef4ff', bgDark: '#16304f', ink: '#0b1b3a', muted: '#42598a' },
  red: { accent: '#dc2626', accent2: '#f59e0b', bgLight: '#fff1f1', bgDark: '#260d0d', ink: '#2b0b0b', muted: '#7d4444' },
  amber: { accent: '#d97706', accent2: '#2563eb', bgLight: '#fff7e8', bgDark: '#241806', ink: '#2a1a05', muted: '#7d5c2e' },
  cyan: { accent: '#0891b2', accent2: '#f97316', bgLight: '#eaf8fc', bgDark: '#06222b', ink: '#062a33', muted: '#35616e' },
  pink: { accent: '#db2777', accent2: '#7c3aed', bgLight: '#fdf0f6', bgDark: '#270a1a', ink: '#2b0a1c', muted: '#7d3a5c' },
  // Subject palettes (owner 2026-12-23: not the same purple/black
  // template for every subject — colour follows what the sentence
  // is about, and the diagram treatment changes with it).
  editor: { accent: '#0f766e', accent2: '#f59e0b', bgLight: '#eef7f2', bgDark: '#123b36', ink: '#0b2a26', muted: '#3d6b62' },
  blueprint: { accent: '#0284c7', accent2: '#fb923c', bgLight: '#eaf4fb', bgDark: '#12314d', ink: '#0a2438', muted: '#41657d' },
  sunrise: { accent: '#ea580c', accent2: '#0d9488', bgLight: '#fff3e6', bgDark: '#2b1508', ink: '#331a08', muted: '#8a5a34' },
  money: { accent: '#15803d', accent2: '#d97706', bgLight: '#f6f3e7', bgDark: '#1e3318', ink: '#1c2b12', muted: '#5c6b45' },
  data: { accent: '#65a30d', accent2: '#0891b2', bgLight: '#f2f7e8', bgDark: '#1a2e35', ink: '#14232b', muted: '#4d6470' },
  timeline: { accent: '#0891b2', accent2: '#eab308', bgLight: '#eaf8fc', bgDark: '#0d3442', ink: '#072733', muted: '#35616e' },
};

/** Palette for THIS caption's subject, not one script-wide template. */
function themeForCaption(caption: string, fallback: Theme): Theme {
  const t = caption.toLowerCase();
  if (/\b(pricing|price|dollars?|rupees?|basic|pro plan|premium|subscription)\b/.test(t)) return THEMES.money;
  if (/\b(efficiency|benchmark|percent|grew|growth|chart|graph|score|accuracy)\b/.test(t)) return THEMES.data;
  if (/\b(rotate|rotating|rotation|product model|every side|depth|orbit)\b/.test(t)) return THEMES.blueprint;
  if (/\b(timeline|frames? per second|fps|smooth)\b/.test(t)) return THEMES.timeline;
  if (/\b(upgrade|finish|tonight|deadline)\b/.test(t)) return THEMES.sunrise;
  if (/\b(editor|editing|film|movie|render\w*|creator|video)\b/.test(t)) return THEMES.editor;
  return fallback;
}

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
  if (has(/\b(food|restaurant|recipe|coffee|delivery|kitchen)\b/)) return THEMES.amber;
  if (has(/\b(course|learn|education|school|class|study|exam)\b/)) return THEMES.amber;
  if (has(/\b(travel|flight|hotel|trip|tour|holiday)\b/)) return THEMES.cyan;
  if (has(/\b(beauty|fashion|makeup|skincare|style)\b/)) return THEMES.teal;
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
    // Word-currency prices ("basic at 10 dollars") are literal too.
    for (const m of caption.matchAll(/\b(\d+(?:\.\d+)?)\s+(dollars?|rupees?|euros?|pounds?)\b/gi)) {
      const symbol = /dollar/i.test(m[2]) ? '$' : /rupee/i.test(m[2]) ? '₹' : /euro/i.test(m[2]) ? '€' : '£';
      const stat = { raw: m[0], index: m.index ?? 0 } as LiteralStat;
      const plan = planForPrice(caption, stat);
      const key = `${m[0]}|${plan}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prices.push({ raw: m[0], amount: `${symbol}${m[1]}`, plan, period: '', source: caption });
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
  // A comma inside a number (40,000) is not a clause break.
  const clause = text.split(/\s*(?:(?<!\d),|,(?!\d)|;|—|–|:)\s*/)[0];
  const words = (clause.split(' ').length >= 3 ? clause : text).split(' ');
  const phrase = words.slice(0, 6);
  // Never end the giant headline on a dangling function word
  // ("...MONEY EVERY", "...RISE BUT") — meaningless fragment.
  while (phrase.length > 3 && /^(the|a|an|and|but|or|for|with|to|of|in|into|every|that|who|while|than|then)$/i.test(phrase[phrase.length - 1])) phrase.pop();
  return phrase.join(' ');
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
  // "Prices rise" is a magnitude sentence (diagram ladder), not a
  // pricing-cards scene: cards need literal prices or named plans,
  // otherwise the card invents a meaningless "Pricing" title.
  const pricingCaption = has(/[$₹€£]\s?\d/)
    || has(/\b(pricing|per month|a month|monthly|subscription|free (?:tier|plan|trial|version|forever))\b/)
    || (has(/\bprices?\b/) && has(/\b\d+\s*(?:dollars?|rupees?|euros?|pounds?)\b/))
    || has(/\b(?:free|starter|basic|plus|pro|premium|team|business|enterprise|paid)\s+plans?\b/)
    || has(/\bplans?\s+(?:is|are|costs?|starts?|from|:)\b/)
    || (has(/\b(?:basic|starter|plus|pro|premium|team|enterprise)\b/) && has(/\b\d+\s*(?:dollars?|rupees?|euros?|pounds?)\b/));
  if (pricingCaption) {
    return 'pricing-cards';
  }
  const percentStats = stats.filter(s => s.suffix === '%' || s.suffix.trim() === 'percent');
  const gaugeSignal = has(/\b(gauge|score of|rating|accuracy|efficiency|battery health|capacity|usage|limit|context(?:\s+(?:limit|window))?|tokens?|out of \d)\b/);
  const benchmarkComparison = has(/\bbenchmarks?\b/)
    && (percentStats.length >= 2 || has(/\b(up|down) from\b/));
  if (stats.length && gaugeSignal && !benchmarkComparison && !has(/\bfrom\b[^.!?]*\bto\b/)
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
  const colonList = /:\s*[^.!?]*,/.test(caption.replace(/(\d),(\d)/g,'$1$2'));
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
    || (caption.replace(/(\d),(\d)/g,'$1$2').match(/,/g) ?? []).length >= 2) {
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
// No icon circles with tiny text (owner 2026-12-23): diagram nodes,
// label pills and type carry these scenes, so Asset Vault places
// nothing here.
const ICON_TEMPLATES: ReadonlySet<TypographicTemplate> = new Set([]);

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
      slug: 'vector-forge', engine: 'Vector Forge', selected: VECTOR_FORGE_ENABLED,
      reason: VECTOR_FORGE_ENABLED ? 'diagram shapes, label pills and card shapes only — no icon circles' : 'OFF by owner 2026-12-23; scene-template/type carry shapes',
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

function layoutFor(theme: Theme, variant: number, template?: TypographicTemplate, caption = ''): Layout {
  // Ground follows the treatment: data/gauge/blueprint scenes sit on
  // a deep subject-tinted ground, pricing/list on warm paper, a
  // sunrise headline on light — never a rotating purple/black cycle.
  const dark = template === 'chart-bars' || template === 'gauge'
    || template === 'split-comparison' || template === 'not-equal'
    || (template === 'headline' && /\b(rotate|timeline|depth|orbit|smooth|frames?)\b/i.test(caption));
  const light = template === 'pricing-cards' || template === 'list-build'
    || template === 'icon-grid' || template === 'cta-comment'
    || (template === 'headline' && /\b(upgrade|finish|introducing|launch|editor|creator)\b/i.test(caption));
  if (dark) variant = 1; else if (light) variant = 0;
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
    // Deep subject ground with accent diagram ink — an accent-coloured
    // ground made accent bars white blobs and text clip invisibly.
    return {
      bg: theme.bgDark, ink: '#ffffff', muted: '#d9d9e4', paper: '#ffffff',
      cardInk: theme.ink, pattern: theme.accent, patternOpacity: 0.13,
      block: theme.accent, badgeBg: theme.accent, badgeInk: '#ffffff',
    };
  }
  return {
    bg: theme.bgLight, ink: theme.ink, muted: theme.muted, paper: '#ffffff',
    cardInk: theme.ink, pattern: theme.accent, patternOpacity: 0.07,
    block: theme.accent, badgeBg: theme.accent, badgeInk: '#ffffff',
  };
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
  template: TypographicTemplate;
}

type Anim = CanvasElement['animation'];

function createBuilder(opts: BuilderOptions) {
  const { theme, aspectRatio, duration } = opts;
  const layout = layoutFor(theme, opts.variant, opts.template, opts.caption);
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
  /** Headline owned by Type Motion: kinetic word-staggered reveal.
   * Emitted as one element per fitted line (balanced wrap, measured
   * width) so no renderer — preview, exporter or stage — can clip a
   * long headline off-frame by ignoring the box width. Landscape
   * headlines stack in a left column (max 56% wide) with the diagram
   * beside them, instead of one full-width template line. */
  const headlineMaxW = (w: number) => landscape ? Math.min(w, 56) : w;
  const headlineLines = (value: string, fontSize: number, w: number) =>
    wrapBalanced(value, line => textWidthPct(line, fontSize), headlineMaxW(w));
  const headline = (label: string, value: string, x: number, y: number, w: number,
    h: number, fontSize: number, color: string, delay = 0.15,
    animation: Anim = 'slide-up') => {
    const lines = headlineLines(value, fontSize, w);
    const step = lineHeightPct(fontSize);
    lines.forEach((line, i) => {
      text(label, 'heading', line, x, y + i * step,
        Math.min(headlineMaxW(w) + 2, textWidthPct(line, fontSize) + 3),
        Math.min(h, step), fontSize, color, {
          delay: delay + i * 0.09, animation, easing: 'ease-out', animDuration: 0.72,
          typeMotion: {
            effect: 'rise', split: 'word', duration: 0.72, stagger: 0.06,
            distance: 42, reverse: false, accent: theme.accent2, startValue: 0,
          },
        });
    });
    return lines.length;
  };
  /** Icons are not placed in typographic/diagram scenes: an icon in
   * a circle with tiny text was rejected (2026-12-23). Diagram nodes,
   * label pills and type carry the meaning instead. Kept as a no-op
   * so template code stays readable where a glyph used to sit. */
  const icon = (_name: string, _x: number, _y: number, _w: number, _color: string,
    _delay: number, _badgeStyle: 'minimal' | 'solid' = 'minimal',
    _animation: Anim = 'pop') => {};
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
    graphic(opts2.label ?? (VECTOR_FORGE_ENABLED ? 'Vector Forge / pill badge shape' : 'Scene Template / pill badge shape'),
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
    (fontSize * 1.15 * 1.5) / (stageWidthPx / ar) * 100;
  const wrappedLineCount = (value: string, fontSize: number, widthPct: number) =>
    wrapBalanced(value, line => textWidthPct(line, fontSize), widthPct).length;
  const fitHeadlineSize = (value: string, widthPct: number,
    maxHeightPct: number, cap: number, min = 40) => {
    let size = headlineSize(value, cap);
    const effW = landscape ? Math.min(widthPct, 56) : widthPct;
    while (size > min
      && wrappedLineCount(value, size, effW) * lineHeightPct(size) > maxHeightPct) {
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
        ? duration + 1 // hold the final figure through the last frame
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
    radius: number, fill: string): VectorPath[] => [
    // Clean flat card only: no black shadow plate, no dark border
    // shade (owner 2026-12-23 — black edges/shades look bad).
    rectPath(name, x, y, w, h, radius, fill),
  ];

  // ---- ground: Scene Template colour block + Vector Forge pattern ----
  const ground = () => {
    // Clean colour ground only (owner 2026-12-23): no corner ring,
    // diagonal wedge, band or stripe/dot/grid pattern in any video.
    graphic('Scene Template / colour-block ground',
      [rectPath('Ground', -2, -2, 104, 104, 0, layout.bg)], { delay: 0 });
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
    const titleLines = wrappedLineCount(title.toUpperCase(), titleSize, landscape ? Math.min(titleWidth, 56) : titleWidth);
    return Math.min(
      titleY + (portrait ? 14 : 17),
      titleY + titleLines * lineHeightPct(titleSize) + 2,
    );
  };

  return {
    opts, theme, layout, portrait, landscape, ar, margin, safeBottom,
    elements, ground, header, badge, headline, text, icon, graphic,
    rectPath, circlePath, polyPath, linePath, arcPath,
    spread, wordDelays, buildAnim, headlineSize, fitHeadlineSize, countingText, headlineLines,
    textWidthPct, cardPaths, lineHeightPct, wrappedLineCount,
  };
}

type Builder = ReturnType<typeof createBuilder>;

// ---------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------

function badgeTextFor(b: Builder, caption: string): string {
  if (b.opts.subject) return truncateWords(b.opts.subject, 3);
  // No meaningless single-word badge ("NEW", "FREE", "MODEL" alone
  // tells the viewer nothing — owner 2026-12-23). A badge must name
  // a real subject in a meaningful phrase, or there is no badge.
  const subject = caption.match(/\b((?:pricing|benchmark|rendering|timeline|efficiency|playback|growth|budget|savings|investment)\s+(?:plan|plans|results?|update|report|growth|balance)?)\b/i)?.[1];
  if (subject && subject.trim().split(' ').length >= 2) return subject.trim();
  return '';
}

/** Diagram motif beside/below the headline: the reusable component
 * this sentence needs (zoom-map / node-link / scale-ladder), drawn
 * large with a fitted label pill — never an icon in a circle. */
function buildDiagramMotif(b: Builder, caption: string,
  box: { x: number; y: number; w: number; h: number }, delay = 0.55) {
  const { layout, theme } = b;
  // Rotate diagram STRUCTURE across the video (owner: same type
  // again and again): growth scenes cycle steps -> trend line ->
  // comparison pair instead of stamping rising bars every time.
  const choice = selectDiagramRotated(caption,
    priorDiagramKinds(b.opts.captions, b.opts.sceneIndex));
  // No diagram meaning = no motif. A default zoom-map beside every
  // headline is meaningless filler repeated on every scene.
  if (!choice) return null;
  const ink = layout.ink;
  const paths: VectorPath[] = [];
  if (choice.kind === 'zoom-map') {
    for (const [i, f] of zoomMapFrames(box, 3).entries()) {
      paths.push(b.linePath(`Zoom frame ${i + 1}`,
        [[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h], [f.x, f.y]],
        i === 2 ? theme.accent2 : theme.accent, i === 2 ? 7 : 4, 0.45 + i * 0.25));
    }
    const cx = box.x + box.w / 2; const cy = box.y + box.h / 2;
    // Orbit ellipse + subject block at the centre of the zoom.
    const orbit: [number, number][] = [];
    for (let i = 0; i <= 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      orbit.push([cx + box.w * 0.42 * Math.cos(a), cy + box.h * 0.3 * Math.sin(a)]);
    }
    paths.push(b.linePath('Orbit ring', orbit, theme.accent2, 5, 0.9));
    paths.push(b.rectPath('Subject block', cx - box.w * 0.16, cy - box.h * 0.2,
      box.w * 0.32, box.h * 0.4, 3, theme.accent));
    paths.push(b.circlePath('Orbit node', cx + box.w * 0.42, cy, 2.2, theme.accent2));
    paths.push(b.circlePath('Orbit node', cx - box.w * 0.3, cy + box.h * 0.21, 1.6, ink));
  } else if (choice.kind === 'node-link') {
    const pts = nodeLinkPoints(5, box);
    for (let i = 1; i < pts.length; i += 1) {
      paths.push(b.linePath(`Node link ${i}`,
        [[pts[i - 1].x, pts[i - 1].y], [pts[i].x, pts[i].y]],
        theme.accent, 6, 0.85));
    }
    // Timeline track + frame ticks under the nodes.
    paths.push(b.linePath('Timeline track',
      [[box.x, box.y + box.h * 0.92], [box.x + box.w, box.y + box.h * 0.92]], ink, 4, 0.5));
    for (let i = 0; i <= 10; i += 1) {
      const x = box.x + (box.w * i) / 10;
      paths.push(b.linePath('Frame tick',
        [[x, box.y + box.h * 0.92], [x, box.y + box.h * (i % 5 === 0 ? 0.82 : 0.87)]],
        ink, 3, 0.55));
    }
    pts.forEach((pt, i) => {
      paths.push(b.circlePath(`Node ${i + 1}`, pt.x, pt.y, i === pts.length - 1 ? 3.4 : 2.4,
        i % 2 ? theme.accent2 : theme.accent));
    });
    const last = pts[pts.length - 1];
    paths.push(b.polyPath('Playhead',
      [[last.x - 1.5, box.y + box.h * 0.78], [last.x + 2.5, box.y + box.h * 0.86],
       [last.x - 1.5, box.y + box.h * 0.94]], theme.accent2));
  } else if (choice.kind === 'trend-line') {
    // Trend over time: axes, soft area under the line, points that
    // climb (or fall, when the sentence says fall) — a different
    // structure from bars, same magnitude meaning.
    const falling = /\b(fall|falls|falling|fell|drop|drops|declin\w*|shrink\w*)\b/i.test(caption) && !/\b(grow|grows|growth|rise|rises|rising|increase\w*)\b/i.test(caption);
    const vals = falling ? [0.9, 0.78, 0.82, 0.55, 0.38, 0.2] : [0.15, 0.3, 0.26, 0.52, 0.68, 0.92];
    const pts: [number, number][] = vals.map((v, i) => [
      box.x + (box.w * i) / (vals.length - 1), box.y + box.h * (1 - v)]);
    paths.push(b.linePath('Trend axis', [[box.x, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]], ink, 4, 0.55));
    paths.push(b.polyPath('Trend area', [...pts, [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]], theme.accent2, 0.3));
    paths.push(b.linePath('Trend line', pts, theme.accent, 7, 0.95));
    pts.forEach((pt, i) => paths.push(b.circlePath(`Trend point ${i + 1}`, pt[0], pt[1],
      i === pts.length - 1 ? 2.6 : 1.7, i === pts.length - 1 ? theme.accent : ink)));
  } else if (choice.kind === 'comparison-pair') {
    // Before/after pair: two states side by side, heights carry the
    // change; an arrow between them, no bars row.
    const falling = /\b(fall|falls|falling|fell|drop|drops|declin\w*|shrink\w*)\b/i.test(caption) && !/\b(grow|grows|growth|rise|rises|rising|increase\w*)\b/i.test(caption);
    const hA = box.h * (falling ? 0.92 : 0.42); const hB = box.h * (falling ? 0.42 : 0.92);
    const wA = box.w * 0.3;
    paths.push(b.rectPath('Before state', box.x + box.w * 0.06, box.y + box.h - hA, wA, hA, 2, theme.accent2, 0.55));
    paths.push(b.rectPath('After state', box.x + box.w * 0.64, box.y + box.h - hB, wA, hB, 2, theme.accent, 0.95));
    paths.push(b.linePath('Pair baseline', [[box.x, box.y + box.h], [box.x + box.w, box.y + box.h]], ink, 4, 0.55));
    const ay = box.y + box.h * 0.45;
    paths.push(b.linePath('Change arrow', [[box.x + box.w * 0.42, ay], [box.x + box.w * 0.58, ay]], ink, 6, 0.85));
    paths.push(b.polyPath('Change arrowhead',
      [[box.x + box.w * 0.62, ay], [box.x + box.w * 0.55, ay - box.h * 0.07],
       [box.x + box.w * 0.55, ay + box.h * 0.07]], ink));
  } else if (choice.kind === 'timeline-track') {
    // Ordered track: one line, stems alternating up/down to nodes —
    // sequence meaning without repeating the node graph.
    const cy = box.y + box.h * 0.52;
    paths.push(b.linePath('Timeline spine', [[box.x, cy], [box.x + box.w, cy]], ink, 5, 0.7));
    for (let i = 0; i < 5; i += 1) {
      const x = box.x + box.w * (0.08 + i * 0.21);
      const up = i % 2 === 0;
      const ny = cy + (up ? -box.h * 0.34 : box.h * 0.34);
      paths.push(b.linePath(`Timeline stem ${i + 1}`, [[x, cy], [x, ny]], theme.accent2, 4, 0.8));
      paths.push(b.circlePath(`Timeline node ${i + 1}`, x, ny, i === 4 ? 3.2 : 2.4,
        i % 2 ? theme.accent2 : theme.accent));
      paths.push(b.circlePath(`Timeline tick ${i + 1}`, x, cy, 1.4, ink));
    }
  } else if (choice.kind === 'orbit-ring') {
    const cx = box.x + box.w / 2; const cy = box.y + box.h / 2;
    for (const [i, r] of [0.46, 0.32].entries()) {
      const ring: [number, number][] = [];
      for (let k = 0; k <= 36; k += 1) {
        const a = (k / 36) * Math.PI * 2;
        ring.push([cx + box.w * r * Math.cos(a), cy + box.h * r * 0.78 * Math.sin(a)]);
      }
      paths.push(b.linePath(`Orbit ring ${i + 1}`, ring, i ? theme.accent2 : theme.accent, 5, 0.85 - i * 0.25));
    }
    paths.push(b.circlePath('Orbit subject', cx, cy, 4.2, theme.accent));
    paths.push(b.circlePath('Orbit satellite', cx + box.w * 0.46, cy, 2.4, theme.accent2));
    paths.push(b.circlePath('Orbit satellite', cx - box.w * 0.23, cy - box.h * 0.2, 1.8, ink));
  } else {
    const steps = scaleLadderSteps([1, 2, 3, 4], box);
    steps.forEach((step, i) => {
      paths.push(b.rectPath(`Ladder step ${i + 1}`, step.x, step.y, step.w, step.h, 1.5,
        i === steps.length - 1 ? theme.accent : theme.accent2, 0.35 + i * 0.2));
    });
    paths.push(b.linePath('Ladder arrow',
      [[steps[0].cx, steps[0].y - 4], [steps[steps.length - 1].cx, steps[steps.length - 1].y - 4]],
      ink, 5, 0.8));
    const top = steps[steps.length - 1];
    paths.push(b.polyPath('Ladder arrowhead',
      [[top.cx + 3.5, top.y - 4], [top.cx - 1, top.y - 7], [top.cx - 1, top.y - 1]], ink));
  }
  b.graphic(`Scene Template / diagram ${choice.kind}`, paths,
    { delay, animation: 'fade', easing: 'ease-out', animDuration: 0.8 });
  // Fitted label pill naming what the diagram shows, from the caption.
  // Label pill names what THIS sentence shows, in its own meaningful
  // words — never a meaningless filler ("KEY POINT").
  const label = (/every side/i.test(caption) ? 'EVERY SIDE'
    : /frames? per second|fps/i.test(caption) ? 'SMOOTH PLAYBACK'
    : /finish|tonight/i.test(caption) ? 'FINISH TONIGHT'
    : '');
  if (!label) return choice; // headline already says it; no repeating pill
  const fit = labelPillFit(label, (t, fs) => b.textWidthPct(t, fs), box.w, 32, 24);
  const pillX = box.x + (box.w - fit.pillWidth) / 2;
  const pillY = Math.min(73, box.y + box.h + 1.5);
  b.graphic('Scene Template / diagram label pill',
    [b.rectPath('Label pill', pillX, pillY, fit.pillWidth, b.portrait ? 5 : 7.5, 50, theme.accent2)],
    { delay: delay + 0.25, animation: 'pop', easing: 'spring', animDuration: 0.5 });
  b.text('Type Motion / diagram label', 'heading', label,
    pillX + (fit.pillWidth - fit.textWidth) / 2, pillY + (b.portrait ? 1 : 1.6),
    fit.textWidth + 3, 5, fit.fontSize, '#ffffff',
    { delay: delay + 0.32, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
  return choice;
}

function buildHeadline(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  const phrase = headlinePhrase(caption);
  const rest = remainderAfter(caption, phrase);
  const news = /\b(launch\w*|release\w*|announc\w*|introducing|news|report\w*|unveil\w*)\b/i.test(caption);
  const badgeText = badgeTextFor(b, caption);
  if (badgeText) b.badge(badgeText, margin, portrait ? 7 : 6, 0.1, {
    label: news ? 'Documentary Studio / subject badge' : (VECTOR_FORGE_ENABLED ? 'Vector Forge / pill badge shape' : 'Scene Template / pill badge shape'),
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
  const headLines = b.headlineLines(phrase.toUpperCase(), size, headW).length;
  const ruleY = headY + headLines * b.lineHeightPct(size) + 3.5;
  b.graphic('Scene Template / accent rule',
    [b.rectPath('Accent rule', margin, ruleY, 34, portrait ? 1.6 : 2.4, 50, theme.accent2)],
    { delay: 0.55, animation: 'slide-left', easing: 'ease-out', animDuration: 0.7 });
  const cleanRest = rest.replace(/^[\s.!?,;:—–-]+|[\s.!?,;:—–-]+$/g, '');
  if (cleanRest.length >= 3) {
    let subFont = portrait ? 44 : 38;
    const subText = titleCase(truncateWords(cleanRest, 8));
    while (subFont > 28 && b.textWidthPct(subText, subFont) > (portrait ? 80 : 52)) subFont -= 2;
    b.text('Type Motion / subline', 'body', subText,
      margin, ruleY + 3.5, portrait ? 80 : 54, portrait ? 13 : 10,
      subFont, layout.muted,
      { delay: 0.68, animation: 'slide-up', easing: 'ease-out', animDuration: 0.7 });
  }
  // Diagram motif fills the right/lower frame (zoom-map, node-link
  // or scale-ladder by subject) — no icon disc, no dead bottom half.
  buildDiagramMotif(b, caption, portrait
    ? { x: margin + 4, y: 54, w: 100 - margin * 2 - 8, h: 17 }
    : { x: 63, y: 24, w: 32, h: 44 });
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
    // Numbered node-link marker (meaningful order), no icon circle.
    b.graphic('Scene Template / list node',
      [b.circlePath('List node', margin + 6, y + rowH / 2, portrait ? 4.5 : 3,
        i % 2 ? theme.accent2 : theme.accent)],
      { delay: delays[i] + 0.1, animation: 'pop', easing: 'spring', animDuration: 0.5 });
    b.text('Type Motion / list node number', 'heading', String(i + 1),
      margin + 4.6, y + rowH / 2 - (portrait ? 2.2 : 3.4), 4, 5, 34, '#ffffff',
      { delay: delays[i] + 0.14, animation: 'fade', easing: 'ease-out', animDuration: 0.4 });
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
    b.graphic('Scene Template / grid node',
      [b.circlePath('Grid node', x + 7, y + (portrait ? 6 : 9), portrait ? 4 : 3,
        i % 2 ? theme.accent2 : theme.accent)],
      { delay: delays[i] + 0.08, animation: 'pop', easing: 'spring', animDuration: 0.5 });
    b.text('Type Motion / grid node number', 'heading', String(i + 1),
      x + 5.6, y + (portrait ? 3.8 : 5.6), 4, 5, 34, '#ffffff',
      { delay: delays[i] + 0.12, animation: 'fade', easing: 'ease-out', animDuration: 0.4 });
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
      cleanText(text.split(':')[0]).replace(/[.!?]+$/, ''), 4);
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
    const textX = block.x + 5;
    const textW = block.w - 10;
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
  // "grew from 40 percent to 85 percent" is a before/after ladder:
  // both bars labelled, in reading order, accent on the later value.
  if (own.length >= 2 && /\bfrom\b[^.!?]*\bto\b/i.test(caption)) {
    const [first, second] = own;
    return [
      { stat: displayStat(first), label: 'BEFORE', accent: false },
      { stat: displayStat(second), label: 'AFTER', accent: true },
    ];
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
  // "Rendering grew from 40…" titles as "Rendering grew" — the figures
  // belong on the bars, not clipped in the headline.
  const beforeFrom = caption.split(/\bfrom\s+[\d.]/i)[0].trim();
  const title = colonTitle && colonTitle.split(' ').length <= 5
    ? colonTitle
    : benchmarkTitle
      ?? (beforeFrom.split(' ').length >= 2 && beforeFrom.split(' ').length <= 4
        ? beforeFrom : truncateWords(headlinePhrase(caption), 4));
  const top = b.header(title, badgeTextFor(b, caption));
  const bars = chartBars(b, caption);
  const baseline = portrait ? 72 : 74;
  const maxBarH = portrait ? 30 : 32;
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
  // Scale-ladder bars: narrow columns on ascending platforms, a
  // labelled arrow from the first value to the later one, value
  // pills above BOTH bars and label pills below — both figures
  // always readable, no white blob, no abstract shapes.
  const steps = scaleLadderSteps(bars.map(bar => bar.stat.value),
    { x: margin + 8, y: baseline - maxBarH, w: 100 - margin * 2 - 16, h: maxBarH });
  const delays = b.wordDelays(
    bars.map(bar => bar.stat.source === caption ? bar.stat.raw : bar.label || bar.stat.raw),
    caption, 0.4);
  const fills = [theme.accent2, theme.accent, '#7dd3fc', '#fbbf24', '#a7f3d0'];
  bars.forEach((bar, i) => {
    const { stat } = bar;
    const step = steps[i];
    const fill = bar.accent ? theme.accent : fills[i % fills.length];
    b.graphic('Evidence / chart platform',
      [b.rectPath('Chart platform', step.cx - step.w * 0.85, baseline - 1.2,
        step.w * 1.7, 1.2, 0.6, layout.muted, 0.55)],
      { delay: delays[i], animation: 'fade', easing: 'ease-out', animDuration: 0.5 });
    b.graphic('Evidence / chart bar',
      [b.rectPath('Chart bar', step.x, step.y, step.w, step.h, 1.2, fill)],
      {
        delay: delays[i], animation: b.buildAnim('chart-bars', i),
        easing: 'ease-out', animDuration: 0.75,
        chartValues: [stat.value], chartLabels: [bar.label],
        accentValue: stat.raw,
      });
    // Value pill above the bar, sized from the measured figure.
    const valueFont = portrait ? 52 : 48;
    const vFit = labelPillFit(stat.raw, (t, fs) => b.textWidthPct(t, fs), 30, valueFont, 36);
    const pillY = step.y - (portrait ? 8.5 : 11);
    b.graphic('Evidence / chart value pill',
      [b.rectPath('Value pill', step.cx - vFit.pillWidth / 2, pillY,
        vFit.pillWidth, portrait ? 6.5 : 9, 50, fill)],
      { delay: delays[i] + 0.1, animation: 'pop', easing: 'spring', animDuration: 0.5 });
    if (bar.accent) {
      b.countingText('Evidence / counting value', stat, step.cx - 15, pillY + 0.8,
        30, portrait ? 6.5 : 9, vFit.fontSize, theme.ink, delays[i] + 0.1);
    } else {
      b.text('Evidence / chart value', 'heading', stat.raw,
        step.cx - vFit.textWidth / 2, pillY + 0.8,
        vFit.textWidth + 3, portrait ? 6.5 : 9, vFit.fontSize, theme.ink,
        { delay: delays[i] + 0.12, animation: 'pop', easing: 'spring', animDuration: 0.45, accentValue: stat.raw });
    }
    if (bar.label) {
      const lFit = labelPillFit(bar.label, (t, fs) => b.textWidthPct(t, fs), 30, 32, 24);
      b.graphic('Evidence / chart label pill',
        [b.rectPath('Label pill', step.cx - lFit.pillWidth / 2, baseline + 2,
          lFit.pillWidth, portrait ? 5 : 7, 50, layout.paper)],
        { delay: delays[i] + 0.18, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
      b.text('Evidence / chart label', 'heading', bar.label,
        step.cx - lFit.textWidth / 2, baseline + (portrait ? 2.8 : 3.2),
        lFit.textWidth + 3, 5, lFit.fontSize, theme.ink,
        { delay: delays[i] + 0.2, animation: 'fade', easing: 'ease-out', animDuration: 0.45 });
    }
  });
  if (steps.length >= 2) {
    const a = steps[0]; const z = steps[steps.length - 1];
    b.graphic('Evidence / chart trend arrow', [
      b.linePath('Trend arrow', [[a.cx + 9, a.y - (portrait ? 5 : 6.5)],
        [z.cx - 9, z.y - (portrait ? 5 : 6.5)]], theme.accent2, 5, 0.9),
      b.polyPath('Trend arrowhead',
        [[z.cx - 6, z.y - (portrait ? 5 : 6.5)],
         [z.cx - 10.5, z.y - (portrait ? 8 : 10)],
         [z.cx - 10.5, z.y - (portrait ? 2 : 3)]], theme.accent2),
    ], { delay: 0.9, animation: 'fade', easing: 'ease-out', animDuration: 0.6 });
  }
}

function buildPricing(b: Builder, caption: string) {
  const { layout, theme, margin, portrait } = b;
  // Title names the tiers ("Basic vs Pro"), never the whole caption
  // with prices clipped in the headline.
  const planNames = [...new Set((caption.toLowerCase()
    .match(/\b(free|starter|basic|plus|pro|premium|team|enterprise)\b/g) ?? []))]
    .map(w => w[0].toUpperCase() + w.slice(1));
  const top = b.header(
    planNames.length >= 2 ? planNames.slice(0, 3).join(' vs ') : 'Pricing',
    badgeTextFor(b, caption));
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
      // Tier ladder: cards bottom-align and rise with tier order, so
      // the price step is visible before the figures are read.
      w = (100 - margin * 2 - (prices.length - 1) * cardGap) / prices.length;
      x = margin + i * (w + cardGap);
      h = 34 + i * 5; y = 80 - h;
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
    // Price fitted to the card: shrink, never clip at the card edge.
    let priceFont = stacked ? 72 : (price.amount.length <= 5 ? 96 : 72);
    while (priceFont > 40 && b.textWidthPct(price.amount, priceFont) > w - 10) priceFont -= 4;
    const priceY = y + (stacked ? 6 : h * 0.3);
    b.text('Evidence / pricing value', 'heading', price.amount,
      x + 4, priceY, w - 8, stacked ? 7 : 12,
      priceFont, ink,
      {
        delay: delays[i] + 0.14, animation: 'pop', easing: 'spring', animDuration: 0.5,
        accentValue: price.amount,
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
    // Tier step marker: a labelled rung under the card, no check icon.
    b.graphic('Scene Template / pricing tier rung',
      [b.rectPath('Tier rung', x, y + h + 1, w, 1.4, 0.7,
        active ? theme.accent : theme.accent2, 0.85)],
      { delay: delays[i] + 0.24, animation: 'fade', easing: 'ease-out', animDuration: 0.5 });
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
  const badgeText = badgeTextFor(b, caption);
  if (badgeText) b.badge(badgeText, margin, portrait ? 6 : 5, 0.1);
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
  void r;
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
// Continuous-world journey (owner 2026-12-23, VectorForge OFF):
// a script that travels through ascending measures (depth, height,
// distance, time) is ONE persistent world, not rotating templates.
// Same palette family darkening with the measure, same D3 gauge on
// every scene with the marker moving, numbers kept intact, one clean
// subject shape per sentence. No list-splitting a sentence, no pink
// ground for the deep ocean, no empty frame.
// ---------------------------------------------------------------------
export interface JourneyMeasure { value: number; raw: string; unit: string; scene: number }
export function journeyMeasures(captions: readonly string[]): JourneyMeasure[] {
  const out: JourneyMeasure[] = [];
  captions.forEach((caption, scene) => {
    for (const m of caption.matchAll(/\b(\d[\d,]*)\s*(meters?|metres?|km|feet|ft|miles?)\b/gi)) {
      const value = Number(m[1].replace(/,/g, ''));
      if (value > 0) out.push({ value, raw: m[1], unit: m[2].toUpperCase(), scene });
    }
  });
  return out;
}
export function isJourneyScript(captions: readonly string[]): boolean {
  const ms = journeyMeasures(captions);
  const depths = ms.filter(m => /METER|METRE/.test(m.unit));
  const ascending = depths.filter((m, i) => i === 0 || m.value > depths[i - 1].value).length;
  const world = /\b(ocean|sea|underwater|depth|deep|trench|abyss|descent|dive|mountain|summit|space|orbit)\b/i
    .test(captions.join(' '));
  return world && depths.length >= 3 && ascending >= 3;
}
const lerpColor = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
function buildJourney(b: Builder, caption: string) {
  const { margin, portrait } = b;
  const captions = b.opts.captions;
  const index = b.opts.sceneIndex;
  const measures = journeyMeasures(captions).filter(m => /METER|METRE/.test(m.unit));
  const maxDepth = Math.max(...measures.map(m => m.value), 1);
  const mine = measures.find(m => m.scene === index);
  const depth = mine?.value ?? (index === 0 ? 0 : maxDepth);
  const t = Math.log10(depth + 10) / Math.log10(maxDepth + 10); // 0 surface -> 1 deepest
  const bgTop = lerpColor('#1d6f8e', '#020b18', t);
  const bgBot = lerpColor('#0b3d5c', '#00040a', t);
  // Layered water ground (scene-template), darker every scene.
  b.graphic('Scene Template / continuous world ground', [
    b.rectPath('World top', -2, -2, 104, 55, 0, bgTop),
    b.rectPath('World bottom', -2, 50, 104, 52, 0, bgBot),
    b.rectPath('World mid', -2, 38, 104, 26, 0, lerpColor(bgTop, bgBot, 0.55), 0.55),
  ], { delay: 0 });
  // Surface light rays, dying with depth.
  if (t < 0.92) {
    const rayOp = Math.max(0, 0.34 * (1 - t * 1.25));
    if (rayOp > 0.02) b.graphic('ChromaCraft / surface light rays', [18, 38, 58].map((x, i) =>
      b.polyPath(`Ray ${i}`, [[x, -2], [x + 7, -2], [x + 20, 72], [x + 8, 72]], '#bfe9ff', rayOp)),
      { delay: 0.1, animation: 'fade', animDuration: 0.9 });
  }
  // Marine snow particles, deterministic, drifting layer.
  const snow = Array.from({ length: 26 }, (_, i) => {
    const x = ((i * 37 + index * 11) % 88) + 3;
    const y = ((i * 53 + index * 7) % 82) + 4;
    return b.circlePath(`Snow ${i}`, x, y, 0.28 + (i % 3) * 0.14, '#cfeeff', 0.16 + (i % 4) * 0.07);
  });
  b.graphic('MotionForge / drifting particles', snow,
    { delay: 0.2, animation: 'fade', animDuration: 1, loopAnimation: 'float', loopSpeed: 0.35 } as Partial<CanvasElement>);
  // Subject shape: one clean flat silhouette, keyword from caption.
  const c = caption.toLowerCase();
  const vx0 = portrait ? 26 : 57, vy0 = portrait ? 44 : 24, vw0 = portrait ? 48 : 31, vh0 = portrait ? 26 : 52;
  const X = (f: number) => vx0 + f * vw0, Y = (f: number) => vy0 + f * vh0;
  let subject: VectorPath[] = [];
  let subjectLabel = 'Scene Template / subject silhouette';
  if (/everest|mountain|peak/.test(c)) {
    subjectLabel = 'Scene Template / mountain under waterline';
    subject = [
      b.polyPath('Peak', [[X(0.05), Y(0.95)], [X(0.5), Y(0.18)], [X(0.95), Y(0.95)]], '#7fb6c9'),
      b.polyPath('Peak shade', [[X(0.5), Y(0.18)], [X(0.95), Y(0.95)], [X(0.5), Y(0.95)]], '#4a8296'),
      b.polyPath('Snow cap', [[X(0.38), Y(0.38)], [X(0.5), Y(0.18)], [X(0.62), Y(0.38)], [X(0.54), Y(0.34)], [X(0.46), Y(0.4)]], '#ffffff'),
      b.rectPath('Waterline', X(-0.08), Y(0.1), vw0 * 1.16, 0.7, 0, '#9fe3ff', 0.9),
    ];
  } else if (/red light|spectrum|colour|color/.test(c)) {
    subjectLabel = 'Evidence / spectrum losing red';
    const cols = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#6366f1'];
    subject = cols.map((col, i) => b.rectPath(`Spectrum ${i}`, X(0.08 + i * 0.145), Y(0.25), vw0 * 0.11, vh0 * 0.5, 1, col, i === 0 ? 0.3 : 0.95));
    subject.push(b.linePath('Red gone cross', [[X(0.07), Y(0.27)], [X(0.2), Y(0.73)]], '#ffffff', 6, 0.95));
    subject.push(b.linePath('Red gone cross 2', [[X(0.2), Y(0.27)], [X(0.07), Y(0.73)]], '#ffffff', 6, 0.95));
  } else if (/sunlight|own light|glow|biolumines/.test(c)) {
    subjectLabel = 'Scene Template / living lights in dark';
    subject = Array.from({ length: 14 }, (_, i) => {
      const x = X(0.12 + ((i * 29) % 76) / 100), y = Y(0.18 + ((i * 41) % 64) / 100);
      return b.circlePath(`Glow ${i}`, x, y, 0.7 + (i % 3) * 0.55, i % 3 ? '#7df9ff' : '#ffe27a', 0.55 + (i % 4) * 0.12);
    });
  } else if (/titanic|ship|wreck/.test(c)) {
    subjectLabel = 'Scene Template / ship silhouette';
    subject = [
      b.polyPath('Hull', [[X(0.02), Y(0.62)], [X(0.98), Y(0.62)], [X(0.86), Y(0.82)], [X(0.16), Y(0.82)]], '#16283a'),
      b.rectPath('Deck', X(0.14), Y(0.5), vw0 * 0.68, vh0 * 0.12, 0.6, '#22384f'),
      ...[0.28, 0.48, 0.68].map((f, i) => b.rectPath(`Funnel ${i}`, X(f), Y(0.3), vw0 * 0.09, vh0 * 0.22, 0.5, '#16283a')),
      ...Array.from({ length: 7 }, (_, i) => b.circlePath(`Porthole ${i}`, X(0.18 + i * 0.1), Y(0.7), 0.55, '#ffd98a', 0.9)),
      b.polyPath('Seabed', [[X(-0.05), Y(0.92)], [X(0.35), Y(0.84)], [X(0.7), Y(0.9)], [X(1.05), Y(0.86)], [X(1.05), Y(1.02)], [X(-0.05), Y(1.02)]], '#0a1a28'),
    ];
  } else if (/fish|snailfish|creature|animal/.test(c)) {
    subjectLabel = 'Scene Template / deep fish silhouette';
    subject = [
      b.polyPath('Fish body', [[X(0.08), Y(0.5)], [X(0.34), Y(0.3)], [X(0.66), Y(0.34)], [X(0.92), Y(0.16)], [X(0.86), Y(0.5)], [X(0.92), Y(0.84)], [X(0.66), Y(0.66)], [X(0.34), Y(0.7)]], '#d9c7d8'),
      b.circlePath('Fish eye', X(0.24), Y(0.46), 0.8, '#101828'),
      b.circlePath('Fish glow', X(0.14), Y(0.62), 1.1, '#7df9ff', 0.8),
    ];
  } else if (/mars|planet/.test(c)) {
    subjectLabel = 'Scene Template / planet with map grid';
    subject = [
      b.circlePath('Planet', X(0.5), Y(0.5), portrait ? 13 : 10.5, '#c65a35'),
      b.circlePath('Planet shade', X(0.6), Y(0.54), portrait ? 11 : 9, '#9c3f24', 0.65),
      b.arcPath('Orbit ring', X(0.5), Y(0.5), portrait ? 17 : 14, 0, 360, '#9fe3ff', 4, 0.75),
      b.linePath('Map line', [[X(0.28), Y(0.38)], [X(0.5), Y(0.5)], [X(0.74), Y(0.4)]], '#ffd9b0', 3, 0.8),
    ];
  } else if (/trench|challenger|deepest|abyss|bottom/.test(c)) {
    subjectLabel = 'Scene Template / trench walls';
    subject = [
      b.polyPath('Trench left', [[X(-0.05), Y(0.05)], [X(0.42), Y(0.92)], [X(-0.05), Y(1.02)]], '#12344d'),
      b.polyPath('Trench right', [[X(1.05), Y(0.05)], [X(0.58), Y(0.92)], [X(1.05), Y(1.02)]], '#0d2a40'),
      b.circlePath('Deep glow', X(0.5), Y(0.88), 1.3, '#7df9ff', 0.9),
    ];
  } else {
    subject = [b.circlePath('Subject disc', X(0.5), Y(0.5), 10, '#2e7ea6', 0.9),
      b.arcPath('Subject ring', X(0.5), Y(0.5), 13, 0, 360, '#9fe3ff', 4, 0.7)];
  }
  b.graphic(subjectLabel, subject,
    { delay: 0.45, animation: 'fade', animDuration: 0.8, loopAnimation: 'float', loopSpeed: 0.4 } as Partial<CanvasElement>);
  // D3 depth gauge: same rail every scene, marker travels down.
  const gx = portrait ? 90 : 92, gTop = 14, gBot = 78;
  const gy = (v: number) => gTop + (Math.log10(v + 10) / Math.log10(maxDepth + 10)) * (gBot - gTop);
  const gauge: VectorPath[] = [
    b.linePath('Gauge rail', [[gx, gTop], [gx, gBot]], '#9fe3ff', 4, 0.55),
    ...measures.map((m, i) => b.linePath(`Gauge tick ${i}`,
      [[gx - (m.scene === index ? 2.6 : 1.6), gy(m.value)], [gx + 1.6, gy(m.value)]],
      m.scene === index ? '#ffd166' : '#9fe3ff', m.scene === index ? 7 : 4, m.scene === index ? 1 : 0.6)),
    b.circlePath('Gauge marker', gx, gy(depth), 1.35, '#ffd166'),
  ];
  b.graphic('D3 data / depth gauge rail', gauge, { delay: 0.25, animation: 'fade', animDuration: 0.7 });
  let lastLabelY = -99;
  measures.filter((m,i)=>i===0||i===measures.length-1||m.scene===index).forEach((m, i) => {
    const label = m.raw;
    const w = b.textWidthPct(label, 30);
    const labelY = Math.max(gy(m.value) - 2.2, lastLabelY + 4.6);
    lastLabelY = labelY;
    b.text('D3 data / depth gauge label', 'body', label, gx - 3.4 - w, labelY, w + 3, 5, 30,
      m.scene === index ? '#ffd166' : '#bfe3f5',
      { delay: 0.3 + i * 0.05, animation: 'fade', easing: 'ease-out', animDuration: 0.5 });
  });
  // Type: intact number, meaningful phrase, remainder. Never a list.
  const phraseMap: [RegExp, string][] = [
    [/everest/i, 'EVEREST, UNDERWATER'], [/red light/i, 'RED LIGHT GONE'],
    [/sunlight/i, 'SUNLIGHT GONE FOREVER'], [/titanic/i, 'THE TITANIC'],
    [/snailfish|deepest fish/i, 'THE DEEPEST FISH'], [/challenger/i, 'CHALLENGER DEEP'],
    [/mars/i, 'BETTER MAPS OF MARS'],
  ];
  const phrase = phraseMap.find(([re]) => re.test(caption))?.[1]
    ?? headlinePhrase(caption.replace(/^\s*(?:almost\s+)?at\s+[\d,]+\s*(?:meters?|metres?)\s*,?\s*/i, '')).toUpperCase();
  const textW = portrait ? 80 : 50;
  if (mine) {
    b.headline('Type Motion / headline', `${mine.raw}`, margin, portrait ? 6 : 12, textW, 20, portrait ? 120 : 150, '#ffffff', 0.35);
    b.text('Evidence / depth unit', 'heading', 'METERS DOWN', margin, portrait ? 19 : 34, textW, 8, 54, '#ffd166',
      { delay: 0.55, animation: 'slide-up', easing: 'ease-out', animDuration: 0.6 });
  } else if (/mars/i.test(caption)) {
    b.headline('Type Motion / headline', 'MARS', margin, portrait ? 6 : 12, textW, 20, portrait ? 120 : 150, '#ffffff', 0.35);
    b.text('Evidence / depth unit', 'heading', 'MAPPED BETTER', margin, portrait ? 19 : 34, textW, 8, 54, '#ffd166',
      { delay: 0.55, animation: 'slide-up', easing: 'ease-out', animDuration: 0.6 });
  } else {
    const km = caption.match(/\b(\d+(?:\.\d+)?)\s*km\b/i);
    b.headline('Type Motion / headline', km ? `${km[1]} KM` : phrase, margin, portrait ? 6 : 12, textW, 20, portrait ? 110 : 140, '#ffffff', 0.35);
    b.text('Evidence / depth unit', 'heading', km ? 'STILL UNDERWATER' : '', margin, portrait ? 19 : 34, textW, 8, 50, '#ffd166',
      { delay: 0.55, animation: 'slide-up', easing: 'ease-out', animDuration: 0.6 });
  }
  const phraseY = portrait ? 27 : 46;
  b.headline('Type Motion / subject phrase', phrase, margin, phraseY, textW, 18,
    b.fitHeadlineSize(phrase, textW, 18, portrait ? 76 : 88), '#eaf7ff', 0.75);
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
  const journey = isJourneyScript(captions);
  const theme = journey ? { accent: '#38bdf8', accent2: '#ffd166', bgLight: '#0b3d5c', bgDark: '#020b18', ink: '#ffffff', muted: '#bfe3f5' } : themeForCaption(caption, themeForScript(captions.join(' '), analysis.subject));
  const template: TypographicTemplate = journey ? 'journey' : typographicTemplateFor(caption, index, captions);
  const pattern = PATTERNS[((sceneIndex % 3) + 3) % 3];
  const variant = journey ? 1 : ((sceneIndex + 1) % 3 + 3) % 3;
  const b = createBuilder({
    caption, captions, sceneIndex, idPrefix, baseZIndex, aspectRatio,
    duration, theme, subject: analysis.subject, pattern, variant, template,
  });
  if (template !== 'journey') b.ground();
  switch (template) {
    case 'journey': buildJourney(b, caption); break;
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
    signature: `typographic|${template}|${pattern}|${selectDiagramRotated(caption, priorDiagramKinds(captions, index))?.kind ?? 'type'}`,
    accent: theme.accent,
    enginePlan: enginePlanForScene(caption, index, captions),
  };
}
