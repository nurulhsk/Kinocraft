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

/** Normalize model-provided segment boundaries without inventing word-level timings.
 * Whisper can omit the final end timestamp. In that case bound it by the source duration.
 * Internal missing ends are bounded by the next segment's valid start, if available.
 */
export function whisperSegmentsToCues(chunks:readonly Chunk[],duration:number):SubtitleCue[]{
 if(!Number.isFinite(duration)||duration<=0||!Array.isArray(chunks))return [];
 const limit=Math.floor(duration*1000);
 const cues:SubtitleCue[]=[];
 let previousEnd=0;
 for(let i=0;i<chunks.length;i++){
  const chunk=chunks[i];
  if(!chunk||typeof chunk.text!=='string'||!Array.isArray(chunk.timestamp))continue;
  const text=chunk.text.replace(/\s+/gu,' ').trim();
  if(!text)continue;
  const [a,b]=chunk.timestamp;
  if(typeof a!=='number'||!Number.isFinite(a)||a<0)continue;
  const start=Math.max(previousEnd,Math.round(a*1000));
  let end:number;
  if(typeof b==='number'&&Number.isFinite(b))end=Math.round(b*1000);
  else if(b==null){
   const next=chunks.slice(i+1).find(c=>Array.isArray(c?.timestamp)&&typeof c.timestamp[0]==='number'&&Number.isFinite(c.timestamp[0])&&c.timestamp[0]>a);
   end=next?Math.round((next.timestamp as number[])[0]*1000):limit;
  }else continue;
  end=Math.min(limit,end);
  if(end<=start)continue;
  cues.push({startSec:start/1000,endSec:end/1000,text});
  previousEnd=end;
 }
 return cues;
}
