import type { DetectedPause, Scene } from '../types/studio';
import { editorialDigits, editorialIsNegated } from './editorialLanguage';

/** A draft cannot infer its transition from layout, mood, or scene number.
 * Only the final source/audio boundary pass may earn a non-cut bridge. */
export const PULSE_DRAFT_CUT = {
 transition:'cut', transitionDuration:0, transitionSource:'smart',
 transitionReason:'Clean cut; no verified source/audio discontinuity',
} as const;
type TransitionFields=Pick<Scene,'transition'|'transitionDuration'|'transitionSource'|'transitionReason'>;
export function protectedPulseTransition(s:Scene):boolean{
 return !!(s.manualAdded||s.transitionSource==='manual'||
   s.manualFields?.some(k=>['transition','transitionDuration','transitionSource','transitionReason'].includes(k))||
   // Earlier manually edited projects may have no provenance marker.
   (s.transition!=='cut'&&s.transitionSource!=='smart'));
}
export function pulseDraftTransition(s:Scene):TransitionFields {
 return protectedPulseTransition(s)
  ? {transition:s.transition,transitionDuration:s.transitionDuration,transitionSource:s.transitionSource,transitionReason:s.transitionReason}
  : PULSE_DRAFT_CUT;
}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
// Explicit elapsed time, not a mere topic shift, causal conjunction, comma,
// crosscut, or a new subject. Include ordinary elapsed-time formulations in
// the app's supported narration languages; no implicit timeline invention.
const temporalShift=/^\s*(?:(?:(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several|many|a few|a)\s+)?(?:years?|months?|weeks?|days?|decades?)\s+later)|the next (?:morning|day|evening)|much later|after\s+(?:\d+|several|many|a few)\s+(?:years?|months?|weeks?|days?|decades?)|পরদিন|পরের দিন|(?:(?:\d+|অনেক|কয়েক|কয়েক|এক|দুই|তিন)\s*)?(?:বছর|মাস|সপ্তাহ|দিন)\s*পরে|अगले दिन|(?:(?:\d+|कई|कुछ|एक|दो|तीन)\s*)?(?:साल|वर्ष|महीने|हफ्ते|दिन)\s*बाद)(?![\p{L}\p{M}])/iu;
const speculative=/[?？]|\b(?:if|suppose|maybe|might|could|would|imagine)\b|(?:যদি|ধরুন|হয়তো|হয়তো|अगर|यदि|कल्पना|शायद)/iu;
const sameDraft=(s:Scene)=>s.transition===PULSE_DRAFT_CUT.transition&&s.transitionDuration===0&&s.transitionSource==='smart'&&s.transitionReason===PULSE_DRAFT_CUT.transitionReason;

/** The bridge clock lives *inside the incoming scene*. To keep every spoken
 * word visible, bound it by both the first caption onset and independently
 * measured acoustic silence spanning the boundary. SRT-only gaps are speech
 * estimates, never proof of silence. The scene's duration is not modified.
 * Place changes, callbacks and topic shifts stay ordinary cuts. */
export function resolvePulseBoundary(previous:Scene|undefined,current:Scene,globalStart:number,
 previousAutoBridge:boolean,pauses:readonly DetectedPause[]|undefined):Scene{
 if(protectedPulseTransition(current))return current;
 const cut=sameDraft(current)?current:{...current,...PULSE_DRAFT_CUT};
 if(!previous||previousAutoBridge||current.duration<1.3||previous.duration<1||!finite(globalStart)||!pauses?.length)return cut;
 const first=current.captionRows?.[0],last=previous.captionRows?.at(-1);
 if(!first||!last||!finite(first.startSec)||!finite(last.endSec)||first.startSec<0||
  first.startSec>current.duration||last.endSec<0||last.endSec>previous.duration)return cut;
 const cue=editorialDigits(first.text);
 if(!temporalShift.test(cue)||editorialIsNegated(cue)||speculative.test(cue))return cut;
 const measured=pauses.filter(p=>finite(p.startSec)&&finite(p.endSec)&&p.startSec<=globalStart+.002&&
  p.endSec>=globalStart+.25&&p.startSec>=0&&p.endSec>p.startSec).sort((a,b)=>b.endSec-a.endSec)[0];
 if(!measured)return cut;
 const trailing=Math.min(previous.duration-last.endSec,Math.max(0,globalStart-measured.startSec));
 const leading=Math.min(first.startSec,measured.endSec-globalStart);
 if(leading<.25||trailing+leading<.36)return cut;
 // Round DOWN to the renderer's centisecond precision; never round into speech.
 const duration=Math.floor((Math.min(.5,leading-.02,current.duration*.24)+1e-9)*100)/100;
 if(duration<.2)return cut;
 const reason='Explicit elapsed-time change with measured boundary silence';
 if(current.transition==='dip-black'&&current.transitionDuration===duration&&
    current.transitionSource==='smart'&&current.transitionReason===reason)return current;
 return {...current,transition:'dip-black',transitionDuration:duration,transitionSource:'smart',transitionReason:reason};
}
