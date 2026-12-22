export type PreviewProfile = 'original' | 'adaptive' | 'balanced' | 'economy';
export const PREVIEW_PROFILES: Record<PreviewProfile, string> = {
  original: 'Original (60 FPS)', adaptive: 'Adaptive', balanced: 'Balanced (up to 30 FPS)', economy: 'Economy (up to 24 FPS)',
};
export function parsePreviewProfile(value: unknown): PreviewProfile {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PREVIEW_PROFILES, value) ? value as PreviewProfile : 'original';
}
// Only schedules UI samples; never alters the transport clock or export timestamps.
export class PreviewPacer {
  private last = -Infinity;
  private lastTick: number | undefined;
  private average = 16;
  private adaptiveInterval = 16;
  private profile: PreviewProfile | undefined;
  shouldCommit(now: number, profile: PreviewProfile, force = false): boolean {
    if (profile !== this.profile) {
      this.profile = profile; this.last = -Infinity; this.lastTick = undefined;
      this.average = 16; this.adaptiveInterval = 16;
    }
    if (this.lastTick !== undefined) {
      const delta = now - this.lastTick;
      if (delta > 0 && delta < 250) this.average = this.average * .9 + delta * .1;
    }
    this.lastTick = now;
    if (profile === 'adaptive') {
      if (this.average > 35) this.adaptiveInterval = 41;
      else if (this.average > 22 && this.adaptiveInterval === 16) this.adaptiveInterval = 33;
      else if (this.average < 19) this.adaptiveInterval = 16;
      else if (this.average < 29 && this.adaptiveInterval === 41) this.adaptiveInterval = 33;
    }
    // Original = every rAF tick. A 16ms gate beats against 16.67ms rAF
    // and drops commits in a stutter pattern during zoom/slide.
    const interval = profile === 'original' ? 0 : profile === 'balanced' ? 33 : profile === 'economy' ? 41 : this.adaptiveInterval;
    if (!force && now - this.last < interval) return false;
    this.last = now; return true;
  }
}
