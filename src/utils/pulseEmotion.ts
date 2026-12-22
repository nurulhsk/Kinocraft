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
/** Text cues, not acoustic emotion recognition. No audio settings are changed. */
export function planPulseEmotion(scenes:readonly {id:string;caption:string;duration:number}[]):AudioEmotionCue[]{
 const chapters=planPulseChapters(scenes.map(s=>s.caption));
 let previous=.35;
 return scenes.map((s,i)=>{
  const text=s.caption.normalize('NFKC');
  const scores=new Map<AudioEmotion,{intensity:number;evidence:string[]}>();
  if(Number.isFinite(s.duration)&&s.duration>0&&!/\b(?:not|never|without|no|might|could|perhaps|hypothetically)\b/i.test(text)){
   for(const [emotion,intensity,re] of rules){const evidence=[...new Set([...text.matchAll(re)].map(m=>m[0].toLowerCase()))];if(evidence.length)scores.set(emotion,{intensity,evidence});}
  }
  const ranked=[...scores.entries()].sort((a,b)=>b[1].evidence.length-a[1].evidence.length);
  const winner=ranked[0]&&(!ranked[1]||ranked[0][1].evidence.length>ranked[1][1].evidence.length)?ranked[0]:undefined;
  const emotion=winner?.[0]??'neutral',intensity=winner?.[1].intensity??.35;
  const delta=i===0||chapters[i]!==chapters[i-1]?0:intensity-previous;previous=intensity;
  return {sceneId:s.id,chapter:chapters[i],emotion,intensity,change:delta>.1?'rise':delta<-.1?'fall':'steady',evidence:winner?.[1].evidence??[]};
 });
}
