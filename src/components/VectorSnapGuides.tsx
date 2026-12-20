import type {SnapGuide} from '../utils/vectorSnapping';

const COLOR={anchor:'#65e1c5',artboard:'#f2d875',safeArea:'#65e1c5',grid:'#a8bffc'};

/** Pure SVG overlay rendered inside the existing 1000 x 1000 Vector Forge viewBox. */
export function VectorSnapGuides({guides,size=1000}:{guides:readonly SnapGuide[];size?:number}){
  if(!guides.length)return null;
  return <g aria-hidden="true" pointerEvents="none" data-vector-snap-guides>
    {guides.map(({axis,value,source,target})=><g key={axis}>
      <line data-vector-snap-source={source} data-vector-snap-axis={axis} x1={axis==='x'?value:0} y1={axis==='y'?value:0}
        x2={axis==='x'?value:size} y2={axis==='y'?value:size}
        stroke={COLOR[source]} strokeWidth={1.5}
        strokeDasharray={source==='grid'?'2 4':source==='artboard'?'7 4':source==='safeArea'?'6 6':undefined}
        vectorEffect="non-scaling-stroke"/>
      {target&&<circle cx={target.x} cy={target.y} r={5} fill="none" stroke={COLOR.anchor}
        strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>}
    </g>)}
  </g>;
}
