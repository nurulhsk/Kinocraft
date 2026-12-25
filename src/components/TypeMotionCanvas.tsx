import { useEffect, useRef } from 'react';
import type { CanvasElement } from '../types/studio';
import { drawTypeMotion, normalizeTypeMotion, typeMotionSettledTime } from '../utils/typeMotion';
import { applyLayerTextCase, layerCanvasFont, resolvedLayerLineHeight, setCanvasLetterSpacing } from '../utils/layerFonts';

/** TypeMotion in the live preview. Painted per frame while the
 * reveal runs, then settled type is left alone. The resize
 * observer lives for the component's life — creating and
 * destroying one (plus a fonts.ready promise) on every frame
 * was measurable churn in frame timing on low-end machines. */
export function TypeMotionCanvas({ element, time, unit }: { element: CanvasElement; time: number; unit: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const paintRef = useRef<() => void>(() => {});

  paintRef.current = () => {
    const canvas = ref.current;
    if (!canvas) return;
    const s = normalizeTypeMotion(element.typeMotion);
    if (!s) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const cw = Math.ceil(w * dpr), ch = Math.ceil(h * dpr);
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Reset, never accumulate: scale() per paint without a
    // reset compounds whenever the canvas size is unchanged.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const size = Math.round(element.fontSize * 1.15 * unit);
    ctx.font = layerCanvasFont(element, element.type === 'heading'
      ? `700 ${size}px "Plus Jakarta Sans", sans-serif`
      : `400 ${size}px "DM Sans", sans-serif`);
    setCanvasLetterSpacing(ctx, element, size);
    ctx.fillStyle = element.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    drawTypeMotion(ctx, applyLayerTextCase(element, element.text ?? ''), 0, 0, w, size,
      size * resolvedLayerLineHeight(element), time, s, unit);
  };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => paintRef.current());
    observer.observe(canvas);
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) paintRef.current(); });
    return () => { alive = false; observer.disconnect(); };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const s = normalizeTypeMotion(element.typeMotion);
    const settled = !!s && s.effect !== 'gradient' && s.effect !== 'counter'
      && time >= typeMotionSettledTime(element.text ?? '', s);
    // Settled paint is only reusable for the same text/settings;
    // a manual edit after settling must repaint, not keep the
    // old words frozen on the canvas.
    const key = JSON.stringify([element.text, element.typeMotion, element.fontSize, element.color, element.textCase, element.fontFamily, element.fontWeight, element.letterSpacing, element.lineHeight]);
    if (settled && canvas.dataset.settled === key) return;
    paintRef.current();
    if (settled) canvas.dataset.settled = key;
    else delete canvas.dataset.settled;
  }, [element, time, unit]);

  return <canvas ref={ref} className="w-full h-full block pointer-events-none" aria-label={element.text ?? 'Animated text'} />;
}
