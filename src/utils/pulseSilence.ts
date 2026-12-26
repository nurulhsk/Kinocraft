/** Conservative explicit editorial silence cues; not acoustic silence detection. */
export function requestsPulseSilence(text:string):boolean {
 const normalized=text.trim().normalize('NFC');
 if (/\b(?:no|not|never|without|might|could|perhaps|imagine)\b|\?/i.test(normalized)) return false;
 // Precise editorial instructions, not a general word such as "silent".
 if (/(?:^|[\s,।;])(?:হয়তো|হয়তো|কল্পনা|না|নয়|নয়|शायद|कल्पना|नहीं|मत)(?=$|[\s,।;])/u.test(normalized)) return false;
 if (/(?:এক মুহূর্ত(?:ের)? নীরবতা|সম্পূর্ণ নীরবতায়|নীরব শ্রদ্ধাঞ্জলি|মৌন পালন|এক মুহূর্ত নীরব থাকুন|एक क्षण का मौन|पूर्ण मौन|मौन श्रद्धांजलि|मौन रखें)/u.test(normalized)) return true;
 return /\b(?:a moment of silence|in complete silence|silent tribute|let there be silence|remain in silence|observe silence)\b/i.test(normalized);
}
export function entirelySilentDirection(scenes:readonly {caption?:string;duration:number}[]):boolean {
 return scenes.length>0 && scenes.every(s=>Number.isFinite(s.duration)&&s.duration>0&&requestsPulseAccompanimentSilence(s.caption??''));
}

/**
 * A caption whose asserted content is an absence or a non-event
 * (owner verdict carried in the Qwen absent/non-event guard:
 * "The ferry failed to arrive that morning" still carried a
 * headline whoosh, so the absent thing sounded). The model
 * already nulls its named SFX for these lines; the bridge then
 * stamped a movement whoosh on the headline and audio direction
 * added a layer-in sound, enacting the event the line says did
 * not happen. Directed silence for exactly those lines — never
 * for a present scene that merely contains a negation ("the
 * ferry was not late", "no nets, only hooks", "no bridge
 * crossed the wide river" all keep their sound), and never when
 * a later clause asserts a real event ("the bell did not ring,
 * then it rang"; "the ferry failed to arrive, so women rowed").
 * Future and question lines are not here: a headline pop on
 * "tomorrow" / "why" is design, judged in preview.
 */
// Near-miss verbs include falling/sinking ("the rain nearly
// fell"); negated verbs do not — "the boat did not sink" is a
// present boat whose generic reveal still sounds, only the
// slide gesture is denied (existing owner-verdict guard).
const NEAR_VERB = /^(?:ring|rang|bark|barked|arrive|arrived|come|came|appear|appeared|return|returned|show|showed|sound|sounded|roar|roared|whistle|whistled|chime|chimed|exist|existed|fall|fell|sink|sank)$/;
const NEGATED_VERB = /^(?:ring|rang|bark|barked|arrive|arrived|come|came|appear|appeared|return|returned|show|showed|sound|sounded|roar|roared|whistle|whistled|chime|chimed|exist|existed)$/;
const RESCUE_VERB = /\b(?:rang|rowed|crossed|arrived|came|returned|hammered|poured|barked|sounded|chimed|tolled|sailed|docked|landed|rang out|overflowed|shouted|exploded|screamed|crashed|collided|clapped|knocked)\b/;
export function captionIsAbsentOrNonEvent(text:string):boolean {
 const line=text.trim().toLowerCase();
 if (!line) return false;
 const clauses=line.split(/[,;—]|\b(?:but|then|so|yet|however|afterwards|and)\b/).map(c=>c.trim()).filter(Boolean);
 const blockedClause=(c:string)=>/\b(?:almost|nearly|failed|dreamed|dreamt|imagined|pictured|never|did not|didn't|does not|doesn't|could not|couldn't|might|perhaps|no longer|vanished|unbuilt)\b/.test(c);
 // A later unblocked clause asserting a real event rescues the
 // scene: the line ends present, whatever it first denied.
 const rescued=clauses.slice(1).some(c=>!blockedClause(c)&&RESCUE_VERB.test(c));
 if (rescued) return false;
 if (/^imagine\b/.test(line)) return true;
 // Dreamed/imagined/pictured event: the sound exists only
 // inside the dream ("she dreamed the thunder cracked").
 if (/\b(?:dreamed|dreamt|daydreamed|imagined|pictured)\b/.test(clauses[0]??'')) return true;
 if (/\bin (?:\w+ )?dream\b/.test(line)) return true;
 // Failed to do it: the named act did not happen.
 if (/\bfailed to \w+/.test(line)) return true;
 // Almost/nearly + event verb: nearly happening is not
 // happening. Quantities ("almost every boat", "prices nearly
 // doubled") are present data, not non-events.
 const near=line.match(/\b(?:almost|nearly)\s+(\w+)/);
 if (near && NEAR_VERB.test(near[1])) return true;
 // Negated sound/arrival/existence verb, in either order the
 // line speaks it: "the dog did not bark", "the train never
 // came", "the bell no longer rang".
 const neg=line.match(/\b(?:did not|didn't|does not|doesn't|never|no longer)\s+(\w+)/);
 if (neg && NEGATED_VERB.test(neg[1])) return true;
 // Absence stated as a state: never built, had vanished,
 // remained unbuilt.
 if (/\b(?:was|were|is|are) never (?:built|seen|found|finished|heard)\b/.test(line)) return true;
 if (/\b(?:had|has|have) (?:vanished|gone|disappeared)\b/.test(line)) return true;
 if (/\b(?:remained|stayed|was|were|is|are) unbuilt\b/.test(line)) return true;
 return false;
}

/** Shared metadata policy: prevent newly directed effects, without changing any existing user cue. */
export function suppressNewPulseEffects(text:string):boolean {
 return requestsPulseSilence(text) || captionIsAbsentOrNonEvent(text);
}

/** Explicit source music opt-out. A narrated absence elsewhere is not a
 * command to turn the soundtrack off. The accepted whole-clause form
 * matches the existing music-direction rule. */
export function requestsPulseMusicOff(text:string):boolean {
 return /(?:^|[.!?।;]\s*)(?:no (?:background )?music(?: or sound)?|without (?:background )?music|no soundtrack|কোনো মিউজিক নয়|কোনো গান নয়|গান ছাড়া|बिना संगीत|कोई संगीत नहीं)[.!?।;]*\s*$/iu.test(text.trim());
}
/** Full accompaniment silence is narrower than music-only opt-out. */
export function requestsPulseAccompanimentSilence(text:string):boolean {
 const clauses=text.trim().split(/[.!?।;]+/u).map(c=>c.trim()).filter(Boolean);
 if(!clauses.length||/[?？]/u.test(text))return false;
 // A merged continuation can contain a later audible event. A scene-level
 // mute must not suppress that event merely because an earlier clause
 // requested silence. With no distinct timed silent span, abstain.
 if(/\b(?:silence (?:broke|ended)|broke the silence|breaks the silence|then|afterwards|later|however|but|yet)\b|তারপর|এরপর|কিন্তু|फिर|लेकिन/u.test(text.toLowerCase()))return false;
 return clauses.every(c=>requestsPulseSilence(c)||/^(?:complete silence|total silence|no music or sound|no sound|no audio|no background sound|without any sound|কোনো শব্দ নয়|শব্দ ছাড়া|कोई आवाज़ नहीं|कोई आवाज नहीं|बिना आवाज़)$/iu.test(c));
}
