import type {VideoProject} from '../types/studio';
import {hasPulseAudioMix} from './pulseAudioRuntime';
import {createPulseVoiceGraph} from './pulseVoiceGraph';
/**
 * Lightweight synchronized HTMLAudioElement controller for real voiceover playback
 * across both the main Editor Timeline and the PulseCut Analyzer preview.
 */
/** True only for http(s) voice URLs on another origin. blob:/data:/
 * relative/same-origin voice (her uploaded audio, studio asset) can
 * never taint a media-element source. */
export function voiceUrlIsCrossOrigin(url:string,pageOrigin?:string):boolean{
  if(!/^https?:\/\//i.test(url))return false;
  try{return new URL(url).origin!==(pageOrigin??(typeof window!=='undefined'?window.location.origin:''));}catch{return false;}
}
/** Voice element for createMediaElementSource. When the PulseCut mix
 * graph will capture this element, crossOrigin MUST be set before
 * src — `new Audio(url)` starts a no-CORS load, a cross-origin voice
 * loaded that way is origin-tainted, and the graph then outputs pure
 * silence: narration playing, nothing heard (same root cause as the
 * royalty-bed silence, voxScoreEngine.createBedAudioElement).
 * Without the graph, direct playback stays no-CORS so a voice host
 * without CORS headers still plays. */
export function createVoiceAudioElement(url:string,cors:boolean,make:()=>HTMLAudioElement=()=>new Audio()):HTMLAudioElement{
  const el=make();
  if(cors)el.crossOrigin='anonymous';
  el.preload='auto';
  el.src=url;
  return el;
}
export class VoiceoverAudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private mixContext:AudioContext|null=null;
  private mixGraph:ReturnType<typeof createPulseVoiceGraph>|null=null;
  private audioCors=false;
  private corsFailedUrl:string|null=null;

  private ensureAudio(url: string, cors=false): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    // Recreate when the CORS mode changes and no graph has captured
    // the element yet: a no-CORS element handed to the mix graph is
    // tainted silence, a CORS element played direct can fail to load
    // on a host without CORS headers.
    if (!this.audio || this.currentUrl !== url || (cors!==this.audioCors&&!this.mixGraph)) {
      if (this.audio) {
        this.audio.pause();
        this.audio.src = '';
      }
      if(this.mixContext)void this.mixContext.close().catch(()=>{});this.mixContext=null;this.mixGraph=null;
      this.audio = createVoiceAudioElement(url,cors);
      this.audioCors=cors;
      this.currentUrl = url;
    }
    return this.audio;
  }

  public play(url: string, startTimeSec = 0, volume = 1, muted = false, exact = false, mixProject?:VideoProject): Promise<void> {
    const wantsGraph=!!mixProject&&hasPulseAudioMix(mixProject);
    // Cross-origin voice + mix graph needs the CORS load; if that
    // load already failed once (host sends no CORS headers), fall
    // back to no-CORS direct playback — voice audible without the
    // mix graph beats a silent narration.
    const cors=wantsGraph&&voiceUrlIsCrossOrigin(url)&&this.corsFailedUrl!==url;
    const el = this.ensureAudio(url,cors);
    if (!el) return Promise.reject(new Error('Audio unavailable'));
    el.muted = muted;
    let resume:Promise<void>|undefined;
    const useGraph=wantsGraph&&(!voiceUrlIsCrossOrigin(url)||cors);
    if(useGraph&&!this.mixGraph){try{this.mixContext=new AudioContext();this.mixGraph=createPulseVoiceGraph(this.mixContext,this.mixContext.destination);this.mixContext.createMediaElementSource(el).connect(this.mixGraph.input);}catch(error){if(this.mixContext)void this.mixContext.close().catch(()=>{});this.mixContext=null;this.mixGraph=null;return Promise.reject(error);}}
    if(this.mixGraph){el.volume=1;if(mixProject)this.mixGraph.update(mixProject,startTimeSec);else this.mixGraph.bypass(volume);if(this.mixContext?.state==='suspended')resume=this.mixContext.resume();}else el.volume=Math.max(0,Math.min(1,volume));
    if (Number.isFinite(startTimeSec) && (exact || Math.abs(el.currentTime - startTimeSec) > 0.12)) {
      try {
        el.currentTime = Math.max(0, startTimeSec);
      } catch {
        // Ignore seek before metadata ready
      }
    }
    const play=el.play();const playback=resume?Promise.all([resume,play]).then(()=>{}):play;
    // CORS load refused by the voice host: remember it and retry
    // once as no-CORS direct playback instead of failing silent.
    const guarded=cors?playback.catch(error=>{if(el.error){this.corsFailedUrl=url;if(this.mixContext)void this.mixContext.close().catch(()=>{});this.mixContext=null;this.mixGraph=null;return this.play(url,startTimeSec,volume,muted,exact,mixProject);}throw error;}):playback;
    // Existing audition callers may ignore the promise; the main transport handles it.
    void guarded.catch(() => {});
    return guarded;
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
