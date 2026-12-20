import type {VectorLassoMode,VectorLassoPoint} from '../utils/vectorAnchorLasso';
const color={replace:'#9fe8ff',add:'#8dface',subtract:'#ffad9b'};
export function VectorAnchorLassoOverlay({points,mode}:{points:readonly VectorLassoPoint[];mode:VectorLassoMode}){
  if(points.length<2)return null;
  return <polygon aria-hidden="true" data-vector-anchor-lasso={mode} pointerEvents="none"
    points={points.map(({x,y})=>`${x},${y}`).join(' ')} fill={color[mode]} fillOpacity={.13}
    fillRule="evenodd" stroke={color[mode]} strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>;
}
