export interface CameraPose { x: number; y: number; zoom: number }
export interface CameraMotion { enabled: boolean; from: CameraPose; to: CameraPose; easing: 'linear'|'smooth'|'ease-in'|'ease-out'; start: number; end: number }
const clamp=(v:number,min:number,max:number,fallback:number)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export const defaultCamera=():CameraMotion=>({enabled:false,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:1.5},easing:'smooth',start:0,end:100});
export function cameraAtTime(camera:CameraMotion|undefined,time:number,duration:number):CameraPose {
 if(!camera?.enabled)return {x:50,y:50,zoom:1};
 const start=clamp(camera.start,0,99,0),end=clamp(camera.end,start+1,100,100);
 const progress=clamp((duration>0?time/duration*100:0)-start,0,end-start,0)/(end-start);
 const p=camera.easing==='linear'?progress:camera.easing==='ease-in'?progress**2:camera.easing==='ease-out'?1-(1-progress)**2:progress**2*(3-2*progress);
 const a=camera.from??defaultCamera().from,b=camera.to??defaultCamera().to;
 const mix=(v:number,w:number,min:number,max:number,fallback:number)=>clamp(v,min,max,fallback)*(1-p)+clamp(w,min,max,fallback)*p;
 const zoom=mix(a.zoom,b.zoom,1,4,1),margin=50/zoom;
 return {zoom,x:clamp(mix(a.x,b.x,0,100,50),margin,100-margin,50),y:clamp(mix(a.y,b.y,0,100,50),margin,100-margin,50)};
}
export function applyCamera(ctx:Pick<CanvasRenderingContext2D,'translate'|'scale'>,pose:CameraPose,width:number,height:number){ctx.translate(width/2,height/2);ctx.scale(pose.zoom,pose.zoom);ctx.translate(-pose.x*width/100,-pose.y*height/100);}
