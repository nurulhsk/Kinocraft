import { parseNarratedComparison, type NarratedComparison } from './narratedComparison';
import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';
import { GEO_BOUNDARIES } from '../data/geoBoundaries';

/** Literal country names in the caption (audit 2026-12-23): the brain's
 * "places" are generic nouns (map/river/home), which GeoMotion rightly
 * rejects as unknown countries — so geography never showed. */
// Exact named-country aliases for an explicitly narrated local-language map;
// no inferred places, routes, or geocoding.
const mapAliases:Readonly<Record<string,string>>={
 'ভারত':'India','ভারতের':'India','জাপান':'Japan','জাপানের':'Japan','বাংলাদেশ':'Bangladesh','বাংলাদেশের':'Bangladesh',
 'চীন':'China','চীনের':'China','নেপাল':'Nepal','নেপালের':'Nepal','ভুটান':'Bhutan','ভুটানের':'Bhutan',
 'भारत':'India','जापान':'Japan','बांग्लादेश':'Bangladesh','चीन':'China','नेपाल':'Nepal','भूटान':'Bhutan',
};
export function literalLocalizedMapCountries(caption:string):string[]{
 const text=caption.trim().replace(/[।.!]$/u,'');
 const match=text.match(/^(.+?)\s+মানচিত্র$/u)||text.match(/^মানচিত্র\s*[:：]\s*(.+)$/u)||
  text.match(/^(.+?)\s+(?:का|की|के)\s+नक्शा$/u)||text.match(/^नक्शा\s*[:：]\s*(.+)$/u);
 if(!match)return [];
 const tokens=match[1].split(/\s+(?:ও|এবং|और)\s+|[,،]/u).map(t=>t.trim());
 const places=tokens.map(t=>mapAliases[t]);
 if(!places.length||places.length>6||places.some(p=>!p)||new Set(places).size!==places.length||
  places.some(p=>!GEO_BOUNDARIES.some(([name])=>name===p)))return [];
 return places;
}
export function countriesInCaption(caption: string): string[] {
 const localized=literalLocalizedMapCountries(caption);if(localized.length)return localized;
  const found: string[] = [];
  for (const [name] of GEO_BOUNDARIES) {
    if (name.length < 4) continue;
    const rx = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (rx.test(caption) && !found.includes(name)) found.push(name);
  }
  return found.slice(0, 8);
}

/** Evidence autonomous intelligence (2026-12-22 sequence).
 * HARD RULE: only numbers/places literally in narration; nothing invented. */
export interface EvidenceSegmentPlan {
  segmentIndex: number;
  kind: 'stat-callout' | 'compare' | 'share' | 'trend' | 'geo-highlight' | 'none';
  literalNumbers: string[];
  comparison?: NarratedComparison;
  literalPlaces: string[];
  axisHonest: boolean;
  highlight: 'max' | 'narrated' | 'none';
  buildOrder: 'narration' | 'ascending' | 'descending';
  reasons: string[];
}
export interface EvidencePlan { version: 1; segments: EvidenceSegmentPlan[]; qc: { checked: number; repairs: string[] } }

export function decideSegmentEvidence(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): EvidenceSegmentPlan {
  const comparison = parseNarratedComparison(d.caption);
  const numbers = comparison ? comparison.items.map(item=>item.literal) : brain?.numbers ?? [];
  const countries = countriesInCaption(d.caption);
  // Geography earns a map only with a geographic cue or 2+ countries;
  // a story merely naming one country keeps its illustration.
  const geoCue = /\b(map|country|countries|border|route|journey|travel|across|trade|between)\b|মানচিত্র|देश|नक्शा/iu.test(d.caption);
  const places = countries.length && (geoCue || countries.length >= 2) ? countries : [];
  const kind: EvidenceSegmentPlan['kind'] =
    comparison ? 'compare'
    : places.length && !numbers.length ? 'geo-highlight'
    : numbers.length >= 3 && d.rhetoric === 'comparison' ? 'compare'
    : numbers.length >= 3 ? 'trend'
    : numbers.length >= 1 ? 'stat-callout' : 'none';
  return {
    segmentIndex: d.index, kind,
    literalNumbers: numbers, literalPlaces: places, ...(comparison ? {comparison} : {}),
    axisHonest: true,
    highlight: numbers.length ? 'narrated' : 'none',
    buildOrder: 'narration',
    reasons: [kind === 'none' ? 'no literal data: nothing invented' : `${kind} from ${numbers.length} literal number(s), ${places.length} place(s)`],
  };
}
export function planAutonomousEvidence(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): EvidencePlan {
  const segments = decisions.map(d => decideSegmentEvidence(d, brainSegments[d.index]));
  return { version: 1, segments, qc: { checked: segments.length, repairs: [] } };
}
