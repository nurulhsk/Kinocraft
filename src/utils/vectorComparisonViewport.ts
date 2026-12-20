export const VECTOR_COMPARISON_ZOOMS=[1,2,4,8] as const;
export type VectorComparisonZoom=typeof VECTOR_COMPARISON_ZOOMS[number];
export type VectorComparisonFrame={zoom:VectorComparisonZoom;x:number;y:number};
export const VECTOR_COMPARISON_OVERVIEW:VectorComparisonFrame={zoom:1,x:500,y:500};

export function vectorComparisonFrame(zoom:VectorComparisonZoom,x:number,y:number):VectorComparisonFrame{
 if(!VECTOR_COMPARISON_ZOOMS.includes(zoom)||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid comparison viewport.');
 const half=500/zoom;
 const clamp=(v:number)=>Math.max(half,Math.min(1000-half,v));
 return {zoom,x:clamp(x),y:clamp(y)};
}
export function vectorComparisonBox(frame:VectorComparisonFrame){
 const {zoom,x,y}=vectorComparisonFrame(frame.zoom,frame.x,frame.y);
 const span=1000/zoom;
 return {x:x-span/2,y:y-span/2,span};
}
export function panVectorComparison(frame:VectorComparisonFrame,dx:number,dy:number):VectorComparisonFrame{
 const stride=250/frame.zoom;
 return vectorComparisonFrame(frame.zoom,frame.x+dx*stride,frame.y+dy*stride);
}
export function focusVectorComparison(frame:VectorComparisonFrame,unitX:number,unitY:number):VectorComparisonFrame{
 const box=vectorComparisonBox(frame);
 return vectorComparisonFrame(frame.zoom,box.x+box.span*unitX,box.y+box.span*unitY);
}
