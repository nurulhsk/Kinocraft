import type { PulseTone } from './pulseSceneDirector';

/**
 * Asset Vault selection intelligence (pure, deterministic, offline).
 *
 * PulseCut describes what a narration segment needs (subjects + tone);
 * this module decides which *already approved, licence-cleared* Vault
 * asset — if any — may serve it. Hard rules, in order:
 *
 *  1. Approved + licence gate first. An unapproved, uncleared, expired or
 *     unverifiable asset is excluded always, however relevant it looks.
 *     It is never substituted in, and never chosen as a fallback.
 *  2. Relevance is scored against narration subjects and tone, matching
 *     tags across English / Bengali / Hindi (script + common synonyms),
 *     so a Bengali narration can match an English-tagged asset and back.
 *  3. Aspect / resolution fit is decided explicitly (exact, crop-safe,
 *     letterbox, upscale-risk, unusable); unusable fits are not selected.
 *  4. Variety: an asset already used in the plan is not repeated while
 *     the cooldown applies (by default, never repeated in one plan).
 *  5. When nothing approved matches well enough, the decision is a
 *     fallback — preserve the existing scene asset, or typography.
 *     This module never invents, generates or substitutes an asset.
 *
 * No I/O, no clock, no randomness: expiry is judged against a caller
 * supplied `asOf`, ties break on asset id, inputs are never mutated.
 */

export type AssetTagLanguage = 'en' | 'bn' | 'hi';
export type AssetLicenceStatus = 'cleared' | 'pending' | 'expired' | 'restricted' | 'unknown';

export interface AssetLicence {
  status: AssetLicenceStatus;
  /** Explicit false blocks selection; undefined means not restricted. */
  commercialUse?: boolean;
  /** ISO date/datetime. Judged against options.asOf (see gate rules). */
  expiresAt?: string;
}

export interface AssetCandidate {
  id: string;
  name?: string;
  kind?: string;
  category?: string;
  /** Flat tags, any language/script. */
  tags?: readonly string[];
  /** Tags grouped by language; merged with `tags` for matching. */
  tagsByLanguage?: Partial<Record<AssetTagLanguage, readonly string[]>>;
  /** Declared subjects this asset depicts, any language/script. */
  subjects?: readonly string[];
  tones?: readonly PulseTone[];
  /** Human approval. Anything other than literal true is excluded. */
  approved: boolean;
  licence: AssetLicence;
  width?: number;
  height?: number;
}

export interface AssetSegmentNeed {
  segmentIndex: number;
  /** Narration subjects for this segment (PulseCut), any language. */
  subjects: readonly string[];
  tone?: PulseTone;
  /** Optional narration text; subject words found in it add relevance. */
  narrationText?: string;
  language?: AssetTagLanguage;
  targetWidth: number;
  targetHeight: number;
  /** Asset already on the scene, if any — the preserve-existing fallback. */
  existingAssetId?: string;
}

export interface AssetSelectionOptions {
  /** ISO date/datetime used to judge licence expiry. No clock is read. */
  asOf?: string;
  /** Minimum total score (0..100) to select. Default 25. */
  minScore?: number;
  /** Segments that must pass before an asset may repeat. Default Infinity (never repeat in a plan). */
  repeatCooldownSegments?: number;
  /** Largest fraction of the frame a crop may discard. Default 0.35. */
  maxCropFraction?: number;
  /** Largest upscale factor tolerated before fit is unusable. Default 1.5. */
  maxUpscaleFactor?: number;
  /** Asset ids already used earlier (single-segment calls). */
  usedAssetIds?: readonly string[];
  /** Kind/category used by the previous segment, for variety penalty. */
  previousKind?: string;
}

export type AssetGateCode =
  | 'missing-id' | 'duplicate-id' | 'not-approved' | 'licence-not-cleared'
  | 'licence-expired' | 'licence-unverifiable' | 'commercial-use-not-cleared';

export interface AssetGateResult { eligible: boolean; codes: AssetGateCode[]; reasons: string[] }

export type AssetFitVerdict = 'exact' | 'crop-safe' | 'letterbox' | 'upscale-risk' | 'unusable' | 'unknown';
export interface AssetFitDecision {
  verdict: AssetFitVerdict;
  /** |assetAspect - targetAspect| / targetAspect; null when unknown. */
  aspectDelta: number | null;
  /** Fraction of the asset a fill-crop would discard (0..1). */
  cropFraction: number | null;
  /** Factor the asset must be scaled up to cover the target (<=1 = downscale). */
  upscaleFactor: number | null;
  reasons: string[];
}

