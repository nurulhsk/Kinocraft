import type {VectorMarqueeMode,VectorSelectionBounds} from '../utils/vectorMarquee';

export function VectorMarqueeOverlay({region,mode}:{region:VectorSelectionBounds;mode:VectorMarqueeMode}){
  const crossing=mode==='intersects';
  return <rect aria-hidden="true" data-vector-marquee={mode} pointerEvents="none"
    x={region.left} y={region.top} width={region.right-region.left} height={region.bottom-region.top}
    fill={crossing?'#65e1c5':'#a8bffc'} fillOpacity=".15"
    stroke={crossing?'#65e1c5':'#a8bffc'} strokeWidth="1.5"
    strokeDasharray={crossing?'5 4':undefined} vectorEffect="non-scaling-stroke"/>;
}
