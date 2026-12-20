import {vectorAnchorBounds,type TransformPoint} from './vectorTransform';
import type {VectorPath} from './vectorForge';

export function vectorTransformOrigin(path:VectorPath,preferred:readonly [string,string]|undefined):TransformPoint|undefined{
 if(preferred){
  if(preferred.some(s=>!s.trim()))return;
  const [x,y]=preferred.map(Number);
  if(![x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1000))return;
  return [x,y];
 }
 const bounds=vectorAnchorBounds(path);
 return bounds?[(bounds.left+bounds.right)/2,(bounds.top+bounds.bottom)/2]:undefined;
}
