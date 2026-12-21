import type {VectorNode,VectorPath} from './vectorForge';

function reverseContour(nodes:VectorNode[],closed:boolean):VectorNode[]{
 const reversed=closed?[nodes[0],...nodes.slice(1).reverse()]:[...nodes].reverse();
 return reversed.map(({x,y,in:incoming,out:outgoing})=>({
  x,y,...(outgoing?{in:[...outgoing] as [number,number]}:{}),...(incoming?{out:[...incoming] as [number,number]}:{}),
 }));
}

/** Reverse each Bézier segment exactly. Reverse all rings so their relative winding is retained. */
export function reverseVectorPath(path:VectorPath):VectorPath{
 return {...path,nodes:reverseContour(path.nodes,path.closed),
  ...(path.contours?{contours:path.contours.map(ring=>reverseContour(ring,true))}:{})};
}

export function reversedVectorAnchor(index:number,count:number,closed:boolean):number{
 if(!Number.isInteger(index)||index<0||index>=count)return 0;
 return closed?(count-index)%count:count-1-index;
}
