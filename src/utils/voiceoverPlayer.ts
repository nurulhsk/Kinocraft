import type {VideoProject} from '../types/studio';
import {hasPulseAudioMix} from './pulseAudioRuntime';
import {createPulseVoiceGraph} from './pulseVoiceGraph';
/**
 * Lightweight synchronized HTMLAudioElement controller for real voiceover playback
 * across both the main Editor Timeline and the PulseCut Analyzer preview.
 */
export class VoiceoverAudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private mixContext:AudioContext|null=null;
  private mixGraph:ReturnType<typeof createPulseVoiceGraph>|null=null;

  private ensureAudio(url: string): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio || this.currentUrl !== url) {
      if (this.audio) {
        this.audio.pause();
        this.audio.src = '';
      }
      if(this.mixContext)void this.mixContext.close().catch(()=>{});this.mixContext=null;this.mixGraph=null;
      this.audio = new Audio(url);
      this.audio.preload = 'auto';
      this.currentUrl = url;
    }
    return this.audio;
  }

  public play(url: string, startTimeSec = 0, volume = 1, muted = false, exact = false, mixProject?:VideoProject): Promise<void> {
    const el = this.ensureAudio(url);
    if (!el) return Promise.reject(new Error('Audio unavailable'));
    el.muted = muted;
    let resume:Promise<void>|undefined;
    if(mixProject&&hasPulseAudioMix(mixProject)&&!this.mixGraph){try{this.mixContext=new AudioContext();this.mixGraph=createPulseVoiceGraph(this.mixContext,this.mixContext.destination);this.mixContext.createMediaElementSource(el).connect(this.mixGraph.input);}catch(error){if(this.mixContext)void this.mixContext.close().catch(()=>{});this.mixContext=null;this.mixGraph=null;return Promise.reject(error);}}
    if(this.mixGraph){el.volume=1;if(mixProject)this.mixGraph.update(mixProject,startTimeSec);else this.mixGraph.bypass(volume);if(this.mixContext?.state==='suspended')resume=this.mixContext.resume();}else el.volume=Math.max(0,Math.min(1,volume));
    if (Number.isFinite(startTimeSec) && (exact || Math.abs(el.currentTime - startTimeSec) > 0.12)) {
      try {
        el.currentTime = Math.max(0, startTimeSec);
      } catch {
        // Ignore seek before metadata ready
      }
    }
    const play=el.play();const playback=resume?Promise.all([resume,play]).then(()=>{}):play;
    // Existing audition callers may ignore the promise; the main transport handles it.
    void playback.catch(() => {});
    return playback;
  }

  public updateMix(project:VideoProject,time:number):void{this.mixGraph?.update(project,time);}

  public seek(timeSec: number): void {
    if (!this.audio || !Number.isFinite(timeSec)) return;
    try {
      this.audio.currentTime = Math.max(0, timeSec);
    } catch {
      // Ignore if audio metadata not loaded yet
    }
  }

  public setMuted(muted: boolean): void {
    if (this.audio) {
      this.audio.muted = muted;
    }
  }

  public pause(): void {
    if (this.audio) {
      this.audio.pause();
    }
  }

  public stop(): void {
    if (this.audio) {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
  }

  public syncState(url: string): import('./unifiedSync').VoiceState {
    const el = this.audio;
    if (!el || this.currentUrl !== url || el.error) return {state:'failed', time:0};
    const time = el.currentTime;
    if (el.ended) return {state:'ended', time};
    if (el.paused || el.seeking || el.readyState < 3) return {state:'buffering', time};
    return {state:'playing', time};
  }

  public getMasterTime(url: string): number | null {
    const el = this.audio;
    if (!el || this.currentUrl !== url || el.ended || el.error || el.paused || !Number.isFinite(el.currentTime)) return null;
    return el.currentTime;
  }

  public getCurrentTime(): number {
    return this.audio?.currentTime ?? 0;
  }
}

export const voiceoverPlayer = new VoiceoverAudioPlayer();
