/**
 * Lightweight synchronized HTMLAudioElement controller for real voiceover playback
 * across both the main Editor Timeline and the PulseCut Analyzer preview.
 */
class VoiceoverAudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;

  private ensureAudio(url: string): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio || this.currentUrl !== url) {
      if (this.audio) {
        this.audio.pause();
        this.audio.src = '';
      }
      this.audio = new Audio(url);
      this.audio.preload = 'auto';
      this.currentUrl = url;
    }
    return this.audio;
  }

  public play(url: string, startTimeSec = 0, volume = 1, muted = false): void {
    const el = this.ensureAudio(url);
    if (!el) return;
    el.muted = muted;
    el.volume = Math.max(0, Math.min(1, volume));
    if (Number.isFinite(startTimeSec) && Math.abs(el.currentTime - startTimeSec) > 0.12) {
      try {
        el.currentTime = Math.max(0, startTimeSec);
      } catch {
        // Ignore seek before metadata ready
      }
    }
    void el.play().catch(() => {
      // Headless browsers or autoplay policies may reject play() silently
    });
  }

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

  public getCurrentTime(): number {
    return this.audio?.currentTime ?? 0;
  }
}

export const voiceoverPlayer = new VoiceoverAudioPlayer();
