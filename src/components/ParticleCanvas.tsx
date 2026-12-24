import { useEffect, useRef } from 'react';
import { drawParticles, normalizeParticles, type ParticleSettings } from '../utils/particleForge';

/** ParticleForge in the live preview (export already drew it;
 * the stage did not, so PulseCut's atmosphere was invisible
 * until export). Deterministic: same settings + time, same frame.
 * One resize observer for the component's life — recreating it
 * per animation frame was churn on low-end machines. */
export function ParticleCanvas({ settings, time }: { settings: ParticleSettings; time: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const paintRef = useRef<() => void>(() => {});

  paintRef.current = () => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // clientWidth/Height, not getBoundingClientRect: no forced
    // layout on every animation frame (low-end smoothness).
    const dpr = Math.min(1.25, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    const s = normalizeParticles(settings);
    if (s) drawParticles(ctx, s, time, 0, 0, w, h);
  };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => paintRef.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { paintRef.current(); }, [settings, time]);

  return <canvas ref={ref} className="block w-full h-full pointer-events-none" aria-label="Particles" />;
}
