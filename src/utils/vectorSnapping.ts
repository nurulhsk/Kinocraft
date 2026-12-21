export type SnapPoint={x:number;y:number};
export type SnapAnchor=SnapPoint&{pathIndex:number;nodeIndex:number};
export type SnapMatrix={a:number;b:number;c:number;d:number};
export type SnapSource='anchor'|'artboard'|'safeArea'|'grid';
export type SnapGuide={axis:'x'|'y';value:number;source:SnapSource;target?:SnapAnchor};
export type SnapFrame={x:number;y:number;width:number;height:number};
export type SnapOptions={
  matrix:SnapMatrix;
  anchors?:readonly SnapAnchor[];
  exclude?:Pick<SnapAnchor,'pathIndex'|'nodeIndex'>;
  artboard?:boolean|SnapFrame;
  safeArea?:SnapFrame;
  existingAnchors?:boolean;
  grid?:false|number;
  bypass?:boolean;
  tolerancePx?:number;
  size?:number;
};
type Candidate=Omit<SnapGuide,'axis'>&{distance:number};
const rank:Record<SnapSource,number>={anchor:0,artboard:1,safeArea:2,grid:3};
const EPSILON=1e-9;
const number=(value:number)=>Number.isFinite(value);

function nearest(
  axis:'x'|'y', current:number, scale:number, tolerance:number, size:number, options:SnapOptions,
):SnapGuide|undefined {
  let best:Candidate|undefined;
  const consider=(value:number,source:SnapSource,target?:SnapAnchor)=>{
    if(!number(value)||value<0||value>size)return;
    const distance=Math.abs(current-value)*scale;
    if(distance>tolerance+EPSILON)return;
    if (!best || distance<best.distance-EPSILON ||
       (Math.abs(distance-best.distance)<=EPSILON &&
         (rank[source]<rank[best.source] || (rank[source]===rank[best.source] && value<best.value)))) {
      best={value,source,distance,...(target&&{target})};
    }
  };
  if(options.existingAnchors!==false){
    for(const target of options.anchors??[]){
      if(target.pathIndex===options.exclude?.pathIndex&&target.nodeIndex===options.exclude?.nodeIndex)continue;
      consider(target[axis],'anchor',target);
    }
  }
  if(options.artboard!==false){
    const frame=options.artboard;
    const origin=typeof frame==='object'?frame[axis]:0;
    const extent=typeof frame==='object'?frame[axis==='x'?'width':'height']:size;
    if(number(origin)&&number(extent)&&extent>0)
      for(const value of [origin,origin+extent/2,origin+extent])consider(value,'artboard');
  }
  if(options.safeArea){
    const origin=options.safeArea[axis],extent=options.safeArea[axis==='x'?'width':'height'];
    if(number(origin)&&number(extent)&&extent>0){
      consider(origin,'safeArea');
      consider(origin+extent,'safeArea');
    }
  }
  if (typeof options.grid==='number' && options.grid>0 && number(options.grid)){
    const units=current/options.grid, steps=Math.floor(size/options.grid);
    const below=Math.min(steps,Math.max(0,Math.floor(units)));
    const above=Math.min(steps,Math.max(0,Math.ceil(units)));
    for(const step of [below,above])consider(step*options.grid,'grid');
  }
  if(!best)return;
  const {value,source,target}=best;
  return {axis,value,source,...(target&&{target})};
}

/** Snap independently on each axis. Threshold is CSS pixels measured along transformed
 * SVG axes: works with viewBox zoom, rotation and anisotropic rendering. */
export function snapVectorAnchor(point:SnapPoint,options:SnapOptions):{point:SnapPoint;guides:SnapGuide[]}{
  const {a,b,c,d}=options.matrix;
  const spanX=Math.hypot(a,b),spanY=Math.hypot(c,d),det=a*d-b*c;
  const tolerance=options.tolerancePx??8,size=options.size??1000;
  if(options.bypass||![point.x,point.y,spanX,spanY,det,size,tolerance].every(number)||det===0||tolerance<0||size<=0)
    return {point,guides:[]};
  const x=nearest('x',point.x,spanX,tolerance,size,options);
  const y=nearest('y',point.y,spanY,tolerance,size,options);
  return {point:{x:x?.value??point.x,y:y?.value??point.y},guides:[...(x?[x]:[]),...(y?[y]:[])]};
}
