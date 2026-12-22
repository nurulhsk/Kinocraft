/**
 * Editorial framing intelligence — pure and deterministic.
 *
 * Decides which editorial frame a narration segment calls for, audits a
 * headline for loaded language, checks whether attributed perspectives are
 * balanced, decides how prominent a correction must be, and paces an
 * editorial card so it can actually be read.
 *
 * Ground rules, enforced by construction:
 * - Nothing here invents a fact, name, number, source or opposing view.
 *   Every output is derived only from the literal text/flags supplied.
 * - A suggested headline rewrite is a lexical substitution only: loaded
 *   words are swapped for a neutral equivalent (or dropped when they are
 *   pure intensifiers). Numbers and quoted speech are never altered, and
 *   words whose removal would change the factual claim get no automatic
 *   rewrite — they are flagged for a human with an attribution pattern.
 * - Balance checking reports which side is *missing*; it never fabricates
 *   what that side would say.
 */

export type EditorialLanguage = 'en' | 'bn' | 'hi' | 'mixed' | 'unknown';

/** Frames this module can decide between; `brief` is the no-cue fallback. */
export type EditorialFrame =
  | 'comparison'
  | 'verification'
  | 'correction'
  | 'process'
  | 'stakeholders'
  | 'limitations'
  | 'factcheck'
  | 'brief';

/** Existing editorial layout kinds (see editorialStudio.ts) per frame. */
export const FRAME_LAYOUT_KIND: Readonly<Record<EditorialFrame, string>> = {
  comparison: 'ds-comparison',
  verification: 'ds-verification',
  correction: 'ds-correction',
  process: 'ds-process',
  stakeholders: 'ds-stakeholders',
  limitations: 'ds-limitations',
  factcheck: 'ds-factcheck',
  brief: 'ds-brief',
};

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const round1 = (v: number) => Math.round(v * 10) / 10;
const normalize = (s: string) => (s ?? '').normalize('NFC');
const lower = (s: string) => normalize(s).toLowerCase();

/** Script-based language detection; Latin script counts as English. */
export function detectEditorialLanguage(text: string): EditorialLanguage {
  const s = normalize(text ?? '');
  const bn = (s.match(/[\u0980-\u09FF]/g) ?? []).length;
  const hi = (s.match(/[\u0900-\u097F]/g) ?? []).length;
  const en = (s.match(/[A-Za-z]/g) ?? []).length;
  const present = [bn > 0, hi > 0, en > 0].filter(Boolean).length;
  if (present === 0) return 'unknown';
  if (present > 1) {
    // A stray loanword should not flip a clearly single-script text.
    const total = bn + hi + en;
    const dominant = Math.max(bn, hi, en);
    if (dominant / total < 0.85) return 'mixed';
  }
  if (bn >= hi && bn >= en) return 'bn';
  if (hi >= en) return 'hi';
  return 'en';
}

/* ------------------------------------------------------------------ */
/* Framing decision                                                    */
/* ------------------------------------------------------------------ */

type CueLexicon = Readonly<Record<Exclude<EditorialFrame, 'brief'>, Readonly<Record<'en' | 'bn' | 'hi', readonly string[]>>>>;

/**
 * Literal narration cues per frame. Multi-word phrases are deliberate:
 * a single generic word ("more", "বেশি", "अधिक") is not evidence of a frame.
 */
