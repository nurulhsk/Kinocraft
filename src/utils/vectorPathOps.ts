import type { VectorNode, VectorPath } from './vectorForge';
import {MAX_VECTOR_PATH_NODES} from './vectorLimits';

type Point = [number, number];
export type VectorPathEndpoint = 'start' | 'end';
export type VectorHandleMode = 'corner' | 'smooth' | 'symmetric';

const sameAnchor = (a: VectorNode, b: VectorNode) => a.x === b.x && a.y === b.y;
const copyPoint = (point?: Point): Point | undefined => point && [...point];
const anchor = ({ x, y }: VectorNode): VectorNode => ({ x, y });
const clone = (n: VectorNode): VectorNode => ({
  ...anchor(n), ...(n.in && { in: copyPoint(n.in) }), ...(n.out && { out: copyPoint(n.out) }),
});
const without = (node: VectorNode, side: 'in'|'out'): VectorNode => {
  const result = clone(node);
  delete result[side];
  return result;
};
const weld = (incoming: VectorNode, outgoing: VectorNode): VectorNode => ({
  ...anchor(incoming), ...(incoming.in && { in: copyPoint(incoming.in) }),
  ...(outgoing.out && { out: copyPoint(outgoing.out) }),
});
const validSize = (nodes: VectorNode[], closed: boolean) => {
  if (nodes.length < (closed ? 3 : 2) || nodes.length > MAX_VECTOR_PATH_NODES) throw Error('Result exceeds Vector Forge path limits.');
};
const indexOf = (path: VectorPath, index: number) => {
  if (!Number.isInteger(index) || index < 0 || index >= path.nodes.length) throw Error('Invalid anchor index.');
  return index;
};

/** Break connectivity at an anchor without removing either adjacent cubic segment. */
export function openVectorPathAt(path: VectorPath, index: number): VectorPath {
  if (!path.closed) throw Error('Only closed paths can be opened at an anchor.');
  indexOf(path, index);
  const nodes = [...path.nodes.slice(index), ...path.nodes.slice(0,index)].map(clone);
  const seam = nodes[0];
  nodes[0] = without(seam, 'in');
  nodes.push(without(seam, 'out'));
  validSize(nodes,false);
  return {...path,closed:false,nodes,fill:'none',gradient:undefined};
}

/** Close at either endpoint; weld exactly coincident endpoints, otherwise add a straight edge. */
export function closeVectorPathAt(path: VectorPath, endpoint: VectorPathEndpoint): VectorPath {
  if (path.closed) throw Error('Only open paths can be closed.');
  if (endpoint !== 'start' && endpoint !== 'end') throw Error('Choose a path endpoint.');
  const nodes = path.nodes.map(clone);
  validSize(nodes,false);
  const first = nodes[0], last = nodes[nodes.length-1];
  if (sameAnchor(first,last)) {
    nodes[0] = weld(last,first);
    nodes.pop();
  } else {
    nodes[0] = without(first,'in');
    nodes[nodes.length-1] = without(last,'out');
    if(endpoint === 'end') nodes.unshift(nodes.pop()!);
  }
  validSize(nodes,true);
  return {...path,closed:true,nodes};
}

function oriented(path: VectorPath, reverse: boolean) {
  if (!reverse) return path.nodes.map(clone);
  return [...path.nodes].reverse().map(n => ({ ...anchor(n),
    ...(n.out && { in:copyPoint(n.out) }), ...(n.in && { out:copyPoint(n.in) }),
  }));
}

/** Join specified endpoints, keeping first path style. Only the bridge (if any) is new geometry. */
export function joinVectorPaths(
  first: VectorPath, firstEndpoint: VectorPathEndpoint,
  second: VectorPath, secondEndpoint: VectorPathEndpoint,
): VectorPath {
  if (first === second || first.closed || second.closed) throw Error('Choose two distinct open paths.');
  if (![firstEndpoint,secondEndpoint].every(side => side === 'start' || side === 'end')) throw Error('Choose path endpoints.');
  const left = oriented(first,firstEndpoint === 'start');
  const right = oriented(second,secondEndpoint === 'end');
  validSize(left,false);
  validSize(right,false);
  const l = left.length-1;
  if (sameAnchor(left[l],right[0])) {
    left[l] = weld(left[l], right.shift()!);
  } else {
    left[l] = without(left[l],'out');
    right[0] = without(right[0],'in');
  }
  const nodes = [...left,...right];
  validSize(nodes,false);
  return { ...first, closed:false, fill:'none', gradient:undefined, nodes };
}

const validPoint = (point: Point) => point.every(v => Number.isFinite(v)&&v >= -1000&&v <= 2000);

/** Move the selected control point; corner=independent, smooth=opposite direction,
 * symmetric=opposite direction and equal length. Modes are edit behaviors, not stored flags. */
export function moveVectorHandle(
  path: VectorPath, index: number, side: 'in'|'out', position: Point, mode: VectorHandleMode,
): VectorPath {
  indexOf(path,index);
  if ((side!=='in'&&side!=='out') || !['corner','smooth','symmetric'].includes(mode) || !validPoint(position)) throw Error('Invalid handle edit.');
  if (!path.closed && ((index===0&&side==='in')||(index===path.nodes.length-1&&side==='out'))) throw Error('Handle has no adjacent segment.');
  const current = path.nodes[index], changed = clone(current);
  const other = side==='in'?'out':'in';
  changed[side] = copyPoint(position);
  const dx=position[0]-changed.x, dy=position[1]-changed.y;
  const distance=Math.hypot(dx,dy);
  const hasOtherSegment = path.closed || (index>0&&index<path.nodes.length-1);
  const previous = changed[other];
  if (hasOtherSegment && mode !== 'corner' && (mode==='symmetric'||previous)) {
    if (distance===0 && mode==='smooth') throw Error('A smooth handle needs a direction.');
    const length=mode==='symmetric'?distance:Math.hypot(previous![0]-changed.x,previous![1]-changed.y);
    const reflected: Point = mode === 'symmetric' ? [changed.x-dx,changed.y-dy] :
      [changed.x-dx*length/distance,changed.y-dy*length/distance];
    if (!validPoint(reflected)) throw Error('Opposite handle exceeds Vector Forge coordinate limits.');
    changed[other] = reflected;
  }
  return {...path,nodes:path.nodes.map((n,i)=>i===index?changed:clone(n))};
}
