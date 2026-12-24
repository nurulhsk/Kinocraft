import type { Scene } from '../types/studio';
import { cueSceneSpans, validateCues, type SubtitleCue } from './subtitles';
export interface SongWord { text:string; startSec:number; endSec:number }
export interface SongCue extends SubtitleCue { words?:SongWord[] }
const norm=(s:string)=>s.normalize('NFC').toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
/** Match supplied lyrics in chronological order against recognized words; reject ambiguous/unmatched lines rather than inventing timing. */
export function alignSongLyrics(script:string, recognized:SongWord[]):SongCue[] {
 const lines=script.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(!lines.length)throw Error('Enter lyrics, one line per cue.');
 const words=recognized.filter(w=>norm(w.text)&&Number.isFinite(w.startSec)&&w.endSec>w.startSec);
 let cursor=0;
 return lines.map((text,i)=>{
  const tokens=text.split(/\s+/); const keys=tokens.map(norm);
  let found=-1;
  for(let j=cursor;j+keys.length<=words.length;j++){
   if(keys.every((k,n)=>k&&k===norm(words[j+n].text))){found=j;break;}
  }
  if(found<0)throw Error(`Line ${i+1} could not be matched exactly. Correct recognition or use manual timing.`);
  cursor=found+keys.length;
  const matched=words.slice(found,cursor).map((w,n)=>({...w,text:tokens[n]}));
  return {text,startSec:matched[0].startSec,endSec:matched[matched.length-1].endSec,words:matched};
 });
}
export function validateSongWords(cues:SongCue[]):string|null {
 for(let i=0;i<cues.length;i++){const c=cues[i];if(!c.words)continue;const tokens=c.text.trim().split(/\s+/);if(c.words.length!==tokens.length||c.words.some((w,j)=>w.text!==tokens[j]||!Number.isFinite(w.startSec)||!Number.isFinite(w.endSec)||w.startSec<c.startSec-1e-6||w.endSec>c.endSec+1e-6||w.endSec<=w.startSec||(j>0&&w.startSec<c.words![j-1].endSec-1e-6)))return `Cue ${i+1}: invalid word timings. Correct or clear word timings.`;}
 return null;
}
export function buildSongScenes(cues:SongCue[],duration:number,id:()=>string,beats:number[]=[]){
 if(!cues.length)throw Error('Add at least one lyric cue.');
 const error=validateCues(cues,duration)||validateSongWords(cues);if(error)throw Error(error);
 const spans=cueSceneSpans(cues,duration);
 const wordTimes:Record<string,SongWord[]>={}, beatTimes:Record<string,number[]>={};
 const scenes:Scene[]=spans.map((s,i)=>{
  const sceneId=id(), cue=cues[i];
  if(cue.words?.length)wordTimes[sceneId]=cue.words.filter(w=>w.startSec>=cue.startSec&&w.endSec<=cue.endSec).map(w=>({...w,startSec:w.startSec-cue.startSec,endSec:w.endSec-cue.startSec}));
  beatTimes[sceneId]=beats.filter(b=>b>=cue.startSec&&b<cue.endSec).map(b=>b-cue.startSec);
  return {id:sceneId,title:`Lyric ${i+1}`,duration:s.durationSec,backgroundType:'solid',backgroundColor:'#101318',transition:'cut',caption:s.caption,captionWindow:s.captionWindow,elements:[]};
 });
 return {scenes,wordTimes,beatTimes};
}
export function applySongWordTimes<T extends {rawText:string;startSec:number;endSec:number}>(words:T[],times:SongWord[]|undefined,duration:number):T[]{
 if(!times||times.length!==words.length||times.some((w,i)=>w.text!==words[i].rawText||!Number.isFinite(w.startSec)||!Number.isFinite(w.endSec)||w.startSec<0||w.endSec<=w.startSec||w.endSec>duration+.002||(i>0&&w.startSec<times[i-1].endSec-.001)))return words;
 return words.map((w,i)=>({...w,startSec:times[i].startSec,endSec:Math.min(duration,times[i].endSec)}));
}
export function beatPulse(beats:number[],time:number):number {
 // Raised-cosine bump peaking exactly on the beat. The old
 // exp decay teleported 0->1 at the beat instant, so every
 // beat-reactive lyric word popped 8% in scale in a single
 // 60fps frame. Beat times are known ahead, so the rise is
 // anticipation: it starts 120ms before the beat, peaks on
 // it, and settles back over 220ms — derivative zero at the
 // peak and at both ends, max step ~0.22 of the pulse per
 // 60fps frame instead of the whole pulse at once.
 if(!Number.isFinite(time))return 0;
 let pulse=0;
 for(const b of beats){
  if(!Number.isFinite(b))continue;
  const d=time-b;
  if(d>=-.12&&d<0)pulse=Math.max(pulse,.5-.5*Math.cos(Math.PI*(d+.12)/.12));
  else if(d>=0&&d<.22)pulse=Math.max(pulse,.5+.5*Math.cos(Math.PI*d/.22));
 }
 return pulse;
}
