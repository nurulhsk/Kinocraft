import type { AudioTrack } from '../types/studio';

class StudioAudioSynth {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private step = 0;
  private activeTrackId: string | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(()=>{});
    }
    return this.ctx;
  }

  public start(track: AudioTrack, volume = 0.5): void {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !Number.isFinite(volume) || volume<=0 || !Number.isFinite(track.bpm) || track.bpm<=0 || !track.notes.length || track.notes.some(n=>!Number.isFinite(n)||n<=0)) return;

    this.activeTrackId = track.id;
    this.step = 0;
    const intervalMs = Math.max(180, Math.round((60 / track.bpm) * 500));

    const playNote = () => {
      if (!this.ctx || this.activeTrackId !== track.id) return;
      const now = this.ctx.currentTime;
      const freq = track.notes[this.step % track.notes.length];
      this.step += 1;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const peak = Math.max(0.01, Math.min(0.18, volume * 0.16));
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + intervalMs / 1000 * 0.9);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + intervalMs / 1000);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    };

    playNote();
    this.timer = window.setInterval(playNote, intervalMs);
  }

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.activeTrackId = null;
  }

  public getActiveTrackId(): string | null {
    return this.activeTrackId;
  }
}

export const audioSynth = new StudioAudioSynth();
