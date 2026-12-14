/** Shared finite waveform interpolation for AudioMaster and VoxScore. */
const peak=(v:number)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;
export function sampleNarrationPeak(samples:readonly number[],duration:number,time:number):number{
 if(!samples.length||!Number.isFinite(duration)||duration<=0||!Number.isFinite(time)||time<0||time>=duration)return 0;
 const x=time/duration*(samples.length-1),lo=Math.floor(x),hi=Math.min(samples.length-1,lo+1),f=x-lo;
 return peak(samples[lo])*(1-f)+peak(samples[hi])*f;
}
export function boundedEnvelopeCount(count:number):number{return Number.isFinite(count)?Math.max(16,Math.min(16384,Math.round(count))):96;}
export function validEnvelopeMarkers(markers:readonly number[]|undefined,duration:number):number[]{
 if(!Array.isArray(markers)||!Number.isFinite(duration)||duration<=0)return [];
 return markers.filter(t=>Number.isFinite(t)&&t>=0&&t<duration);
}
