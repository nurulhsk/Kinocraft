import {planPulseChapters} from './pulseLongForm';
export type AudioEmotion='neutral'|'tension'|'urgency'|'sadness'|'curiosity'|'calm'|'hope';
export interface AudioEmotionCue {sceneId:string;chapter:number;emotion:AudioEmotion;intensity:number;change:'rise'|'fall'|'steady';evidence:string[]}
const rules:readonly [AudioEmotion,number,RegExp][]=[
 ['urgency',.85,/\b(?:urgent|immediately|race against time|emergency)\b/gi],
 ['tension',.7,/\b(?:danger|suspense|threat|fear|terrified|tense)\b/gi],
 ['sadness',.4,/\b(?:grief|mourning|heartbroken|sorrow|sadness|tragic)\b/gi],
 ['curiosity',.45,/\b(?:mystery|curiosity|intriguing|unexplained|what if|how does)\b/gi],
 ['calm',.2,/\b(?:peaceful|tranquil|serene|calm|quiet reflection)\b/gi],
 ['hope',.55,/\b(?:hopeful|renewed hope|relief|optimistic|new beginning)\b/gi],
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
const semantic:readonly [AudioEmotion,number,RegExp][]=[
 ['curiosity',.45,/\b(?:why|how|imagine|secret|hidden|inside|beneath|underwater|ocean|sea|space|universe|brain|discover|discovered|unknown|wonder|beautiful word|claim|claims|claimed|promise|promises|advertisement|advertising|corporation|corporations|marketing|brand|brands|slogan)\b/gi],
 ['tension',.65,/\b(?:collapse|collapsed|crisis|death|dead|kill|killed|pressure|crush|crushed|darkness|trapped|fail|failed|failure|destroy|destroyed|war|attack|poison|drown|drowned|sink|sank)\b/gi],
 ['hope',.5,/\b(?:solution|future|grow|growth|build|built|learn|change|changed|better|rise|rising|success|succeed|win|won|free|freedom|light returns)\b/gi],
 ['calm',.25,/\b(?:village|river|morning|evening|slow|slowly|gentle|home|garden|rain|breeze|quiet|still)\b/gi],
 ['sadness',.4,/\b(?:lost|alone|empty|gone|missing|forgotten|abandoned|ruin|ruins|goodbye)\b/gi],
 ['urgency',.75,/\b(?:fast|faster|quickly|now or never|too late|deadline|hurry|running out)\b/gi],
];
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
  const usable=Number.isFinite(s.duration)&&s.duration>0&&!/\b(?:not|never|without|no|might|could|perhaps|hypothetically)\b/i.test(text);
  if(usable){
   for(const [emotion,intensity,re] of rules){const evidence=[...new Set([...text.matchAll(re)].map(m=>m[0].toLowerCase()))];if(evidence.length)scores.set(emotion,{intensity,evidence});}
  }
  const ranked=[...scores.entries()].sort((a,b)=>b[1].evidence.length-a[1].evidence.length);
  let winner=ranked[0]&&(!ranked[1]||ranked[0][1].evidence.length>ranked[1][1].evidence.length)?ranked[0]:undefined;
  if(!winner&&usable&&!scores.size){
   const votes=new Map<AudioEmotion,{intensity:number;evidence:string[]}>();
   for(const [emotion,intensity,re] of semantic){const evidence=[...new Set([...text.matchAll(re)].map(m=>m[0].toLowerCase()))];if(evidence.length)votes.set(emotion,{intensity,evidence});}
   const vr=[...votes.entries()].sort((a,b)=>b[1].evidence.length-a[1].evidence.length);
   // Two hits, or one hit with no rival vote, colours the line.
   if(vr[0]&&(vr[0][1].evidence.length>=2||!vr[1]))winner=vr[0];
  }
  let emotion=winner?.[0]??'neutral',intensity=winner?.[1].intensity??.35;
  let evidence=winner?.[1].evidence??[];
  if(emotion!=='neutral')carry={emotion,intensity,left:2,chapter:chapters[i]};
  else if(carry&&carry.left>0&&carry.chapter===chapters[i]&&usable){
   emotion=carry.emotion;intensity=Number((carry.intensity*.85).toFixed(3));evidence=['section carry'];carry.left--;
  }
  const delta=i===0||chapters[i]!==chapters[i-1]?0:intensity-previous;previous=intensity;
  return {sceneId:s.id,chapter:chapters[i],emotion,intensity,change:delta>.1?'rise':delta<-.1?'fall':'steady',evidence};
 });
}
