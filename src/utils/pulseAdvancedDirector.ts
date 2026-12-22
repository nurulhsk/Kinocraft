import type { PulseSegmentDecision } from './pulseSceneDirector';

/**
 * PulseCut most-advanced autonomous decision layer (owner order
 * 2026-12-22: first upgrade PulseCut, to the most advanced level).
 *
 * Deterministic, offline, no external AI (only inbuilt Whisper is
 * upstream). This layer reads the WHOLE script before any engine is
 * instructed: narrative/emotion/energy journey, pacing, emphasis,
 * literal-vs-metaphor, confidence/ambiguity, motif recurrence,
 * variety, retention beats, and a self-check QC pass that repairs
 * weak decisions before execution. It removes nothing inbuilt: it
 * only enriches instructions the existing contract already emits,
 * manual overrides still win, narration timing is never changed.
 */
export type PulseLanguage = 'bengali' | 'hindi' | 'english' | 'mixed' | 'unknown';
export interface PulseSegmentBrain {
  index: number;
  language: PulseLanguage;
  emotionIntensity: number; // 0..1
  energy: number; // 0..1, smoothed across neighbours
  pacing: 'slow' | 'measured' | 'brisk' | 'rapid';
  emphasis: string[];
  numbers: string[];
  places: string[];
  people: string[];
  actions: string[];
  literalness: 'literal' | 'metaphor' | 'mixed';
  confidence: number; // 0..1
  clarifyNeeded: boolean;
  clarifyReason?: string;
  motif?: string;
  retentionBeat: 'hook' | 'pattern-interrupt' | 'payoff' | 'open-loop' | 'breath' | 'none';
  cameraMove: 'push-in' | 'pull-back' | 'pan-follow' | 'static-hold' | 'gentle-drift' | 'match-move';
  musicIntensity: number; // 0..1
  captionEmphasis: 'word-pop' | 'line-hold' | 'number-pop' | 'quiet';
  gradeArcPosition: number; // 0..1 across whole video
  varietyKey: string;
  repairs: string[];
}
export interface PulseBrainPlan {
  version: 1;
  segments: PulseSegmentBrain[];
  wholeVideo: {
    dominantLanguage: PulseLanguage;
    energyCurve: number[];
    emotionJourney: string[];
    motifs: { motif: string; segments: number[] }[];
    chapters: { segmentIndex: number; title: string }[];
    hookStrength: number;
    ending: 'call-to-action' | 'payoff' | 'open-loop' | 'quiet-close';
    varietyScore: number; // 0..1
    qc: { checked: number; repairs: string[]; clarifications: string[] };
  };
}

const BN = /[\u0980-\u09FF]/, HI = /[\u0900-\u097F]/, EN = /[A-Za-z]/;
export function detectPulseLanguage(text: string): PulseLanguage {
  const cleaned = text.replace(/[।॥]/g, ''); // danda is shared bn/hi punctuation
  const bn = BN.test(cleaned), hi = HI.test(cleaned), en = EN.test(cleaned);
  const n = [bn, hi, en].filter(Boolean).length;
  if (n > 1) return 'mixed';
  return bn ? 'bengali' : hi ? 'hindi' : en ? 'english' : 'unknown';
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v.toFixed(3))));
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean);
const NUM_RX = /[\d০-৯०-९]+(?:[.,][\d০-৯०-९]+)?\s*(?:%|percent|crore|lakh|million|billion|শতাংশ|কোটি|লাখ|प्रतिशत|करोड़|लाख)?/giu;
const PLACE_RX = /\b(village|river|city|country|border|map|sea|mountain|field|home|school|market)\b|গ্রাম|নদী|শহর|দেশ|মানচিত্র|সমুদ্র|পাহাড়|মাঠ|বাড়ি|गाँव|नदी|शहर|देश|नक्शा|समुद्र|पहाड़|खेत|घर/giu;
const PEOPLE_RX = /\b(farmer|mother|father|child|children|woman|man|people|teacher|fisherman|girl|boy)\b|কৃষক|বাবা|শিশু|মহিলা|মানুষ|শিক্ষক|জেলে|किसान|पिता|बच्चा|महिला|लोग|शिक्षक/giu;
const ACTION_RX = /\b(run|build|grow|destroy|save|watch|celebrate|rise|fall|return|fight|learn|work)\w*\b|দৌড়|বানায়|বাড়ে|ধ্বংস|বাঁচায়|দেখে|ফিরে|बनाया|बढ़ा|बचाया|देखा|लौटा|सीखा/giu;
const METAPHOR_RX = /\b(like a|as if|heart of|sea of|mountain of|light in the dark|seed of)\b|যেন|মতো|হৃদয়|अंधेरे में रोशनी|जैसे|मानो/iu;
const EMPHASIS_RX = /\b(never|always|first|finally|suddenly|secret|truth|must|only|every|no one)\b|কখনো|সবসময়|প্রথম|অবশেষে|হঠাৎ|রহস্য|সত্য|कभी नहीं|हमेशा|पहला|आख़िर|अचानक|रहस्य|सच/giu;
const AMBIGUOUS_RX = /^\s*(it|this|that|they|he|she)\b|^\s*(এটা|সেটা|তারা|সে)\b|^\s*(यह|वह|वे|उसने)\b/iu;