export interface AssetScoreBreakdown {
  subject: number; tone: number; narrationText: number; fit: number;
  varietyPenalty: number; total: number;
}

export interface RankedAsset {
  assetId: string;
  score: number;
  breakdown: AssetScoreBreakdown;
  matchedSubjects: string[];
  fit: AssetFitDecision;
  reasons: string[];
}

export interface ExcludedAsset { assetId: string; codes: string[]; reasons: string[] }

export interface AssetRanking { ranked: RankedAsset[]; excluded: ExcludedAsset[] }

export type AssetSelectionDecision =
  | {
      kind: 'asset'; segmentIndex: number; assetId: string; score: number;
      breakdown: AssetScoreBreakdown; fit: AssetFitDecision;
      reasons: string[]; ranking: AssetRanking;
    }
  | {
      kind: 'fallback'; segmentIndex: number;
      fallback: 'preserve-existing' | 'typography';
      existingAssetId?: string;
      reasons: string[]; ranking: AssetRanking;
    };

export interface AssetSelectionPlan {
  version: 1;
  decisions: AssetSelectionDecision[];
  usedAssetIds: string[];
  summary: { segments: number; selected: number; preserveExisting: number; typography: number; excluded: number };
}

/* ---------------- normalisation + en/bn/hi synonym canonicalisation ---------------- */

