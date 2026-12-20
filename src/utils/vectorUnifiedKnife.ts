import {splitOpenVectorBezierWithBlade,type VectorBezierBladeHit} from './vectorBezierBlade';
import {cutVectorPolygonWithKnife,defaultVectorKnifeLine,type KnifeLine,vectorKnifeRestriction} from './vectorKnife';
import {vectorKnifeTargetRestriction} from './vectorKnifeReplacement';
import type {VectorGraphic,VectorPath} from './vectorForge';

export type VectorUnifiedKnifeResult=
 | {mode:'polygon';graphic:VectorGraphic;pieceIndices:number[];seams:KnifeLine[]}
 | {mode:'open';graphic:VectorGraphic;pieceIndices:number[];hits:VectorBezierBladeHit[]};

export function vectorUnifiedKnifeRestriction(graphic:VectorGraphic,index:number):string{
  const restriction=vectorKnifeTargetRestriction(graphic,index);
  if(restriction)return restriction;
  const path=graphic.paths[index];
  if(path.closed)return vectorKnifeRestriction(graphic,index);
  if(path.contours?.length||path.nodes.length<2)return 'Choose one finished open path.';
  if(path.cornerRadius)return 'Remove live corner rounding before cutting.';
  if(path.strokeStyle?.dash?.length||path.paintStack?.some(layer=>layer.kind==='stroke'&&layer.strokeStyle?.dash?.length)){
    return 'Remove the dash pattern before cutting an open path.';
  }
  return '';
}
export function defaultUnifiedKnifeLine(path:VectorPath):KnifeLine{
  if(path.closed)return defaultVectorKnifeLine(path);
  const xs=path.nodes.map(n=>n.x),ys=path.nodes.map(n=>n.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  return right-left>=bottom-top?
    [[(left+right)/2,Math.max(0,top-45)],[(left+right)/2,Math.min(1000,bottom+45)]]:defaultVectorKnifeLine(path);
}
export function cutVectorPathWithKnife(graphic:VectorGraphic,index:number,line:KnifeLine):VectorUnifiedKnifeResult{
  const restriction=vectorUnifiedKnifeRestriction(graphic,index);
  if(restriction)throw new Error(restriction);
  return graphic.paths[index].closed?
    {mode:'polygon',...cutVectorPolygonWithKnife(graphic,index,line)}:
    {mode:'open',...splitOpenVectorBezierWithBlade(graphic,index,line)};
}