const FRAME_CUES: CueLexicon = {
  comparison: {
    en: ['compared with', 'compared to', 'in comparison', 'versus', ' vs ', 'difference between', 'before and after', 'earlier and later', 'higher than', 'lower than', 'side by side'],
    bn: ['তুলনায়', 'তুলনা করলে', 'বনাম', 'পার্থক্য', 'আগে ও পরে', 'পাশাপাশি রাখলে'],
    hi: ['तुलना में', 'की तुलना', 'बनाम', 'अंतर', 'पहले और बाद में', 'साथ-साथ रखें तो'],
  },
  verification: {
    en: ['verified', 'evidence shows', 'records show', 'documents confirm', 'documented evidence', 'according to the data', 'checked against', 'we verified'],
    bn: ['যাচাই করে', 'যাচাই করা', 'প্রমাণ অনুযায়ী', 'নথি অনুযায়ী', 'তথ্য অনুযায়ী', 'রেকর্ড অনুযায়ী'],
    hi: ['सत्यापित', 'प्रमाण के अनुसार', 'दस्तावेज़ के अनुसार', 'दस्तावेज के अनुसार', 'रिकॉर्ड के अनुसार', 'आंकड़ों के अनुसार', 'जाँच में'],
  },
  correction: {
    en: ['correction', 'we previously said', 'earlier we reported', 'was incorrect', 'corrected figure', 'we correct', 'an earlier version'],
    bn: ['সংশোধন', 'ভুল ছিল', 'আগে আমরা বলেছিলাম', 'সংশোধিত তথ্য', 'আগের সংস্করণে'],
    hi: ['सुधार', 'गलत था', 'पहले हमने कहा था', 'संशोधित आंकड़ा', 'संशोधित जानकारी', 'पिछले संस्करण में'],
  },
  process: {
    en: ['step by step', 'first', 'then', 'next', 'after that', 'finally', 'in sequence'],
    bn: ['ধাপে ধাপে', 'প্রথমে', 'তারপর', 'এরপর', 'শেষে', 'পর্যায়ক্রমে'],
    hi: ['चरण दर चरण', 'पहले', 'फिर', 'इसके बाद', 'अंत में', 'क्रम से'],
  },
  stakeholders: {
    en: ['residents say', 'officials say', 'critics argue', 'supporters say', 'affected people', 'stakeholders', 'farmers say', 'workers say', 'parents say'],
    bn: ['বাসিন্দারা বলছেন', 'কর্মকর্তারা বলছেন', 'সমালোচকরা বলছেন', 'সমর্থকরা বলছেন', 'ক্ষতিগ্রস্তরা', 'অংশীজন', 'কৃষকরা বলছেন', 'শ্রমিকরা বলছেন'],
    hi: ['निवासी कहते हैं', 'अधिकारी कहते हैं', 'आलोचक कहते हैं', 'समर्थक कहते हैं', 'प्रभावित लोग', 'हितधारक', 'किसान कहते हैं', 'मज़दूर कहते हैं'],
  },
  limitations: {
    en: ['limitation', 'limitations', 'uncertainty', 'cannot conclude', 'does not prove', 'sample size', 'margin of error', 'scope of the study', 'not enough evidence'],
    bn: ['সীমাবদ্ধতা', 'অনিশ্চয়তা', 'নিশ্চিতভাবে বলা যায় না', 'প্রমাণ করে না', 'নমুনার আকার', 'যথেষ্ট প্রমাণ নেই'],
    hi: ['सीमा', 'अनिश्चितता', 'निश्चित रूप से नहीं कहा जा सकता', 'साबित नहीं करता', 'नमूने का आकार', 'पर्याप्त प्रमाण नहीं'],
  },
  factcheck: {
    en: ['fact check', 'fact-check', 'claim is false', 'claim is misleading', 'viral claim', 'unproven claim', 'we rate this claim'],
    bn: ['ফ্যাক্ট চেক', 'দাবিটি ভুল', 'দাবিটি বিভ্রান্তিকর', 'ভাইরাল দাবি', 'অপ্রমাণিত দাবি'],
    hi: ['फैक्ट चेक', 'दावा गलत है', 'दावा भ्रामक है', 'वायरल दावा', 'अप्रमाणित दावा'],
  },
};

/** Deterministic tie-break: the most editorially consequential frame wins. */
const FRAME_PRIORITY: readonly EditorialFrame[] = [
  'correction', 'factcheck', 'verification', 'limitations',
  'stakeholders', 'comparison', 'process', 'brief',
];

export interface FrameCueHit {
  frame: Exclude<EditorialFrame, 'brief'>;
  cue: string;
  language: 'en' | 'bn' | 'hi';
  /** Character offset of the first occurrence in the normalized narration. */
  index: number;
}

