import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CanvasElement } from '../types/studio';
import {
  clonePoints, deleteAnchorPoint, insertAnchorPoint, kineticBounds, pointsToPath,
  sampleLetter, transformAnchorGroup, upsertKineticKeyframe,
  type KineticShape, type KineticTextData, type PathPoint,
} from '../utils/kineticType';

// Kinetic typography as a real scene layer (Alisha, 2026-12-30):
// letters are vector paths sampled at the scene playhead, so the
// main preview and Kinocraft export morph the same way. When the
// layer is selected and paused it becomes a small vector editor:
// red anchors drag to warp (auto-keyframe at the playhead), bezier
// handles bend segments, shift-click / marquee multi-selects,
// double-click inserts an anchor, Delete removes anchors/shapes.
// Every edit goes through onUpdate(el.id, { kinetic }) so Kinocraft
// undo/redo/autosave applies; drags draft locally and commit on
// release. Motion blur trails render in export too; onion skin is
// an editing aid only.

type Sampled = ReturnType<typeof sampleLetter>;
type Pt = { x: number; y: number };

/** Rotate/scale pivot: the letter's base bbox centre, matching the
 *  core export bake so preview and export transform identically. */
const pivotOf = (base: PathPoint[]): Pt => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of base) {
    if (p.type === 'Z') continue;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return Number.isFinite(minX) ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } : { x: 0, y: 0 };
};

const centroid = (points: PathPoint[]): Pt => {
  const pts = points.filter(p => p.type !== 'Z');
  if (!pts.length) return { x: 0, y: 0 };
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
};

/** Letter-local point -> layer (SVG) coords under the sampled
 *  translate / rotate / scale about the letter pivot. */
