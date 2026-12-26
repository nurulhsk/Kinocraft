import {buildPulseSourceGraph} from './pulseSourceGraph';
import { PULSE_DRAFT_CUT } from './pulseTransitionPolicy';
import {directPulseVectorScene, detectSceneSubjectsForDirector} from './pulseVectorForgeProducer';
import {titleMomentElements, type VectorPresentation} from './vectorDesignPrinciples';
import type {VectorStagingVariant} from './vectorPromptPlanner';
import {
  assignSemanticTokens, chooseContrastDirection, chooseSceneTemplate, motionDirection,
  textTierFor, typographyElementsForCaption,
  type ContrastDirection, type MotionDirection, type SceneTemplate, type TextTier,
} from './vectorSceneTemplates';

/**
 * PulseCut scene-decision intelligence (Phase 5): deterministic, offline,
 * no AI. Reads a whole script's meaning and feeling (ভাব) across captions —
 * narrative arc, topic continuity/shifts, emotional tone, rhetorical type,
 * concrete vs abstract — then decides per segment whether a scene is
 * needed, with which subjects/setting/mood/
 * transition, recording reasons so every decision is explainable.
 * Bengali/Hindi/English cues; Hindi strongest.
 */
export type PulseArcPhase = 'hook' | 'setup' | 'conflict' | 'turn' | 'resolution';
export type PulseTone = 'hope' | 'fear' | 'loss' | 'wonder' | 'anger' | 'relief' | 'neutral';
export type PulseRhetoric = 'question' | 'statistic' | 'quote' | 'example' | 'cause-effect' | 'comparison' | 'list' | 'warning' | 'call-to-action' | 'narration';
// Owner 2026-12-24: auto transitions never dissolve/wipe/zoom/blur.
export type PulseTransition = 'cut' | 'match-cut' | 'slide' | 'dip-black';

export interface PulseSegmentDecision {
  index: number;
  caption: string;
  arc: PulseArcPhase;
  tone: PulseTone;
  rhetoric: PulseRhetoric;
  concrete: boolean;
  topicShift: boolean;
  callback: boolean;
  sceneNeeded: boolean;
  mode: 'scene' | 'data-visual' | 'typography' | 'none';
  subjects: string[];
  variant: string;
  transition: PulseTransition;
  /** Phase 8 design principles, PulseCut-directed per segment. */
  staging: VectorStagingVariant;
  presentation: VectorPresentation;
  /** Fast explainer rhythm: hard cut / pop-in / graphic wipe timing. */
  rhythm: 'hard-cut' | 'pop-in' | 'graphic-wipe';
  /** Phase 9: template, typography tier (explicit-only, never burned into
   * the illustration), contrast direction, semantic tokens, motion. */
  template: SceneTemplate;
  textTier: TextTier;
  contrastDirection: ContrastDirection;
  semanticTokens: Record<string, string>;
  motion: MotionDirection;
  /** Source scene clock and measured visual beats, or explicit script-only estimate. */
  timing: { startSec: number; endSec: number; durationSec: number; visualBeatsSec: number[]; basis?:'scene-clock' };
  chapter?: string;
  callbackSceneIndex?: number;
  reasons: string[];
}

