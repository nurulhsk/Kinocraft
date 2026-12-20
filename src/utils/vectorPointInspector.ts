import {replaceVectorContour,vectorContours,type VectorNode,type VectorPath} from './vectorForge';
export type VectorPointDraft={x:string;y:string;inX:string;inY:string;outX:string;outY:string};
export type VectorPointResult={ok:true;path:VectorPath;changed:boolean}|{ok:false;error:string};
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const parse=(s:string)=>decimal.test(s.trim())&&s.length<=80?Number(s.trim()):NaN;
const show=(n:number|undefined)=>n===undefined?'':String(n);
export function vectorPointDraft(n:VectorNode):VectorPointDraft{
  return {x:show(n.x),y:show(n.y),
    inX:show(n.in&&n.in[0]-n.x),inY:show(n.in&&n.in[1]-n.y),
    outX:show(n.out&&n.out[0]-n.x),outY:show(n.out&&n.out[1]-n.y)};
}
const valid=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max;
const samePair=(a?:[number,number],b?:[number,number])=>a?.[0]===b?.[0]&&a?.[1]===b?.[1];

export function applyVectorPointDraft(path:VectorPath,index:number,draft:VectorPointDraft,locked=false,contour=0):VectorPointResult{
  const bad=(error:string):VectorPointResult=>({ok:false,error});
  if(locked)return bad('This path is locked.');
  const nodes=vectorContours(path)[contour];
  const source=Number.isInteger(index)?nodes?.[index]:undefined;
  if(!source)return bad('Select an anchor.');
  const x=parse(draft.x),y=parse(draft.y);
  if(!valid(x,0,1000)||!valid(y,0,1000))return bad('Anchor X and Y must be between 0 and 1000.');
  const node:VectorNode={x,y};
  const old=vectorPointDraft(source);
  for(const [side,keyX,keyY,label] of [
    ['in','inX','inY','Incoming'],['out','outX','outY','Outgoing'],
  ] as const){
    const rawX=draft[keyX],rawY=draft[keyY],same=rawX===old[keyX]&&rawY===old[keyY];
    const inactive=!path.closed&&((side==='in'&&index===0)||(side==='out'&&index===nodes.length-1));
    if(inactive&&!same)return bad(`${label} handle has no adjoining segment.`);
    if(!rawX.trim()&&!rawY.trim())continue;
    if(!rawX.trim()||!rawY.trim())return bad(`${label} handle needs both X and Y offsets, or leave both blank.`);
    if(!Number.isFinite(parse(rawX))||!Number.isFinite(parse(rawY)))return bad(`${label} handle offsets must be numbers.`);
    const existing=source[side];
    const dx=x-source.x,dy=y-source.y;
    // Use exact previous absolute coordinates when unchanged, preserving precision and normal anchor translation.
    const hx=same&&existing?existing[0]+dx:x+parse(rawX);
    const hy=same&&existing?existing[1]+dy:y+parse(rawY);
    if(!valid(hx,-1000,2000)||!valid(hy,-1000,2000))return bad(`${label} handle would be outside the editable range (−1000 to 2000).`);
    node[side]=[hx,hy];
  }
  if(source.x===x&&source.y===y&&samePair(source.in,node.in)&&samePair(source.out,node.out))
    return {ok:true,path,changed:false};
  return {ok:true,changed:true,path:replaceVectorContour(path,contour,nodes.map((n,i)=>i===index?node:n))};
}
