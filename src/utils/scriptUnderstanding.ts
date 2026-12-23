/**
 * Rule-based script understanding — PulseCut intelligence WITHOUT an
 * AI model (owner, 2026-12-22: "Can you make it without ai model").
 *
 * Rule path understands on its own: whole-script
 * thesis, emotion arc (valence/arousal, negation-aware), entity and
 * pronoun tracking, discourse relations, metaphor/idiom plain
 * meaning, negation scope, rhetorical devices, story-world
 * continuity. This module fuses those analyses into one direction
 * per scene — same shape the model produced (meaning, emotion,
 * intention, subject, action/secondary/relation, setting, style,
 * camera) — instantly, offline,
 * no download, no GPU, deterministic.
 */
import { analyzeIntention } from './sentenceIntention';
import { analyzeEmotionArc, type EmotionArcSummary } from './scriptEmotion';
import { analyzeDiscourse, type DiscourseRelation } from './scriptDiscourse';
import { analyzeWorld } from './sentenceWorld';
import { styleForScript, styleForScene } from './sentenceStyle';
import { analyzeSemantics, type SentenceSemantics } from './scriptSemantics';
import { analyzeFineEmotion, type FineEmotion } from './emotionDirection';
import { directShots, type ShotDirection } from './shotDirection';
import { checkScenes, type SceneCheck } from './sceneSelfCheck';
export type LocalCamera='slide-down'|'zoom-in'|'zoom-out'|'slide-side'|'locked';
export interface LocalSceneDirection{index:number;meaning:string;emotion:string;intention:string;subject:string;action?:string;secondary?:string;relation?:string;setting:string;style:string;camera:LocalCamera}

export interface RuleSceneDirection extends LocalSceneDirection {
  /** Discourse link to neighbouring sentences — NOT the proposition
   *  relation (subject relation secondary) on the base direction. */
  discourseRelation: DiscourseRelation;
  valence: number;
  arousal: number;
  /** Deeper semantics: roles, time, comparison, numbers, irony… */
  semantics: SentenceSemantics;
  /** Mixed emotion, cause, intensity curve, colour/motion hints. */
  fineEmotion: FineEmotion;
  /** Shot choice + continuity + motif recurrence. */
  shot: ShotDirection;
  /** Self-check vs sentence meaning; repairs already applied. */
  check: SceneCheck;
  /** Why this direction — explainable, no black box. */
  reasons: string[];
}

export interface ScriptUnderstanding {
  thesis: string;
  topicLabel: string;
  emotionArc: EmotionArcSummary;
  world: string | null;
  directions: RuleSceneDirection[];
}

const RELATION_MEANING: Record<DiscourseRelation, string> = {
  opening: 'opens the story',
  continuation: 'continues the same thread',
  cause: 'shows the cause or its effect',
  contrast: 'turns against what came before',
  example: 'gives a concrete example',
  conclusion: 'lands the main point',
  'question-answer': 'answers the question raised',
  elaboration: 'deepens the previous point',
  sequence: 'moves the journey one step on',
  'turning-point': 'is the turning point',
};

function cameraFor(
  intention: string, relation: DiscourseRelation,
  valence: number, arousal: number, isTurning: boolean, world: string | null,
): LocalCamera {
  // Camera restraint: locked unless meaning earns a move. The ~1/3
  // budget pass in pulseSceneApply restrains further.
  if (world && (relation === 'sequence' || relation === 'continuation')) return 'slide-down';
  if (intention === 'reveal' || isTurning) return 'zoom-in';
  if (intention === 'conclusion' || relation === 'conclusion') return 'zoom-out';
  if (intention === 'contrast' || relation === 'contrast') return 'slide-side';
  if (intention === 'warning' && arousal > 0.55) return 'zoom-in';
  if (valence < -0.45 && arousal > 0.6) return 'zoom-in';
  return 'locked';
}

