export type VoiceState = { state: 'playing' | 'buffering' | 'ended' | 'failed'; time: number };
/** One project clock. Never advance while required narration is unavailable. */
export class UnifiedSync {
  private position: number;
  private wall: number;
  private waitingSince: number | null = null;
  constructor(start: number, now: number, private voiceRequired: boolean) { this.position = start; this.wall = now; }
  sample(now: number, voice?: VoiceState): { time: number; state: 'playing' | 'buffering' | 'failed' } {
    const elapsed = Math.max(0, now - this.wall) / 1000;
    this.wall = now;
    if (this.voiceRequired) {
      if (voice?.state === 'failed') return {time:this.position,state:'failed'};
      if (!voice || voice.state === 'buffering') {
        this.waitingSince ??= now;
        return {time:this.position,state:now-this.waitingSince >= 15000 ? 'failed':'buffering'};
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
