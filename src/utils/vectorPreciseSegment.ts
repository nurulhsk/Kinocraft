import {splitVectorSegment,vectorContours,type VectorPath} from './vectorForge';
import {vectorPathArcPositions} from './vectorPathArcMarkers';

/** Insert on the segment following an anchor, by traveled distance, without making a new path. */
export function insertVectorAnchorAtPercent(path:VectorPath,index:number,contour:number,percent:number):VectorPath {
 if(!Number.isFinite(percent)||percent<.1||percent>99.9)throw new Error('Enter a distance from 0.1% to 99.9%.');
 if(path.cornerRadius)throw new Error('Remove live rounding before inserting by segment distance.');
 const nodes=vectorContours(path)[contour],closed=path.closed||contour>0;
 if(!nodes||!Number.isInteger(index)||index<0||index>=nodes.length-Number(!closed))
  throw new Error('Select an anchor followed by a segment.');
 const a=nodes[index],b=nodes[(index+1)%nodes.length];
 const {markers:[{t}]}=vectorPathArcPositions({nodes:[a,b],closed:false},{fractions:[percent/100],tolerance:.001});
 const next=splitVectorSegment(path,index,t,contour);
 if(next===path)throw new Error('Could not insert within the artwork bounds or contour anchor limit.');
 return next;
}