const norm = (v: string): string =>
  v.normalize('NFC').toLowerCase().trim().replace(/[.,!?;:"'“”‘’()[\]{}|/\\_-]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Canonical subject/tone -> en/bn/hi surface forms (script + romanised). */
const SYNONYMS: Record<string, string[]> = {
  river: ['river', 'নদী', 'नदी', 'nodi', 'nadi'],
  village: ['village', 'গ্রাম', 'गाँव', 'गांव', 'gram', 'gaon'],
  farmer: ['farmer', 'কৃষক', 'किसान', 'krishak', 'kisan'],
  field: ['field', 'মাঠ', 'खेत', 'math', 'khet'],
  rain: ['rain', 'বৃষ্টি', 'बारिश', 'brishti', 'barish'],
  sea: ['sea', 'ocean', 'সমুদ্র', 'समुद्र', 'samudra'],
  forest: ['forest', 'বন', 'जंगल', 'bon', 'jungle'],
  mountain: ['mountain', 'পাহাড়', 'पहाड़', 'pahar'],
  city: ['city', 'শহর', 'शहर', 'shohor', 'shahar'],
  child: ['child', 'শিশু', 'बच्चा', 'shishu', 'bachcha'],
  woman: ['woman', 'মহিলা', 'महिला', 'mohila', 'mahila'],
  man: ['man', 'পুরুষ', 'आदमी', 'purush', 'aadmi'],
  school: ['school', 'স্কুল', 'स्कूल', 'skul'],
  market: ['market', 'বাজার', 'बाज़ार', 'बाजार', 'bazar'],
  boat: ['boat', 'নৌকা', 'नाव', 'nouka', 'naav'],
  goat: ['goat', 'ছাগল', 'बकरी', 'chhagol', 'bakri'],
  sun: ['sun', 'সূর্য', 'सूरज', 'surjo', 'suraj'],
  moon: ['moon', 'চাঁদ', 'चाँद', 'chand'],
  road: ['road', 'রাস্তা', 'सड़क', 'rasta', 'sadak'],
  house: ['house', 'home', 'বাড়ি', 'घर', 'bari', 'ghar'],
  tree: ['tree', 'গাছ', 'पेड़', 'gachh', 'ped'],
  fish: ['fish', 'মাছ', 'मछली', 'machh', 'machhli'],
  flood: ['flood', 'বন্যা', 'बाढ़', 'bonna', 'baadh'],
  drought: ['drought', 'খরা', 'सूखा', 'khora', 'sookha'],
  hope: ['hope', 'আশা', 'उम्मीद', 'asha', 'ummeed'],
  fear: ['fear', 'ভয়', 'डर', 'bhoy', 'dar'],
  loss: ['loss', 'হারানো', 'खोया', 'harano'],
  anger: ['anger', 'রাগ', 'गुस्सा', 'rag', 'gussa'],
  wonder: ['wonder', 'আশ্চর্য', 'हैरानी', 'ashchorjo'],
  relief: ['relief', 'স্বস্তি', 'राहत', 'shosti', 'raahat'],
  neutral: ['neutral', 'সাধারণ', 'सामान्य'],
};

const CANONICAL = new Map<string, string>();
for (const [canonical, forms] of Object.entries(SYNONYMS))
  for (const form of forms) CANONICAL.set(norm(form), canonical);

const canonical = (term: string): string => CANONICAL.get(norm(term)) ?? norm(term);
const tokensOf = (term: string): string[] => norm(term).split(' ').filter(Boolean).map(canonical);

/** Canonical term set for an asset: tags (all languages) + subjects + name words. */
function assetTerms(a: AssetCandidate): Set<string> {
  const terms = new Set<string>();
  const add = (raw: string) => {
    const whole = canonical(raw);
    if (whole) terms.add(whole);
    for (const t of tokensOf(raw)) terms.add(t);
  };
  for (const t of a.tags ?? []) add(t);
  for (const list of Object.values(a.tagsByLanguage ?? {})) for (const t of list ?? []) add(t);
  for (const s of a.subjects ?? []) add(s);
  if (a.name) for (const t of tokensOf(a.name)) terms.add(t);
  return terms;
}

/* ---------------- gate: approved + licence, always first ---------------- */

/**
 * The hard gate. Eligible only when the asset is human-approved AND its
 * licence is cleared, commercial use is not refused, and expiry (when
 * present) is verifiably in the future relative to `asOf`. An expiry
 * date with no `asOf`, or an unparseable date, is unverifiable and
 * therefore excluded — purity means never reading the system clock.
 */
export function evaluateAssetGate(candidate: AssetCandidate, asOf?: string): AssetGateResult {
  const codes: AssetGateCode[] = [];
  const reasons: string[] = [];
  if (!candidate.id || !candidate.id.trim()) { codes.push('missing-id'); reasons.push('asset has no id'); }
  if (candidate.approved !== true) { codes.push('not-approved'); reasons.push('asset is not approved'); }
  const licence = candidate.licence;
  if (!licence || licence.status !== 'cleared') {
    codes.push('licence-not-cleared');
    reasons.push(`licence status is ${licence?.status ?? 'missing'}, not cleared`);
  }
  if (licence?.commercialUse === false) {
    codes.push('commercial-use-not-cleared'); reasons.push('licence does not clear commercial use');
  }
  if (licence?.expiresAt !== undefined) {
    const expiry = Date.parse(licence.expiresAt);
    const at = asOf !== undefined ? Date.parse(asOf) : NaN;
    if (!Number.isFinite(expiry) || !Number.isFinite(at)) {
      codes.push('licence-unverifiable');
      reasons.push('licence expiry cannot be verified without a valid asOf');
    } else if (expiry <= at) {
      codes.push('licence-expired'); reasons.push(`licence expired at ${licence.expiresAt}`);
    }
  }
  return { eligible: codes.length === 0, codes, reasons };
}

/* ---------------- aspect / resolution fit ---------------- */

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function assessAssetFit(
  candidate: Pick<AssetCandidate, 'width' | 'height'>,
  targetWidth: number,
  targetHeight: number,
  options: Pick<AssetSelectionOptions, 'maxCropFraction' | 'maxUpscaleFactor'> = {},
): AssetFitDecision {
  const maxCrop = options.maxCropFraction ?? 0.35;
  const maxUpscale = options.maxUpscaleFactor ?? 1.5;
  const w = candidate.width, h = candidate.height;
  if (!w || !h || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0
    || !(targetWidth > 0) || !(targetHeight > 0)) {
    return { verdict: 'unknown', aspectDelta: null, cropFraction: null, upscaleFactor: null,
      reasons: ['asset or target dimensions unknown; fit cannot be verified'] };
  }
  const assetAspect = w / h, targetAspect = targetWidth / targetHeight;
  const aspectDelta = Math.abs(assetAspect - targetAspect) / targetAspect;
  // Fill-crop keeps the smaller of the two coverage ratios.
  const cropFraction = 1 - Math.min(assetAspect / targetAspect, targetAspect / assetAspect);
  // Cover (fill-crop) scaling vs fit-inside (letterbox) scaling differ:
  // judge upscale on the mode that will actually be used.
  const coverUpscale = Math.max(targetWidth / w, targetHeight / h);
  const fitUpscale = Math.min(targetWidth / w, targetHeight / h);
  const upscaleFactor = cropFraction > maxCrop ? fitUpscale : coverUpscale;
  const base = { aspectDelta: r3(aspectDelta), cropFraction: r3(cropFraction), upscaleFactor: r3(upscaleFactor) };
  if (upscaleFactor > maxUpscale)
    return { ...base, verdict: 'unusable', reasons: [`needs ${base.upscaleFactor}x upscale, over the ${maxUpscale}x limit`] };
  if (cropFraction > maxCrop)
    return { ...base, verdict: 'letterbox', reasons: [`fill-crop would discard ${Math.round(cropFraction * 100)}% of the frame; letterbox instead`] };
  if (aspectDelta <= 0.02 && upscaleFactor <= 1)
    return { ...base, verdict: 'exact', reasons: ['aspect matches target at full resolution'] };
  if (upscaleFactor > 1)
    return { ...base, verdict: 'upscale-risk', reasons: [`aspect fits but needs ${base.upscaleFactor}x upscale`] };
  return { ...base, verdict: 'crop-safe', reasons: [`crop discards only ${Math.round(cropFraction * 100)}% of the frame`] };
}

const FIT_SCORE: Record<AssetFitVerdict, number> = {
  exact: 15, 'crop-safe': 12, letterbox: 6, 'upscale-risk': 5, unknown: 3, unusable: 0,
};

/* ---------------- ranking ---------------- */

const clampScore = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));

