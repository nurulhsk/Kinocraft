/**
 * Intention layer (owner verdict 2026-12-22): scenes were new/distinct
 * but did not match the script or its intention. A keyword hero is not
 * meaning: "not the king, but the farmers" is about farmers; a metaphor's
 * vehicle must not replace its subject; a warning is future harm, not a
 * present disaster. This layer classifies what the sentence is DOING,
 * extracts the clause the sentence lands on (focus), the other side of a
 * relation, and the negated span — the illustration then argues that
 * intention, with the hero chosen from the focus clause, in whole-script
 * context so pronouns/references resolve.
 */

export type Intention =
  | 'statement' | 'contrast' | 'question' | 'warning' | 'reveal'
  | 'negation' | 'metaphor' | 'cause' | 'conclusion';

export interface IntentionContext {
  captions?: readonly string[];
  index?: number;
  /** Optional Local director subject/setting/style hint for hero matching. */
  visualHint?: string;
  /** The scene planner explicitly requires actual narrative artwork, not automatic typography. */
  forceIllustration?:boolean;
  /** Authoritative direction (model merged with world logic): subject/
   * setting/style/emotion/intention decide the scene, not a hint. */
  direction?: { subject: string; setting: string; style: string; emotion: string; intention: string; action?: string; secondary?: string; relation?: string;
    plan?: import('./localDirector').ScenePlan;
    engines?: { vector?: { draw: string; avoid: string; background: 'clean' | 'place' } | null;
      motion?: { how: string; speed: 'slow' | 'normal' | 'fast' } | null;
      chroma?: { palette: string[]; warmth: number; saturation: number } | null } };
  directions?: readonly { subject: string; setting: string; style: string; emotion: string; intention: string; action?: string; secondary?: string; relation?: string }[];
}

export interface SentenceIntention {
  intention: Intention;
  /** Clause the sentence lands on — hero is matched from this. */
  focusText: string;
  /** Other side of a contrast/cause/question, for two-hero composition. */
  otherText: string;
  /** Span the sentence denies — never the hero. */
  negatedText: string;
  figurative: boolean;
  tone: 'neutral' | 'danger' | 'hope' | 'sorrow' | 'wonder';
  arc: 'opening' | 'middle' | 'closing';
  /** Previous caption, for pronoun/reference resolution. */
  contextText: string;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^[,;:—-]+|[,;:]+$/g, '').trim();

function splitOn(text: string, rx: RegExp): [string, string] | null {
  const m = text.match(rx);
  if (!m || m.index === undefined) return null;
  return [clean(text.slice(0, m.index)), clean(text.slice(m.index + m[0].length))];
}