export interface FramingDecision {
  frame: EditorialFrame;
  /** Existing layout kind to render, e.g. 'ds-comparison'. */
  layoutKind: string;
  language: EditorialLanguage;
  /** 0..1 — share of total cue weight held by the winning frame. */
  confidence: number;
  /** Every frame that scored, best first (ties broken by FRAME_PRIORITY). */
  ranked: readonly { frame: EditorialFrame; score: number }[];
  cues: readonly FrameCueHit[];
  /** True when the frame asserts something that must carry a source line. */
  requiresAttribution: boolean;
  /** True when no cue fired and `brief` is only a fallback. */
  isFallback: boolean;
  rationale: readonly string[];
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function findCue(haystackLower: string, cue: string): number {
  const needle = cue.toLowerCase();
  if (/^[\x00-\x7F]+$/.test(needle)) {
    // ASCII cues need word-ish boundaries so "then" ≠ "strengthen".
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(needle.trim())}(?![a-z0-9])`);
    const m = re.exec(haystackLower);
    return m ? m.index : -1;
  }
  return haystackLower.indexOf(needle);
}

/**
 * Decide the editorial frame from literal narration cues (en/bn/hi).
 * A lone sequence word ("first") is weak evidence for `process`: process
 * only scores fully when at least two distinct sequence markers appear,
 * or the explicit "step by step" style phrase is used.
 */
export function decideEditorialFrame(narration: string): FramingDecision {
  const text = normalize(narration ?? '');
  const hay = lower(text);
  const language = detectEditorialLanguage(text);
  const cues: FrameCueHit[] = [];
  const scores = new Map<EditorialFrame, number>();

  (Object.keys(FRAME_CUES) as Exclude<EditorialFrame, 'brief'>[]).forEach((frame) => {
    const hits: FrameCueHit[] = [];
    (['en', 'bn', 'hi'] as const).forEach((lang) => {
      for (const cue of FRAME_CUES[frame][lang]) {
        const index = findCue(hay, cue);
        if (index >= 0) hits.push({ frame, cue: cue.trim(), language: lang, index });
      }
    });
    if (!hits.length) return;
    cues.push(...hits);
    // Longer (more specific) phrases weigh more; each distinct cue counts once.
    let score = hits.reduce((sum, h) => sum + (h.cue.includes(' ') ? 2 : 1), 0);
    if (frame === 'process') {
      const explicit = hits.some((h) => h.cue.includes(' ') || ['ধাপে ধাপে', 'পর্যায়ক্রমে', 'चरण दर चरण'].includes(h.cue));
      if (!explicit && hits.length < 2) score = 0.5; // one marker ≠ a process
      else if (hits.length >= 3) score += 1; // a real sequence
    }
    // Meta-frames dominate: a correction/fact-check *about* the material
    // outranks the material's own stakeholder/comparison cues.
    const weight = frame === 'correction' ? 1.5 : frame === 'factcheck' ? 1.25 : 1;
    scores.set(frame, Math.round(score * weight * 100) / 100);
  });

  const ranked = [...scores.entries()]
    .map(([frame, score]) => ({ frame, score }))
    .sort((a, b) => b.score - a.score || FRAME_PRIORITY.indexOf(a.frame) - FRAME_PRIORITY.indexOf(b.frame));

  const winner = ranked[0];
  const frame: EditorialFrame = winner && winner.score >= 1 ? winner.frame : 'brief';
  const total = ranked.reduce((s, r) => s + r.score, 0);
  const confidence = frame === 'brief' || total === 0 ? 0 : Math.round((winner.score / total) * 100) / 100;

  const rationale: string[] = [];
  if (frame === 'brief') rationale.push('no-frame-cue:fallback-brief');
  else {
    rationale.push(`cues:${cues.filter((c) => c.frame === frame).map((c) => c.cue).join('|')}`);
    if (ranked.length > 1 && ranked[1].score >= winner.score * 0.75) {
      rationale.push(`close-second:${ranked[1].frame}`);
    }
  }

  return {
    frame,
    layoutKind: FRAME_LAYOUT_KIND[frame],
    language,
    confidence,
    ranked,
    cues: cues.sort((a, b) => a.index - b.index),
    requiresAttribution: frame !== 'brief' && frame !== 'process',
    isFallback: frame === 'brief',
    rationale,
  };
}

/* ------------------------------------------------------------------ */
/* Headline neutrality audit                                           */
/* ------------------------------------------------------------------ */

export type LoadedCategory =
  | 'pejorative'        // insult / character judgement
  | 'sensational'       // hype intensifier
  | 'motive'            // verb that presumes guilt/intent ("admits", "claims")
  | 'absolute'          // unqualified universal ("always", "everyone")
  | 'label';            // loaded group/institution label ("regime", "cronies")

export interface LoadedFinding {
  term: string;
  category: LoadedCategory;
  /** 1 mild … 3 strong. Quoted findings are reported but not scored. */
  severity: 1 | 2 | 3;
  language: 'en' | 'bn' | 'hi';
  index: number;
  /** Inside quotation marks: attributed speech, left untouched. */
  inQuote: boolean;
  /**
   * Safe neutral substitute ('' = drop the intensifier), or null when any
   * substitution would change the factual claim and a human must rewrite
   * with attribution instead.
   */
  neutralReplacement: string | null;
}

interface LoadedEntry {
  term: string;
  category: LoadedCategory;
  severity: 1 | 2 | 3;
  replacement: string | null;
}

const LOADED: Readonly<Record<'en' | 'bn' | 'hi', readonly LoadedEntry[]>> = {
  en: [
    { term: 'slams', category: 'sensational', severity: 2, replacement: 'criticizes' },
    { term: 'blasts', category: 'sensational', severity: 2, replacement: 'criticizes' },
    { term: 'admits', category: 'motive', severity: 2, replacement: 'says' },
    { term: 'claims', category: 'motive', severity: 1, replacement: 'says' },
    { term: 'shocking', category: 'sensational', severity: 2, replacement: '' },
    { term: 'stunning', category: 'sensational', severity: 1, replacement: '' },
    { term: 'explosive', category: 'sensational', severity: 2, replacement: '' },
    { term: 'regime', category: 'label', severity: 2, replacement: 'government' },
    { term: 'cronies', category: 'label', severity: 2, replacement: 'associates' },
    { term: 'corrupt', category: 'pejorative', severity: 3, replacement: null },
    { term: 'stupid', category: 'pejorative', severity: 3, replacement: null },
    { term: 'liar', category: 'pejorative', severity: 3, replacement: null },
    { term: 'fraudster', category: 'pejorative', severity: 3, replacement: null },
    { term: 'always', category: 'absolute', severity: 1, replacement: null },
    { term: 'never', category: 'absolute', severity: 1, replacement: null },
    { term: 'everyone', category: 'absolute', severity: 1, replacement: null },
    { term: 'nobody', category: 'absolute', severity: 1, replacement: null },
  ],
  bn: [
    { term: 'স্বীকার করলেন', category: 'motive', severity: 2, replacement: 'বললেন' },
    { term: 'দাবি করলেন', category: 'motive', severity: 1, replacement: 'বললেন' },
    { term: 'চাঞ্চল্যকর', category: 'sensational', severity: 2, replacement: '' },
    { term: 'ভয়াবহ', category: 'sensational', severity: 1, replacement: 'গুরুতর' },
    { term: 'লজ্জাজনক', category: 'pejorative', severity: 3, replacement: null },
    { term: 'দুর্নীতিবাজ', category: 'pejorative', severity: 3, replacement: null },
    { term: 'মিথ্যাবাদী', category: 'pejorative', severity: 3, replacement: null },
    { term: 'সবাই', category: 'absolute', severity: 1, replacement: null },
    { term: 'কখনোই না', category: 'absolute', severity: 1, replacement: null },
  ],
  hi: [
    { term: 'स्वीकार किया', category: 'motive', severity: 2, replacement: 'कहा' },
    { term: 'दावा किया', category: 'motive', severity: 1, replacement: 'कहा' },
    { term: 'सनसनीखेज', category: 'sensational', severity: 2, replacement: '' },
    { term: 'भयावह', category: 'sensational', severity: 1, replacement: 'गंभीर' },
    { term: 'शर्मनाक', category: 'pejorative', severity: 3, replacement: null },
    { term: 'भ्रष्ट', category: 'pejorative', severity: 3, replacement: null },
    { term: 'झूठा', category: 'pejorative', severity: 3, replacement: null },
    { term: 'सभी', category: 'absolute', severity: 1, replacement: null },
    { term: 'कोई नहीं', category: 'absolute', severity: 1, replacement: null },
  ],
};

export interface HeadlineAudit {
  headline: string;
  language: EditorialLanguage;
  findings: readonly LoadedFinding[];
  /** 100 = no scored loaded terms; each finding deducts severity × 7; any severity-3 finding is 'loaded'. */
  neutralityScore: number;
  verdict: 'neutral' | 'review' | 'loaded';
  /**
   * Lexical-substitution rewrite, or null when at least one scored finding
   * has no safe substitute (the claim itself must be re-attributed by a
   * human). Numbers and quoted speech are preserved verbatim.
   */
  suggestedRewrite: string | null;
  /** Pattern to follow when no automatic rewrite is safe; else null. */
  rewritePattern: string | null;
  /** True when every numeric token of the original survives in the rewrite. */
  preservesNumbers: boolean;
}

function quoteRanges(s: string): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  const pairs: [string, string][] = [['“', '”'], ['"', '"'], ['«', '»']];
  for (const [open, close] of pairs) {
    let from = 0;
    for (;;) {
      const start = s.indexOf(open, from);
      if (start < 0) break;
      const end = s.indexOf(close, start + 1);
      if (end < 0) break;
      ranges.push({ start, end });
      from = end + 1;
    }
  }
  return ranges;
}

const numericTokens = (s: string) => s.match(/[\d০-৯०-९][\d০-৯०-९,.%]*/g) ?? [];

export function auditHeadlineNeutrality(headline: string): HeadlineAudit {
  const text = normalize(headline ?? '').trim();
  const hay = lower(text);
  const quotes = quoteRanges(text);
  const findings: LoadedFinding[] = [];

  (['en', 'bn', 'hi'] as const).forEach((lang) => {
    for (const entry of LOADED[lang]) {
      let from = 0;
      for (;;) {
        const index = findCue(hay.slice(from), entry.term);
        if (index < 0) break;
        const at = from + index;
        findings.push({
          term: text.slice(at, at + entry.term.length),
          category: entry.category,
          severity: entry.severity,
          language: lang,
          index: at,
          inQuote: quotes.some((q) => at > q.start && at < q.end),
          neutralReplacement: entry.replacement,
        });
        from = at + Math.max(1, entry.term.length);
      }
    }
  });
  findings.sort((a, b) => a.index - b.index);

  const scored = findings.filter((f) => !f.inQuote);
  const neutralityScore = clamp(100 - scored.reduce((s, f) => s + f.severity * 7, 0), 0, 100);
  const verdict: HeadlineAudit['verdict'] =
    scored.length === 0 ? 'neutral'
    : scored.some((f) => f.severity === 3) || neutralityScore < 70 ? 'loaded'
    : 'review';

  const unsafe = scored.some((f) => f.neutralReplacement === null);
  let suggestedRewrite: string | null = null;
  if (!unsafe) {
    // Apply substitutions right-to-left so earlier offsets stay valid.
    let out = text;
    for (const f of [...scored].sort((a, b) => b.index - a.index)) {
      let replacement = f.neutralReplacement ?? '';
      if (replacement && /^[A-Z]/.test(f.term)) {
        replacement = replacement.charAt(0).toUpperCase() + replacement.slice(1);
      }
      out = out.slice(0, f.index) + replacement + out.slice(f.index + f.term.length);
    }
    suggestedRewrite = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
    if (suggestedRewrite && /^[a-z]/.test(suggestedRewrite) && /^[A-Z]/.test(text)) {
      suggestedRewrite = suggestedRewrite.charAt(0).toUpperCase() + suggestedRewrite.slice(1);
    }
  }

  const before = numericTokens(text);
  const after = suggestedRewrite === null ? before : numericTokens(suggestedRewrite);

  return {
    headline: text,
    language: detectEditorialLanguage(text),
    findings,
    neutralityScore,
    verdict,
    suggestedRewrite,
    rewritePattern: unsafe
      ? '[Subject] + [neutral verb: says / is accused of / is described by <source> as] + [the original claim, attributed] — qualify absolutes with their actual scope; do not drop or add facts'
      : null,
    preservesNumbers: before.length === after.length && before.every((n, i) => n === after[i]),
  };
}

/* ------------------------------------------------------------------ */
/* Balance check                                                       */
/* ------------------------------------------------------------------ */

export type PerspectiveStance = 'support' | 'oppose' | 'neutral' | 'affected' | 'official' | 'expert';

export interface Perspective {
  label: string;
  stance: PerspectiveStance;
  /** Named/attributed to a source; unattributed views do not count as a side. */
  attributed: boolean;
  text?: string;
}

export interface BalanceCheck {
  verdict: 'balanced' | 'one-sided' | 'unattributed' | 'no-perspectives';
  /** Attributed support/oppose sides actually present. */
  sidesPresent: readonly ('support' | 'oppose')[];
  missingSides: readonly ('support' | 'oppose')[];
  attributedCount: number;
  unattributedCount: number;
  /** Largest side's share of attributed perspective text, 0..1. */
  dominantShare: number;
  /** 0..100; 100 only when both sides are present, attributed and even. */
  balanceScore: number;
  /** Action codes only — never invented content for the missing side. */
  recommendations: readonly string[];
}

const SIDE_CUES: Readonly<Record<'support' | 'oppose', readonly string[]>> = {
  support: ['supporters say', 'in favour', 'in favor', 'সমর্থকরা বলছেন', 'সমর্থনে', 'समर्थक कहते हैं', 'समर्थन में'],
  oppose: ['critics argue', 'critics say', 'opponents say', 'against the', 'সমালোচকরা বলছেন', 'বিরোধীরা বলছেন', 'বিপক্ষে', 'आलोचक कहते हैं', 'विरोधी कहते हैं', 'विरोध में'],
};

/** Derive attributed sides from literal narration cues when no list is given. */
export function perspectivesFromNarration(narration: string): Perspective[] {
  const hay = lower(narration ?? '');
  const out: Perspective[] = [];
  (['support', 'oppose'] as const).forEach((stance) => {
    const cue = SIDE_CUES[stance].find((c) => findCue(hay, c) >= 0);
    if (cue) out.push({ label: cue, stance, attributed: true });
  });
  return out;
}

export function checkBalance(input: {
  perspectives?: readonly Perspective[];
  narration?: string;
  /** When false, a single attributed side is not automatically one-sided. */
  contested?: boolean;
}): BalanceCheck {
  const perspectives = input.perspectives ?? perspectivesFromNarration(input.narration ?? '');
  const attributed = perspectives.filter((p) => p.attributed);
  const unattributedCount = perspectives.length - attributed.length;
  const sides = (['support', 'oppose'] as const).filter((s) =>
    attributed.some((p) => p.stance === s));
  const missingSides = (['support', 'oppose'] as const).filter((s) => !sides.includes(s));

  const weight = (stance: PerspectiveStance) =>
    attributed.filter((p) => p.stance === stance)
      .reduce((sum, p) => sum + Math.max(1, (p.text ?? p.label).trim().length), 0);
  const supportW = weight('support');
  const opposeW = weight('oppose');
  const dominantShare = supportW + opposeW === 0
    ? 0
    : Math.round((Math.max(supportW, opposeW) / (supportW + opposeW)) * 100) / 100;

  const contested = input.contested ?? true;
  const recommendations: string[] = [];
  let verdict: BalanceCheck['verdict'];
  if (perspectives.length === 0) {
    verdict = 'no-perspectives';
    recommendations.push('add-attributed-perspectives');
  } else if (attributed.length === 0) {
    verdict = 'unattributed';
    recommendations.push('attribute-every-perspective');
  } else if (contested && missingSides.length > 0) {
    verdict = 'one-sided';
    missingSides.forEach((s) => recommendations.push(`add-attributed-${s}-view`));
  } else {
    verdict = 'balanced';
    if (dominantShare > 0.75) recommendations.push('rebalance-airtime-between-sides');
  }
  if (unattributedCount > 0 && verdict !== 'unattributed') {
    recommendations.push('attribute-or-remove-unattributed-views');
  }

  const balanceScore = verdict === 'balanced'
    ? clamp(Math.round(100 - Math.max(0, dominantShare - 0.5) * 80) - unattributedCount * 10, 0, 100)
    : verdict === 'one-sided' ? 30 : verdict === 'unattributed' ? 10 : 0;

  return {
    verdict,
    sidesPresent: sides,
    missingSides: contested ? missingSides : [],
    attributedCount: attributed.length,
    unattributedCount,
    dominantShare,
    balanceScore,
    recommendations,
  };
}

/* ------------------------------------------------------------------ */
/* Correction prominence                                               */
/* ------------------------------------------------------------------ */

export type CorrectionProminence = 'inline-note' | 'standalone-card' | 'headline-card' | 'lead-and-standalone';

export interface CorrectionDecision {
  prominence: CorrectionProminence;
  layoutKind: 'ds-correction';
  /** Show the original and corrected statements side by side. */
  showOriginalAndCorrected: boolean;
  /** State why the error happened / what changed. */
  stateReason: boolean;
  minHoldSec: number;
  rationale: readonly string[];
}

const PROMINENCE_LADDER: readonly CorrectionProminence[] = [
  'inline-note', 'standalone-card', 'headline-card', 'lead-and-standalone',
];

export function decideCorrectionProminence(input: {
  severity: 'minor' | 'material' | 'central';
  originalProminence: 'headline' | 'lead' | 'body' | 'caption' | 'social';
  /** False/unknown reach escalates: the correction must travel further. */
  reachesSameAudience?: boolean;
  changesNumber?: boolean;
  changesName?: boolean;
  changesConclusion?: boolean;
}): CorrectionDecision {
  const rationale: string[] = [];
  let level = 0;
  if (input.severity === 'material') { level = Math.max(level, 1); rationale.push('material-error'); }
  if (input.severity === 'central') { level = Math.max(level, 2); rationale.push('central-error'); }
  if (input.originalProminence === 'headline' || input.originalProminence === 'lead') {
    level = Math.max(level, 2);
    rationale.push('correction-at-least-as-prominent-as-original');
  }
  if (input.changesConclusion) { level = Math.max(level, 2); rationale.push('conclusion-changed'); }
  if (input.changesNumber || input.changesName) {
    level = Math.max(level, 1);
    rationale.push('fact-changed:number-or-name');
  }
  if (input.reachesSameAudience === false && level >= 1) {
    level = Math.min(PROMINENCE_LADDER.length - 1, level + 1);
    rationale.push('same-audience-not-reached:escalate');
  }
  if (level === 0) rationale.push('minor-error:inline-note-suffices');

  const prominence = PROMINENCE_LADDER[level];
  return {
    prominence,
    layoutKind: 'ds-correction',
    showOriginalAndCorrected: level >= 1,
    stateReason: level >= 1,
    minHoldSec: [2.5, 4, 5, 6][level],
    rationale,
  };
}

/* ------------------------------------------------------------------ */
/* Reading-time pacing                                                 */
/* ------------------------------------------------------------------ */

/** Conservative on-screen reading speeds (words per minute) per language. */
export const CARD_READING_WPM: Readonly<Record<'en' | 'bn' | 'hi', number>> = {
  en: 160, bn: 130, hi: 140,
};

export interface CardPacing {
  language: EditorialLanguage;
  wordCount: number;
  entryCount: number;
  /** Seconds a viewer needs; never below the 2.5s floor. */
  readingSec: number;
  verdict: 'fits' | 'tight' | 'too-dense' | 'unbounded';
  /** Cards needed at the available duration (1 when it fits/unbounded). */
  suggestedCardCount: number;
  /** Words to trim to fit one card, 0 when it fits. */
  trimWords: number;
  /** Reveal offsets (sec from card start): headline, then each entry. */
  revealOffsetsSec: readonly number[];
}

const wordCount = (s: string) =>
  (normalize(s ?? '').match(/[\p{L}\p{M}\p{N}]+(?:[.,%][\p{L}\p{N}]+)*/gu) ?? []).length;

export function planEditorialCardPacing(input: {
  headline: string;
  body?: string;
  entries?: readonly string[];
  language?: EditorialLanguage;
  availableSec?: number;
}): CardPacing {
  const entries = input.entries ?? [];
  const allText = [input.headline, input.body ?? '', ...entries].join(' ');
  const language = input.language && input.language !== 'unknown'
    ? input.language
    : detectEditorialLanguage(allText);
  // Mixed/unknown reads at the slowest supported speed — never rush a card.
  const wpm = language === 'en' || language === 'bn' || language === 'hi'
    ? CARD_READING_WPM[language]
    : Math.min(...Object.values(CARD_READING_WPM));

  const words = wordCount(allText);
  const numbers = numericTokens(allText).length;
  // +0.6s scan time per entry row, +0.4s per figure that must be parsed.
  const raw = (words / wpm) * 60 + entries.length * 0.6 + numbers * 0.4;
  const readingSec = round1(Math.max(2.5, raw));

  const available = input.availableSec;
  let verdict: CardPacing['verdict'] = 'unbounded';
  let suggestedCardCount = 1;
  let trimWords = 0;
  if (available !== undefined && Number.isFinite(available) && available > 0) {
    if (readingSec <= available * 0.85) verdict = 'fits';
    else if (readingSec <= available) verdict = 'tight';
    else {
      verdict = 'too-dense';
      suggestedCardCount = Math.ceil(readingSec / available);
      const budgetSec = Math.max(0, available - entries.length * 0.6 - numbers * 0.4);
      trimWords = Math.max(0, words - Math.floor((budgetSec / 60) * wpm));
    }
  }

  // Headline first; entries stagger in but all land within the first 40%
  // of the reading window so the remainder is pure reading time.
  const staggerWindow = readingSec * 0.4;
  const revealOffsetsSec = [
    0,
    ...entries.map((_, i) => round1(entries.length <= 1 ? staggerWindow : (staggerWindow * (i + 1)) / entries.length)),
  ];

  return {
    language,
    wordCount: words,
    entryCount: entries.length,
    readingSec,
    verdict,
    suggestedCardCount,
    trimWords,
    revealOffsetsSec,
  };
}

/** Allocate a total slot across cards proportionally to reading need. */
export function planEditorialSequence(
  cards: readonly { headline: string; body?: string; entries?: readonly string[]; language?: EditorialLanguage }[],
  totalAvailableSec: number,
): { allocationsSec: readonly number[]; fits: boolean; neededSec: number } {
  const needs = cards.map((c) => planEditorialCardPacing(c).readingSec);
  const neededSec = round1(needs.reduce((s, n) => s + n, 0));
  if (!cards.length || !Number.isFinite(totalAvailableSec) || totalAvailableSec <= 0) {
    return { allocationsSec: needs, fits: false, neededSec };
  }
  if (neededSec <= totalAvailableSec) {
    // Distribute slack proportionally; no card drops below its reading need.
    const slack = totalAvailableSec - neededSec;
    return {
      allocationsSec: needs.map((n) => round1(n + (neededSec === 0 ? 0 : (slack * n) / neededSec))),
      fits: true,
      neededSec,
    };
  }
  // Over budget: shrink proportionally but report fits=false — the caller
  // must split/trim rather than silently rushing every card.
  return {
    allocationsSec: needs.map((n) => round1((n / neededSec) * totalAvailableSec)),
    fits: false,
    neededSec,
  };
}

/* ------------------------------------------------------------------ */
/* Combined analysis                                                   */
/* ------------------------------------------------------------------ */

export interface EditorialAnalysis {
  framing: FramingDecision;
  headline: HeadlineAudit | null;
  balance: BalanceCheck;
  correction: CorrectionDecision | null;
  pacing: CardPacing;
}

export function analyzeEditorial(input: {
  narration: string;
  headline?: string;
  body?: string;
  entries?: readonly string[];
  perspectives?: readonly Perspective[];
  contested?: boolean;
  correction?: Parameters<typeof decideCorrectionProminence>[0];
  availableSec?: number;
}): EditorialAnalysis {
  const framing = decideEditorialFrame(input.narration);
  return {
    framing,
    headline: input.headline ? auditHeadlineNeutrality(input.headline) : null,
    balance: checkBalance({
      perspectives: input.perspectives,
      narration: input.narration,
      contested: input.contested,
    }),
    correction: input.correction
      ? decideCorrectionProminence(input.correction)
      : framing.frame === 'correction'
        ? decideCorrectionProminence({ severity: 'material', originalProminence: 'body' })
        : null,
    pacing: planEditorialCardPacing({
      headline: input.headline ?? input.narration,
      body: input.body,
      entries: input.entries,
      language: framing.language,
      availableSec: input.availableSec,
    }),
  };
}
