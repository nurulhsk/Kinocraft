import {planPulseChapters} from './pulseLongForm';
export type AudioEmotion='neutral'|'tension'|'urgency'|'sadness'|'curiosity'|'calm'|'hope';
export interface AudioEmotionCue {sceneId:string;chapter:number;emotion:AudioEmotion;intensity:number;change:'rise'|'fall'|'steady';evidence:string[]}
const rules:readonly [AudioEmotion,number,RegExp][]=[
 ['urgency',.85,/\b(?:urgent|immediately|race against time|emergency)\b/gi],
 ['tension',.7,/\b(?:danger|suspense|threat|fear|afraid|scared|terrified|panic|tense)\b/gi],
 ['sadness',.4,/\b(?:grief|mourning|heartbroken|sorrow|sadness|sad|tragic)\b/gi],
 ['curiosity',.45,/\b(?:mystery|curiosity|intriguing|unexplained|what if|how does)\b/gi],
 ['calm',.2,/\b(?:peaceful|tranquil|serene|calm|quiet reflection)\b/gi],
 ['hope',.55,/\b(?:hopeful|renewed hope|relief|optimistic|happy|joyful|delighted|new beginning)\b/gi],
];
// Script-meaning tier (Alisha 2026-12-24: BGM illogical, not
// matching the scene): explicit emotion words almost never occur
// in an explainer script, so nearly every line fell to 'neutral'
// and one neutral bed played under everything regardless of what
// the story was doing. When no explicit emotion wins, the line's
// subject matter votes: a question/deep-sea/space line is wonder,
// a collapse/death/pressure line is tension, a solution/future
// line is hope, a village/morning line is calm. One strong phrase
// or two weaker hits are required — a single stray word must not
// swing the music.
// Event emotion beats scenery, and valence follows the subject
// (probe 2026-12-24: "the river flooded the fields" played calm
// because river is scenery; "prices kept rising" played hope
// because rising is only good news for some subjects; "earthquake
// shook the buildings" played hope because build\w* matched the
// noun buildings; flood/fire/storm/hunger lines had no vote at
// all). Disaster/hardship and joy/achievement events vote;
// scenery words stay weak (see the calm cap in the ranking).
const semantic:readonly [AudioEmotion,number,RegExp][]=[
 ['curiosity',.45,/\b(?:why|how|imagine|secret|hidden|inside|beneath|underwater|ocean|sea|space|universe|brain|discover|discovered|unknown|wonder|beautiful word|no one (?:asked|knew|noticed|understood)|nobody (?:knows|knew)|what lies|claim|claims|claimed|promise|promises|advertisement|advertising|corporation|corporations|marketing|brand|brands|slogan)\b/gi],
 ['tension',.65,/\b(?:collapse\w*|crisis|death|dead|kill\w*|pressure|crush\w*|darkness|trapped|fail\w*|destroy\w*|war|attack\w*|poison\w*|drown\w*|sink|sank|crash\w*|gave way|swept (?:into|away|off)|(?:forest|house|home|village|town|fields?|crops?|buildings?|market) burned|burned for \w+ days|chok\w+|debt collectors?|hands shook|angry (?:crowds?|mob)|turned black|burning|burned down|burnt down|on fire|caught fire|fire (?:spread|broke out|destroyed)|wildfire|flood\w*|storm|earthquake|tremors?|hungry|hunger|starving|drought|ran dry|smoke|pollution|no sunlight|without sunlight|no light reaches|could not (?:drink|eat|breathe|escape)|cannot (?:drink|eat|breathe|escape)|(?:prices|costs|rent|debt|temperature|sea level) (?:kept |keep |are |is )?(?:rising|rose|climbing|doubled)|(?:price|cost) of \w+ (?:doubled|tripled|rose))\b/gi],
 ['hope',.5,/\b(?:solution|future|grow\w*|build(?:s|ing)?|built|learn\w*|change\w*|better|rise|rising|success|succeed\w*|win|won|free(?!\s+fall)|freedom|recover\w*|rebuild\w*|plant(?:ed|ing) (?:a |the )?(?:\w+ ){0,2}(?:trees|tree|seeds)|smiled|smiling|laughed|laughter|celebrat\w*|passed (?:the )?(?:exam|test)|medicine worked|fever broke|finally (?:reached|arrived|free|home|got)|just in time|cheer\w*|(?:water|rain|light|electricity) (?:returned|came back)|bright light|light returns|sunrise)\b/gi],
 ['calm',.25,/\b(?:village|river|morning|evening|dawn|dusk|slow|slowly|gentle|home|garden|rain|breeze|quiet|still (?:water|lake|pond|air|night|morning))\b/gi],
 ['sadness',.4,/\b(?:lost|alone|empty|gone|missing|forgotten|abandoned|ruin\w*|goodbye|without hope|no hope left|never (?:returned|came home|came back)|(?:factory|mill|shop|school) closed)\b/gi],
 ['urgency',.75,/\b(?:fast|faster|quickly|now or never|too late|deadline|hurry|running out|within seconds|must (?:return|leave|escape|act) now)\b/gi],
];
// Negation scopes to the word it negates, it does not silence the
// whole line (Alisha 2026-12-24: BGM not matching the scene). The
// old blanket guard made "No sunlight reaches the bottom of the
// sea" and "Families could not drink the water" neutral, so the
// bed ignored exactly the lines carrying the story's weight.
// "No danger" still does not vote tension; absence phrases that
// ARE the meaning ("no sunlight", "without hope", "no one asked")
// keep their vote.
const ABSENCE_PHRASE=/^(?:no |without |could not |cannot )/;
function evidenceFor(text:string,re:RegExp):string[]{
 const out=new Set<string>();
 for(const m of text.matchAll(re)){
  const word=m[0].toLowerCase();
  if(!ABSENCE_PHRASE.test(word)){
   const before=text.slice(Math.max(0,(m.index??0)-32),m.index??0).toLowerCase();
   if(/\b(?:no|not|never|without|n't)\s+(?:\w+\s+){0,2}$/.test(before))continue;
  }
  out.add(word);
 }
 return [...out];
}
/** Text cues, not acoustic emotion recognition. No audio settings are changed. */
export function planPulseEmotion(scenes:readonly {id:string;caption:string;duration:number}[]):AudioEmotionCue[]{
 const chapters=planPulseChapters(scenes.map(s=>s.caption));
 let previous=.35;
 // Section carry: music follows the story section, not each line.
 // A neutral line inside a wonder/tension stretch keeps that
 // section's emotion for up to two lines instead of snapping the
 // bed back to neutral between every coloured line.
 let carry:{emotion:AudioEmotion;intensity:number;left:number;chapter:number}|null=null;
 return scenes.map((s,i)=>{
  const text=s.caption.normalize('NFKC');
  const scores=new Map<AudioEmotion,{intensity:number;evidence:string[]}>();
  // Only a genuinely hypothetical line stays uncoloured; "could
  // not drink the water" is real, not hypothetical.
  const usable=Number.isFinite(s.duration)&&s.duration>0&&!/\b(?:perhaps|hypothetically)\b/i.test(text);
  let negatedCue=false;
  if(usable){
   for(const [emotion,intensity,re] of rules){const evidence=evidenceFor(text,re);if(evidence.length)scores.set(emotion,{intensity,evidence});else if(new RegExp(re.source,'i').test(text))negatedCue=true;}
  }
  const ranked=[...scores.entries()].sort((a,b)=>b[1].evidence.length-a[1].evidence.length);
  let winner=ranked[0]&&(!ranked[1]||ranked[0][1].evidence.length>ranked[1][1].evidence.length)?ranked[0]:undefined;
  // A line with its own votes never inherits the previous section's
  // bed: tied votes used to fall through to section carry, so a
  // village building its own solar roof played the curiosity bed
  // carried from the advertisement line before it.
  let ownVotes=scores.size>0||negatedCue;
  if(!winner&&usable&&!scores.size){
   const votes=new Map<AudioEmotion,{intensity:number;evidence:string[]}>();
   for(const [emotion,intensity,re] of semantic){const evidence=evidenceFor(text,re);if(evidence.length)votes.set(emotion,{intensity,evidence});}
   ownVotes=ownVotes||votes.size>0;
   // Scenery is one fact, not three votes: village+home+morning
   // describes a setting, so calm counts at most one effective
   // hit and an event in that setting (clean water finally
   // reached every home in the village) carries the bed. A
   // scenery-only line still wins calm — it is the only vote.
   const hits=([emotion,v]:[AudioEmotion,{evidence:string[]}]):number=>
    emotion==='calm'?Math.min(1,v.evidence.length):v.evidence.length;
   const vr=[...votes.entries()].sort((a,b)=>hits(b)-hits(a)||b[1].intensity-a[1].intensity);
   // More hits wins; equal hits go to the clearly stronger mood
   // (built village = hope over calm), a close tie stays neutral.
   // Exception: tension+urgency are one alarm family — a storm
   // line voting both must not cancel to a neutral bed; the
   // stronger alarm mood carries it.
   const alarmTie=vr[0]&&vr[1]&&hits(vr[0])===hits(vr[1])
    &&[vr[0][0],vr[1][0]].sort().join()==='tension,urgency';
   if(vr[0]&&(!vr[1]||hits(vr[0])>hits(vr[1])||alarmTie||vr[0][1].intensity-vr[1][1].intensity>=.15))winner=vr[0];
  }
  let emotion=winner?.[0]??'neutral',intensity=winner?.[1].intensity??.35;
  let evidence=winner?.[1].evidence??[];
  if(emotion!=='neutral')carry={emotion,intensity,left:2,chapter:chapters[i]};
  else if(carry&&carry.left>0&&carry.chapter===chapters[i]&&usable&&!ownVotes){
   emotion=carry.emotion;intensity=Number((carry.intensity*.85).toFixed(3));evidence=['section carry'];carry.left--;
  }
  const delta=i===0||chapters[i]!==chapters[i-1]?0:intensity-previous;previous=intensity;
  return {sceneId:s.id,chapter:chapters[i],emotion,intensity,change:delta>.1?'rise':delta<-.1?'fall':'steady',evidence};
 });
}