/**
 * Rank every gate-eligible, fit-usable candidate for one segment.
 * Excluded assets are reported with codes/reasons, never silently
 * dropped and never ranked. Score (0..100): subjects 55, tone 20,
 * narration-text subject hits 10, fit 15, minus variety penalty.
 * Deterministic order: score, subject score, fit score, then id.
 */
export function rankAssetsForSegment(
  need: AssetSegmentNeed,
  candidates: readonly AssetCandidate[],
  options: AssetSelectionOptions = {},
): AssetRanking {
  const ranked: RankedAsset[] = [];
  const excluded: ExcludedAsset[] = [];
  const seenIds = new Set<string>();
  const used = new Set(options.usedAssetIds ?? []);
  const wantedSubjects = [...new Set(need.subjects.map(canonical).filter(Boolean))];
  const narrationTokens = new Set(need.narrationText ? tokensOf(need.narrationText) : []);

  for (const candidate of candidates) {
    const id = candidate.id?.trim() ?? '';
    if (id && seenIds.has(id)) {
      excluded.push({ assetId: id, codes: ['duplicate-id'], reasons: ['duplicate asset id; first occurrence kept'] });
      continue;
    }
    if (id) seenIds.add(id);

    const gate = evaluateAssetGate(candidate, options.asOf);
    if (!gate.eligible) { excluded.push({ assetId: id, codes: gate.codes, reasons: gate.reasons }); continue; }
    if (used.has(id)) {
      excluded.push({ assetId: id, codes: ['already-used'], reasons: ['already used in this plan; variety rule forbids a repeat'] });
      continue;
    }
    const fit = assessAssetFit(candidate, need.targetWidth, need.targetHeight, options);
    if (fit.verdict === 'unusable') {
      excluded.push({ assetId: id, codes: ['fit-unusable'], reasons: fit.reasons });
      continue;
    }

    const terms = assetTerms(candidate);
    const matchedSubjects = wantedSubjects.filter(s => terms.has(s));
    const subject = wantedSubjects.length
      ? 55 * (matchedSubjects.length / wantedSubjects.length) : 0;

    const reasons: string[] = [];
    if (matchedSubjects.length)
      reasons.push(`matches subject(s): ${matchedSubjects.join(', ')}`);
    else if (wantedSubjects.length) reasons.push('matches no narration subject');

    let tone = 0;
    if (need.tone && need.tone !== 'neutral') {
      if ((candidate.tones ?? []).includes(need.tone) || terms.has(canonical(need.tone))) {
        tone = 20; reasons.push(`tone matches: ${need.tone}`);
      } else reasons.push(`tone does not match: ${need.tone}`);
    } else tone = 10; // neutral/absent tone neither rewards nor punishes

    const textHits = wantedSubjects.filter(s => narrationTokens.has(s) && terms.has(s)).length;
    const narrationText = wantedSubjects.length ? 10 * (textHits / wantedSubjects.length) : 0;
    if (textHits) reasons.push('subject also named in narration text');

    const fitScore = FIT_SCORE[fit.verdict];
    reasons.push(`fit: ${fit.verdict} (${fit.reasons[0]})`);

    let varietyPenalty = 0;
    const kindKey = candidate.kind ?? candidate.category;
    if (options.previousKind && kindKey && kindKey === options.previousKind) {
      varietyPenalty = 5; reasons.push(`same kind as previous segment (${kindKey}); variety penalty`);
    }

    const breakdown: AssetScoreBreakdown = {
      subject: clampScore(subject), tone, narrationText: clampScore(narrationText),
      fit: fitScore, varietyPenalty,
      total: clampScore(subject + tone + narrationText + fitScore - varietyPenalty),
    };
    ranked.push({ assetId: id, score: breakdown.total, breakdown, matchedSubjects, fit, reasons });
  }

  ranked.sort((a, b) =>
    b.score - a.score
    || b.breakdown.subject - a.breakdown.subject
    || b.breakdown.fit - a.breakdown.fit
    || (a.assetId < b.assetId ? -1 : a.assetId > b.assetId ? 1 : 0));
  return { ranked, excluded };
}

