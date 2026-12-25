import {editorialIsNegated,editorialWords} from './editorialLanguage';
import {suppressNewPulseEffects} from './pulseSilence';
import {detectSfxEvents,type SfxEvent} from './pulseSfxDirection';

/** Only activate contextual clause isolation for potentially absent events.
 * Ordinary positive English descriptions retain the existing detector. */
const negatedNamedVerbs=new Set(editorialWords('বাজেনি বাজেনাই ডাকেনি শোনেনি গর্জায়নি'));
const blockedClause=(text:string)=>editorialIsNegated(text)||editorialWords(text).some(w=>negatedNamedVerbs.has(w))||
 /\b(?:imagine|imagined|dreamed|dreamt|pictured|might|could|perhaps|hypothetically)\b|\b(?:almost|nearly)\s+(?:rang|ring|bark|barked|arrive|arrived|fell|fall|sank|sink|exploded|explode|shouted|shout)\b/i.test(text);
interface Clause {text:string;start:number}
function clausesOf(text:string):Clause[]{
 const split=/[,;—।!?]|\b(?:but|then|yet|however|afterwards|and|so)\b|(?<![\p{L}\p{M}])(?:কিন্তু|তারপর|বরং|लेकिन|फिर|बल्कि)(?![\p{L}\p{M}])/giu;
 const clauses:Clause[]=[];let at=0;
 const push=(end:number)=>{const raw=text.slice(at,end);const lead=raw.match(/^\s*/u)?.[0].length??0;const value=raw.trim();if(value)clauses.push({text:value,start:at+lead});};
 for(const m of text.matchAll(split)){push(m.index!);at=m.index!+m[0].length;}
 push(text.length);return clauses;
}
export function hasBlockedPulseEffectClause(caption:string):boolean{
 return clausesOf(caption.trim()).some(c=>blockedClause(c.text));
}

// Small explicit localized action phrases, not bare object names.
const LOCAL_EFFECTS:readonly {subject:string;subjects:string[];preset:string;re:RegExp}[]=[
 {subject:'bell',subjects:['bell','ঘণ্টা','ঘন্টা','घंटी'],preset:'pro-bike-bell',re:/(?:ঘণ্টা|ঘন্টা)\s+(বাজল|বাজলো|বেজে উঠল|বেজে উঠলো)|घंटी\s+(बजी|बजने लगी)/u},
 {subject:'dog',subjects:['dog','কুকুর','कुत्ता'],preset:'pro-dog-bark',re:/কুকুর(?:টি|টা)?\s+(ডাকল|ডাকলো|ঘেউ ঘেউ করল)|कुत्ता\s+(भौंका|भौंकने लगा)/u},
 {subject:'rain',subjects:['rain','বৃষ্টি','बारिश'],preset:'pro-rain-patter',re:/বৃষ্টি\s+(পড়ল|পড়ল|নামল|শুরু হলো)|बारिश\s+(हुई|शुरू हुई)/u},
 {subject:'water',subjects:['water','পানি','জল','पानी'],preset:'pro-water-flow',re:/(?:পানি|জল)\s+(উপচে পড়ল|উপচে পড়ল|বয়ে গেল)|पानी\s+(उफन गया|बहने लगा)/u},
];
function localizedEvents(text:string):SfxEvent[]{
 const words=[...text.matchAll(/\S+/g)];const result:SfxEvent[]=[];
 for(const rule of LOCAL_EFFECTS){
  const m=rule.re.exec(text);if(!m)continue;
  const verb=m.slice(1).find(Boolean);if(!verb)continue;
  const cueAt=m.index+m[0].lastIndexOf(verb);
  const wordIndex=words.findIndex(w=>cueAt>=w.index!&&cueAt<w.index!+w[0].length);
  if(wordIndex>=0)result.push({preset:rule.preset,subject:rule.subject,subjects:rule.subjects,wordIndex,cueWord:words[wordIndex][0]});
 }
 return result;
}
function directEvents(text:string,context:string[]):SfxEvent[]{
 const base=detectSfxEvents(text,context),local=localizedEvents(text);
 return [...base,...local.filter(e=>!base.some(b=>b.preset===e.preset&&b.wordIndex===e.wordIndex))];
}

/** Do not enact a negated clause, but keep its noun context for a later
 * genuinely asserted pronoun event. Restore exact source word indices so
 * the later cue never lands on the earlier denied occurrence. */
export function detectAssertedPulseEffects(caption:string,previousCaption:string|string[]=''):SfxEvent[]{
 const text=caption.trim();if(!text||text.endsWith('?')||suppressNewPulseEffects(text))return [];
 const prior=(Array.isArray(previousCaption)?previousCaption:[previousCaption]).filter(Boolean).slice(-2);
 const clauses=clausesOf(text);
 if(!clauses.some(c=>blockedClause(c.text)))return directEvents(text,prior).sort((a,b)=>a.wordIndex-b.wordIndex);
 const allWords=[...text.matchAll(/\S+/g)];const events:SfxEvent[]=[];let context=prior;
 for(const c of clauses){
  if(!blockedClause(c.text)){
   const localWords=[...c.text.matchAll(/\S+/g)];
   for(const e of directEvents(c.text,context)){
    const local=localWords[e.wordIndex];if(!local)continue;
    const char=c.start+local.index!;
    const wordIndex=allWords.findIndex(w=>char>=w.index!&&char<w.index!+w[0].length);
    if(wordIndex>=0&&!events.some(old=>old.preset===e.preset&&old.wordIndex===wordIndex))
     events.push({...e,wordIndex,cueWord:allWords[wordIndex][0]});
   }
  }
  context=[...context,c.text].slice(-2);
 }
 return events.sort((a,b)=>a.wordIndex-b.wordIndex);
}
/** Local-language named sound was explicitly denied and no later
 * asserted effect exists. Do not substitute a generic automatic cue.
 * Other negative subjects retain the existing editorial movement policy. */
export function hasOnlyDeniedLocalNamedEffect(caption:string):boolean{
 const hindiSoundVerbs=new Set(editorialWords('बजी भौंका भौंकी गरजी खड़की गिरी उफना'));
 const denied=clausesOf(caption.trim()).some(c=>{
  if(!blockedClause(c.text))return false;
  const words=editorialWords(c.text);
  return words.some(w=>negatedNamedVerbs.has(w))||
    (words.some(w=>w==='नहीं'||w==='नही')&&words.some(w=>hindiSoundVerbs.has(w)));
 });
 return denied&&detectAssertedPulseEffects(caption).length===0;
}

/** Count preceding matching source words for actual narration timing. */
export function pulseEffectOccurrence(caption:string,cueWord:string,wordIndex:number):number{
 const wanted=editorialWords(cueWord)[0];if(!wanted)return 0;
 return caption.trim().split(/\s+/).slice(0,wordIndex).filter(w=>{
  const word=editorialWords(w)[0];return !!word&&(word===wanted||word.startsWith(wanted)||wanted.startsWith(word));
 }).length;
}
