import type {SubtitleCue,SubtitleWord} from './subtitles';
type Chunk={text?:unknown;timestamp?:unknown};
/** Convert model chunks to ordered, millisecond precision SRT cues. */
export function whisperChunksToCues(chunks:readonly Chunk[],duration:number,words:number):SubtitleCue[]{
 if(!Number.isFinite(duration)||duration<=0)return [];
 const limit=Math.floor(duration*1000), count=Math.max(1,Math.min(30,Math.floor(words)||8));
 const cues:SubtitleCue[]=[];let group:SubtitleWord[]=[];let end=0;
 const flush=()=>{if(!group.length)return;const text=group.map(w=>w.text).join('').trim();if(text)cues.push({startSec:group[0].startSec,endSec:group[group.length-1].endSec,text,wordTimes:group});group=[];};
 for(const chunk of chunks){
  if(!chunk||typeof chunk.text!=='string'||!chunk.text.trim()||!Array.isArray(chunk.timestamp))continue;
  const [a,b]=chunk.timestamp;
  if(typeof a!=='number'||!Number.isFinite(a)||a<0||typeof b!=='number'||!Number.isFinite(b))continue;
  const start=Math.max(end,Math.round(a*1000)),stop=Math.min(limit,Math.round(b*1000));
  if(stop<=start)continue;
  if(group.length && start-end>=1000)flush();
  const value=chunk.text.replace(/\s+/gu,' ');
  // Model tokens usually include leading whitespace; retain it, never insert arbitrary spaces inside a token.
  group.push({startSec:start/1000,endSec:stop/1000,text:value});end=stop;
  if(group.length>=count||stop/1000-group[0].startSec>=5||/[.!?।॥！？。]$/u.test(value.trim()))flush();
 }
 flush();return cues;
}