export function analyzeIntention(caption: string, ctx: IntentionContext = {}): SentenceIntention {
  const text = clean(caption);
  const lower = text.toLowerCase();
  const captions = ctx.captions ?? [];
  const index = ctx.index ?? 0;
  const arc: SentenceIntention['arc'] =
    captions.length > 1 && index >= captions.length - 1 ? 'closing'
    : index === 0 ? 'opening' : 'middle';
  const contextText = captions.slice(Math.max(0, index - 2), index).join(' ');
  const base = { otherText: '', negatedText: '', figurative: false, contextText, arc };

  const tone: SentenceIntention['tone'] =
    /\b(danger|warning|risk|die|died|death|debt|flood|storm|cyclone|destroy|lose|lost|trap|angry|outrage|crash|collapse|poison|sick)\b/.test(lower) ? 'danger'
    : /\b(hope|protect|save|restor\w+|rebuild\w*|future|clean|beautiful|finally)\b/.test(lower) ? 'hope'
    : /\b(sad|grief|memory|remember|gone|empty|alone|lonely)\b/.test(lower) ? 'sorrow'
    : /\?/.test(text) ? 'wonder' : 'neutral';

  // Conclusion first: "Saving, then, does not begin with a fortune; it
  // begins with plugging the leaks" is a conclusion, not a negation.
  if (/\b(therefore|in the end|in conclusion|so in the end)\b/.test(lower)
    || /,\s*then\s*,/.test(lower)
    || (arc === 'closing' && /^(saving|protecting|using|restoring|so|finally)\b/.test(lower))) {
    const affirmed = splitOn(text, /;\s*(?:it\s+)?(?:means\s+)?/i)
      ?? splitOn(text, /\bmeans\b/i);
    return {
      ...base, intention: 'conclusion', tone: tone === 'danger' ? 'hope' : tone,
      focusText: affirmed ? clean(`${text.split(/[;:]/)[0]} ${affirmed[1]}`) : text,
      negatedText: (text.match(/\bnot\s+([^;:]+)/i)?.[1] ?? ''),
    };
  }

  // Rhetorical question: hero is the side the question points to
  // (usually the second option), not a literal question mark.
  if (/\?/.test(text) || /^(who|what|where|why|how|when|can|could|did|do|does|is|are)\b[^.]*\?/i.test(text)) {
    const options = splitOn(text, /\s+or\s+/i);
    const subject = clean(text.split(/[—–-]/)[0]);
    return {
      ...base, intention: 'question', tone: 'wonder',
      focusText: options ? clean(`${subject} ${options[1].replace(/\?$/, '')}`) : text,
      otherText: options ? options[0] : '',
    };
  }

  // Warning: conditional / future harm. Focus = consequence, framed as
  // risk, not present disaster.
  if (/^if\b/.test(lower) && /\b(will|can|could|may|might)\b/.test(lower)
    || /\b(warning|beware|danger|risk of|will not stop|keep growing|stay up late)\b/.test(lower)
    || (/,\s*and\b[^.]*\bwill\b/.test(lower) && /^(cut|stay|leave|ignore|keep)\b/.test(lower))) {
    const parts = splitOn(text, /,\s*(?:and\s+)?/i);
    return {
      ...base, intention: 'warning', tone: 'danger',
      focusText: parts ? clean(`${parts[0]} ${parts[1]}`) : text,
      otherText: parts ? parts[0] : '',
    };
  }

  // Reveal: hero is the thing revealed, not the revealer/method.
  if (/\b(revealed|reveal|surprise was|hidden twist|turned out|discovered|found|uncovered|nobody alive remembered)\b/.test(lower)) {
    const colon = splitOn(text, /:\s*/);
    const itWas = splitOn(text, /\bit was\b/i);
    const found = splitOn(text, /\b(?:found|discovered|uncovered)\b/i)
      ?? splitOn(text, /\bonly needs to\b/i);
    return {
      ...base, intention: 'reveal', tone,
      focusText: colon ? colon[1] : itWas ? itWas[1] : found ? found[1] : text,
      otherText: colon ? colon[0] : found ? found[0] : '',
      negatedText: (text.match(/\bnot\s+(?:the\s+)?([^—;:]+)/i)?.[1] ?? ''),
    };
  }

  // Cause-effect: focus = effect/mechanism as framed; cause is second hero.
  const because = splitOn(text, /\bbecause\b/i);
  if (because || /\b(so that|as a result|that is why|this is why)\b/.test(lower)) {
    if (because && because[0].length < 4) {
      // "Because X, Y" — effect after the comma.
      const comma = splitOn(because[1], /,\s*/);
      return {
        ...base, intention: 'cause', tone,
        focusText: comma ? clean(`${comma[1]} ${comma[0]}`) : because[1],
        otherText: comma ? comma[0] : '',
      };
    }
    if (because) {
      return { ...base, intention: 'cause', tone, focusText: because[0], otherText: because[1] };
    }
    return { ...base, intention: 'cause', tone, focusText: text, otherText: contextText };
  }

  // Contrast: sentence lands on the post-but clause; both sides shown.
  const contrast = splitOn(text, /\b(?:but|however|yet|although|though)\b/i)
    ?? splitOn(text, /;\s*(?:it|she|he|they)\s+(?:shows|is|was)\b/i);
  if (contrast && /\b(but|however|yet|although|though)\b/.test(lower)) {
    const although = /^although\b/.test(lower);
    return {
      ...base, intention: 'contrast', tone,
      focusText: although ? contrast[0].replace(/^although\s+/i, '') : contrast[1],
      otherText: although ? contrast[1] : contrast[0],
      negatedText: (contrast[0].match(/\bnot\s+(?:the\s+)?([^,]+)/i)?.[1] ?? ''),
    };
  }

  // Metaphor: subject before "is like / is a / was the X's Y" is the hero;
  // the vehicle is only a visual stand-in.
  const metaphor = text.match(/^(.{3,60}?)\s+(?:is like|is a|is an|was the|was a|are a|are like)\b/i)
    || text.match(/\b(like water|sponge and a shield|shopkeeper who|village's bank|heart sank|wave of anger|drowned in|through the roof|jungle)\b/i);
  if (metaphor && /\b(is like|is a|is an|was the|was a|are a)\b/.test(lower)) {
    return {
      ...base, intention: 'metaphor', tone, figurative: true,
      focusText: clean(`${metaphor[1]} ${text}`),
      otherText: clean(text.slice((metaphor.index ?? 0) + metaphor[0].length)),
    };
  }

  // Negation: affirmed subject/clause is the hero; negated span suppressed.
  if (/\b(not|never|no|no longer|without|does not|did not|is not|are not|was not)\b/.test(lower)) {
    const semi = splitOn(text, /;\s*/);
    const subject = clean(text.split(/\b(?:is not|are not|was not|does not|did not|never|not)\b/i)[0]);
    return {
      ...base, intention: 'negation', tone,
      focusText: semi ? clean(`${subject} ${semi[1]}`) : subject || text,
      negatedText: (text.match(/\b(?:not|never)\s+([^;:]+)/i)?.[1] ?? ''),
    };
  }

  if (metaphor) {
    return { ...base, intention: 'metaphor', tone, figurative: true, focusText: text };
  }

  return { ...base, intention: 'statement', tone, focusText: text };
}