const TONE_CUES: {tone: PulseTone; rx: RegExp}[] = [
  {tone: 'fear', rx: /\b(fear|danger|threat|crisis|disaster|warning|destroy|collapse)\b|ভয়|বিপদ|সংকট|ধ্বংস|डर|खतरा|संकट|तबाही|dar|khatra/iu},
  {tone: 'loss', rx: /\b(lost|loss|death|died|gone|empty|grief|poverty|hunger)\b|হারিয়ে|মৃত্যু|শূন্য|দারিদ্র্য|ক্ষুধা|मौत|खो गया|गरीबी|भूख|maut|gareebi/iu},
  {tone: 'anger', rx: /\b(anger|injustice|protest|corrupt|unfair|rage)\b|রাগ|অন্যায়|প্রতিবাদ|দুর্নীতি|गुस्सा|अन्याय|भ्रष्टाचार|gussa|anyaay/iu},
  {tone: 'wonder', rx: /\b(wonder|amazing|incredible|miracle|discover|universe|mystery)\b|অবাক|আশ্চর্য|রহস্য|মহাবিশ্ব|हैरान|चमत्कार|रहस्य|ब्रह्मांड|hairan|rahasya/iu},
  {tone: 'hope', rx: /\b(hope|future|dream|possible|change|new beginning|grow)\b|আশা|ভবিষ্যৎ|স্বপ্ন|সম্ভব|उम्मीद|भविष्य|सपना|संभव|ummeed|bhavishya|sapna/iu},
  {tone: 'relief', rx: /\b(relief|saved|recovered|safe|finally|peace)\b|স্বস্তি|রক্ষা|নিরাপদ|শান্তি|राहत|बच गया|सुरक्षित|शांति|raahat|shanti/iu},
];
const RHETORIC_CUES: {type: PulseRhetoric; rx: RegExp}[] = [
  {type: 'question', rx: /\?|কেন|কীভাবে|क्यों|कैसे|क्या|kyon|kaise|kya\b/iu},
  {type: 'statistic', rx: /\d+\s*(%|percent|crore|lakh|million|billion)|শতাংশ|কোটি|লাখ|प्रतिशत|करोड़|लाख|pratishat|crore/iu},
  {type: 'quote', rx: /["“”]|বলেছেন|বললেন|कहा|कहते हैं|kaha\b/iu},
  {type: 'example', rx: /\b(for example|such as|imagine)\b|যেমন|ধরুন|उदाहरण|मान लीजिए|jaise|maan lijiye/iu},
  {type: 'cause-effect', rx: /\b(because|therefore|as a result|so that)\b|কারণ|তাই|ফলে|क्योंकि|इसलिए|नतीजा|kyonki|isliye/iu},
  {type: 'comparison', rx: /\b(than|compared|versus|vs|more than|less than)\b|চেয়ে|তুলনায়|से ज़्यादा|से कम|तुलना|se zyada/iu},
  {type: 'list', rx: /\b(first|second|third|finally)\b|প্রথম|দ্বিতীয়|তৃতীয়|पहला|दूसरा|तीसरा|pehla|doosra/iu},
  {type: 'warning', rx: /\b(beware|warning|danger|never|stop)\b|সাবধান|বিপদ|चेतावनी|खतरा|सावधान|savdhaan/iu},
  {type: 'call-to-action', rx: /\b(join|subscribe|act now|start today|share)\b|যোগ দিন|শুরু করুন|जुड़िए|शुरू कीजिए|judiye|shuru/iu},
];
const ABSTRACT_RX = /\b(freedom|justice|truth|power|money|time|love|fear|hope|system|society|future|history)\b|স্বাধীনতা|ন্যায়|সত্য|ক্ষমতা|টাকা|সময়|ভালোবাসা|সমাজ|আজাদি|न्याय|सच|ताकत|पैसा|समय|समाज|aazadi|paisa|samaj/iu;
const TURN_RX = /\b(but|however|yet|suddenly|until)\b|কিন্তু|তবু|হঠাৎ|लेकिन|मगर|अचानक|lekin|magar|achanak/iu;
const HOOK_RX = /\?|\b(imagine|what if|never|secret)\b|কল্পনা|রহস্য|कल्पना|सोचिए|रहस्य|sochiye/iu;

const CHAPTER_RX = /^(?:chapter|part|section)\s+\d+|^(?:अध्याय|भाग)\s*[\d०-९]+|^(?:অধ্যায়|পর্ব)\s*[\d০-৯]+/iu;
const estimateNarrationSec = (caption: string) =>
  Math.max(2.5, caption.trim().split(/\s+/).filter(Boolean).length / 2.4);

export interface PulseSourceClock {durationSec:number;visualBeatsSec:readonly number[]}
export function directPulseScript(captions: readonly string[],sourceClock?:readonly PulseSourceClock[],sourceDirected=false,sourceOnly=false): PulseSegmentDecision[] {
  if(sourceClock&&(sourceClock.length!==captions.length||sourceClock.some(t=>!Number.isFinite(t.durationSec)||t.durationSec<=0||t.visualBeatsSec.some(b=>!Number.isFinite(b)||b<0||b>=t.durationSec))))throw Error('PulseCut source clock does not match scenes.');
  const seenSubjects = new Map<string, number>();
  let previousMode: string | null = null;
  let previousSubjects: string[] = [];
  let semanticTokens: Record<string, string> = {};
  let clockSec = 0;
  let chapterCount = 0;
  return captions.map((caption, index) => {
    const reasons: string[] = [];
    const position = captions.length <= 1 ? 0 : index / (captions.length - 1);
    const tone = TONE_CUES.find(c => c.rx.test(caption))?.tone ?? 'neutral';
    const rhetoric = RHETORIC_CUES.find(c => c.rx.test(caption))?.type ?? 'narration';
    const subjects = sourceOnly?buildPulseSourceGraph(caption).nodes.map(n=>n.text.toLocaleLowerCase()):detectSceneSubjectsForDirector(caption,sourceDirected);
    const concrete = subjects.length > 0;
    const callback = subjects.some(s => seenSubjects.has(s) && index - (seenSubjects.get(s) ?? 0) > 1);
    const topicShift = index > 0 && subjects.length > 0 && previousSubjects.length > 0
      && !subjects.some(s => previousSubjects.includes(s));
    let arc: PulseArcPhase;
    if (index === 0 && (HOOK_RX.test(caption) || rhetoric === 'question')) { arc = 'hook'; reasons.push('opening question/hook cue'); }
    else if (TURN_RX.test(caption) && position > 0.3) { arc = 'turn'; reasons.push('contrast/turn cue in later script'); }
    else if (position >= 0.8 || rhetoric === 'call-to-action' || tone === 'relief' || tone === 'hope' && position > 0.6) { arc = 'resolution'; reasons.push('closing position or hopeful/relief tone'); }
    else if (tone === 'fear' || tone === 'loss' || tone === 'anger' || rhetoric === 'warning') { arc = 'conflict'; reasons.push(tone + ' tone / warning rhetoric'); }
    else { arc = position < 0.35 ? 'setup' : 'conflict'; reasons.push('script position ' + Math.round(position * 100) + '%'); }
    if (tone !== 'neutral') reasons.push('tone: ' + tone);
    if (rhetoric !== 'narration') reasons.push('rhetoric: ' + rhetoric);
    if (topicShift) reasons.push('topic shift from previous segment');
    if (callback) reasons.push('callback to earlier subject');
    if (!concrete && ABSTRACT_RX.test(caption)) reasons.push('abstract line: metaphor/typography treatment');

    // Phase 7 (owner): card/floating presentation is forgotten — a full
    // staged scene is the presentation. Variety comes from subject, setting,
    // mood and transition, never from card modes.
    let mode: PulseSegmentDecision['mode'];
    if (rhetoric === 'statistic') { mode = 'data-visual'; reasons.push('statistic needs data visual, not a scene'); }
    else if (rhetoric === 'question' && arc === 'hook' && !concrete) { mode = 'typography'; reasons.push('hook question lands as typography moment'); }
    else if (!concrete) { mode = ABSTRACT_RX.test(caption) ? 'typography' : 'none'; reasons.push('no concrete subject detected'); }
    else { mode = 'scene'; reasons.push(subjects.length + ' concrete subject(s): full staged scene'); }
    if (mode === previousMode && index >= 2 && mode === 'scene') {
      reasons.push('same presentation as previous segment: vary grounded composition or mood, not transitions');
    }
    const variant = tone === 'fear' || tone === 'loss' ? 'night'
      : tone === 'hope' || tone === 'relief' ? 'sunset'
      : tone === 'wonder' ? 'festive' : 'day';
    const transition: PulseTransition = PULSE_DRAFT_CUT.transition;
    reasons.push('transition: clean cut pending verified source/audio boundary');
    // Phase 8/9 principles. Owner correction: no speech-bubble/caption text
    // in illustrations — dialogue is a staged scene, typography is separate.
    const choice = chooseSceneTemplate(caption);
    const template = choice.template;
    const presentation: VectorPresentation = mode === 'typography' ? 'title'
      : template === 'data-diagram' || rhetoric === 'statistic' ? 'diagram'
      : /\b(app|screen|data|notification)\b|অ্যাপ|ऐप|डेटा/iu.test(caption) ? 'screen'
      : 'scene';
    const staging: VectorStagingVariant = template === 'metaphor-prop' ? 'scale-contrast'
      : rhetoric === 'comparison' && subjects.length >= 2 ? 'scale-contrast'
      : (arc === 'turn' || template === 'dialogue') && subjects.length >= 2 ? 'thirds'
      : 'balanced';
    const rhythm = presentation !== 'scene' ? 'pop-in' as const : 'hard-cut' as const;
    reasons.push('presentation: ' + presentation + ', staging: ' + staging + ', rhythm: ' + rhythm);
    // Phase 9: semantic tokens consistent across the script, contrast
    // direction alternating by template/index, motion + rhythm timing.
    semanticTokens = assignSemanticTokens(subjects, semanticTokens);
    const contrast = chooseContrastDirection({
      template, mapStyle: choice.mapStyle, sceneIndex: index, caption, staging});
    const clock=sourceClock?.[index];
    const durationSec=clock?.durationSec??Number(estimateNarrationSec(caption).toFixed(2));
    const visualBeatsSec:number[]=clock?[...new Set(clock.visualBeatsSec.map(b=>Number(b.toFixed(6))))].sort((a,b)=>a-b):[];
    if(!clock)for(let beat=0;beat<durationSec;beat+=3.5)visualBeatsSec.push(Number(beat.toFixed(2)));
    const precision=clock?6:2;
    const timing:PulseSegmentDecision['timing']={
      startSec:Number(clockSec.toFixed(precision)),
      endSec:Number((clockSec+durationSec).toFixed(precision)),
      durationSec,visualBeatsSec,...(clock?{basis:'scene-clock' as const}:{}),
    };
    clockSec += durationSec;
    let chapter: string | undefined;
    if (CHAPTER_RX.test(caption.trim())) chapter = caption.trim().split(/[।.!?\n]/)[0].slice(0, 60);
    else if (index === 0) chapter = 'Chapter 1';
    else if (topicShift && index / Math.max(1, captions.length - 1) > 0.25) {
      chapterCount++;
      chapter = 'Chapter ' + (chapterCount + 1);
    }
    if (chapter) reasons.push('chapter marker: ' + chapter);
    const callbackSubject = callback
      ? subjects.find(subject => seenSubjects.has(subject) && index - (seenSubjects.get(subject) ?? 0) > 1)
      : undefined;
    const callbackSceneIndex = callbackSubject !== undefined ? seenSubjects.get(callbackSubject) : undefined;
    const motion = motionDirection({
      template, durationSec, sceneIndex: index, topicShift,
      callbackSceneIndex, callbackSubjects: callbackSubject ? [callbackSubject] : undefined});
    reasons.push('template: ' + template + ' (' + choice.reason + '), contrast: ' + contrast.direction);
    const decision: PulseSegmentDecision = {
      index, caption, arc, tone, rhetoric, concrete, topicShift, callback,
      sceneNeeded: mode !== 'none', mode, subjects, variant, transition, staging, presentation, rhythm,
      template, textTier: textTierFor(choice, caption), contrastDirection: contrast.direction,
      semanticTokens: {...semanticTokens}, motion, timing,
      ...(chapter ? {chapter} : {}),
      ...(callbackSceneIndex !== undefined ? {callbackSceneIndex} : {}),
      reasons: reasons.filter(Boolean),
    };
    for (const s of subjects) if (!seenSubjects.has(s)) seenSubjects.set(s, index);
    previousMode = mode; previousSubjects = subjects;
    return decision;
  });
}

/** Execute decisions: render scene productions where the mode needs one.
 * Typography (title/data pill/kinetic/date/source) is a separate function,
 * produced only when explicitly requested via options.typography — never
 * burned into illustration scenes by default (owner correction). */
export function executePulseScript(
  captions: readonly string[], durationSec = 6, options: {typography?: boolean} = {},
) {
  let previousSceneSignature: string | undefined;
  return directPulseScript(captions).map(decision => {
    let production: unknown = null;
    if (decision.mode === 'scene' || decision.template !== 'scene') {
      production = directPulseVectorScene({
        caption: decision.caption, durationSec,
        staging: decision.staging, presentation: decision.presentation,
        template: decision.template, contrastDirection: decision.contrastDirection,
        semanticTokens: decision.semanticTokens, sceneIndex: decision.index,
        callbackSceneIndex: decision.callbackSceneIndex, topicShift: decision.topicShift,
        previousSceneSignature,
        motifSubjects: decision.callback ? decision.subjects : undefined,
      });
      const produced = production as { intelligence?: { variety?: { signature?: string } } } | null;
      if (produced?.intelligence?.variety?.signature) previousSceneSignature = produced.intelligence.variety.signature;
    }
    const typography = options.typography
      ? (decision.presentation === 'title'
        ? {tier: 'kinetic' as const, elements: titleMomentElements(decision.caption,
          {x: 0, y: 0, width: 100, height: 100}, 'pulse-title-' + decision.index, 0)}
        : typographyElementsForCaption(decision.caption,
          {x: 0, y: 0, width: 100, height: 100}, 'pulse-type-' + decision.index, 0))
      : null;
    return {...decision, production, typography};
  });
}
