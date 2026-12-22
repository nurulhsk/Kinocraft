/** Conservative explicit editorial silence cues; not acoustic silence detection. */
export function requestsPulseSilence(text:string):boolean {
 const normalized=text.trim();
 if (/\b(?:no|not|never|without|might|could|perhaps|imagine)\b|\?/i.test(normalized)) return false;
 return /\b(?:a moment of silence|in complete silence|silent tribute|let there be silence|remain in silence|observe silence)\b/i.test(normalized);
}
export function entirelySilentDirection(scenes:readonly {caption?:string;duration:number}[]):boolean {
 return scenes.length>0 && scenes.every(s=>Number.isFinite(s.duration)&&s.duration>0&&requestsPulseSilence(s.caption??''));
}