export function understandScript(captions: readonly string[]): ScriptUnderstanding {
  const texts = captions.map(c => c.trim()).filter(Boolean);
  const emotion = analyzeEmotionArc(texts);
  const discourse = analyzeDiscourse(texts);
  const world = analyzeWorld(texts);
  const baseStyle = styleForScript(texts.length ? texts : ['']);
  const turning = new Set(emotion.arc.turningPoints.map(t => t.index));
  const entityLabel = new Map(discourse.entities.map(e => [e.id, e.label]));
  const semantics = analyzeSemantics(texts);
  const fineEmotions = analyzeFineEmotion(texts);
  const intentions = texts.map((text, i) => analyzeIntention(text, { captions: texts, index: i }));
  const shots = directShots(texts, intentions.map((it, i) => ({
    intention: it.intention,
    emotion: fineEmotions[i]?.primary,
    intensity: fineEmotions[i]?.intensity,
  })));

  const draft = texts.map((text, i) => {
    const intention = intentions[i];
    const sem = semantics[i];
    const fine = fineEmotions[i];
    const shot = shots[i];
    const emo = emotion.sentences[i];
    const disc = discourse.sentences.find(s => s.captionIndex === i) ?? discourse.sentences[i];
    const reasons: string[] = [];

    // Subject: metaphor plain meaning > resolved pronoun entity >
    // tracked subject entity > focus clause. Negated span never hero.
    const metaphor = disc?.metaphors[0];
    const pronounEntity = disc?.pronounResolutions.find(p => p.entityLabel)?.entityLabel;
    const subjectEntity = disc?.subjectEntityId ? entityLabel.get(disc.subjectEntityId) : undefined;
    let subject: string;
    if (metaphor) {
      subject = metaphor.intendedVisual || metaphor.subject || intention.focusText;
      reasons.push(`metaphor "${metaphor.text}" means: ${metaphor.plainMeaning}`);
    } else if (/^(it|they|he|she|this|that)\b/i.test(text) && pronounEntity) {
      subject = `${pronounEntity} — ${intention.focusText}`;
      reasons.push(`pronoun resolved to ${pronounEntity}`);
    } else if ((intention.focusText || '').trim().length < 12) {
      // Pronoun/short focus ("It is not one big purchase..."): the
      // affirmed clause + tracked entity carry the meaning.
      subject = [subjectEntity, disc?.negations[0]?.affirmedSpan, text].filter(Boolean).join(' — ');
      reasons.push('short focus expanded with affirmed clause');
    } else {
      subject = intention.focusText || text;
      if (subjectEntity) reasons.push(`tracked subject: ${subjectEntity}`);
    }
    if (intention.negatedText) reasons.push(`negated, not drawn as hero: ${intention.negatedText}`);
    if (disc?.negations[0]?.affirmedSpan) reasons.push(`affirmed: ${disc.negations[0].affirmedSpan}`);

    const relation = disc?.relation ?? 'continuation';
    reasons.push(`relation: ${relation}`);
    if (turning.has(i)) reasons.push('emotion turning point');
    if (emo?.carriedOver) reasons.push('emotion carried from previous line');

    // Deeper semantics drive the visual, not just the label:
    // irony is drawn as its intended meaning, comparison as two
    // sides at scale, numbers as a detail the eye can read, goal/
    // conflict as wanting vs blocked, payoff recalls its setup.
    if (sem?.irony?.isIrony) {
      reasons.push(`irony "${sem.irony.cue}": literal praise, intended: ${sem.irony.intended}`);
      subject = `${subject} — shown as it really is: ${sem.irony.intended}`;
    }
    if (sem?.agent && sem?.action) {
      reasons.push(`who does what: ${sem.agent} ${sem.action}${sem.patient ? ` → ${sem.patient}` : ''}`);
    }
    if (sem?.comparison) reasons.push(`comparison ${sem.comparison.type}: ${sem.comparison.smaller ?? '?'} vs ${sem.comparison.bigger ?? '?'}`);
    for (const n of sem?.numbers ?? []) reasons.push(`number ${n.raw}: ${n.meaning}`);
    if (sem?.place || sem?.timeGround) reasons.push(`grounded: ${[sem.place, sem.timeGround].filter(Boolean).join(', ')}`);
    if (sem?.goal) reasons.push(`goal: ${sem.goal}`);
    if (sem?.conflict) reasons.push(`conflict: ${sem.conflict}`);
    if (sem?.foreshadowOf != null) reasons.push(`foreshadows scene ${sem.foreshadowOf + 1}`);
    if (sem?.payoffOf != null) reasons.push(`payoff of scene ${sem.payoffOf + 1} — recall its visual`);
    if (sem?.questionType) reasons.push(`question type: ${sem.questionType}`);
    if (sem?.implied) reasons.push(`implied: ${sem.implied}`);
    if (fine?.mixed) reasons.push(`mixed emotion: ${fine.primary}+${fine.secondary}`);
    if (fine?.cause) reasons.push(`emotion cause: ${fine.cause}`);
    if (fine) reasons.push(`intensity ${fine.intensity.toFixed(2)} → ${fine.colourHint}; ${fine.motionHint}`);
    if (shot) {
      reasons.push(`shot: ${shot.shot} — ${shot.reason}`);
      if (shot.motif) reasons.push(`motif ${shot.motif.name} #${shot.motif.occurrence}: ${shot.motif.variation}`);
      if (shot.continuity.keepFromPrevious) reasons.push('continuity kept from previous scene');
    }

    const style = styleForScene(baseStyle, intention.intention);
    const setting = world.world
      ? `${world.world} world, continuous journey`
      : sem?.place
        ? `${sem.place}${sem.timeGround ? `, ${sem.timeGround}` : ''}`
        : style.settings[i % style.settings.length];

    // Strong raw signal beats carryover smoothing (heart sank after
    // a loving line is sorrow, not love).
    let emotionLabel: string = emo?.emotion ?? intention.tone;
    let valence = emo?.valence ?? 0;
    if (emo && emo.rawValence < -0.25 && valence > 0) { emotionLabel = 'sorrow'; valence = emo.rawValence * 0.8; }
    if (emo && emo.rawValence > 0.35 && valence < 0) { emotionLabel = 'hope'; valence = emo.rawValence * 0.8; }

    // Fine emotion wins when mixed or intense; intensity curve can
    // earn a camera move, restraint still applies downstream.
    if (fine?.mixed && fine.secondary) emotionLabel = `${fine.primary}+${fine.secondary}`;
    else if (fine && fine.intensity >= 0.65) emotionLabel = fine.primary;
    let camera = cameraFor(intention.intention, relation, emo?.valence ?? 0, emo?.arousal ?? 0, turning.has(i), world.world);
    if (camera === 'locked' && fine && fine.intensity >= 0.75 && fine.cameraHint !== 'locked') {
      camera = fine.cameraHint as LocalCamera;
      reasons.push(`camera earned by emotion intensity: ${camera}`);
    }

    return {
      index: i,
      meaning: `${RELATION_MEANING[relation]}: ${sem?.irony?.isIrony ? sem.irony.intended : metaphor ? metaphor.plainMeaning : (intention.focusText.trim().length >= 12 ? intention.focusText : subject)}`,
      emotion: emotionLabel,
      intention: intention.intention,
      subject: subject.slice(0, 160),
      // Proposition (rule path): verb from semantics when found;
      // secondary/relation stay empty rather than inventing a link
      // the rules cannot phrase — patient/comparison detail already
      // rides in semantics + reasons for the composition step.
      action: sem?.action && sem.action !== 'be' ? sem.action : '',
      secondary: '',
      relation: '',
      setting,
      style: style.id,
      camera,
      discourseRelation: relation,
      valence,
      arousal: emo?.arousal ?? 0,
      semantics: sem,
      fineEmotion: fine,
      shot,
      reasons,
    };
  });

  // Self-check every scene against its sentence meaning and apply
  // repairs automatically (negated hero, unearned camera, generic
  // subject) before any illustration is built.
  const checks = checkScenes(draft.map((d, i) => ({
    index: i, caption: texts[i], meaning: d.meaning, subject: d.subject,
    emotion: d.emotion, intention: d.intention, setting: d.setting, camera: d.camera,
  })));
  const directions: RuleSceneDirection[] = draft.map((d, i) => {
    const check = checks[i];
    const reasons = [...d.reasons, `self-check ${check.verdict} ${check.score.toFixed(2)}`];
    let { subject, camera } = d;
    if (check.repairedSubject && check.verdict !== 'good') {
      reasons.push(`repair subject: ${check.repairedSubject}`);
      subject = check.repairedSubject;
    }
    if (check.repairedCamera) {
      reasons.push(`repair camera: ${check.repairedCamera}`);
      camera = check.repairedCamera as LocalCamera;
    }
    for (const p of check.problems) reasons.push(`check problem: ${p}`);
    return { ...d, subject, camera, check, reasons };
  });

  return {
    thesis: discourse.thesis?.text ?? texts[0] ?? '',
    topicLabel: discourse.topicLabel,
    emotionArc: emotion.arc,
    world: world.world,
    directions,
  };
}

/** Visual hint for the hero matcher, same contract as the model path. */
export function ruleVisualHint(d: RuleSceneDirection): string {
  const bits = [
    `${d.subject} in ${d.setting}, ${d.style}`,
    d.shot ? `${d.shot.shot} shot` : '',
    d.shot?.motif ? `motif ${d.shot.motif.name}: ${d.shot.motif.variation}` : '',
    d.fineEmotion ? d.fineEmotion.colourHint : '',
    d.semantics?.comparison ? `scale contrast ${d.semantics.comparison.smaller ?? ''} vs ${d.semantics.comparison.bigger ?? ''}` : '',
  ].filter(Boolean);
  return bits.join(', ');
}
