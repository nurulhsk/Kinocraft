export type PreviewProfile = 'original' | 'adaptive' | 'balanced' | 'economy';
export const PREVIEW_PROFILES: Record<PreviewProfile, string> = {
  original: 'Original (60 FPS)', adaptive: 'Adaptive (60 FPS)', balanced: 'Balanced (60 FPS)', economy: 'Economy (60 FPS)',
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
    // 60 FPS minimum everywhere (owner 2026-12-23): every profile commits
    // on every rAF tick. A 16/33/41ms gate beats against 16.67ms rAF and
    // dropped commits in a stutter pattern during zoom/slide; profiles now
    // only record the preference, smoothness is never traded away.
    const interval = 0;
    if (!force && now - this.last < interval) return false;
    this.last = now; return true;
  }
}