export function analyzePulseScript(
  decisions: readonly PulseSegmentDecision[],
): PulseBrainPlan {
  const n = decisions.length;
  const motifMap = new Map<string, number[]>();
  for (const d of decisions) for (const s of d.subjects) {
    motifMap.set(s, [...(motifMap.get(s) ?? []), d.index]);
  }
  const motifs = [...motifMap.entries()]
    .filter(([, segs]) => segs.length > 1)
    .map(([motif, segments]) => ({ motif, segments }));

  const rawEnergy = decisions.map(d => {
    const w = words(d.caption).length;
    const toneBoost = { fear: .25, anger: .3, wonder: .2, hope: .15, loss: -.1, relief: -.05, neutral: 0 }[d.tone];
    const rhetoricBoost = d.rhetoric === 'question' || d.rhetoric === 'warning' ? .15
      : d.rhetoric === 'statistic' ? .1 : 0;
    return clamp01(.35 + toneBoost + rhetoricBoost + Math.min(.2, w / 80)
      + (d.arc === 'turn' || d.arc === 'hook' ? .15 : 0));
  });
  const energyCurve = rawEnergy.map((e, i) => clamp01(
    (rawEnergy[i - 1] ?? e) * .25 + e * .5 + (rawEnergy[i + 1] ?? e) * .25));

  const repairsAll: string[] = [];
  const clarifications: string[] = [];
  let previousVariety = '';
  let sameVarietyRun = 0;
  let segmentsSinceBeat = 0;

  const segments: PulseSegmentBrain[] = decisions.map((d, i) => {
    const text = d.caption;
    const w = words(text);
    const numbers = [...text.matchAll(NUM_RX)].map(m => m[0].trim()).filter(Boolean);
    const places = [...new Set([...text.matchAll(PLACE_RX)].map(m => m[0].toLowerCase()))];
    const people = [...new Set([...text.matchAll(PEOPLE_RX)].map(m => m[0].toLowerCase()))];
    const actions = [...new Set([...text.matchAll(ACTION_RX)].map(m => m[0].toLowerCase()))];
    const emphasis = [...new Set([
      ...numbers,
      ...[...text.matchAll(EMPHASIS_RX)].map(m => m[0]),
      ...w.filter(x => x.length > 2 && x === x.toUpperCase() && EN.test(x)),
    ])].slice(0, 5);
    const metaphor = METAPHOR_RX.test(text);
    const literalness = metaphor && d.concrete ? 'mixed' : metaphor ? 'metaphor' : 'literal';
    // Confidence: concrete subjects / literal numbers / clear rhetoric
    // raise it; pronoun-led, subjectless, metaphor-only lines lower it.
    let confidence = .55
      + (d.concrete ? .25 : 0) + (numbers.length ? .1 : 0)
      + (d.rhetoric !== 'narration' ? .05 : 0)
      - (AMBIGUOUS_RX.test(text) && !d.concrete ? .3 : 0)
      - (!d.concrete && literalness === 'metaphor' ? .15 : 0)
      - (w.length <= 2 ? .2 : 0);
    confidence = clamp01(confidence);
    const clarifyNeeded = confidence < .45;
    const clarifyReason = clarifyNeeded
      ? 'ambiguous line: no concrete subject to stage honestly; preserve existing / approved asset, do not invent'
      : undefined;
    if (clarifyNeeded) clarifications.push(`segment ${i}: ${clarifyReason}`);

    const energy = energyCurve[i];
    const pacing = w.length <= 5 ? 'slow' : w.length <= 10 ? 'measured'
      : w.length <= 16 ? 'brisk' : 'rapid';
    const motif = d.subjects.find(s => (motifMap.get(s)?.length ?? 0) > 1);
    let retentionBeat: PulseSegmentBrain['retentionBeat'] =
      i === 0 ? 'hook'
      : d.arc === 'turn' ? 'pattern-interrupt'
      : d.arc === 'resolution' ? 'payoff'
      : d.rhetoric === 'question' ? 'open-loop'
      : energy < .35 ? 'breath' : 'none';
    segmentsSinceBeat = retentionBeat === 'none' ? segmentsSinceBeat + 1 : 0;
    const repairs: string[] = [];
    if (segmentsSinceBeat >= 3 && i < n - 1) {
      retentionBeat = 'pattern-interrupt';
      segmentsSinceBeat = 0;
      repairs.push('QC: 3 segments without a retention beat; added pattern-interrupt');
    }
    // Variety: same mode+template+transition three times reads as a
    // repeated scene; repair camera/music instead of changing design.
    const varietyKey = `${d.mode}:${d.template}:${d.transition}`;
    sameVarietyRun = varietyKey === previousVariety ? sameVarietyRun + 1 : 0;
    previousVariety = varietyKey;
    let cameraMove: PulseSegmentBrain['cameraMove'] =
      d.arc === 'turn' ? 'push-in'
      : d.callback ? 'match-move'
      : actions.length ? 'pan-follow'
      : d.arc === 'resolution' ? 'pull-back'
      : energy < .35 ? 'static-hold' : 'gentle-drift';
    if (sameVarietyRun >= 2) {
      cameraMove = cameraMove === 'push-in' ? 'pan-follow' : 'push-in';
      repairs.push('QC: repeated scene presentation; varied camera move, design unchanged');
    }
    if (d.rhetoric === 'statistic' && !numbers.length) {
      repairs.push('QC: statistic rhetoric without a literal number; evidence must not invent data');
    }
    if (text.length > 140) repairs.push('QC: long caption; caption emphasis holds line, timing unchanged');
    repairsAll.push(...repairs.map(r => `segment ${i}: ${r}`));

    return {
      index: i,
      language: detectPulseLanguage(text),
      emotionIntensity: clamp01(energy * .8 + (d.tone === 'neutral' ? 0 : .2)),
      energy, pacing, emphasis, numbers, places, people, actions,
      literalness, confidence, clarifyNeeded,
      ...(clarifyReason ? { clarifyReason } : {}),
      ...(motif ? { motif } : {}),
      retentionBeat, cameraMove,
      musicIntensity: clamp01(.25 + energy * .65),
      captionEmphasis: numbers.length ? 'number-pop'
        : emphasis.length ? 'word-pop' : energy < .35 ? 'quiet' : 'line-hold',
      gradeArcPosition: n <= 1 ? 0 : clamp01(i / (n - 1)),
      varietyKey, repairs,
    };
  });

  const langs = segments.map(s => s.language).filter(l => l !== 'unknown');
  const dominantLanguage = (['bengali', 'hindi', 'english', 'mixed'] as PulseLanguage[])
    .sort((a, b) => langs.filter(l => l === b).length - langs.filter(l => l === a).length)[0] ?? 'unknown';
  const uniqueVariety = new Set(segments.map(s => s.varietyKey)).size;
  const last = decisions[n - 1];
  return {
    version: 1, segments,
    wholeVideo: {
      dominantLanguage, energyCurve,
      emotionJourney: decisions.map(d => `${d.arc}/${d.tone}`),
      motifs,
      chapters: decisions.filter(d => d.chapter)
        .map(d => ({ segmentIndex: d.index, title: d.chapter! })),
      hookStrength: segments[0]
        ? clamp01(segments[0].energy * .6 + (decisions[0].rhetoric === 'question' ? .3 : .1)
          + (segments[0].emphasis.length ? .1 : 0)) : 0,
      ending: last?.rhetoric === 'call-to-action' ? 'call-to-action'
        : last?.arc === 'resolution' ? 'payoff'
        : last?.rhetoric === 'question' ? 'open-loop' : 'quiet-close',
      varietyScore: n ? clamp01(uniqueVariety / n + .3) : 0,
      qc: { checked: n, repairs: repairsAll, clarifications },
    },
  };
}
