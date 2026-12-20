import type {VectorSvgMatrix} from './vectorSvgTransform';

export type VectorSvgViewportFrame={left:number;top:number;right:number;bottom:number};
const fail=(detail:string):never=>{throw new Error('SVG import: '+detail);};

function readPreserveAspectRatio(value:string|undefined){
 const alignment=value?.trim()??'xMidYMid';
 if(/^none(?:\s+(?:meet|slice))?$/.test(alignment))return {mode:'none' as const,x:.5,y:.5};
 const m=/^x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet|slice))?$/.exec(alignment);
 if(!m)return fail('Unsupported preserveAspectRatio. Use none, or an alignment with meet/slice.');
 const align=(axis:string)=>axis==='Min'?0:axis==='Max'?1:.5;
 return {mode:m[3]==='slice'?'slice' as const:'meet' as const,x:align(m[1]),y:align(m[2])};
}

/**
 * Fit the physical SVG viewport into the editor's square without stretching it,
 * then apply the SVG viewBox to that viewport exactly. No DOM is consulted.
 */
export function vectorSvgRootViewport(width:number|undefined,height:number|undefined,box:readonly number[]|undefined,preserve?:string){
 if(box&&(box.length!==4||box.some(n=>!Number.isFinite(n))||box[2]<=0||box[3]<=0))return fail('The viewBox needs positive dimensions.');
 if((width!==undefined&&(!Number.isFinite(width)||width<=0))||(height!==undefined&&(!Number.isFinite(height)||height<=0)))return fail('SVG viewport dimensions must be positive.');
 const aspect=readPreserveAspectRatio(preserve);
 const w=width??(height!==undefined&&box?height*box[2]/box[3]:box?.[2]??300);
 const h=height??(width!==undefined&&box?width*box[3]/box[2]:box?.[3]??150);
 const normalized=1000/Math.max(w,h),frameWidth=w*normalized,frameHeight=h*normalized;
 const x=(1000-frameWidth)/2,y=(1000-frameHeight)/2;
 const [bx,by,bw,bh]=box??[0,0,w,h];
 let sx=frameWidth/bw,sy=frameHeight/bh;
 if(box&&aspect.mode!=='none'){
  const uniform=aspect.mode==='slice'?Math.max(sx,sy):Math.min(sx,sy);
  sx=sy=uniform;
 }
 const left=x+(frameWidth-bw*sx)*aspect.x,top=y+(frameHeight-bh*sy)*aspect.y;
 const matrix:VectorSvgMatrix=[sx,0,0,sy,left-bx*sx,top-by*sy];
 if(frameWidth<=0||frameHeight<=0||matrix.some(n=>!Number.isFinite(n)||Math.abs(n)>1e8))return fail('SVG viewport scale is out of editable range.');
 const frame:VectorSvgViewportFrame={left:x,top:y,right:x+frameWidth,bottom:y+frameHeight};
 return {matrix,frame};
}

/** The square already clips at its own edges; only interior viewport boundaries require an exact guard. */
export function needsVectorSvgViewportClip(frame:VectorSvgViewportFrame,bounds:VectorSvgViewportFrame,pad=0){
 const {left,top,right,bottom}=frame,e=1e-6;
 return (left>e&&bounds.left-pad<left-e)||(right<1000-e&&bounds.right+pad>right+e)||
        (top>e&&bounds.top-pad<top-e)||(bottom<1000-e&&bounds.bottom+pad>bottom+e);
}
