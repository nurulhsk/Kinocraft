export type VoiceState = { state: 'playing' | 'buffering' | 'ended' | 'failed'; time: number };
/** One project clock. Never advance while required narration is unavailable.
 * While narration plays, the visual clock advances on the wall clock every
 * animation frame and only slews gently toward the audio timestamp:
 * HTMLAudioElement.currentTime can update in coarse steps, and snapping to
 * it each frame read as freeze-then-jump jitter (owner 2026-12-23). A large
 * error (seek / stall recovery / resume) still snaps so sync is never lost. */
export class UnifiedSync {
  private position: number;
  private wall: number;
  private waitingSince: number | null = null;
  private failed=false;
  private anchored=false;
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
        this.anchored=false;
        this.failed=timestamp-this.waitingSince>=15000;
        return {time:this.position,state:this.failed?'failed':'buffering'};
      }
      this.waitingSince = null;
      if (!this.anchored || Math.abs(voice.time-this.position)>0.35) {
        this.position = voice.time; this.anchored=true;
      } else {
        // Advance smoothly; correct drift at most +/-6% rate, never jump.
        const predicted=this.position+elapsed;
        const error=voice.time-predicted;
        // Converge over ~0.3s: per-frame correction is tiny (smooth),
        // sustained drift still closes instead of accumulating.
        const corrected=predicted+error*Math.min(0.5,elapsed*3);
        this.position=Math.max(this.position,corrected);
      }
      if (voice.state === 'ended') this.voiceRequired = false;
    } else this.position += elapsed;
    return {time:this.position,state:'playing'};
  }
}
export function loopDrift(actual:number, target:number, duration:number) {
  if (!(duration>0) || !Number.isFinite(duration)) return target-actual;
  return ((target-actual+duration/2)%duration+duration)%duration-duration/2;
}
