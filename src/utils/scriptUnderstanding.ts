/**
 * Rule-based script understanding — PulseCut intelligence WITHOUT an
 * AI model (owner, 2026-12-22: "Can you make it without ai model").
 *
 * The optional Qwen3-1.7B director stays available, off by default,
 * but the DEFAULT path must understand on its own: whole-script
 * thesis, emotion arc (valence/arousal, negation-aware), entity and
 * pronoun tracking, discourse relations, metaphor/idiom plain
 * meaning, negation scope, rhetorical devices, story-world
 * continuity. This module fuses those analyses into one direction
 * per scene — same shape the model produced (meaning, emotion,
 * intention, subject, setting, style, camera) — instantly, offline,
 * no download, no GPU, deterministic.
 */
import { analyzeIntention } from './sentenceIntention';
import { analyzeEmotionArc, type EmotionArcSummary } from './scriptEmotion';
import { analyzeDiscourse, type DiscourseRelation } from './scriptDiscourse';
import { analyzeWorld } from './sentenceWorld';
import { styleForScript, styleForScene } from './sentenceStyle';
import type { LocalCamera, LocalSceneDirection } from './localDirector';

export interface RuleSceneDirection extends LocalSceneDirection {
  relation: DiscourseRelation;
  valence: number;
  arousal: number;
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

  const directions: RuleSceneDirection[] = texts.map((text, i) => {
    const intention = analyzeIntention(text, { captions: texts, index: i });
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

    const style = styleForScene(baseStyle, intention.intention);
    const setting = world.world
      ? `${world.world} world, continuous journey`
      : style.settings[i % style.settings.length];

    // Strong raw signal beats carryover smoothing (heart sank after
    // a loving line is sorrow, not love).
    let emotionLabel = emo?.emotion ?? intention.tone;
    let valence = emo?.valence ?? 0;
    if (emo && emo.rawValence < -0.25 && valence > 0) { emotionLabel = 'sorrow'; valence = emo.rawValence * 0.8; }
    if (emo && emo.rawValence > 0.35 && valence < 0) { emotionLabel = 'hope'; valence = emo.rawValence * 0.8; }

    return {
      index: i,
      meaning: `${RELATION_MEANING[relation]}: ${metaphor ? metaphor.plainMeaning : (intention.focusText.trim().length >= 12 ? intention.focusText : subject)}`,
      emotion: emotionLabel,
      intention: intention.intention,
      subject: subject.slice(0, 120),
      setting,
      style: style.id,
      camera: cameraFor(intention.intention, relation, emo?.valence ?? 0, emo?.arousal ?? 0, turning.has(i), world.world),
      relation,
      valence,
      arousal: emo?.arousal ?? 0,
      reasons,
    };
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
  return `${d.subject} in ${d.setting}, ${d.style}`;
}
