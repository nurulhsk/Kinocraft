import type {Scene} from '../types/studio';
import {sceneDurationSec,validateCues,type SubtitleCue} from './subtitles';

const terminal=/[.!?。！？।॥]["'”’»)]*\s*$/u;
const question=/[?？]["'”’»)]*\s*$/u;
const stop=new Set('a an the of it is are was were and or but to in on we you i for be as that from this they with he she at not it its our my your a'.split(' '));
const tokens=(s:string)=>s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[];
const continuation=/^(?:and|but|because|so|which|that|while|then|it|they|this|however|instead|therefore|for example|কিন্তু|কারণ|তাই|এবং|लेकिन|क्योंकि|इसलिए|और)\b/iu;
function linked(a:SubtitleCue,b:SubtitleCue){
 const words=new Set(tokens(a.text).filter(w=>!stop.has(w)));
 return continuation.test(b.text.trim())||tokens(b.text).some(w=>words.has(w));
}
export function planEditorialBeats(cues:readonly SubtitleCue[], duration:number){
 const error=validateCues(cues,duration);if(error)throw Error(error);
 const groups:SubtitleCue[][]=[];
 let current:SubtitleCue[]=[];
 for(const cue of cues){
  const prev=current.at(-1);
  if(prev){
   const first=current[0],length=prev.endSec-first.startSec;
   const gap=cue.startSec-prev.endSec;
   const completed=terminal.test(prev.text);
   const tight=gap<.42&&linked(prev,cue);
   const oversized=current.length>=5||cue.endSec-first.startSec>8.3;
   const breakPoint=gap>=.72||question.test(prev.text)||question.test(cue.text)&&(completed||length>=1.6)||completed&&length>=2.1&&!tight||completed&&length>=4.8;
   if(oversized||breakPoint){groups.push(current);current=[];}
  }
  current.push(cue);
 }
 if(current.length)groups.push(current);
 return groups.map(group=>({
  startSec:group[0].startSec,endSec:group.at(-1)!.endSec,
  text:group.map(c=>c.text.trim()).join(' '),
  ...(group.every(c=>c.wordTimes?.length)?{wordTimes:group.flatMap(c=>c.wordTimes!)}:{})
 }));
}

/** Reproject editable transcript cues onto separately timed visuals; never mutate source cues. */
export function projectEditorialCaptions(scenes:readonly Scene[],cues:readonly SubtitleCue[],duration:number,strict=true):Scene[]{
 const error=validateCues(cues,duration);if(error)throw Error(error);
 const total=scenes.reduce((n,s)=>n+sceneDurationSec(s),0);
 if(!scenes.length||(strict&&Math.abs(total-duration)>.004))throw Error('The visual timeline no longer matches the voiceover. Restore alignment before applying captions.');
 let start=0,j=0;
 return scenes.map(scene=>{
  const end=start+sceneDurationSec(scene);
  while(j<cues.length&&cues[j].endSec<=start+1e-8)j++;
  const captionCues=[];
  for(let i=j;i<cues.length&&cues[i].startSec<end-1e-8;i++){
   const c=cues[i],a=Math.max(start,c.startSec),b=Math.min(end,c.endSec);
   if(b>a)captionCues.push({text:c.text,startSec:a-start,endSec:b-start,sourceIndex:i});
  }
  start=end;
  return {...scene,captionCues};
 });
}