const letterToLayer = (p: Pt, s: Sampled, c: Pt): Pt => {
  const rad = ((s.rotation ?? 0) * Math.PI) / 180;
  const scale = s.scale ?? 1;
  const dx = (p.x - c.x) * scale, dy = (p.y - c.y) * scale;
  return {
    x: c.x + (s.x ?? 0) + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: c.y + (s.y ?? 0) + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
};

/** Layer-space pointer delta -> letter-local delta. */
const deltaToLetter = (d: Pt, s: Sampled): Pt => {
  const rad = ((s.rotation ?? 0) * Math.PI) / 180;
  const scale = s.scale ?? 1;
  return {
    x: (d.x * Math.cos(rad) + d.y * Math.sin(rad)) / scale,
    y: (-d.x * Math.sin(rad) + d.y * Math.cos(rad)) / scale,
  };
};

const letterTransform = (s: Sampled, c: Pt): string =>
  `translate(${s.x ?? 0} ${s.y ?? 0}) translate(${c.x} ${c.y}) rotate(${s.rotation ?? 0}) scale(${s.scale ?? 1}) translate(${-c.x} ${-c.y})`;

interface Handle { pos: Pt; real: boolean }

/** Incoming handle of anchor i (its own x2/y2 for C, x1/y1 for Q)
 *  and outgoing handle (next point's x1/y1). Straight L segments
 *  report a virtual handle a third along the segment, so dragging
 *  it bends the segment into a cubic from exactly the straight
 *  shape (controls at the thirds reproduce the line). */
function anchorHandles(points: PathPoint[], i: number): { incoming?: Handle; outgoing?: Handle } {
  const p = points[i];
  if (!p || p.type === 'Z') return {};
  let incoming: Handle | undefined;
  if (p.type === 'C') incoming = { pos: { x: p.x2 ?? p.x, y: p.y2 ?? p.y }, real: true };
  else if (p.type === 'Q') incoming = { pos: { x: p.x1 ?? p.x, y: p.y1 ?? p.y }, real: true };
  else if (p.type === 'L' && points[i - 1]) {
    const prev = points[i - 1];
    incoming = { pos: { x: prev.x + ((p.x - prev.x) * 2) / 3, y: prev.y + ((p.y - prev.y) * 2) / 3 }, real: false };
  }
  let outgoing: Handle | undefined;
  const n = points[i + 1];
  if (n && n.type !== 'Z' && n.type !== 'M') {
    if (n.type === 'C' || n.type === 'Q') outgoing = { pos: { x: n.x1 ?? p.x, y: n.y1 ?? p.y }, real: true };
    else outgoing = { pos: { x: p.x + (n.x - p.x) / 3, y: p.y + (n.y - p.y) / 3 }, real: false };
  }
  return { incoming, outgoing };
}

/** Move one bezier handle, converting an L segment to C as needed. */
function setHandle(points: PathPoint[], i: number, which: 'in' | 'out', pos: Pt): void {
  if (which === 'in') {
    const p = points[i];
    if (!p) return;
    if (p.type === 'Q') { p.x1 = pos.x; p.y1 = pos.y; }
    else if (p.type === 'C') { p.x2 = pos.x; p.y2 = pos.y; }
    else if (p.type === 'L' && points[i - 1]) {
      const prev = points[i - 1];
      p.type = 'C';
      p.x1 = prev.x + (p.x - prev.x) / 3; p.y1 = prev.y + (p.y - prev.y) / 3;
      p.x2 = pos.x; p.y2 = pos.y;
    }
  } else {
    const a = points[i], n = points[i + 1];
    if (!a || !n || n.type === 'Z' || n.type === 'M') return;
    if (n.type === 'C' || n.type === 'Q') { n.x1 = pos.x; n.y1 = pos.y; }
    else {
      n.type = 'C';
      n.x1 = pos.x; n.y1 = pos.y;
      n.x2 = n.x - (n.x - a.x) / 3; n.y2 = n.y - (n.y - a.y) / 3;
    }
  }
}

/** Shift selected anchors by (dx, dy) in letter-local coords.
 *  Handles follow their anchor: x2/y2 belong to the point itself,
 *  x1/y1 to the previous point (a Q control follows either end). */
function moveAnchors(orig: PathPoint[], indices: number[], dx: number, dy: number): PathPoint[] {
  const sel = new Set(indices);
  return orig.map((p, j) => {
    const q = { ...p };
    if (sel.has(j)) { q.x += dx; q.y += dy; }
    if (q.x2 !== undefined && sel.has(j)) { q.x2 += dx; q.y2 = (q.y2 ?? 0) + dy; }
    if (q.x1 !== undefined && (sel.has(j - 1) || (p.type === 'Q' && sel.has(j)))) {
      q.x1 += dx; q.y1 = (q.y1 ?? 0) + dy;
    }
    return q;
  });
}

type Drag =
  | { kind: 'anchors'; letter: number; indices: number[]; start: Pt; orig: PathPoint[]; sampled: Sampled; moved: boolean }
  | { kind: 'handle'; letter: number; anchor: number; which: 'in' | 'out'; start: Pt; orig: PathPoint[]; sampled: Sampled; handlePos: Pt; moved: boolean }
  | { kind: 'group'; mode: 'scale' | 'rotate'; letter: number; indices: number[]; orig: PathPoint[]; center: Pt; start: Pt; moved: boolean }
  | { kind: 'shape'; id: string; start: Pt; orig: KineticShape; moved: boolean }
  | { kind: 'marquee'; start: Pt };

export function KineticLayer({ el, time, editable, onUpdate }: {
  el: CanvasElement;
  time: number;
  editable: boolean;
  onUpdate?: (id: string, patch: Partial<CanvasElement>) => void;
}) {
  const data = el.kinetic as KineticTextData;
  const [draft, setDraftState] = useState<KineticTextData | null>(null);
  const draftRef = useRef<KineticTextData | null>(null);
  const [selectedLetter, setSelectedLetter] = useState(0);
  const [selectedAnchors, setSelectedAnchors] = useState<number[]>([]);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const canEdit = editable && !el.locked && !!onUpdate;
  const shown = draft ?? data;
  const bounds = kineticBounds(shown.letters);

  const setDraft = (d: KineticTextData | null) => { draftRef.current = d; setDraftState(d); };
  const commit = (next: KineticTextData) => onUpdate?.(el.id, { kinetic: next });

  const sampledLetters = useMemo(
    () => shown.letters.map((letter, li) =>
      letter.base.length ? sampleLetter(letter.base, shown.fill, shown.keyframes[li] ?? [], time) : null),
    [shown, time],
  );
  const trailLetters = useMemo(
    () => (shown.motionBlur
      ? [0.03, 0.06, 0.09].map(dt => shown.letters.map((letter, li) =>
          letter.base.length ? sampleLetter(letter.base, shown.fill, shown.keyframes[li] ?? [], time - dt) : null))
      : []),
    [shown, time],
  );

  /** Client coords -> layer (SVG viewBox) coords, letterbox-aware. */
  const toLayer = (clientX: number, clientY: number): Pt => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
      return { x: pt.x, y: pt.y };
    }
    const rect = svg.getBoundingClientRect();
    return {
      x: -10 + ((clientX - rect.left) / Math.max(1, rect.width)) * bounds.width,
      y: -bounds.yOffset + ((clientY - rect.top) / Math.max(1, rect.height)) * bounds.height,
    };
  };

  /** Draft/commit a warp of one letter as a keyframe at the playhead,
   *  preserving the keyframe's (or sampled) fill/stroke/transform. */
  const warpDraft = (letter: number, points: PathPoint[], sampled: Sampled): KineticTextData => {
    const existing = (data.keyframes[letter] ?? []).find(k => Math.abs(k.time - time) <= 0.03);
    return upsertKineticKeyframe(data, letter, {
      ...existing,
      time,
      points,
      fill: existing?.fill ?? sampled.fill ?? data.fill,
      easing: existing?.easing ?? 'easeInOut',
      ...(existing?.stroke === undefined && sampled.stroke && sampled.stroke !== 'none' ? { stroke: sampled.stroke } : {}),
      strokeWidth: existing?.strokeWidth ?? (sampled.stroke !== 'none' ? sampled.strokeWidth : undefined),
      opacity: existing?.opacity ?? sampled.opacity ?? 1,
      x: existing?.x ?? sampled.x ?? 0,
      y: existing?.y ?? sampled.y ?? 0,
      scale: existing?.scale ?? sampled.scale ?? 1,
      rotation: existing?.rotation ?? sampled.rotation ?? 0,
    });
  };

  const beginDrag = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation(); e.preventDefault();
    drag.current = d;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  const onAnchorDown = (e: React.PointerEvent, letter: number, point: number, sampled: Sampled) => {
    if (!canEdit) return;
    setSelectedLetter(letter);
    setSelectedShapeId(null);
    let indices: number[];
    if (e.shiftKey) {
      indices = selectedAnchors.includes(point)
        ? selectedAnchors.filter(i => i !== point)
        : [...selectedAnchors, point];
      setSelectedAnchors(indices);
      if (!indices.includes(point)) { e.stopPropagation(); e.preventDefault(); return; }
    } else if (selectedLetter === letter && selectedAnchors.includes(point) && selectedAnchors.length > 1) {
      indices = selectedAnchors; // keep the group for a group drag
    } else {
      indices = [point];
      setSelectedAnchors(indices);
    }
    beginDrag(e, {
      kind: 'anchors', letter, indices, start: toLayer(e.clientX, e.clientY),
      orig: clonePoints(sampled.points), sampled, moved: false,
    });
  };

  const onHandleDown = (e: React.PointerEvent, letter: number, anchor: number, which: 'in' | 'out', sampled: Sampled, handlePos: Pt) => {
    if (!canEdit) return;
    beginDrag(e, {
      kind: 'handle', letter, anchor, which, start: toLayer(e.clientX, e.clientY),
      orig: clonePoints(sampled.points), sampled, handlePos, moved: false,
    });
  };

  const onGroupHandleDown = (e: React.PointerEvent, mode: 'scale' | 'rotate', letter: number, sampled: Sampled, center: Pt) => {
    if (!canEdit) return;
    beginDrag(e, {
      kind: 'group', mode, letter, indices: [...selectedAnchors],
      orig: clonePoints(sampled.points), center, start: toLayer(e.clientX, e.clientY), moved: false,
    });
  };

  const shapeOffset = (shape: KineticShape, samples: (Sampled | null)[]): Pt => {
    const parent = shape.parentLetter;
    if (parent == null || parent < 0 || parent >= shown.letters.length) return { x: 0, y: 0 };
    const sampled = samples[parent];
    if (!sampled) return { x: 0, y: 0 };
    const now = centroid(sampled.points);
    const base = centroid(shown.letters[parent].base);
    return { x: now.x - base.x + (sampled.x ?? 0), y: now.y - base.y + (sampled.y ?? 0) };
  };

  const onShapeDown = (e: React.PointerEvent, shape: KineticShape) => {
    if (!canEdit) return;
    setSelectedShapeId(shape.id);
    setSelectedAnchors([]);
    beginDrag(e, { kind: 'shape', id: shape.id, start: toLayer(e.clientX, e.clientY), orig: shape, moved: false });
  };

  /** Empty-canvas press: marquee-select anchors of the selected letter. */
  const onSvgDown = (e: React.PointerEvent) => {
    if (!canEdit) return;
    const start = toLayer(e.clientX, e.clientY);
    drag.current = { kind: 'marquee', start };
    setMarquee({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  const onSvgMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const pos = toLayer(e.clientX, e.clientY);
    if (d.kind === 'marquee') {
      setMarquee({ x1: d.start.x, y1: d.start.y, x2: pos.x, y2: pos.y });
      return;
    }
    const dx = pos.x - d.start.x, dy = pos.y - d.start.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.01) d.moved = true;
    if (!d.moved) return;
    if (d.kind === 'anchors') {
      const local = deltaToLetter({ x: dx, y: dy }, d.sampled);
      setDraft(warpDraft(d.letter, moveAnchors(d.orig, d.indices, local.x, local.y), d.sampled));
    } else if (d.kind === 'handle') {
      const local = deltaToLetter({ x: dx, y: dy }, d.sampled);
      const points = clonePoints(d.orig);
      const anchorPt = points[d.anchor];
      const posLocal = { x: d.handlePos.x + local.x, y: d.handlePos.y + local.y };
      setHandle(points, d.anchor, d.which, posLocal);
      if (anchorPt.smooth) {
        // Mirror the opposite handle: collinear, keeping its length.
        const other = d.which === 'in' ? 'out' : 'in';
        const handles = anchorHandles(d.orig, d.anchor);
        const opp = other === 'in' ? handles.incoming : handles.outgoing;
        const vx = posLocal.x - anchorPt.x, vy = posLocal.y - anchorPt.y;
        const len = Math.hypot(vx, vy);
        if (opp && len > 0.001) {
          const oppLen = opp.real ? Math.hypot(opp.pos.x - anchorPt.x, opp.pos.y - anchorPt.y) : len;
          setHandle(points, d.anchor, other, {
            x: anchorPt.x - (vx / len) * oppLen,
            y: anchorPt.y - (vy / len) * oppLen,
          });
        }
      }
      setDraft(warpDraft(d.letter, points, d.sampled));
    } else if (d.kind === 'group') {
      let points: PathPoint[];
      if (d.mode === 'scale') {
        const startDist = Math.max(0.001, Math.hypot(d.start.x - d.center.x, d.start.y - d.center.y));
        const factor = Math.min(20, Math.max(0.05, Math.hypot(pos.x - d.center.x, pos.y - d.center.y) / startDist));
        points = transformAnchorGroup(clonePoints(d.orig), d.indices, 'scale', (factor - 1) * 100, 0);
      } else {
        const deg = ((Math.atan2(pos.y - d.center.y, pos.x - d.center.x)
          - Math.atan2(d.start.y - d.center.y, d.start.x - d.center.x)) * 180) / Math.PI;
        points = transformAnchorGroup(clonePoints(d.orig), d.indices, 'rotate', deg, 0);
      }
      const sampled = sampledLetters[d.letter];
      if (sampled) setDraft(warpDraft(d.letter, points, sampled));
    } else if (d.kind === 'shape') {
      const movedShape: KineticShape = {
        ...d.orig,
        x: d.orig.x + dx,
        y: d.orig.y + dy,
        ...(d.orig.points ? { points: d.orig.points.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) } : {}),
      };
      setDraft({ ...data, shapes: (data.shapes ?? []).map(s => (s.id === d.id ? movedShape : s)) });
    }
  };

  const onSvgUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'marquee') {
      const m = marquee;
      setMarquee(null);
      if (!m) return;
      const x1 = Math.min(m.x1, m.x2), x2 = Math.max(m.x1, m.x2);
      const y1 = Math.min(m.y1, m.y2), y2 = Math.max(m.y1, m.y2);
      if (x2 - x1 < 2 && y2 - y1 < 2) { setSelectedAnchors([]); setSelectedShapeId(null); return; }
      const sampled = sampledLetters[selectedLetter];
      if (!sampled) return;
      const c = pivotOf(shown.letters[selectedLetter].base);
      const inside = sampled.points
        .map((p, pi) => ({ p, pi }))
        .filter(({ p }) => p.type !== 'Z')
        .filter(({ p }) => {
          const lp = letterToLayer(p, sampled, c);
          return lp.x >= x1 && lp.x <= x2 && lp.y >= y1 && lp.y <= y2;
        })
        .map(({ pi }) => pi);
      setSelectedAnchors(inside);
      setSelectedShapeId(null);
      return;
    }
    if (d.moved && draftRef.current) commit(draftRef.current);
    setDraft(null);
  };

  /** Double-click a letter segment: insert an anchor on the nearest segment. */
  const onLetterDoubleClick = (e: React.MouseEvent, letter: number, sampled: Sampled) => {
    if (!canEdit) return;
    e.stopPropagation(); e.preventDefault();
    const layer = toLayer(e.clientX, e.clientY);
    const c = pivotOf(shown.letters[letter].base);
    // Pointer in letter-local coords (inverse of letterToLayer).
    const rad = ((sampled.rotation ?? 0) * Math.PI) / 180;
    const scale = sampled.scale ?? 1;
    const rel = { x: layer.x - c.x - (sampled.x ?? 0), y: layer.y - c.y - (sampled.y ?? 0) };
    const local = {
      x: c.x + (rel.x * Math.cos(rad) + rel.y * Math.sin(rad)) / scale,
      y: c.y + (-rel.x * Math.sin(rad) + rel.y * Math.cos(rad)) / scale,
    };
    const pts = sampled.points;
    let best = -1, bestDist = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a.type === 'Z' || b.type === 'M') continue;
      // Approximate the segment (curve-aware) with sampled sub-segments.
      let prev: Pt = { x: a.x, y: a.y };
      for (let s = 1; s <= 12; s++) {
        const t = s / 12, u = 1 - t;
        let cur: Pt;
        if (b.type === 'C') {
          cur = {
            x: u ** 3 * a.x + 3 * u * u * t * (b.x1 ?? a.x) + 3 * u * t * t * (b.x2 ?? b.x) + t ** 3 * b.x,
            y: u ** 3 * a.y + 3 * u * u * t * (b.y1 ?? a.y) + 3 * u * t * t * (b.y2 ?? b.y) + t ** 3 * b.y,
          };
        } else if (b.type === 'Q') {
          cur = {
            x: u * u * a.x + 2 * u * t * (b.x1 ?? a.x) + t * t * b.x,
            y: u * u * a.y + 2 * u * t * (b.y1 ?? a.y) + t * t * b.y,
          };
        } else {
          cur = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
        const vx = cur.x - prev.x, vy = cur.y - prev.y;
        const len2 = vx * vx + vy * vy || 1;
        const tt = Math.min(1, Math.max(0, ((local.x - prev.x) * vx + (local.y - prev.y) * vy) / len2));
        const dist = Math.hypot(local.x - (prev.x + vx * tt), local.y - (prev.y + vy * tt));
        if (dist < bestDist) { bestDist = dist; best = i + 1; } // segmentIndex = end point
        prev = cur;
      }
    }
    if (best < 0) return;
    setSelectedLetter(letter);
    setSelectedAnchors([]);
    setSelectedShapeId(null);
    commit(insertAnchorPoint(data, letter, best));
  };

  const deleteSelection = () => {
    if (!canEdit) return;
    if (selectedShapeId) {
      commit({ ...data, shapes: (data.shapes ?? []).filter(s => s.id !== selectedShapeId) });
      setSelectedShapeId(null);
    } else if (selectedAnchors.length) {
      let next = data;
      for (const idx of [...selectedAnchors].sort((a, b) => b - a)) {
        next = deleteAnchorPoint(next, selectedLetter, idx);
      }
      commit(next);
      setSelectedAnchors([]);
    }
  };

  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (!selectedShapeId && !selectedAnchors.length) return;
      e.preventDefault();
      deleteSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, data, selectedAnchors, selectedShapeId, selectedLetter, el.id]);

  const toggleSmooth = () => {
    const sampled = sampledLetters[selectedLetter];
    if (!canEdit || !sampled || selectedAnchors.length !== 1) return;
    const i = selectedAnchors[0];
    const points = clonePoints(sampled.points);
    const anchorPt = points[i];
    if (!anchorPt || anchorPt.type === 'Z') return;
    anchorPt.smooth = !anchorPt.smooth;
    if (anchorPt.smooth) {
      const { incoming, outgoing } = anchorHandles(points, i);
      if (incoming?.real && outgoing?.real) {
        const vx = incoming.pos.x - anchorPt.x, vy = incoming.pos.y - anchorPt.y;
        const len = Math.hypot(vx, vy);
        const outLen = Math.hypot(outgoing.pos.x - anchorPt.x, outgoing.pos.y - anchorPt.y);
        if (len > 0.001) {
          setHandle(points, i, 'out', {
            x: anchorPt.x - (vx / len) * outLen,
            y: anchorPt.y - (vy / len) * outLen,
          });
        }
      }
    }
    commit(warpDraft(selectedLetter, points, sampled));
  };

  const renderLetter = (sampled: Sampled, li: number, opacityFactor: number, interactive: boolean) => {
    const c = pivotOf(shown.letters[li].base);
    const stroke = sampled.stroke && sampled.stroke !== 'none' ? sampled.stroke : undefined;
    return (
      <path
        key={li}
        d={pointsToPath(sampled.points)}
        fill={sampled.fill}
        stroke={stroke}
        strokeWidth={stroke ? (sampled.strokeWidth ?? 1) : undefined}
        strokeLinejoin="round"
        opacity={(sampled.opacity ?? 1) * opacityFactor}
        transform={letterTransform(sampled, c)}
        pointerEvents={interactive ? undefined : 'none'}
        onPointerDown={interactive ? e => {
          e.stopPropagation();
          setSelectedLetter(li);
          setSelectedAnchors([]);
          setSelectedShapeId(null);
        } : undefined}
        onDoubleClick={interactive ? e => onLetterDoubleClick(e, li, sampled) : undefined}
      />
    );
  };

  const renderShape = (shape: KineticShape, samples: (Sampled | null)[], opacityFactor: number, interactive: boolean) => {
    const off = shapeOffset(shape, samples);
    const common = {
      fill: shape.fill,
      stroke: shape.stroke && shape.stroke !== 'none' ? shape.stroke : undefined,
      strokeWidth: shape.stroke ? (shape.strokeWidth ?? 1) : undefined,
      opacity: (shape.opacity ?? 1) * opacityFactor,
      transform: `translate(${off.x} ${off.y})`,
      pointerEvents: interactive ? undefined : ('none' as const),
      onPointerDown: interactive ? (e: React.PointerEvent) => onShapeDown(e, shape) : undefined,
      className: interactive ? 'cursor-move' : undefined,
    };
    const pts = shape.points ?? [];
    const pointsAttr = pts.map(p => `${p.x},${p.y}`).join(' ');
    switch (shape.kind) {
      case 'circle':
      case 'oval':
        return <ellipse key={shape.id} {...common} cx={shape.x + shape.w / 2} cy={shape.y + shape.h / 2} rx={Math.abs(shape.w) / 2} ry={Math.abs(shape.h) / 2} />;
      case 'rounded-rect':
        return <rect key={shape.id} {...common} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={Math.min(Math.abs(shape.w), Math.abs(shape.h)) * 0.2} />;
      case 'polygon': {
        if (pts.length >= 3) return <polygon key={shape.id} {...common} points={pointsAttr} strokeLinejoin="round" />;
        const cx = shape.x + shape.w / 2;
        const tri = `${cx},${shape.y} ${shape.x + shape.w},${shape.y + shape.h} ${shape.x},${shape.y + shape.h}`;
        return <polygon key={shape.id} {...common} points={tri} strokeLinejoin="round" />;
      }
      case 'freehand': {
        if (pts.length < 2) return null;
        const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('') + 'Z';
        return <path key={shape.id} {...common} d={d} strokeLinejoin="round" />;
      }
      default:
        return null;
    }
  };

  // Onion-skin ghosts: previous / next keyframe of the selected letter.
  const onionGhosts = (() => {
    if (!canEdit || !shown.onionSkin) return [];
    const kfs = [...(shown.keyframes[selectedLetter] ?? [])].sort((a, b) => a.time - b.time);
    const prev = [...kfs].reverse().find(k => k.time < time - 0.03);
    const next = kfs.find(k => k.time > time + 0.03);
    return [
      ...(prev ? [{ kf: prev, color: '#38BDF8' }] : []),
      ...(next ? [{ kf: next, color: '#F472B6' }] : []),
    ];
  })();

  const bg = shown.background;
  const selSampled = sampledLetters[selectedLetter];
  const selCentroid = pivotOf(shown.letters[selectedLetter]?.base ?? []);
  const singleAnchor = selectedAnchors.length === 1 ? selectedAnchors[0] : null;
  const singleHandles = canEdit && selSampled && singleAnchor != null
    ? anchorHandles(selSampled.points, singleAnchor) : {};
  const singleSmooth = !!(selSampled && singleAnchor != null && selSampled.points[singleAnchor]?.smooth);

  // Group bounding box (layer coords) for multi-selected anchors.
  const groupBox = (() => {
    if (!canEdit || !selSampled || selectedAnchors.length < 2) return null;
    const pts = selectedAnchors
      .map(i => selSampled.points[i])
      .filter(p => p && p.type !== 'Z')
      .map(p => letterToLayer(p, selSampled, selCentroid));
    if (pts.length < 2) return null;
    const pad = 7;
    const x1 = Math.min(...pts.map(p => p.x)) - pad, x2 = Math.max(...pts.map(p => p.x)) + pad;
    const y1 = Math.min(...pts.map(p => p.y)) - pad, y2 = Math.max(...pts.map(p => p.y)) + pad;
    return { x1, y1, x2, y2, center: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } };
  })();

  const selectedShape = (shown.shapes ?? []).find(s => s.id === selectedShapeId);
  const shapeBox = (() => {
    if (!canEdit || !selectedShape) return null;
    const off = shapeOffset(selectedShape, sampledLetters);
    const pts = selectedShape.points ?? [];
    if (pts.length) {
      const pad = 5;
      return {
        x: Math.min(...pts.map(p => p.x)) + off.x - pad,
        y: Math.min(...pts.map(p => p.y)) + off.y - pad,
        w: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)) + pad * 2,
        h: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)) + pad * 2,
      };
    }
    return { x: selectedShape.x + off.x - 4, y: selectedShape.y + off.y - 4, w: selectedShape.w + 8, h: selectedShape.h + 8 };
  })();

  const toolbarBtn = (active: boolean) =>
    `px-2 py-1 rounded-md text-[10px] leading-none font-medium touch-manipulation ${
      active ? 'bg-sky-500 text-white' : 'bg-black/70 text-white/90'}`;

  return (
    <div className="relative w-full h-full">
      <svg
        ref={svgRef}
        data-testid="kinetic-layer"
        viewBox={`-10 ${-bounds.yOffset} ${bounds.width} ${bounds.height}`}
        className="w-full h-full overflow-visible"
        preserveAspectRatio="xMidYMid meet"
        style={canEdit ? { touchAction: 'none' } : undefined}
        onPointerDown={canEdit ? onSvgDown : undefined}
        onPointerMove={canEdit ? onSvgMove : undefined}
        onPointerUp={canEdit ? onSvgUp : undefined}
        onPointerCancel={canEdit ? onSvgUp : undefined}
        onContextMenu={canEdit ? e => e.preventDefault() : undefined}
      >
        <defs>
          {bg?.type === 'gradient' && (
            <linearGradient id={`kinetic-grad-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={bg.color ?? '#ffffff'} />
              <stop offset="100%" stopColor={bg.color2 ?? '#000000'} />
            </linearGradient>
          )}
          {bg?.type === 'transparent' && (
            <pattern id={`kinetic-checker-${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
              <rect width="20" height="20" fill="#ffffff" />
              <rect width="10" height="10" fill="#d4d4d8" />
              <rect x="10" y="10" width="10" height="10" fill="#d4d4d8" />
            </pattern>
          )}
        </defs>

        {bg && bg.type !== 'none' && (
          <rect
            x={-10} y={-bounds.yOffset} width={bounds.width} height={bounds.height}
            fill={bg.type === 'solid' ? (bg.color ?? '#ffffff')
              : bg.type === 'gradient' ? `url(#kinetic-grad-${uid})`
              : `url(#kinetic-checker-${uid})`}
          />
        )}

        {onionGhosts.map(({ kf, color }, gi) => {
          const ghost: Sampled = {
            points: kf.points, fill: kf.fill,
            stroke: kf.stroke, strokeWidth: kf.strokeWidth,
            opacity: kf.opacity ?? 1, x: kf.x ?? 0, y: kf.y ?? 0,
            scale: kf.scale ?? 1, rotation: kf.rotation ?? 0,
          } as Sampled;
          return (
            <path
              key={`onion-${gi}`}
              d={pointsToPath(kf.points)}
              fill="none" stroke={color} strokeWidth={1.4} strokeDasharray="4 3"
              opacity={0.4}
              transform={letterTransform(ghost, pivotOf(shown.letters[selectedLetter].base))}
              pointerEvents="none"
            />
          );
        })}

        {trailLetters.map((samples, ti) => (
          <g key={`trail-${ti}`} pointerEvents="none">
            {samples.map((s, li) => (s ? renderLetter(s, li, [0.25, 0.16, 0.09][ti], false) : null))}
            {(shown.shapes ?? []).map(shape => renderShape(shape, samples, [0.25, 0.16, 0.09][ti], false))}
          </g>
        ))}

        {sampledLetters.map((s, li) => (s ? renderLetter(s, li, 1, canEdit) : null))}
        {(shown.shapes ?? []).map(shape => renderShape(shape, sampledLetters, 1, canEdit))}

        {shapeBox && (
          <rect x={shapeBox.x} y={shapeBox.y} width={shapeBox.w} height={shapeBox.h} fill="none"
            stroke="#0EA5E9" strokeWidth={1.2} strokeDasharray="4 3" pointerEvents="none" />
        )}

        {canEdit && selSampled && (
          <g transform={letterTransform(selSampled, selCentroid)}>
            {singleAnchor != null && selSampled.points[singleAnchor] && (
              <>
                {singleHandles.incoming && (
                  <>
                    <line x1={selSampled.points[singleAnchor].x} y1={selSampled.points[singleAnchor].y}
                      x2={singleHandles.incoming.pos.x} y2={singleHandles.incoming.pos.y}
                      stroke="#0EA5E9" strokeWidth={1} opacity={0.8} pointerEvents="none" />
                    <circle data-kinetic-handle={`${selectedLetter}-${singleAnchor}-in`}
                      cx={singleHandles.incoming.pos.x} cy={singleHandles.incoming.pos.y} r={3.4}
                      fill="#fff" stroke="#0EA5E9" strokeWidth={1.6} className="cursor-move touch-none"
                      onPointerDown={e => onHandleDown(e, selectedLetter, singleAnchor, 'in', selSampled, singleHandles.incoming!.pos)} />
                  </>
                )}
                {singleHandles.outgoing && (
                  <>
                    <line x1={selSampled.points[singleAnchor].x} y1={selSampled.points[singleAnchor].y}
                      x2={singleHandles.outgoing.pos.x} y2={singleHandles.outgoing.pos.y}
                      stroke="#0EA5E9" strokeWidth={1} opacity={0.8} pointerEvents="none" />
                    <circle data-kinetic-handle={`${selectedLetter}-${singleAnchor}-out`}
                      cx={singleHandles.outgoing.pos.x} cy={singleHandles.outgoing.pos.y} r={3.4}
                      fill="#fff" stroke="#0EA5E9" strokeWidth={1.6} className="cursor-move touch-none"
                      onPointerDown={e => onHandleDown(e, selectedLetter, singleAnchor, 'out', selSampled, singleHandles.outgoing!.pos)} />
                  </>
                )}
              </>
            )}
            {selSampled.points.map((p, pi) => (p.type === 'Z' ? null : (
              <circle
                key={pi}
                data-kinetic-anchor={`${selectedLetter}-${pi}`}
                cx={p.x} cy={p.y}
                r={selectedAnchors.includes(pi) ? 5.2 : 4.5}
                fill={selectedAnchors.includes(pi) ? '#fff' : '#FF3B30'}
                stroke={selectedAnchors.includes(pi) ? '#FF3B30' : '#fff'}
                strokeWidth={1.8}
                className="cursor-move touch-none"
                onPointerDown={e => onAnchorDown(e, selectedLetter, pi, selSampled)}
              />
            )))}
          </g>
        )}

        {groupBox && selSampled && (
          <g>
            <rect x={groupBox.x1} y={groupBox.y1} width={groupBox.x2 - groupBox.x1} height={groupBox.y2 - groupBox.y1}
              fill="none" stroke="#0EA5E9" strokeWidth={1.2} strokeDasharray="4 3" pointerEvents="none" />
            <line x1={groupBox.center.x} y1={groupBox.y1} x2={groupBox.center.x} y2={groupBox.y1 - 16}
              stroke="#0EA5E9" strokeWidth={1.2} pointerEvents="none" />
            <circle data-kinetic-group-handle="rotate" cx={groupBox.center.x} cy={groupBox.y1 - 16} r={5}
              fill="#fff" stroke="#0EA5E9" strokeWidth={1.8} className="cursor-grab touch-none"
              onPointerDown={e => onGroupHandleDown(e, 'rotate', selectedLetter, selSampled, groupBox.center)} />
            <rect data-kinetic-group-handle="scale" x={groupBox.x2 - 5} y={groupBox.y2 - 5} width={10} height={10}
              fill="#fff" stroke="#0EA5E9" strokeWidth={1.8} className="cursor-nwse-resize touch-none"
              onPointerDown={e => onGroupHandleDown(e, 'scale', selectedLetter, selSampled, groupBox.center)} />
          </g>
        )}

        {marquee && (
          <rect
            x={Math.min(marquee.x1, marquee.x2)} y={Math.min(marquee.y1, marquee.y2)}
            width={Math.abs(marquee.x2 - marquee.x1)} height={Math.abs(marquee.y2 - marquee.y1)}
            fill="#0EA5E9" fillOpacity={0.12} stroke="#0EA5E9" strokeWidth={1} strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}
      </svg>

      {canEdit && (
        <>
          <div
            className="absolute top-1 left-1 z-10 flex flex-wrap gap-1 max-w-full"
            onPointerDown={e => e.stopPropagation()}
          >
            <button type="button" className={toolbarBtn(singleSmooth)} aria-pressed={singleSmooth}
              title="Toggle corner / smooth anchor" disabled={singleAnchor == null}
              style={singleAnchor == null ? { opacity: 0.45 } : undefined}
              onClick={toggleSmooth}>
              {singleSmooth ? 'Smooth' : 'Corner'}
            </button>
            <button type="button" className={toolbarBtn(!!shown.onionSkin)} aria-pressed={!!shown.onionSkin}
              title="Onion skin: ghost previous / next keyframe"
              onClick={() => commit({ ...data, onionSkin: !data.onionSkin })}>
              Onion
            </button>
            <button type="button" className={toolbarBtn(!!shown.motionBlur)} aria-pressed={!!shown.motionBlur}
              title="Motion blur trail"
              onClick={() => commit({ ...data, motionBlur: !data.motionBlur })}>
              Blur
            </button>
            {(selectedShapeId || selectedAnchors.length > 0) && (
              <button type="button" className={toolbarBtn(false)} title="Delete selection"
                onClick={deleteSelection}>
                Delete
              </button>
            )}
          </div>
          <div className="absolute bottom-1 left-1 z-10 pointer-events-none rounded bg-black/50 px-1.5 py-0.5 text-[9px] leading-tight text-white/85">
            Drag anchors · Shift-click / drag box = multi · Double-click path = add point · Del = remove
          </div>
        </>
      )}
    </div>
  );
}
