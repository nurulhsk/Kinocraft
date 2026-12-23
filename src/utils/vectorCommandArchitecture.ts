import type { VectorPath } from './vectorForge';
import {
  pathfinderPanelOperation, shapeNodes, type PathfinderPanelOp,
} from './vectorPathfinderStudio';
import { repeatGrid, repeatMirror, repeatRadial } from './vectorIllustratorControls';
import { alignPaths, blendPaths, distributePaths, liveCorners, meshGradient, offsetPath, scatterBrush, shapeBuilderFacets, VectorHistory, warpPath } from './vectorIllustratorTools';

/**
 * VectorForge command architecture: every Illustrator-style edit is a
 * named, undoable command over editable paths (pen anchors, Pathfinder
 * shape modes, Shape Builder, smart guides, appearance stack) — the
 * same command/history separation professional vector editors use, so
 * generation, manual editing and Qwen direction all speak one language.
 * Architecture inspired by open-source vector editors (see NOTICE);
 * all code here is Kinocraft's own, no third-party branding.
 */
export interface VectorCommand {
  id: string;
  label: string;
  group: 'pen' | 'pathfinder' | 'shape-builder' | 'guides' | 'appearance' | 'brush' | 'transform';
  apply: (paths: VectorPath[]) => VectorPath[];
}

const bounds = (p: VectorPath) => ({
  l: Math.min(...p.nodes.map(n => n.x)), r: Math.max(...p.nodes.map(n => n.x)),
  t: Math.min(...p.nodes.map(n => n.y)), b: Math.max(...p.nodes.map(n => n.y)),
});

/** Smart guides: snap lines from every path's edges/centres, plus the
 * nearest snap for a moving point within `threshold`. */
export function smartGuides(paths: VectorPath[], threshold = 6) {
  const xs = new Set<number>(), ys = new Set<number>();
  for (const p of paths) {
    const b = bounds(p);
    xs.add(b.l); xs.add(b.r); xs.add((b.l + b.r) / 2);
    ys.add(b.t); ys.add(b.b); ys.add((b.t + b.b) / 2);
  }
  const snap = (v: number, lines: Set<number>) => {
    let best = v, dist = threshold;
    for (const line of lines) if (Math.abs(line - v) < dist) { dist = Math.abs(line - v); best = line; }
    return best;
  };
  return {
    vertical: [...xs].sort((a, b) => a - b),
    horizontal: [...ys].sort((a, b) => a - b),
    snapPoint: (x: number, y: number) => ({ x: snap(x, xs), y: snap(y, ys) }),
  };
}

/** Pen: insert an anchor at the midpoint of the longest segment, and
 * convert corner<->smooth anchors — precise curve control. */
export function penAddAnchor(path: VectorPath): VectorPath {
  const pts = path.nodes;
  let best = 0, bestLen = -1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) { bestLen = len; best = i; }
  }
  const a = pts[best]!, b = pts[(best + 1) % pts.length]!;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return { ...path, nodes: [...pts.slice(0, best + 1), mid, ...pts.slice(best + 1)] };
}
export function penConvertAnchor(path: VectorPath, index: number, smooth: boolean): VectorPath {
  const pts = path.nodes, cur = pts[index];
  if (!cur) return path;
  const prev = pts[(index - 1 + pts.length) % pts.length]!, next = pts[(index + 1) % pts.length]!;
  const dx = (next.x - prev.x) / 6, dy = (next.y - prev.y) / 6;
  const node = smooth
    ? { x: cur.x, y: cur.y, in: [cur.x - dx, cur.y - dy] as [number, number], out: [cur.x + dx, cur.y + dy] as [number, number] }
    : { x: cur.x, y: cur.y };
  return { ...path, nodes: pts.map((n, i) => (i === index ? node : n)) };
}

/** Appearance stack: add a second fill/stroke entry without flattening
 * the path (non-destructive appearance, editable later). */
export function appearanceAddFill(path: VectorPath, fill: string, opacity = 0.35): VectorPath {
  const base = path.paintStack ?? [{ kind: 'fill' as const, color: path.fill }];
  return { ...path, paintStack: [...base, { kind: 'fill' as const, color: fill, opacity }] };
}

const pathfinderCommand = (op: PathfinderPanelOp, label: string): VectorCommand => ({
  id: `pathfinder-${op}`, label, group: 'pathfinder',
  apply: (paths) => {
    if (paths.length < 2) return paths;
    const shapes = pathfinderPanelOperation(op, paths.map(p => ({
      id: p.name, fill: p.fill, stroke: p.stroke, strokeWidth: p.width, nodes: p.nodes,
    })));
    return shapes.map((s, i) => ({
      name: `${label} ${i + 1}`, closed: true, fill: s.fill, stroke: s.stroke,
      width: s.strokeWidth, nodes: shapeNodes(s)[0] ?? [],
      contours: shapeNodes(s).slice(1), fillRule: 'evenodd' as const,
    })).filter(p => p.nodes.length >= 3);
  },
});

