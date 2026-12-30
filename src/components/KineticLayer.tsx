import { useRef, useState } from 'react';
import type { CanvasElement } from '../types/studio';
import {
  clonePoints, kineticBounds, pointsToPath, sampleLetter, upsertKineticKeyframe,
  type KineticTextData, type PathPoint,
} from '../utils/kineticType';

// Kinetic typography as a real scene layer (Alisha, 2026-12-30):
// letters are vector paths sampled at the scene playhead, so the
// main preview and Kinocraft export morph the same way. When the
// layer is selected and paused, red anchor dots drag to warp a
// letter; the warp lands as a keyframe at the playhead time on
// the per-letter track in the layer timeline.
export function KineticLayer({ el, time, editable, onUpdate }: {
  el: CanvasElement;
  time: number;
  editable: boolean;
  onUpdate?: (id: string, patch: Partial<CanvasElement>) => void;
}) {
  const data = el.kinetic as KineticTextData;
  const [draft, setDraft] = useState<KineticTextData | null>(null);
  const [selectedLetter, setSelectedLetter] = useState(0);
  const drag = useRef<{ letter: number; point: number; startX: number; startY: number; orig: PathPoint[] } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const shown = draft ?? data;
  const bounds = kineticBounds(shown.letters);

  const beginDrag = (e: React.PointerEvent, letter: number, point: number, points: PathPoint[]) => {
    if (!editable || el.locked) return;
    e.stopPropagation(); e.preventDefault();
    drag.current = { letter, point, startX: e.clientX, startY: e.clientY, orig: clonePoints(points) };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current, svg = svgRef.current;
    if (!d || !svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = bounds.width / Math.max(1, rect.width);
    const scaleY = bounds.height / Math.max(1, rect.height);
    const dx = (e.clientX - d.startX) * scaleX;
    const dy = (e.clientY - d.startY) * scaleY;
    const points = d.orig.map((p, i) => i === d.point ? {
      ...p, x: p.x + dx, y: p.y + dy,
      x1: p.x1 === undefined ? undefined : p.x1 + dx,
      y1: p.y1 === undefined ? undefined : p.y1 + dy,
      x2: p.x2 === undefined ? undefined : p.x2 + dx,
      y2: p.y2 === undefined ? undefined : p.y2 + dy,
    } : p);
    const existing = (data.keyframes[d.letter] ?? []).find(k => Math.abs(k.time - time) <= 0.03);
    setDraft(upsertKineticKeyframe(data, d.letter, {
      time, points, fill: existing?.fill ?? data.fill, easing: existing?.easing ?? 'easeInOut',
    }));
  };
  const endDrag = () => {
    if (drag.current && draft && onUpdate) onUpdate(el.id, { kinetic: draft });
    drag.current = null; setDraft(null);
  };

  return (
    <svg ref={svgRef} data-testid="kinetic-layer" viewBox={`-10 ${-bounds.yOffset} ${bounds.width} ${bounds.height}`}
      className="w-full h-full overflow-visible" preserveAspectRatio="xMidYMid meet">
      {shown.letters.map((letter, li) => {
        if (!letter.base.length) return null;
        const sampled = sampleLetter(letter.base, shown.fill, shown.keyframes[li] ?? [], time);
        return (
          <g key={li}>
            <path d={pointsToPath(sampled.points)} fill={sampled.fill} onPointerDown={editable ? e => { e.stopPropagation(); setSelectedLetter(li); } : undefined} />
            {editable && li === selectedLetter && sampled.points.map((p, pi) => p.type === 'Z' ? null : (
              <circle key={pi} data-kinetic-anchor={`${li}-${pi}`} cx={p.x} cy={p.y} r={4.5}
                fill="#FF3B30" stroke="#fff" strokeWidth={1.6} className="cursor-move touch-none"
                onPointerDown={e => beginDrag(e, li, pi, sampled.points)}
                onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
