import type { VectorPath } from './vectorForge';
import { mixColor, shadeColor } from './drawingTexture';

/**
 * Graded paint pass (owner verdict 2026-12-23: illustration low level,
 * flat shapes). The SVG renderer already supports gradients, glow and
 * shadow, but sentence drawing emitted flat fills only, so every scene
 * read as basic icon shapes. This pass gives each closed fill a
 * directional light gradient (lit top-left, shaded bottom-right),
 * a soft contact shadow on hero-scale shapes and a real glow on
 * light-emitting parts — the graded flat-vector look of professional
 * illustration, still flat 2D, no 3D modelling.
 */
const HEX = /^#[0-9a-f]{6}$/i;

export function gradedPaint(paths: readonly VectorPath[]): VectorPath[] {
  return paths.map((p) => {
    if (!p.closed || !HEX.test(p.fill) || p.gradient || p.paintStack) return p;
    const xs = p.nodes.map((n) => n.x), ys = p.nodes.map((n) => n.y);
    const w = (Math.max(...xs) - Math.min(...xs)) / 1000;
    const h = (Math.max(...ys) - Math.min(...ys)) / 1000;
    const area = w * h;
    if (area < 0.0004) return p; // specks stay flat
    const light = shadeColor(p.fill, 0.16);
    const shade = shadeColor(p.fill, -0.08);
    const glowName = /glow|light|halo|lamp|flame|sun|moon|sparkle|biolum|lantern/i.test(p.name);
    return {
      ...p,
      gradient: {
        kind: 'linear' as const, angle: 135,
        stops: [
          { offset: 0, color: light },
          { offset: 0.55, color: p.fill },
          { offset: 1, color: shade },
        ],
      },
      ...(glowName
        ? { glow: { mode: 'outer' as const, color: mixColor(p.fill, '#ffffff', 0.35), radius: 18, opacity: 0.55 } }
        : area > 0.02 && area < 0.6
          ? { shadow: { color: '#0a1420', offsetX: 4, offsetY: 7, blur: 10, opacity: 0.28 } }
          : {}),
    };
  });
}