export const VECTOR_COMMANDS: VectorCommand[] = [
  { id: 'pen-add-anchor', label: 'Add Anchor Point', group: 'pen',
    apply: paths => paths.map(penAddAnchor) },
  { id: 'pen-smooth-anchor', label: 'Convert to Smooth', group: 'pen',
    apply: paths => paths.map(p => p.nodes.reduce((acc, _, i) => penConvertAnchor(acc, i, true), p)) },
  pathfinderCommand('unite', 'Unite'),
  pathfinderCommand('minus-front', 'Minus Front'),
  pathfinderCommand('intersect', 'Intersect'),
  pathfinderCommand('exclude', 'Exclude'),
  pathfinderCommand('divide', 'Divide'),
  pathfinderCommand('minus-back', 'Minus Back'),
  pathfinderCommand('trim', 'Trim'),
  pathfinderCommand('merge', 'Merge'),
  pathfinderCommand('crop', 'Crop'),
  pathfinderCommand('outline', 'Outline'),
  { id: 'blend', label: 'Blend', group: 'appearance',
    apply: paths => paths.length >= 2
      ? [paths[0]!, ...blendPaths(paths[0]!, paths[paths.length - 1]!, 4, 'Blend'), ...paths.slice(1)]
      : paths },
  { id: 'offset-path', label: 'Offset Path', group: 'shape-builder',
    apply: paths => paths.flatMap(p => [p, offsetPath(p, 14, `${p.name} offset`)]) },
  { id: 'envelope-warp', label: 'Envelope Warp', group: 'shape-builder',
    apply: paths => paths.map(p => warpPath(p, 0.18, p.name)) },
  { id: 'mesh-gradient', label: 'Mesh Gradient', group: 'appearance',
    apply: paths => [...paths, ...meshGradient('Mesh', { left: 80, top: 80, right: 920, bottom: 520 },
      [['#f7c873', '#f2a56b', '#e86a5a'], ['#7fc4c0', '#57b3b0', '#3d8f96']])] },
  ...(['left', 'centre-x', 'right', 'top', 'centre-y', 'bottom'] as const).map(edge => ({
    id: `align-${edge}`, label: `Align ${edge}`, group: 'guides' as const,
    apply: (paths: VectorPath[]) => alignPaths(paths, edge),
  })),
  { id: 'distribute-x', label: 'Distribute Horizontally', group: 'guides',
    apply: paths => distributePaths(paths, 'x') },
  { id: 'distribute-y', label: 'Distribute Vertically', group: 'guides',
    apply: paths => distributePaths(paths, 'y') },
  { id: 'make-compound', label: 'Make Compound Path', group: 'pathfinder',
    apply: paths => paths.length >= 2 ? [{
      ...paths[0]!, name: 'Compound path', fillRule: 'evenodd' as const,
      contours: paths.slice(1).map(p => p.nodes),
    }] : paths },
  { id: 'release-compound', label: 'Release Compound Path', group: 'pathfinder',
    apply: paths => paths.flatMap(p => p.contours?.length
      ? [{ ...p, contours: undefined, fillRule: undefined },
         ...p.contours.map((nodes, i) => ({ ...p, name: `${p.name} released ${i + 1}`, nodes, contours: undefined, fillRule: undefined }))]
      : [p]) },
  { id: 'expand-appearance', label: 'Expand Appearance', group: 'appearance',
    apply: paths => paths.map(p => p.paintStack?.length
      ? { ...p, fill: [...p.paintStack].reverse().find(e => e.kind === 'fill')?.color ?? p.fill, paintStack: undefined }
      : p) },
  { id: 'shape-builder-facets', label: 'Shape Builder Facets', group: 'shape-builder',
    apply: paths => paths.flatMap(p => [p, ...shapeBuilderFacets(p, 5, p.name)]) },
  { id: 'live-corners', label: 'Live Corners', group: 'shape-builder',
    apply: paths => paths.map(p => liveCorners(p, 18, p.name)) },
  { id: 'guides-snap', label: 'Snap to Smart Guides', group: 'guides',
    apply: paths => {
      const g = smartGuides(paths);
      return paths.map(p => ({
        ...p,
        nodes: p.nodes.map(n => {
          const s = g.snapPoint(n.x, n.y);
          return { ...n, x: s.x, y: s.y };
        }),
      }));
    } },
  { id: 'appearance-add-fill', label: 'Add Appearance Fill', group: 'appearance',
    apply: paths => paths.map(p => appearanceAddFill(p, '#ffffff', 0.18)) },
  { id: 'repeat-grid', label: 'Repeat Grid', group: 'appearance',
    apply: paths => paths.length ? [...paths, ...repeatGrid(paths[paths.length-1]!.nodes,3,2,90,90).map((nodes,i)=>({...paths[paths.length-1]!,name:`Repeat grid ${i+1}`,nodes}))] : paths },
  { id: 'repeat-radial', label: 'Repeat Radial', group: 'appearance',
    apply: paths => paths.length ? [...paths, ...repeatRadial(paths[paths.length-1]!.nodes,8,[500,500]).map((nodes,i)=>({...paths[paths.length-1]!,name:`Repeat radial ${i+1}`,nodes}))] : paths },
  { id: 'repeat-mirror', label: 'Repeat Mirror', group: 'appearance',
    apply: paths => paths.length ? [...paths,{...paths[paths.length-1]!,name:'Repeat mirror',nodes:repeatMirror(paths[paths.length-1]!.nodes,500)}] : paths },
  { id: 'perspective-distort', label: 'Perspective Distort', group: 'shape-builder',
    apply: paths => paths.map(p=>{const b=bounds(p);return {...p,nodes:p.nodes.map(n=>{const t=(n.y-b.t)/Math.max(1,b.b-b.t);return {...n,x:n.x+(n.x-(b.l+b.r)/2)*0.18*(1-t)};})};}) },
  { id: 'free-distort', label: 'Free Distort', group: 'shape-builder',
    apply: paths => paths.map(p=>{const b=bounds(p);return {...p,nodes:p.nodes.map(n=>({...n,y:n.y+((n.x-b.l)/Math.max(1,b.r-b.l)-0.5)*24}))};}) },
  { id: 'symbol-instance', label: 'Symbol Instance', group: 'appearance',
    apply: paths => paths.length?[...paths,{...paths[paths.length-1]!,name:'Symbol instance',nodes:paths[paths.length-1]!.nodes.map(n=>({x:n.x+120,y:n.y}))}]:paths },
  { id: 'artboard-fit', label: 'Fit to Artboard', group: 'guides',
    apply: paths => { if(!paths.length)return paths; const l=Math.min(...paths.map(p=>bounds(p).l)),r=Math.max(...paths.map(p=>bounds(p).r)),t=Math.min(...paths.map(p=>bounds(p).t)),b=Math.max(...paths.map(p=>bounds(p).b)); const k=Math.min(920/Math.max(1,r-l),920/Math.max(1,b-t)); return paths.map(p=>({...p,nodes:p.nodes.map(n=>({x:40+(n.x-l)*k,y:40+(n.y-t)*k}))})); } },
  { id: 'transform-rotate', label: 'Rotate 15°', group: 'transform',
    apply: paths => paths.map(p=>{const b=bounds(p),cx=(b.l+b.r)/2,cy=(b.t+b.b)/2,a=Math.PI/12,c=Math.cos(a),sn=Math.sin(a);return {...p,nodes:p.nodes.map(n=>({x:cx+(n.x-cx)*c-(n.y-cy)*sn,y:cy+(n.x-cx)*sn+(n.y-cy)*c}))};}) },
  { id: 'transform-scale', label: 'Scale 110%', group: 'transform',
    apply: paths => paths.map(p=>{const b=bounds(p),cx=(b.l+b.r)/2,cy=(b.t+b.b)/2;return {...p,nodes:p.nodes.map(n=>({x:cx+(n.x-cx)*1.1,y:cy+(n.y-cy)*1.1}))};}) },
  { id: 'transform-reflect-x', label: 'Reflect Horizontal', group: 'transform',
    apply: paths => paths.map(p=>{const b=bounds(p);return {...p,nodes:p.nodes.map(n=>({x:b.l+b.r-n.x,y:n.y}))};}) },
  { id: 'transform-reflect-y', label: 'Reflect Vertical', group: 'transform',
    apply: paths => paths.map(p=>{const b=bounds(p);return {...p,nodes:p.nodes.map(n=>({x:n.x,y:b.t+b.b-n.y}))};}) },
  { id: 'pen-delete-anchor', label: 'Delete Anchor Point', group: 'pen',
    apply: paths => paths.map(p=>p.nodes.length>3?{...p,nodes:p.nodes.slice(0,-1)}:p) },
  { id: 'scatter-brush', label: 'Scatter Brush', group: 'brush',
    apply: paths => paths.length
      ? [...paths, ...scatterBrush(paths[paths.length - 1]!,
          [{ x: 120, y: 860 }, { x: 500, y: 820 }, { x: 880, y: 860 }], 9,
          { name: 'Scatter stamp', scale: [0.25, 0.6], rotate: 20, seed: 7 })]
      : paths },
];

export const vectorCommand = (id: string) => VECTOR_COMMANDS.find(c => c.id === id);

/** Run commands through bounded history: undo/redo over whole
 * editable-path states, so generation stays non-destructive. */
export class VectorCommandSession {
  private history = new VectorHistory<VectorPath[]>(50);
  constructor(initial: VectorPath[]) { this.history.push(initial); }
  get paths(): VectorPath[] { return this.history.current ?? []; }
  run(id: string): VectorPath[] {
    const cmd = vectorCommand(id);
    if (!cmd) return this.paths;
    const next = cmd.apply(this.paths);
    this.history.push(next);
    return next;
  }
  undo(): VectorPath[] { return this.history.undo() ?? this.paths; }
  redo(): VectorPath[] { return this.history.redo() ?? this.paths; }
}
