export type VoiceState = { state: 'playing' | 'buffering' | 'ended' | 'failed'; time: number };
/** One project clock. Never advance while required narration is unavailable. */
export class UnifiedSync {
  private position: number;
  private wall: number;
  private waitingSince: number | null = null;
  private failed=false;
  constructor(start: number, now: number, private voiceRequired: boolean) { this.position = Number.isFinite(start)?Math.max(0,start):0; this.wall = Number.isFinite(now)?now:0; }
  sample(now: number, voice?: VoiceState): { time: number; state: 'playing' | 'buffering' | 'failed' } {
    if(this.failed)return {time:this.position,state:'failed'};
    const timestamp=Number.isFinite(now)?Math.max(this.wall,now):this.wall;
    const elapsed = (timestamp - this.wall) / 1000;
    this.wall = timestamp;
    if (this.voiceRequired) {
      if (voice?.state === 'failed') {this.failed=true;return {time:this.position,state:'failed'};}
      if (!voice || voice.state === 'buffering' || !Number.isFinite(voice.time) || voice.time<0) {
        this.waitingSince ??= timestamp;
        this.failed=timestamp-this.waitingSince>=15000;
        return {time:this.position,state:this.failed?'failed':'buffering'};
      }
      this.waitingSince = null;
      if (Number.isFinite(voice.time)) this.position = Math.max(this.position, voice.time);
      if (voice.state === 'ended') this.voiceRequired = false;
    } else this.position += elapsed;
    return {time:this.position,state:'playing'};
  }
}
export function loopDrift(actual:number, target:number, duration:number) {
  if (!(duration>0) || !Number.isFinite(duration)) return target-actual;
  return ((target-actual+duration/2)%duration+duration)%duration-duration/2;
}
