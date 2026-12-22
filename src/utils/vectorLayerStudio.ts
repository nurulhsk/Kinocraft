import type { VectorNode } from './vectorForge';
import {
  boundsOf, flattenNodes, transformNodes, translateNodes,
  type Bounds, type Pt,
} from './vectorIllustratorControls';
import { vectorBoolean } from './vectorBoolean';

/** Exact polygon boolean for baked clips/masks: unlike the smoothed
 *  Pathfinder result, corners stay inside the mask bounds. */
function booleanNodes(op: 'intersect' | 'subtract', a: VectorNode[], b: VectorNode[]): VectorNode[][] {
  return vectorBoolean(op, flattenNodes(a), flattenNodes(b))
    .filter(poly => poly.length >= 3)
    .map(poly => poly.map(point => ({ x: point.x, y: point.y })));
}

/**
 * Illustrator-level layer studio for Vector Forge (module 6 of 6).
 *
 * Deepens the basic layer groups / clipping / opacity mask / blend /
 * repeat / pattern helpers in vectorIllustratorControls into a full
 * Layers-panel model: nested layers & groups with visibility / lock /
 * template flags and colour tags, arrange, duplicate, merge, isolation
 * mode, clipping groups (mask + contents), editable opacity masks,
 * blend options (smooth colour / specified steps / specified distance,
 * replaceable spine), editable grid / radial / mirror repeats, pattern
 * options (grid / brick / hex tile, spacing, overlap), and symbol-like
 * instances whose master edits propagate to every placement.
 *
 * Conventions (Illustrator): sibling arrays are back-to-front paint
 * order; the panel lists frontmost first. Template layers are dimmed,
 * non-printing and locked for editing. Flat 2D only; deterministic;
 * every operation is immutable (inputs are never mutated).
 */

export type { Bounds, Pt };

export interface StudioShape {
  nodes: VectorNode[];
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
}

export type LayerColourTag =
  | 'none' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan'
  | 'blue' | 'purple' | 'magenta' | 'brown' | 'grey';
export const LAYER_COLOUR_TAGS: Record<LayerColourTag, string> = {
  none: 'transparent', red: '#e5484d', orange: '#f76b15', yellow: '#ffd60a',
  green: '#30a46c', cyan: '#12a594', blue: '#0090ff', purple: '#8e4ec6',
  magenta: '#e93d82', brown: '#ad7f58', grey: '#8b8d98',
};

/* ---------------- Opacity mask (declared early: nodes carry one) ------- */

export interface OpacityMask {
  id: string;
  /** Mask artwork; grayscale fill luminance drives opacity. */
  artwork: StudioShape[];
  /** Clip: artwork outside the mask bounds becomes transparent. */
  clip: boolean;
  /** Invert: luminance is reversed. */
  invert: boolean;
  enabled: boolean;
  /** True while the mask artwork (not the object) is being edited. */
  editing: boolean;
  /** Linked masks move with their object. */
  linked: boolean;
}

export function makeOpacityMask(
  id: string, artwork: StudioShape[],
  options: Partial<Omit<OpacityMask, 'id' | 'artwork'>> = {},
): OpacityMask {
  if (!artwork.length) throw new Error('An opacity mask needs mask artwork.');
  return {
    id, artwork: structuredClone(artwork),
    clip: options.clip ?? true, invert: options.invert ?? false,
    enabled: options.enabled ?? true, editing: options.editing ?? false,
    linked: options.linked ?? true,
  };
}

