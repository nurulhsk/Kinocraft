import {VectorPatternPaint} from './VectorPatternControls';
import type {VectorPatternOrigin} from '../utils/vectorPattern';
import type {PointerEventHandler} from 'react';
import {vectorPaintDefinition, type VectorPaintEntry} from '../utils/vectorPaintStack';
import {VectorGradientPaint} from './VectorGradientControls';

export function VectorPaintLayers({stack,closed,id,d,fillRule,moveTarget,origin,canvasPick}:{
  stack:VectorPaintEntry[];closed:boolean;id:string;d:string;fillRule?:'evenodd'|'nonzero';
  origin?:VectorPatternOrigin;
  canvasPick?:boolean;
  moveTarget?:{name:string;down:PointerEventHandler<SVGGElement>};
}){
  const layers=vectorPaintDefinition(stack,closed,id);
  return <g pointerEvents={moveTarget||canvasPick?undefined:"none"} onPointerDown={moveTarget?.down} className={moveTarget?"cursor-move":undefined}
    aria-label={moveTarget?.name} data-vector-selected-move-target={moveTarget?"true":undefined}>
    <defs>{layers.map(layer=>layer.paint.kind==='gradient'?
      <VectorGradientPaint key={layer.index} id={layer.gradientId!} gradient={layer.paint.gradient}/>:layer.paint.kind==='pattern'?
      <VectorPatternPaint key={layer.index} pattern={layer.paint.pattern} origin={origin} id={layer.patternId!}/>:null)}</defs>
    {layers.map(layer=><path key={layer.index} d={d} fillRule={fillRule} {...layer.props} pointerEvents={moveTarget||canvasPick?"visiblePainted":"none"} data-vector-pick-paint={canvasPick?true:undefined}/>)}
  </g>;
}
