import {validateVectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {vectorPathArcPositions,type ArcMarker} from './vectorPathArcMarkers';
import {extractVectorSegmentInterval} from './vectorArcPathSplit';

export interface VectorPathTrimOptions {
  startPercent:number;
  endPercent:number;
  tolerance?:number;
}
export type VectorPathTrimResult =
  | {path:VectorPath;changed:false}
  | {path:VectorPath;changed:true;start:ArcMarker;end:ArcMarker;retainedLengthLowerBound:number};

/**
 * Keep the forward interval between two percentages of the original arc length.
 * Parameter finding is bounded, then segments are extracted exactly. A single
 * stroke-only closed contour can yield an open arc; no wraparound or fill conversion.
 * The result is plain Vector Forge path data for both preview and commit.
 */
export function trimVectorPath(path:VectorPath,options:VectorPathTrimOptions):VectorPathTrimResult {
  const {startPercent,endPercent,tolerance=.02}=options;
  if(!Number.isFinite(startPercent)||!Number.isFinite(endPercent)||startPercent<0||endPercent>100||startPercent>=endPercent){
    throw new RangeError('Choose an increasing trim range from 0% to 100%.');
  }
  const original=validateVectorGraphic({title:'Trim vector',paths:[path]}).paths[0];
  if(startPercent===0&&endPercent===100)return {path,changed:false};
  if(original.contours?.length)throw new Error('Trim currently supports one contour, not compound paths.');
  if(original.strokeStyle?.dash?.length)throw new Error('Remove dashes before trimming the path.');
  if(original.closed&&(original.fill.toLowerCase()!=='none'||original.gradient)){
    throw new Error('A filled closed path cannot become an open arc. Remove the fill first.');
  }
  const {markers:[start,end],estimatedTotalLength,lengthErrorBound}=vectorPathArcPositions(original,{
    fractions:[startPercent/100,endPercent/100],tolerance,
  });
  const retainedLengthLowerBound=(end.fraction-start.fraction)*(estimatedTotalLength-lengthErrorBound)-
    start.distanceErrorBound-end.distanceErrorBound;
  if(retainedLengthLowerBound<=1e-8)throw new Error('The trimmed range is too short for the requested accuracy.');

  const nodes:VectorNode[]=[];
  const source=original.nodes;
  for(let i=start.segmentIndex;i<=end.segmentIndex;i++){
    const from=i===start.segmentIndex?start.t:0;
    const to=i===end.segmentIndex?end.t:1;
    if(from>=to)continue; // a cut at an existing anchor must not introduce a duplicate.
    const [a,b]=extractVectorSegmentInterval(source[i],source[(i+1)%source.length],from,to);
    if(nodes.length) {
      const shared=nodes[nodes.length-1];
      if(a.out)shared.out=a.out;
    }else nodes.push(a);
    nodes.push(b);
  }
  if(nodes.length<2)throw new Error('The trimmed range contains no editable segment.');
  if(nodes.length>48)throw new Error('The trim exceeds 48 editable nodes. Choose a shorter interval.');
  const result=validateVectorGraphic({title:'Trim vector',paths:[{...original,closed:false,nodes}]}).paths[0];
  return {path:result,changed:true,start,end,retainedLengthLowerBound};
}