/** Grayscale value of a hex fill: #000000 -> 0, #808080 -> ~0.5, #fff -> 1. */
export function luminanceOfHex(hex: string): number {
  if (!/^#[\da-f]{6}$/i.test(hex)) return 1;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function pointInShape(point: Pt, nodes: VectorNode[]): boolean {
  const pts = flattenNodes(nodes, true, 10);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > point[1]) !== (b.y > point[1])
      && point[0] < (b.x - a.x) * (point[1] - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Mask value at a point: topmost mask shape's luminance, honouring
 *  clip (outside = transparent) and invert. Disabled mask = fully opaque. */
export function maskOpacityAt(mask: OpacityMask, point: Pt): number {
  if (!mask.enabled) return 1;
  const hit = [...mask.artwork].reverse().find(s => pointInShape(point, s.nodes));
  if (!hit) return mask.clip ? 0 : (mask.invert ? 0 : 1);
  const lum = luminanceOfHex(hit.fill) * (hit.opacity ?? 1);
  return mask.invert ? 1 - lum : lum;
}

/** Bake a mask onto one shape: geometry clipped to the mask artwork,
 *  opacity scaled by its luminance (invert applied inside the artwork). */
export function applyOpacityMask(shape: StudioShape, mask: OpacityMask): StudioShape[] {
  if (!mask.enabled) return [structuredClone(shape)];
  const out: StudioShape[] = [];
  for (const art of mask.artwork) {
    const lum = luminanceOfHex(art.fill) * (art.opacity ?? 1);
    const value = mask.invert ? 1 - lum : lum;
    if (value <= 0) continue;
    for (const nodes of booleanNodes('intersect', shape.nodes, art.nodes)) {
      out.push({ ...structuredClone(shape), nodes, opacity: (shape.opacity ?? 1) * value });
    }
  }
  // Without clip, artwork outside the mask artwork stays visible
  // (fully opaque, or transparent when inverted — see maskOpacityAt).
  if (!mask.clip && !mask.invert) {
    let remainder: VectorNode[][] = [shape.nodes];
    for (const art of mask.artwork) {
      remainder = remainder.flatMap(nodes => booleanNodes('subtract', nodes, art.nodes));
    }
    for (const nodes of remainder) out.push({ ...structuredClone(shape), nodes });
  }
  return out;
}

/* ---------------- Layers panel model ----------------------------------- */

export type StudioNodeKind = 'layer' | 'group' | 'shape' | 'clipping-group' | 'symbol-instance';
export interface InstanceTransform {
  x: number; y: number; scaleX?: number; scaleY?: number;
  rotateDeg?: number; reflectX?: boolean; reflectY?: boolean;
}
export interface StudioNode {
  id: string;
  name: string;
  kind: StudioNodeKind;
  /** Back-to-front paint order. Empty for shape / symbol-instance nodes. */
  children: StudioNode[];
  shape?: StudioShape;
  visible: boolean;
  locked: boolean;
  /** Template: dimmed reference, non-printing, locked for editing. */
  template: boolean;
  colourTag: LayerColourTag;
  opacity: number;
  expanded: boolean;
  /** Clipping group: id of the mask child (topmost). */
  maskId?: string;
  clipRule?: 'nonzero' | 'evenodd';
  opacityMask?: OpacityMask;
  /** Symbol instance placement. */
  symbolId?: string;
  instanceTransform?: InstanceTransform;
}
export interface LayerDocument {
  /** Top-level layers, back-to-front. */
  layers: StudioNode[];
  activeId?: string;
  selection: string[];
  /** Isolation breadcrumb stack, outermost first. */
  isolationStack: string[];
  /** Node whose opacity mask is currently being edited, if any. */
  maskEditingId?: string;
}

type NodeOptions = Partial<Pick<StudioNode,
  'visible' | 'locked' | 'template' | 'colourTag' | 'opacity' | 'expanded'>>;
const baseNode = (id: string, name: string, kind: StudioNodeKind, o: NodeOptions): StudioNode => {
  if (!id.trim() || !name.trim()) throw new Error('A layer node needs an id and a name.');
  return {
    id, name, kind, children: [],
    visible: o.visible ?? true, locked: o.locked ?? false,
    template: o.template ?? false, colourTag: o.colourTag ?? 'none',
    opacity: Math.max(0, Math.min(1, o.opacity ?? 1)), expanded: o.expanded ?? true,
  };
};
export function createLayer(id: string, name: string, children: StudioNode[] = [], o: NodeOptions = {}): StudioNode {
  return { ...baseNode(id, name, 'layer', o), children: structuredClone(children) };
}
export function createGroup(id: string, name: string, children: StudioNode[] = [], o: NodeOptions = {}): StudioNode {
  if (children.length < 1) throw new Error('A group needs at least one object.');
  return { ...baseNode(id, name, 'group', o), children: structuredClone(children) };
}
export function createShapeNode(id: string, name: string, shape: StudioShape, o: NodeOptions = {}): StudioNode {
  if (shape.nodes.length < 2) throw new Error('A shape needs at least two anchor points.');
  return { ...baseNode(id, name, 'shape', o), shape: structuredClone(shape) };
}
export function createLayerDocument(layers: StudioNode[] = []): LayerDocument {
  const ids = new Set<string>();
  const walk = (nodes: StudioNode[]) => nodes.forEach(n => {
    if (ids.has(n.id)) throw new Error(`Duplicate layer id "${n.id}".`);
    ids.add(n.id); walk(n.children);
  });
  walk(layers);
  return {
    layers: structuredClone(layers), selection: [], isolationStack: [],
    activeId: layers[layers.length - 1]?.id,
  };
}

/* Tree helpers (all immutable). */
const cloneDoc = (doc: LayerDocument): LayerDocument => structuredClone(doc);
export function findNode(doc: LayerDocument, id: string): StudioNode | undefined {
  const walk = (nodes: StudioNode[]): StudioNode | undefined => {
    for (const n of nodes) {
      if (n.id === id) return n;
      const hit = walk(n.children);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(doc.layers);
}
/** Ancestor chain root-first, including the node itself. */
export function findPath(doc: LayerDocument, id: string): StudioNode[] {
  const walk = (nodes: StudioNode[], trail: StudioNode[]): StudioNode[] | undefined => {
    for (const n of nodes) {
      if (n.id === id) return [...trail, n];
      const hit = walk(n.children, [...trail, n]);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(doc.layers, []) ?? [];
}
function mustFind(doc: LayerDocument, id: string): StudioNode {
  const node = findNode(doc, id);
  if (!node) throw new Error(`No layer object with id "${id}".`);
  return node;
}
/** Apply fn to the sibling list containing id (fn mutates the clone). */
function withSiblings(doc: LayerDocument, id: string,
  fn: (siblings: StudioNode[], index: number) => void): LayerDocument {
  const next = cloneDoc(doc);
  const walk = (nodes: StudioNode[]): boolean => {
    const i = nodes.findIndex(n => n.id === id);
    if (i >= 0) { fn(nodes, i); return true; }
    return nodes.some(n => walk(n.children));
  };
  if (!walk(next.layers)) throw new Error(`No layer object with id "${id}".`);
  return next;
}
function updateNode(doc: LayerDocument, id: string, fn: (node: StudioNode) => void): LayerDocument {
  return withSiblings(doc, id, (siblings, i) => fn(siblings[i]));
}

export function addNode(doc: LayerDocument, node: StudioNode, parentId?: string): LayerDocument {
  if (findNode(doc, node.id)) throw new Error(`Duplicate layer id "${node.id}".`);
  if (!parentId) {
    const next = cloneDoc(doc);
    next.layers.push(structuredClone(node));
    next.activeId = node.id;
    return next;
  }
  const parent = mustFind(doc, parentId);
  if (parent.kind === 'shape' || parent.kind === 'symbol-instance') {
    throw new Error('Objects can only be added to a layer, group or clipping group.');
  }
  const next = updateNode(doc, parentId, p => { p.children.push(structuredClone(node)); });
  next.activeId = node.id;
  return next;
}
export function removeNode(doc: LayerDocument, id: string): LayerDocument {
  const next = withSiblings(doc, id, (siblings, i) => { siblings.splice(i, 1); });
  next.selection = next.selection.filter(s => s !== id);
  next.isolationStack = next.isolationStack.filter(s => s !== id);
  if (next.activeId === id) next.activeId = next.layers[next.layers.length - 1]?.id;
  if (next.maskEditingId === id) next.maskEditingId = undefined;
  return next;
}
export const renameNode = (doc: LayerDocument, id: string, name: string): LayerDocument => {
  if (!name.trim()) throw new Error('A layer name cannot be empty.');
  return updateNode(doc, id, n => { n.name = name; });
};
export const setNodeVisible = (doc: LayerDocument, id: string, visible: boolean) =>
  updateNode(doc, id, n => { n.visible = visible; });
export const toggleNodeVisible = (doc: LayerDocument, id: string) =>
  updateNode(doc, id, n => { n.visible = !n.visible; });
export const setNodeLocked = (doc: LayerDocument, id: string, locked: boolean) =>
  updateNode(doc, id, n => { n.locked = locked; });
export const toggleNodeLocked = (doc: LayerDocument, id: string) =>
  updateNode(doc, id, n => { n.locked = !n.locked; });
export const setNodeTemplate = (doc: LayerDocument, id: string, template: boolean) =>
  updateNode(doc, id, n => { n.template = template; });
export const setNodeColourTag = (doc: LayerDocument, id: string, tag: LayerColourTag) =>
  updateNode(doc, id, n => { n.colourTag = tag; });
export const setNodeExpanded = (doc: LayerDocument, id: string, expanded: boolean) =>
  updateNode(doc, id, n => { n.expanded = expanded; });
export const setNodeOpacity = (doc: LayerDocument, id: string, opacity: number) =>
  updateNode(doc, id, n => { n.opacity = Math.max(0, Math.min(1, opacity)); });

/** Effective flags inherit down the tree, as in the Layers panel. */
export function effectiveFlags(doc: LayerDocument, id: string):
  { visible: boolean; locked: boolean; template: boolean; opacity: number; colourTag: LayerColourTag } {
  const path = findPath(doc, id);
  if (!path.length) throw new Error(`No layer object with id "${id}".`);
  const tagged = [...path].reverse().find(n => n.colourTag !== 'none');
  return {
    visible: path.every(n => n.visible),
    locked: path.some(n => n.locked),
    template: path.some(n => n.template),
    opacity: path.reduce((acc, n) => acc * n.opacity, 1),
    colourTag: tagged?.colourTag ?? 'none',
  };
}

/* Selection + active layer. */
export function selectNode(doc: LayerDocument, id: string, additive = false): LayerDocument {
  mustFind(doc, id);
  const next = cloneDoc(doc);
  next.selection = additive
    ? (next.selection.includes(id) ? next.selection.filter(s => s !== id) : [...next.selection, id])
    : [id];
  next.activeId = id;
  return next;
}
export function setActiveLayer(doc: LayerDocument, id: string): LayerDocument {
  mustFind(doc, id);
  const next = cloneDoc(doc);
  next.activeId = id;
  return next;
}

/* ---------------- Panel rows ------------------------------------------- */

export interface PanelRow {
  id: string; name: string; kind: StudioNodeKind; depth: number;
  pathIds: string[]; visible: boolean; locked: boolean; template: boolean;
  colourTag: LayerColourTag; colourHex: string; opacity: number;
  expanded: boolean; hasChildren: boolean; isActive: boolean;
  isSelected: boolean; inIsolation: boolean; dimmed: boolean;
}
/** Layers-panel rows, frontmost first; collapsed subtrees are hidden. */
export function panelRows(doc: LayerDocument,
  options: { showOutsideIsolation?: boolean } = {}): PanelRow[] {
  const isolatedId = doc.isolationStack[doc.isolationStack.length - 1];
  const rows: PanelRow[] = [];
  const walk = (nodes: StudioNode[], depth: number, trail: StudioNode[]) => {
    for (const node of [...nodes].reverse()) {
      const path = [...trail, node];
      const inIsolation = !isolatedId || path.some(n => n.id === isolatedId);
      if (isolatedId && !inIsolation && options.showOutsideIsolation === false) continue;
      const flags = {
        visible: path.every(n => n.visible), locked: path.some(n => n.locked),
        template: path.some(n => n.template),
        colourTag: [...path].reverse().find(n => n.colourTag !== 'none')?.colourTag ?? 'none' as LayerColourTag,
      };
      rows.push({
        id: node.id, name: node.name, kind: node.kind, depth,
        pathIds: path.map(n => n.id),
        visible: flags.visible, locked: flags.locked, template: flags.template,
        colourTag: flags.colourTag, colourHex: LAYER_COLOUR_TAGS[flags.colourTag],
        opacity: path.reduce((a, n) => a * n.opacity, 1),
        expanded: node.expanded, hasChildren: node.children.length > 0,
        isActive: doc.activeId === node.id, isSelected: doc.selection.includes(node.id),
        inIsolation, dimmed: Boolean(isolatedId && !inIsolation) || flags.template,
      });
      if (node.expanded) walk(node.children, depth + 1, path);
    }
  };
  walk(doc.layers, 0, []);
  return rows;
}

/* ---------------- Arrange / duplicate / merge / group ------------------ */

export type ArrangeMode = 'bring-to-front' | 'bring-forward' | 'send-backward' | 'send-to-back';
/** Arrange within the node's own parent (Illustrator Arrange menu). */
export function arrangeNode(doc: LayerDocument, id: string, mode: ArrangeMode): LayerDocument {
  return withSiblings(doc, id, (siblings, i) => {
    const [node] = siblings.splice(i, 1);
    const at = mode === 'bring-to-front' ? siblings.length
      : mode === 'send-to-back' ? 0
        : mode === 'bring-forward' ? Math.min(siblings.length, i + 1)
          : Math.max(0, i - 1);
    siblings.splice(at, 0, node);
  });
}
export const bringToFront = (doc: LayerDocument, id: string) => arrangeNode(doc, id, 'bring-to-front');
export const bringForward = (doc: LayerDocument, id: string) => arrangeNode(doc, id, 'bring-forward');
export const sendBackward = (doc: LayerDocument, id: string) => arrangeNode(doc, id, 'send-backward');
export const sendToBack = (doc: LayerDocument, id: string) => arrangeNode(doc, id, 'send-to-back');

/** Duplicate a layer/group/object in front of the original, fresh ids
 *  throughout the subtree, optional offset (Alt-drag duplicate). */
export function duplicateNode(doc: LayerDocument, id: string,
  options: { offset?: Pt; idFactory?: (oldId: string) => string; name?: string } = {},
): { doc: LayerDocument; newId: string } {
  const existing = new Set<string>();
  const collect = (nodes: StudioNode[]) => nodes.forEach(n => { existing.add(n.id); collect(n.children); });
  collect(doc.layers);
  const fresh = (oldId: string): string => {
    let candidate = options.idFactory ? options.idFactory(oldId) : `${oldId}-copy`;
    let seq = 2;
    while (existing.has(candidate)) candidate = `${oldId}-copy-${seq++}`;
    existing.add(candidate);
    return candidate;
  };
  const [dx, dy] = options.offset ?? [0, 0];
  const remap = (node: StudioNode): StudioNode => {
    const copy = structuredClone(node);
    const idMap = new Map<string, string>();
    const walk = (n: StudioNode) => {
      const next = fresh(n.id);
      idMap.set(n.id, next);
      n.id = next;
      if (n.shape && (dx || dy)) n.shape = { ...n.shape, nodes: translateNodes(n.shape.nodes, dx, dy) };
      if (n.opacityMask && n.opacityMask.linked && (dx || dy)) {
        n.opacityMask = { ...n.opacityMask, artwork: n.opacityMask.artwork.map(s => ({ ...s, nodes: translateNodes(s.nodes, dx, dy) })) };
      }
      if (n.instanceTransform && (dx || dy)) {
        n.instanceTransform = { ...n.instanceTransform, x: n.instanceTransform.x + dx, y: n.instanceTransform.y + dy };
      }
      n.children.forEach(walk);
    };
    walk(copy);
    const fixMask = (n: StudioNode) => {
      if (n.maskId && idMap.has(n.maskId)) n.maskId = idMap.get(n.maskId);
      n.children.forEach(fixMask);
    };
    fixMask(copy);
    return copy;
  };
  let newId = '';
  const next = withSiblings(doc, id, (siblings, i) => {
    const copy = remap(siblings[i]);
    copy.name = options.name ?? `${siblings[i].name} copy`;
    newId = copy.id;
    siblings.splice(i + 1, 0, copy);
  });
  next.activeId = newId;
  next.selection = [newId];
  return { doc: next, newId };
}

/** Merge selected layers/objects into one layer at the frontmost source's
 *  position, paint order preserved (Merge Selected / Flatten for a subset). */
export function mergeLayers(doc: LayerDocument, ids: string[],
  options: { id?: string; name?: string } = {}): LayerDocument {
  const unique = [...new Set(ids)];
  if (unique.length < 2) throw new Error('Merge needs at least two layers or objects.');
  const paths = unique.map(id => findPath(doc, id));
  if (paths.some(p => !p.length)) throw new Error('Merge source not found.');
  for (const a of unique) for (const b of unique) {
    if (a !== b && findPath(doc, b).some(n => n.id === a)) {
      throw new Error('Cannot merge a layer with its own contents.');
    }
  }
  for (const id of unique) {
    const flags = effectiveFlags(doc, id);
    if (flags.locked || flags.template) throw new Error('Unlock merged layers and clear template first.');
  }
  // Paint order = document order (back-to-front depth-first).
  const order = new Map<string, number>();
  let seq = 0;
  const indexWalk = (nodes: StudioNode[]) => nodes.forEach(n => { order.set(n.id, seq++); indexWalk(n.children); });
  indexWalk(doc.layers);
  const sorted = [...unique].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const frontmost = sorted[sorted.length - 1];
  const children: StudioNode[] = [];
  for (const id of sorted) {
    const node = structuredClone(mustFind(doc, id));
    if (node.kind === 'layer') children.push(...node.children);
    else children.push(node);
  }
  const front = mustFind(doc, frontmost);
  const merged = createLayer(options.id ?? `${frontmost}-merged`,
    options.name ?? front.name, children, { colourTag: front.colourTag });
  if (findNode(doc, merged.id) && !unique.includes(merged.id)) {
    throw new Error(`Duplicate layer id "${merged.id}".`);
  }
  let next = doc;
  for (const id of sorted) if (id !== frontmost) next = removeNode(next, id);
  next = withSiblings(next, frontmost, (siblings, i) => { siblings.splice(i, 1, merged); });
  next.activeId = merged.id;
  next.selection = [merged.id];
  return next;
}
/** Flatten Artwork: every top-level layer into one. */
export function flattenDocument(doc: LayerDocument, name = 'Layer 1'): LayerDocument {
  if (doc.layers.length < 2) return cloneDoc(doc);
  return mergeLayers(doc, doc.layers.map(l => l.id), { id: 'flattened', name });
}

/** Group sibling objects (Ctrl+G); ungroup releases one level (Ctrl+Shift+G). */
export function groupNodes(doc: LayerDocument, ids: string[], groupId: string, name = 'Group'): LayerDocument {
  const unique = [...new Set(ids)];
  if (unique.length < 2) throw new Error('Grouping needs at least two objects.');
  const parents = unique.map(id => findPath(doc, id).slice(0, -1).map(n => n.id).join('/'));
  if (new Set(parents).size !== 1) throw new Error('Grouped objects must share the same layer or group.');
  const order = new Map<string, number>();
  let seq = 0;
  const walk = (nodes: StudioNode[]) => nodes.forEach(n => { order.set(n.id, seq++); walk(n.children); });
  walk(doc.layers);
  const sorted = [...unique].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const group = createGroup(groupId, name, sorted.map(id => structuredClone(mustFind(doc, id))));
  let next = doc;
  for (const id of sorted.slice(0, -1)) next = removeNode(next, id);
  next = withSiblings(next, sorted[sorted.length - 1],
    (siblings, i) => { siblings.splice(i, 1, group); });
  next.activeId = groupId;
  next.selection = [groupId];
  return next;
}
export function ungroupNode(doc: LayerDocument, id: string): LayerDocument {
  const node = mustFind(doc, id);
  if (node.kind !== 'group') throw new Error('Only a group can be ungrouped.');
  const next = withSiblings(doc, id, (siblings, i) => {
    siblings.splice(i, 1, ...structuredClone(node.children));
  });
  next.selection = node.children.map(c => c.id);
  return next;
}

/* ---------------- Isolation mode --------------------------------------- */

/** Double-click into a group/layer: only its contents stay editable. */
export function enterIsolation(doc: LayerDocument, id: string): LayerDocument {
  const node = mustFind(doc, id);
  if (!node.children.length) throw new Error('Only a layer, group or clipping group can be isolated.');
  if (doc.isolationStack.includes(id)) return cloneDoc(doc);
  const next = cloneDoc(doc);
  next.isolationStack = [...next.isolationStack, id];
  next.activeId = id;
  return next;
}
export function exitIsolation(doc: LayerDocument): LayerDocument {
  const next = cloneDoc(doc);
  next.isolationStack = next.isolationStack.slice(0, -1);
  return next;
}
export function exitAllIsolation(doc: LayerDocument): LayerDocument {
  const next = cloneDoc(doc);
  next.isolationStack = [];
  return next;
}
export const isolationBreadcrumb = (doc: LayerDocument): { id: string; name: string }[] =>
  doc.isolationStack.map(id => ({ id, name: findNode(doc, id)?.name ?? id }));

/** Whether an object can be edited right now: visible, unlocked,
 *  non-template, inside the isolation scope, and not blocked by an
 *  opacity-mask editing session. */
export function canEditNode(doc: LayerDocument, id: string): boolean {
  const path = findPath(doc, id);
  if (!path.length) return false;
  const flags = effectiveFlags(doc, id);
  if (!flags.visible || flags.locked || flags.template) return false;
  const isolatedId = doc.isolationStack[doc.isolationStack.length - 1];
  if (isolatedId && !path.some(n => n.id === isolatedId)) return false;
  if (doc.maskEditingId && doc.maskEditingId !== id) return false;
  return true;
}

/* ---------------- Clipping group --------------------------------------- */

/** Make Clipping Mask: the topmost object becomes the mask; contents are
 *  visible only inside it. The mask itself paints nothing. */
export function makeClippingGroup(id: string, name: string,
  mask: StudioNode, contents: StudioNode[],
  options: NodeOptions & { clipRule?: 'nonzero' | 'evenodd' } = {}): StudioNode {
  if (mask.kind !== 'shape' || !mask.shape) throw new Error('A clipping mask must be a single shape.');
  if (mask.shape.nodes.length < 3) throw new Error('A clipping mask must be a closed shape.');
  if (!contents.length) throw new Error('A clipping group needs artwork to clip.');
  const maskNode = structuredClone(mask);
  maskNode.shape = { ...maskNode.shape!, fill: 'none', stroke: 'none' };
  return {
    ...baseNode(id, name, 'clipping-group', options),
    children: [...structuredClone(contents), maskNode],
    maskId: mask.id, clipRule: options.clipRule ?? 'nonzero',
  };
}
export const clippingMaskNode = (group: StudioNode): StudioNode => {
  const mask = group.children.find(c => c.id === group.maskId);
  if (group.kind !== 'clipping-group' || !mask) throw new Error('Not a clipping group.');
  return mask;
};
export const clippingContents = (group: StudioNode): StudioNode[] =>
  group.children.filter(c => c.id !== group.maskId);
/** Release Clipping Mask: mask and contents return as plain objects. */
export function releaseClippingGroup(doc: LayerDocument, id: string): LayerDocument {
  const group = mustFind(doc, id);
  if (group.kind !== 'clipping-group') throw new Error('Not a clipping group.');
  const next = withSiblings(doc, id, (siblings, i) => {
    siblings.splice(i, 1, ...structuredClone(group.children));
  });
  next.selection = group.children.map(c => c.id);
  return next;
}
export function addToClippingGroup(doc: LayerDocument, groupId: string, node: StudioNode): LayerDocument {
  const group = mustFind(doc, groupId);
  if (group.kind !== 'clipping-group') throw new Error('Not a clipping group.');
  // Contents go under the mask (mask stays topmost).
  return updateNode(doc, groupId, g => {
    g.children.splice(g.children.length - 1, 0, structuredClone(node));
  });
}
export function removeFromClippingGroup(doc: LayerDocument, groupId: string, childId: string): LayerDocument {
  const group = mustFind(doc, groupId);
  if (childId === group.maskId) throw new Error('Release the clipping group to remove its mask.');
  return updateNode(doc, groupId, g => {
    g.children = g.children.filter(c => c.id !== childId);
  });
}
export function replaceClippingMask(doc: LayerDocument, groupId: string, mask: StudioNode): LayerDocument {
  const group = mustFind(doc, groupId);
  if (group.kind !== 'clipping-group') throw new Error('Not a clipping group.');
  if (mask.kind !== 'shape' || !mask.shape || mask.shape.nodes.length < 3) {
    throw new Error('A clipping mask must be a closed shape.');
  }
  return updateNode(doc, groupId, g => {
    const maskNode = structuredClone(mask);
    maskNode.shape = { ...maskNode.shape!, fill: 'none', stroke: 'none' };
    g.children = [...g.children.filter(c => c.id !== g.maskId), maskNode];
    g.maskId = mask.id;
  });
}
export const setClipRule = (doc: LayerDocument, groupId: string, rule: 'nonzero' | 'evenodd') =>
  updateNode(doc, groupId, g => { g.clipRule = rule; });
/** Edit the mask in place (move it) without touching the contents. */
export const moveClippingMask = (doc: LayerDocument, groupId: string, dx: number, dy: number) =>
  updateNode(doc, groupId, g => {
    const mask = g.children.find(c => c.id === g.maskId);
    if (mask?.shape) mask.shape = { ...mask.shape, nodes: translateNodes(mask.shape.nodes, dx, dy) };
  });
export const moveClippingContents = (doc: LayerDocument, groupId: string, dx: number, dy: number) =>
  updateNode(doc, groupId, g => {
    const shift = (n: StudioNode) => {
      if (n.shape) n.shape = { ...n.shape, nodes: translateNodes(n.shape.nodes, dx, dy) };
      n.children.forEach(shift);
    };
    g.children.filter(c => c.id !== g.maskId).forEach(shift);
  });

interface CollectedShape { nodeId: string; name: string; shape: StudioShape; opacity: number }
function collectShapes(node: StudioNode, inheritedOpacity: number): CollectedShape[] {
  const opacity = inheritedOpacity * node.opacity;
  if (!node.visible || node.template) return [];
  if (node.kind === 'shape' && node.shape) {
    return [{ nodeId: node.id, name: node.name, shape: structuredClone(node.shape), opacity }];
  }
  if (node.kind === 'clipping-group') return clippedShapes(node, opacity);
  return node.children.flatMap(c => collectShapes(c, opacity));
}
/** Contents baked through the mask: geometry intersected with the mask. */
export function clippedShapes(group: StudioNode, inheritedOpacity = 1): CollectedShape[] {
  const mask = clippingMaskNode(group);
  const out: CollectedShape[] = [];
  for (const content of clippingContents(group)) {
    for (const item of collectShapes(content, inheritedOpacity * group.opacity)) {
      for (const nodes of booleanNodes('intersect', item.shape.nodes, mask.shape!.nodes)) {
        out.push({ ...item, shape: { ...item.shape, nodes } });
      }
    }
  }
  return out;
}
export const isPointVisibleInClip = (group: StudioNode, point: Pt): boolean =>
  pointInShape(point, clippingMaskNode(group).shape!.nodes);

/* ---------------- Opacity mask editing on nodes ------------------------ */

export const attachOpacityMask = (doc: LayerDocument, id: string, mask: OpacityMask) =>
  updateNode(doc, id, n => { n.opacityMask = structuredClone(mask); });
export const releaseOpacityMask = (doc: LayerDocument, id: string) => {
  const next = updateNode(doc, id, n => { n.opacityMask = undefined; });
  if (next.maskEditingId === id) next.maskEditingId = undefined;
  return next;
};
export const setOpacityMaskOptions = (doc: LayerDocument, id: string,
  options: Partial<Pick<OpacityMask, 'clip' | 'invert' | 'enabled' | 'linked'>>) =>
  updateNode(doc, id, n => {
    if (!n.opacityMask) throw new Error('This object has no opacity mask.');
    Object.assign(n.opacityMask, options);
  });
/** Click the mask thumbnail: edit mask artwork, object locks out. */
export function enterMaskEditing(doc: LayerDocument, id: string): LayerDocument {
  const node = mustFind(doc, id);
  if (!node.opacityMask) throw new Error('This object has no opacity mask.');
  const next = updateNode(doc, id, n => { n.opacityMask!.editing = true; });
  next.maskEditingId = id;
  return next;
}
export function exitMaskEditing(doc: LayerDocument): LayerDocument {
  let next = cloneDoc(doc);
  if (next.maskEditingId) {
    next = updateNode(next, next.maskEditingId, n => {
      if (n.opacityMask) n.opacityMask.editing = false;
    });
  }
  next.maskEditingId = undefined;
  return next;
}
/** Replace / extend the mask artwork while editing it. */
export const editMaskArtwork = (doc: LayerDocument, id: string, artwork: StudioShape[]) => {
  if (!artwork.length) throw new Error('Mask artwork cannot be empty.');
  return updateNode(doc, id, n => {
    if (!n.opacityMask) throw new Error('This object has no opacity mask.');
    n.opacityMask.artwork = structuredClone(artwork);
  });
};
export const addMaskShape = (doc: LayerDocument, id: string, shape: StudioShape) =>
  updateNode(doc, id, n => {
    if (!n.opacityMask) throw new Error('This object has no opacity mask.');
    n.opacityMask.artwork.push(structuredClone(shape));
  });
export const moveMaskArtwork = (doc: LayerDocument, id: string, dx: number, dy: number) =>
  updateNode(doc, id, n => {
    if (!n.opacityMask) throw new Error('This object has no opacity mask.');
    n.opacityMask.artwork = n.opacityMask.artwork.map(s => ({ ...s, nodes: translateNodes(s.nodes, dx, dy) }));
  });

/* ---------------- Render order ----------------------------------------- */

export interface RenderShape extends CollectedShape {
  effectiveOpacity: number; dimmed: boolean; colourTag: LayerColourTag; pathIds: string[];
}
/** Flatten the document to paintable shapes, back-to-front, honouring
 *  visibility, template (excluded unless asked), clipping groups,
 *  opacity masks, symbol instances and isolation dimming. */
export function renderOrder(doc: LayerDocument, options: {
  includeTemplate?: boolean; symbols?: SymbolLibrary;
  isolation?: 'dim' | 'only' | 'ignore';
} = {}): RenderShape[] {
  const isolatedId = doc.isolationStack[doc.isolationStack.length - 1];
  const out: RenderShape[] = [];
  const walk = (node: StudioNode, trail: StudioNode[], inheritedOpacity: number) => {
    const path = [...trail, node];
    if (!node.visible) return;
    if (node.template && !options.includeTemplate) return;
    const inIsolation = !isolatedId || path.some(n => n.id === isolatedId);
    if (isolatedId && !inIsolation && (options.isolation ?? 'dim') === 'only') return;
    const dimmed = Boolean(isolatedId && !inIsolation && (options.isolation ?? 'dim') === 'dim')
      || path.some(n => n.template);
    const colourTag = [...path].reverse().find(n => n.colourTag !== 'none')?.colourTag ?? 'none';
    const emit = (items: CollectedShape[]) => items.forEach(item => {
      const shapes = node.opacityMask
        ? applyOpacityMask(item.shape, node.opacityMask) : [item.shape];
      shapes.forEach(shape => out.push({
        ...item, shape,
        effectiveOpacity: item.opacity * (shape.opacity ?? 1),
        dimmed, colourTag, pathIds: path.map(n => n.id),
      }));
    });
    const opacity = inheritedOpacity * node.opacity;
    if (node.kind === 'shape' && node.shape) {
      emit([{ nodeId: node.id, name: node.name, shape: structuredClone(node.shape), opacity }]);
    } else if (node.kind === 'clipping-group') {
      emit(clippedShapes(node, inheritedOpacity));
    } else if (node.kind === 'symbol-instance') {
      if (!options.symbols) throw new Error('Rendering symbol instances needs the symbol library.');
      emit(expandSymbolNode(node, options.symbols).map(shape => ({
        nodeId: node.id, name: node.name, shape, opacity,
      })));
    } else if (node.opacityMask) {
      // A mask on a layer/group applies to everything inside it.
      emit(collectShapes(node, inheritedOpacity));
    } else {
      node.children.forEach(child => walk(child, path, opacity));
    }
  };
  doc.layers.forEach(layer => walk(layer, [], 1));
  return out;
}

/* ---------------- Blend ------------------------------------------------ */

export type BlendMode = 'smooth-colour' | 'specified-steps' | 'specified-distance';
export interface BlendOptions {
  mode: BlendMode;
  steps?: number;
  distance?: number;
  orientation: 'align-to-page' | 'align-to-path';
}
export interface BlendShape { nodes: VectorNode[]; fill: string; opacity?: number }
export interface BlendObject {
  id: string; name: string;
  start: BlendShape; end: BlendShape;
  options: BlendOptions;
  /** Spine the intermediate shapes travel along (editable / replaceable). */
  spine: Pt[];
}
const centreOf = (nodes: VectorNode[]): Pt => {
  const b = boundsOf(nodes);
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
};
export function spineLength(spine: Pt[]): number {
  let total = 0;
  for (let i = 1; i < spine.length; i++) {
    total += Math.hypot(spine[i][0] - spine[i - 1][0], spine[i][1] - spine[i - 1][1]);
  }
  return total;
}
/** Point + tangent angle at arc-length fraction t along the spine. */
export function spinePointAt(spine: Pt[], t: number): { point: Pt; angleDeg: number } {
  const total = spineLength(spine);
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < spine.length; i++) {
    const seg = Math.hypot(spine[i][0] - spine[i - 1][0], spine[i][1] - spine[i - 1][1]);
    if (remaining <= seg || i === spine.length - 1) {
      const f = seg ? Math.min(1, remaining / seg) : 0;
      return {
        point: [spine[i - 1][0] + (spine[i][0] - spine[i - 1][0]) * f,
          spine[i - 1][1] + (spine[i][1] - spine[i - 1][1]) * f],
        angleDeg: Math.atan2(spine[i][1] - spine[i - 1][1], spine[i][0] - spine[i - 1][0]) * 180 / Math.PI,
      };
    }
    remaining -= seg;
  }
  return { point: spine[spine.length - 1], angleDeg: 0 };
}
function validateBlendOptions(options: BlendOptions): BlendOptions {
  if (options.mode === 'specified-steps'
    && (!Number.isInteger(options.steps) || (options.steps ?? 0) < 1 || (options.steps ?? 0) > 1000)) {
    throw new Error('Specified steps must be a whole number from 1 to 1000.');
  }
  if (options.mode === 'specified-distance'
    && (!(options.distance ?? 0) || (options.distance ?? 0) <= 0)) {
    throw new Error('Specified distance must be greater than zero.');
  }
  return { ...options };
}
export function makeBlend(id: string, name: string, start: BlendShape, end: BlendShape,
  options: Partial<BlendOptions> = {}, spine?: Pt[]): BlendObject {
  return {
    id, name, start: structuredClone(start), end: structuredClone(end),
    options: validateBlendOptions({
      mode: options.mode ?? 'smooth-colour', steps: options.steps,
      distance: options.distance, orientation: options.orientation ?? 'align-to-page',
    }),
    spine: spine ? structuredClone(spine) : [centreOf(start.nodes), centreOf(end.nodes)],
  };
}
/** Intermediate step count the current options produce. Smooth colour
 *  derives it from the colour distance, as Illustrator does. */
export function blendStepCount(blend: BlendObject): number {
  const { mode, steps, distance } = blend.options;
  if (mode === 'specified-steps') return steps ?? 1;
  if (mode === 'specified-distance') {
    return Math.max(0, Math.ceil(spineLength(blend.spine) / (distance ?? 1)) - 1);
  }
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const diff = Math.max(...[1, 3, 5].map(i =>
    Math.abs(channel(blend.start.fill, i) - channel(blend.end.fill, i))));
  return Math.max(1, Math.min(256, Math.ceil(diff / 2)));
}
const mixHex = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(
  parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t,
).toString(16).padStart(2, '0')).join('');
const resampleOutline = (nodes: VectorNode[], count: number): Pt[] => {
  const pts = flattenNodes(nodes, true, 24);
  return Array.from({ length: count }, (_, i) => {
    const p = pts[Math.floor(i / count * pts.length)];
    return [p.x, p.y] as Pt;
  });
};
/** Expand the blend: start, intermediates morphing shape + colour along
 *  the spine, end. Align-to-path rotates intermediates with the spine. */
export function expandBlend(blend: BlendObject,
  options: { includeEndpoints?: boolean } = {}): BlendShape[] {
  const steps = blendStepCount(blend);
  const count = 28;
  const pa = resampleOutline(blend.start.nodes, count);
  const pb = resampleOutline(blend.end.nodes, count);
  const startAngle = spinePointAt(blend.spine, 0).angleDeg;
  const intermediates: BlendShape[] = [];
  for (let s = 0; s < steps; s++) {
    const t = (s + 1) / (steps + 1);
    const pts = pa.map(([x, y], i) => [x + (pb[i][0] - x) * t, y + (pb[i][1] - y) * t] as Pt);
    let nodes: VectorNode[] = pts.map(([x, y]) => ({ x, y }));
    const { point, angleDeg } = spinePointAt(blend.spine, t);
    const centre = centreOf(nodes);
    nodes = translateNodes(nodes, point[0] - centre[0], point[1] - centre[1]);
    if (blend.options.orientation === 'align-to-path') {
      nodes = transformNodes(nodes, { rotateDeg: angleDeg - startAngle, anchor: point });
    }
    intermediates.push({
      nodes, fill: mixHex(blend.start.fill, blend.end.fill, t),
      opacity: (blend.start.opacity ?? 1) * (1 - t) + (blend.end.opacity ?? 1) * t,
    });
  }
  return options.includeEndpoints === false
    ? intermediates
    : [structuredClone(blend.start), ...intermediates, structuredClone(blend.end)];
}
export const setBlendOptions = (blend: BlendObject, options: Partial<BlendOptions>): BlendObject => ({
  ...structuredClone(blend),
  options: validateBlendOptions({ ...blend.options, ...options }),
});
/** Replace Spine: intermediates now travel along the new path. */
export function replaceSpine(blend: BlendObject, spine: Pt[]): BlendObject {
  if (spine.length < 2) throw new Error('A blend spine needs at least two points.');
  return { ...structuredClone(blend), spine: structuredClone(spine) };
}
export const reverseSpine = (blend: BlendObject): BlendObject => ({
  ...structuredClone(blend), spine: [...blend.spine].reverse(),
});
/** Release the blend back to its two original objects. */
export const releaseBlend = (blend: BlendObject): [BlendShape, BlendShape] =>
  [structuredClone(blend.start), structuredClone(blend.end)];
export function blendToLayer(blend: BlendObject): StudioNode {
  const shapes = expandBlend(blend);
  return createLayer(blend.id, blend.name, shapes.map((shape, i) =>
    createShapeNode(`${blend.id}-${i}`, `${blend.name} ${i + 1}`, shape)));
}

/* ---------------- Repeat ----------------------------------------------- */

export type RepeatOptions =
  | { type: 'grid'; rows: number; columns: number; spacingX: number; spacingY: number }
  | { type: 'radial'; count: number; centre?: Pt; radius?: number; startAngleDeg?: number; sweepDeg?: number; rotateCopies?: boolean }
  | { type: 'mirror'; axisAngleDeg?: number; axisPoint?: Pt; gap?: number };
export interface RepeatObject { id: string; name: string; motif: StudioShape; options: RepeatOptions }
export interface RepeatCopy {
  index: number; row?: number; column?: number; angleDeg?: number;
  isOriginal: boolean; shape: StudioShape;
}
function validateRepeat(options: RepeatOptions): RepeatOptions {
  const whole = (v: number, label: string, max: number) => {
    if (!Number.isInteger(v) || v < 1 || v > max) throw new Error(`${label} must be a whole number from 1 to ${max}.`);
  };
  if (options.type === 'grid') {
    whole(options.rows, 'Grid rows', 40); whole(options.columns, 'Grid columns', 40);
    if (options.rows * options.columns < 2) throw new Error('A grid repeat needs at least two cells.');
    if (!Number.isFinite(options.spacingX) || !Number.isFinite(options.spacingY)) {
      throw new Error('Grid spacing must be a number (negative spacing overlaps copies).');
    }
  } else if (options.type === 'radial') {
    whole(options.count, 'Radial count', 360);
    if (options.count < 2) throw new Error('A radial repeat needs at least two copies.');
    if (options.radius !== undefined && options.radius < 0) throw new Error('Radial radius cannot be negative.');
    if (options.sweepDeg !== undefined && (options.sweepDeg <= 0 || options.sweepDeg > 360)) {
      throw new Error('Radial sweep must be between 0 and 360 degrees.');
    }
  } else if ((options.gap ?? 0) < 0) {
    throw new Error('Mirror gap cannot be negative.');
  }
  return structuredClone(options);
}
export function makeRepeat(id: string, name: string, motif: StudioShape, options: RepeatOptions): RepeatObject {
  return { id, name, motif: structuredClone(motif), options: validateRepeat(options) };
}
/** Edit repeat parameters in place (the repeat stays live, not expanded). */
export const setRepeatOptions = (repeat: RepeatObject, options: RepeatOptions): RepeatObject => ({
  ...structuredClone(repeat), options: validateRepeat(options),
});

/** Expand a repeat to its copies, original included and flagged. Grid
 *  spacing is the gap between copies (negative = overlap); radial copies
 *  sit on the editable radius/sweep; mirror reflects across the axis. */
export function expandRepeat(repeat: RepeatObject): RepeatCopy[] {
  const { motif, options } = repeat;
  const bounds = boundsOf(motif.nodes);
  const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
  const centre = centreOf(motif.nodes);
  const copy = (nodes: VectorNode[], extra: Partial<RepeatCopy>): RepeatCopy => ({
    index: 0, isOriginal: false,
    shape: { ...structuredClone(motif), nodes }, ...extra,
  });
  let copies: RepeatCopy[] = [];
  if (options.type === 'grid') {
    for (let row = 0; row < options.rows; row++) {
      for (let column = 0; column < options.columns; column++) {
        copies.push(copy(
          translateNodes(motif.nodes, column * (width + options.spacingX), row * (height + options.spacingY)),
          { row, column, isOriginal: row === 0 && column === 0 },
        ));
      }
    }
  } else if (options.type === 'radial') {
    const hub: Pt = options.centre ?? [centre[0], centre[1] - Math.max(width, height)];
    const radius = options.radius ?? Math.hypot(centre[0] - hub[0], centre[1] - hub[1]);
    const start = options.startAngleDeg
      ?? Math.atan2(centre[1] - hub[1], centre[0] - hub[0]) * 180 / Math.PI;
    const sweep = options.sweepDeg ?? 360;
    const step = sweep >= 360 ? 360 / options.count : sweep / (options.count - 1);
    for (let i = 0; i < options.count; i++) {
      const angle = start + step * i;
      const rad = angle * Math.PI / 180;
      const target: Pt = [hub[0] + radius * Math.cos(rad), hub[1] + radius * Math.sin(rad)];
      let nodes = translateNodes(motif.nodes, target[0] - centre[0], target[1] - centre[1]);
      if (options.rotateCopies) {
        nodes = transformNodes(nodes, { rotateDeg: step * i, anchor: target });
      }
      copies.push(copy(nodes, { angleDeg: angle, isOriginal: i === 0 }));
    }
  } else {
    const axisAngle = (options.axisAngleDeg ?? 90) * Math.PI / 180;
    const axisPoint: Pt = options.axisPoint ?? [bounds.maxX, centre[1]];
    const dir: Pt = [Math.cos(axisAngle), Math.sin(axisAngle)];
    const normal: Pt = [-dir[1], dir[0]];
    // Gap opens on the motif's side of the axis, for every point alike.
    const centreAcross = (centre[0] - axisPoint[0]) * normal[0]
      + (centre[1] - axisPoint[1]) * normal[1];
    const gapShift = (options.gap ?? 0) * (Math.sign(centreAcross) || 1);
    const reflect = (p: Pt): Pt => {
      const rel: Pt = [p[0] - axisPoint[0], p[1] - axisPoint[1]];
      const along = rel[0] * dir[0] + rel[1] * dir[1];
      const across = rel[0] * normal[0] + rel[1] * normal[1];
      return [
        axisPoint[0] + dir[0] * along - normal[0] * (across + gapShift),
        axisPoint[1] + dir[1] * along - normal[1] * (across + gapShift),
      ];
    };
    const mirrored = [...motif.nodes].reverse().map(n => {
      const [x, y] = reflect([n.x, n.y]);
      return {
        x, y,
        ...(n.out ? { in: reflect(n.out) } : {}),
        ...(n.in ? { out: reflect(n.in) } : {}),
      } as VectorNode;
    });
    copies = [
      copy(structuredClone(motif.nodes), { isOriginal: true }),
      copy(mirrored, { angleDeg: options.axisAngleDeg ?? 90 }),
    ];
  }
  return copies.map((c, index) => ({ ...c, index }));
}
export function repeatToLayer(repeat: RepeatObject): StudioNode {
  return createLayer(repeat.id, repeat.name, expandRepeat(repeat).map(c =>
    createShapeNode(`${repeat.id}-${c.index}`, `${repeat.name} ${c.index + 1}`, c.shape)));
}

/* ---------------- Pattern ---------------------------------------------- */

export type PatternTileType = 'grid' | 'brick' | 'hex';
export type PatternOverlap = 'none' | 'left-in-front' | 'top-in-front';
export interface PatternOptions {
  tileType: PatternTileType;
  tileWidth: number; tileHeight: number;
  /** Horizontal / vertical spacing between tiles (negative overlaps). */
  spacingX: number; spacingY: number;
  overlap: PatternOverlap;
}
export interface PatternDef {
  id: string; name: string;
  /** Motif artwork authored inside one tile, origin at tile top-left. */
  motif: StudioShape[];
  options: PatternOptions;
}
export interface PatternCopy {
  row: number; column: number; origin: Pt; shapes: StudioShape[];
}
function validatePattern(options: PatternOptions): PatternOptions {
  if (options.tileWidth <= 0 || options.tileHeight <= 0) {
    throw new Error('Pattern tile width and height must be greater than zero.');
  }
  if (options.spacingX <= -options.tileWidth || options.spacingY <= -options.tileHeight) {
    throw new Error('Pattern spacing cannot swallow the whole tile.');
  }
  return { ...options };
}
export function makePattern(id: string, name: string, motif: StudioShape[],
  options: Partial<PatternOptions> = {}): PatternDef {
  if (!motif.length) throw new Error('A pattern needs motif artwork.');
  const bounds = motif.map(s => boundsOf(s.nodes)).reduce((acc, b) => ({
    minX: Math.min(acc.minX, b.minX), minY: Math.min(acc.minY, b.minY),
    maxX: Math.max(acc.maxX, b.maxX), maxY: Math.max(acc.maxY, b.maxY),
  }));
  return {
    id, name, motif: structuredClone(motif),
    options: validatePattern({
      tileType: options.tileType ?? 'grid',
      tileWidth: options.tileWidth ?? (bounds.maxX - bounds.minX),
      tileHeight: options.tileHeight ?? (bounds.maxY - bounds.minY),
      spacingX: options.spacingX ?? 0, spacingY: options.spacingY ?? 0,
      overlap: options.overlap ?? 'none',
    }),
  };
}
/** Pattern Options dialog: edit tile type / size / spacing / overlap live. */
export const setPatternOptions = (pattern: PatternDef, options: Partial<PatternOptions>): PatternDef => ({
  ...structuredClone(pattern),
  options: validatePattern({ ...pattern.options, ...options }),
});
export const patternPitch = (pattern: PatternDef): { pitchX: number; pitchY: number } => {
  const { tileType, tileWidth, tileHeight, spacingX, spacingY } = pattern.options;
  return {
    pitchX: tileWidth + spacingX,
    // Hex tiles interlock: rows advance three-quarters of the tile height.
    pitchY: (tileHeight + spacingY) * (tileType === 'hex' ? 0.75 : 1),
  };
};
/** Tile origins covering an area (one tile of bleed on every side).
 *  Brick offsets alternate rows by half a tile; hex does the same on the
 *  tighter hex row pitch. */
export function patternTileOrigins(pattern: PatternDef,
  area: { x: number; y: number; width: number; height: number },
): { row: number; column: number; origin: Pt }[] {
  const { pitchX, pitchY } = patternPitch(pattern);
  const { tileType } = pattern.options;
  const origins: { row: number; column: number; origin: Pt }[] = [];
  const firstRow = Math.floor((area.y - pattern.options.tileHeight) / pitchY);
  const lastRow = Math.ceil((area.y + area.height) / pitchY);
  for (let row = firstRow; row <= lastRow; row++) {
    const offset = tileType !== 'grid' && Math.abs(row % 2) === 1 ? pitchX / 2 : 0;
    const firstCol = Math.floor((area.x - pattern.options.tileWidth - offset) / pitchX);
    const lastCol = Math.ceil((area.x + area.width - offset) / pitchX);
    for (let column = firstCol; column <= lastCol; column++) {
      origins.push({ row, column, origin: [column * pitchX + offset, row * pitchY] });
    }
  }
  return origins;
}
/** Expand the pattern over an area in paint order; the overlap option
 *  decides which neighbour paints in front where tiles overlap. */
export function expandPattern(pattern: PatternDef,
  area: { x: number; y: number; width: number; height: number }): PatternCopy[] {
  const copies = patternTileOrigins(pattern, area).map(({ row, column, origin }) => ({
    row, column, origin,
    shapes: pattern.motif.map(shape => ({
      ...structuredClone(shape),
      nodes: translateNodes(shape.nodes, origin[0], origin[1]),
    })),
  }));
  const { overlap } = pattern.options;
  if (overlap === 'left-in-front') copies.sort((a, b) => b.column - a.column || a.row - b.row);
  else if (overlap === 'top-in-front') copies.sort((a, b) => b.row - a.row || a.column - b.column);
  else copies.sort((a, b) => a.row - b.row || a.column - b.column);
  return copies;
}
const rectNodes = (x: number, y: number, w: number, h: number): VectorNode[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
];
/** Pattern fill: motif copies clipped inside the filled shape. */
export function patternFill(pattern: PatternDef, shapeNodes: VectorNode[]): StudioShape[] {
  const b = boundsOf(shapeNodes);
  const area = { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
  const out: StudioShape[] = [];
  for (const copy of expandPattern(pattern, area)) {
    for (const shape of copy.shapes) {
      for (const nodes of booleanNodes('intersect', shape.nodes, shapeNodes)) {
        out.push({ ...shape, nodes });
      }
    }
  }
  return out;
}
/** One tile as a layer (pattern editing mode preview). */
export function patternTileLayer(pattern: PatternDef): StudioNode {
  const { tileWidth, tileHeight } = pattern.options;
  return createLayer(pattern.id, pattern.name, [
    createShapeNode(`${pattern.id}-tile`, 'Tile bounds',
      { nodes: rectNodes(0, 0, tileWidth, tileHeight), fill: 'none', stroke: '#0090ff' }),
    ...pattern.motif.map((shape, i) =>
      createShapeNode(`${pattern.id}-motif-${i}`, `${pattern.name} motif ${i + 1}`, shape)),
  ]);
}

/* ---------------- Symbols ---------------------------------------------- */

export interface SymbolDef {
  id: string; name: string;
  artwork: StudioShape[];
  /** Registration point: instances place this point at their x/y. */
  registration: Pt;
}
export interface SymbolInstance {
  id: string; symbolId: string; name: string;
  transform: InstanceTransform; opacity: number;
}
export interface SymbolLibrary { symbols: SymbolDef[]; instances: SymbolInstance[] }
export const createSymbolLibrary = (): SymbolLibrary => ({ symbols: [], instances: [] });

/** Define a symbol once; every placed instance references this master. */
export function defineSymbol(library: SymbolLibrary, id: string, name: string,
  artwork: StudioShape[], registration?: Pt): SymbolLibrary {
  if (!artwork.length) throw new Error('A symbol needs artwork.');
  if (library.symbols.some(s => s.id === id)) throw new Error(`Duplicate symbol id "${id}".`);
  const bounds = artwork.map(s => boundsOf(s.nodes)).reduce((acc, b) => ({
    minX: Math.min(acc.minX, b.minX), minY: Math.min(acc.minY, b.minY),
    maxX: Math.max(acc.maxX, b.maxX), maxY: Math.max(acc.maxY, b.maxY),
  }));
  const next = structuredClone(library);
  next.symbols.push({
    id, name, artwork: structuredClone(artwork),
    registration: registration ?? [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2],
  });
  return next;
}
const mustSymbol = (library: SymbolLibrary, symbolId: string): SymbolDef => {
  const symbol = library.symbols.find(s => s.id === symbolId);
  if (!symbol) throw new Error(`No symbol with id "${symbolId}".`);
  return symbol;
};
/** Place a transformed instance of a symbol. */
export function placeInstance(library: SymbolLibrary, instanceId: string, symbolId: string,
  transform: InstanceTransform, options: { name?: string; opacity?: number } = {}): SymbolLibrary {
  const symbol = mustSymbol(library, symbolId);
  if (library.instances.some(i => i.id === instanceId)) {
    throw new Error(`Duplicate instance id "${instanceId}".`);
  }
  const next = structuredClone(library);
  next.instances.push({
    id: instanceId, symbolId, name: options.name ?? symbol.name,
    transform: { ...transform }, opacity: options.opacity ?? 1,
  });
  return next;
}
export const setInstanceTransform = (library: SymbolLibrary, instanceId: string,
  transform: Partial<InstanceTransform>): SymbolLibrary => {
  const next = structuredClone(library);
  const instance = next.instances.find(i => i.id === instanceId);
  if (!instance) throw new Error(`No symbol instance with id "${instanceId}".`);
  instance.transform = { ...instance.transform, ...transform };
  return next;
};
/** Edit the master (double-click instance): all instances update at once,
 *  because expansion always reads the current master artwork. */
export function editSymbolMaster(library: SymbolLibrary, symbolId: string,
  artwork: StudioShape[] | ((current: StudioShape[]) => StudioShape[])): SymbolLibrary {
  mustSymbol(library, symbolId);
  const next = structuredClone(library);
  const symbol = next.symbols.find(s => s.id === symbolId)!;
  const updated = typeof artwork === 'function' ? artwork(structuredClone(symbol.artwork)) : artwork;
  if (!updated.length) throw new Error('A symbol needs artwork.');
  symbol.artwork = structuredClone(updated);
  return next;
}
export const renameSymbol = (library: SymbolLibrary, symbolId: string, name: string): SymbolLibrary => {
  mustSymbol(library, symbolId);
  const next = structuredClone(library);
  next.symbols.find(s => s.id === symbolId)!.name = name;
  return next;
};
export function duplicateSymbol(library: SymbolLibrary, symbolId: string,
  newId: string, name?: string): SymbolLibrary {
  const symbol = mustSymbol(library, symbolId);
  return defineSymbol(library, newId, name ?? `${symbol.name} copy`,
    symbol.artwork, symbol.registration);
}
export function removeSymbol(library: SymbolLibrary, symbolId: string): SymbolLibrary {
  mustSymbol(library, symbolId);
  if (library.instances.some(i => i.symbolId === symbolId)) {
    throw new Error('Delete or break the instances before deleting the symbol.');
  }
  const next = structuredClone(library);
  next.symbols = next.symbols.filter(s => s.id !== symbolId);
  return next;
}
function transformShape(shape: StudioShape, registration: Pt, t: InstanceTransform): StudioShape {
  let nodes = transformNodes(shape.nodes, {
    scaleX: t.scaleX ?? 1, scaleY: t.scaleY ?? 1, rotateDeg: t.rotateDeg ?? 0,
    reflect: t.reflectX ? 'x' : t.reflectY ? 'y' : undefined, anchor: registration,
  });
  if (t.reflectX && t.reflectY) {
    nodes = transformNodes(nodes, { reflect: 'y', anchor: registration });
  }
  nodes = translateNodes(nodes, t.x - registration[0], t.y - registration[1]);
  return { ...structuredClone(shape), nodes };
}
/** Expand one instance against the current master artwork. */
export function expandInstance(library: SymbolLibrary, instanceId: string): StudioShape[] {
  const instance = library.instances.find(i => i.id === instanceId);
  if (!instance) throw new Error(`No symbol instance with id "${instanceId}".`);
  const symbol = mustSymbol(library, instance.symbolId);
  return symbol.artwork.map(shape => {
    const placed = transformShape(shape, symbol.registration, instance.transform);
    return { ...placed, opacity: (placed.opacity ?? 1) * instance.opacity };
  });
}
export const expandAllInstances = (library: SymbolLibrary):
  { instanceId: string; symbolId: string; shapes: StudioShape[] }[] =>
  library.instances.map(i => ({
    instanceId: i.id, symbolId: i.symbolId, shapes: expandInstance(library, i.id),
  }));
export function instanceBounds(library: SymbolLibrary, instanceId: string): Bounds {
  const shapes = expandInstance(library, instanceId);
  return shapes.map(s => boundsOf(s.nodes)).reduce((acc, b) => ({
    minX: Math.min(acc.minX, b.minX), minY: Math.min(acc.minY, b.minY),
    maxX: Math.max(acc.maxX, b.maxX), maxY: Math.max(acc.maxY, b.maxY),
  }));
}
/** Break Link to Symbol: instance becomes plain editable artwork. */
export function breakLinkInstance(library: SymbolLibrary, instanceId: string): StudioNode {
  const instance = library.instances.find(i => i.id === instanceId);
  if (!instance) throw new Error(`No symbol instance with id "${instanceId}".`);
  return createGroup(instance.id, instance.name,
    expandInstance(library, instanceId).map((shape, i) =>
      createShapeNode(`${instance.id}-art-${i}`, `${instance.name} ${i + 1}`, shape)));
}
/** A symbol instance as a Layers-panel node. */
export function symbolInstanceNode(instance: SymbolInstance, o: NodeOptions = {}): StudioNode {
  return {
    ...baseNode(instance.id, instance.name, 'symbol-instance', o),
    symbolId: instance.symbolId, instanceTransform: { ...instance.transform },
    opacity: instance.opacity,
  };
}
export function expandSymbolNode(node: StudioNode, library: SymbolLibrary): StudioShape[] {
  if (node.kind !== 'symbol-instance' || !node.symbolId || !node.instanceTransform) {
    throw new Error('Not a symbol instance node.');
  }
  const symbol = mustSymbol(library, node.symbolId);
  return symbol.artwork.map(shape => transformShape(shape, symbol.registration, node.instanceTransform!));
}
