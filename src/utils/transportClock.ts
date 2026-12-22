/** Monotonic transport; seeking rebases time instead of accumulating frame deltas. */
export class TransportClock {
  private offset = 0;
  private origin = 0;
  seek(seconds: number, now: number) {
    this.offset = Math.max(0, seconds);
    this.origin = now;
  }
  time(now: number) { return this.offset + Math.max(0, now - this.origin) / 1000; }
}