/* ---------------- selection + fallback ---------------- */

/**
 * Decide one segment. Selects the top ranked asset only when it clears
 * `minScore` and actually matches a narration subject (tone/fit alone
 * never justify substituting an unrelated asset). Otherwise falls back:
 * preserve the existing scene asset when there is one and it is not a
 * known-unapproved/uncleared candidate; else typography. No asset is
 * ever invented.
 */
export function selectAssetForSegment(
  need: AssetSegmentNeed,
  candidates: readonly AssetCandidate[],
  options: AssetSelectionOptions = {},
): AssetSelectionDecision {
  const ranking = rankAssetsForSegment(need, candidates, options);
  const minScore = options.minScore ?? 25;
  const best = ranking.ranked[0];
  const wantsSubjects = need.subjects.some(s => canonical(s));

  if (best && best.score >= minScore && (!wantsSubjects || best.matchedSubjects.length > 0)) {
    return {
      kind: 'asset', segmentIndex: need.segmentIndex, assetId: best.assetId,
      score: best.score, breakdown: best.breakdown, fit: best.fit,
      reasons: [`selected approved asset ${best.assetId} at score ${best.score}`, ...best.reasons],
      ranking,
    };
  }

  const reasons: string[] = [];
  if (!ranking.ranked.length) reasons.push('no approved, licence-cleared asset is available for this segment');
  else if (wantsSubjects && !best!.matchedSubjects.length)
    reasons.push('no approved asset matches the narration subjects; refusing an unrelated substitute');
  else reasons.push(`best approved asset scores ${best!.score}, below the ${minScore} threshold`);

  const existingId = need.existingAssetId?.trim();
  if (existingId) {
    const known = candidates.find(c => c.id?.trim() === existingId);
    if (!known || evaluateAssetGate(known, options.asOf).eligible) {
      reasons.push(`preserving existing scene asset ${existingId} unchanged`);
      return { kind: 'fallback', segmentIndex: need.segmentIndex, fallback: 'preserve-existing',
        existingAssetId: existingId, reasons, ranking };
    }
    reasons.push(`existing asset ${existingId} is not approved/licence-cleared, so it is not preserved`);
  }
  reasons.push('falling back to typography; no asset invented');
  return { kind: 'fallback', segmentIndex: need.segmentIndex, fallback: 'typography', reasons, ranking };
}

/**
 * Plan a whole sequence greedily in segment order, enforcing the
 * no-repeat cooldown across segments (default: an asset is used at
 * most once per plan; exhaustion falls back rather than repeating).
 */
export function planAssetSelection(
  needs: readonly AssetSegmentNeed[],
  candidates: readonly AssetCandidate[],
  options: AssetSelectionOptions = {},
): AssetSelectionPlan {
  const cooldown = options.repeatCooldownSegments ?? Number.POSITIVE_INFINITY;
  const lastUsedAt = new Map<string, number>();
  for (const id of options.usedAssetIds ?? []) lastUsedAt.set(id, -1);
  const decisions: AssetSelectionDecision[] = [];
  const usedAssetIds: string[] = [];
  let previousKind = options.previousKind;
  let excludedCount = 0;

  const ordered = [...needs].sort((a, b) => a.segmentIndex - b.segmentIndex);
  for (const need of ordered) {
    const blocked = [...lastUsedAt.entries()]
      .filter(([, at]) => need.segmentIndex - at <= cooldown)
      .map(([id]) => id);
    const decision = selectAssetForSegment(need, candidates,
      { ...options, usedAssetIds: blocked, previousKind });
    decisions.push(decision);
    excludedCount += decision.ranking.excluded.length;
    if (decision.kind === 'asset') {
      lastUsedAt.set(decision.assetId, need.segmentIndex);
      usedAssetIds.push(decision.assetId);
      const chosen = candidates.find(c => c.id?.trim() === decision.assetId);
      previousKind = chosen?.kind ?? chosen?.category ?? previousKind;
    }
  }

  return {
    version: 1, decisions, usedAssetIds,
    summary: {
      segments: decisions.length,
      selected: decisions.filter(d => d.kind === 'asset').length,
      preserveExisting: decisions.filter(d => d.kind === 'fallback' && d.fallback === 'preserve-existing').length,
      typography: decisions.filter(d => d.kind === 'fallback' && d.fallback === 'typography').length,
      excluded: excludedCount,
    },
  };
}
