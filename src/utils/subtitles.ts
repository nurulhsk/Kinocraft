import type { AcousticProfile } from './voiceoverEngine';
import {detectVocalPauses,alignNarrationUnitsToPauses} from './pulseNarrationClock';
import type { Scene } from '../types/studio';

export interface SubtitleWord { startSec: number; endSec: number; text: string }
export interface SubtitleCue { startSec: number; endSec: number; text: string; wordTimes?: SubtitleWord[] }
export interface CaptionWindow { startSec: number; endSec: number }
const ms = (n: number) => Math.round(n * 1000) / 1000;
export function validateCues(cues: readonly SubtitleCue[], duration = Infinity): string | null {
  if (!cues.length) return 'No captions. Generate or import captions first.';
  let previousEnd = 0;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (!Number.isFinite(c.startSec) || !Number.isFinite(c.endSec) || c.startSec < 0 || c.endSec <= c.startSec || ms(c.endSec) <= ms(c.startSec)) return `Caption ${i + 1}: invalid start/end time.`;
    if (c.startSec < previousEnd - 0.000001) return `Caption ${i + 1}: overlaps an earlier caption or is out of order.`;
    if (c.endSec > duration + 0.0005) return `Caption ${i + 1}: ends after the voiceover.`;
    if (!c.text.trim() || /\n\s*\n/.test(c.text)) return `Caption ${i + 1}: text must be nonempty with no blank lines.`;
    previousEnd = c.endSec;
  }
  return null;
}
function parseTime(s: string): number {
  const m = /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(s);
  if (!m) throw new Error(`Invalid SRT timestamp: ${s}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
}
export function formatSrtTime(sec: number, separator = ','): string {
  const n = Math.max(0, Math.round(sec * 1000));
  return `${String(Math.floor(n / 3600000)).padStart(2, '0')}:${String(Math.floor(n / 60000) % 60).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}${separator}${String(n % 1000).padStart(3, '0')}`;
}
export function parseSrt(source: string): SubtitleCue[] {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) throw new Error('SRT file is empty.');
  const cues = normalized.split(/\n[ \t]*\n+/).map((block, i) => {
    const lines = block.split('\n');
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const timing = /^\s*(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/.exec(lines.shift() ?? '');
    if (!timing) throw new Error(`Caption ${i + 1}: missing SRT timing line.`);
    return { startSec: parseTime(timing[1]), endSec: parseTime(timing[2]), text: lines.join('\n').trim() };
  });
  const error = validateCues(cues); if (error) throw new Error(error);
  return cues;
}
export function serializeSrt(cues: readonly SubtitleCue[]): string {
  const error = validateCues(cues); if (error) throw new Error(error);
  return cues.map((c, i) => `${i + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${c.text.trim()}`).join('\n\n') + '\n';
}
/** Language-agnostic heuristic: allocate script chunks over detected active speech, not silence.
 * This does not recognize phonemes or verify that spoken words match the script. */
export function estimateScriptCues(script: string, profile: AcousticProfile, wordsPerCue = 8): SubtitleCue[] {
  const text = script.trim();
  if (!text) throw new Error('Paste the spoken script first.');
  const duration = ms(profile.durationSec);
  if (!Number.isFinite(duration) || duration <= 0 || !profile.rms.length || profile.frameDurationSec <= 0) throw new Error('Load a valid voiceover first.');
  const count=Math.max(1,Math.min(30,Math.floor(wordsPerCue)||8));
  const phrases=text.split(/(?<=[.!?।॥！？。])\s+|\n+/u).map(p=>p.trim()).filter(Boolean);
  const groups=phrases.map(phrase=>{const words=phrase.split(/\s+/u),chunks:string[]=[];for(let i=0;i<words.length;i+=count)chunks.push(words.slice(i,i+count).join(' '));return chunks;});
  const threshold=Math.max(.0001,profile.noiseFloor+(profile.peakRms-profile.noiseFloor)*.12);
  const activeFrames:Array<{start:number;end:number}>=[];
  for(let i=0;i<profile.rms.length;i++){
   if(profile.rms[i]<threshold)continue;
   const start=i*profile.frameDurationSec,end=Math.min(duration,(i+1)*profile.frameDurationSec);
   if(end>start)activeFrames.push({start,end});
  }
  if(!activeFrames.length)throw Error('No usable speech energy detected. Check the audio.');
  // Both scene timing and script caption estimates share the vocal
  // alignment. Caption chunks remain display choices within the sentence
  // window and are never converted into mandatory visual cuts.
  const pauses=detectVocalPauses(profile,110);
  const alignment=alignNarrationUnitsToPauses(phrases,duration,pauses);
  const boundaries=[0,...alignment.map(c=>c.timeSec),duration];
  const allocate=(chunks:readonly string[],lo:number,hi:number):SubtitleCue[]|undefined=>{
   let active=0;const spans=activeFrames.flatMap(f=>{const start=Math.max(lo,f.start),end=Math.min(hi,f.end);if(end<=start)return [];active+=end-start;return [{start,end,cumulative:active}];});
   if(!spans.length||active*1000<chunks.length*2)return;
   const weights=chunks.map(c=>Math.max(1,Array.from(c.replace(/\s/g,'')).length));
   const total=weights.reduce((a,b)=>a+b,0);
   function locate(target:number,start:boolean){
    if(target<=0)return spans[0].start;
    if(target>=active)return spans[spans.length-1].end;
    let low=0,high=spans.length-1;
    while(low<high){const mid=(low+high)>>>1;if(spans[mid].cumulative<target||(start&&spans[mid].cumulative===target))low=mid+1;else high=mid;}
    const row=spans[low];return Math.max(row.start,row.end-(row.cumulative-target));
   }
   let consumed=0;
   return chunks.map((_,i)=>{const startSec=ms(locate(active*consumed/total,true));consumed+=weights[i];const endSec=ms(locate(active*consumed/total,false));return {text:chunks[i],startSec,endSec};});
  };
  const perSentence=boundaries.length===groups.length+1?groups.map((g,i)=>allocate(g,boundaries[i],boundaries[i+1])):[];
  const cues=perSentence.length&&perSentence.every(Boolean)?perSentence.flatMap(c=>c??[]):allocate(groups.flat(),0,duration);
  if(!cues)throw Error('Too many captions for this audio duration.');
  const error = validateCues(cues, duration); if (error) throw new Error(error + ' Try fewer caption chunks.');
  return cues;
}
/** One scene per cue. Leading silence belongs to the first scene, gaps hold the preceding visual. */
export function cueSceneSpans(cues: readonly SubtitleCue[], duration: number) {
  const error = validateCues(cues, duration); if (error) throw new Error(error);
  return cues.map((cue, i) => {
    const startSec = i === 0 ? 0 : cue.startSec;
    const endSec = cues[i + 1]?.startSec ?? duration;
    return {startSec, endSec, durationSec: ms(endSec - startSec), caption: cue.text,
      captionWindow: {startSec: ms(cue.startSec - startSec), endSec: ms(Math.min(duration, cue.endSec) - startSec)}};
  });
}
export function sceneCaptionTiming(scene: Scene) {
  const duration = sceneDurationSec(scene);
  const start = Math.max(0, Math.min(duration, scene.captionWindow?.startSec ?? 0));
  const end = Math.max(start, Math.min(duration, scene.captionWindow?.endSec ?? duration));
  return {start, end, duration: end - start};
}
export function sceneDurationSec(scene: Pick<Scene, 'duration' | 'captionWindow'>) {
  return Math.max(scene.captionWindow ? 0.001 : 0.5, Number.isFinite(scene.duration) ? scene.duration : 0.5);
}

/** Trim a cue without crossing its neighbors, while preserving at least one millisecond. */
export function trimCueBoundary(cues: readonly SubtitleCue[], index: number, edge: 'start' | 'end', time: number, duration: number): SubtitleCue[] {
  const cue = cues[index];
  if (!cue || !Number.isFinite(time) || !Number.isFinite(duration) || validateCues(cues, duration)) return [...cues];
  const lo = edge === 'start' ? Math.ceil((cues[index - 1]?.endSec ?? 0) * 1000 - 1e-7) : Math.floor(cue.startSec * 1000 + 1e-7) + 1;
  const hi = edge === 'start' ? Math.ceil(cue.endSec * 1000 - 1e-7) - 1 : Math.floor(Math.min(cues[index + 1]?.startSec ?? duration, duration) * 1000 + 1e-7);
  if (hi < lo) return [...cues];
  const value = Math.min(hi, Math.max(lo, Math.round(time * 1000))) / 1000;
  const next = cues.map((c, i) => i !== index ? c : {...c, [edge === 'start' ? 'startSec' : 'endSec']:value, wordTimes: undefined});
  return validateCues(next, duration) ? [...cues] : next;
}
