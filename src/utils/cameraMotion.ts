export interface CameraPose { x: number; y: number; zoom: number }
export interface CameraMotion { enabled: boolean; from: CameraPose; to: CameraPose; easing: 'linear'|'smooth'|'ease-in'|'ease-out'; start: number; end: number;
 // Set only when the user herself sets the camera in the panel.
 // Background never moves (owner 2026-12-24 19:21 IST): automatic
 // direction must never cast a whole-frame camera, and an unmarked
 // enabled camera left by an older auto build is removed on the
 // next automatic pass; a marked one is her choice and stays.
 manual?: boolean }
const clamp=(v:number,min:number,max:number,fallback:number)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export const defaultCamera=():CameraMotion=>({enabled:false,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:1.5},easing:'smooth',start:0,end:100});
export function cameraAtTime(camera:CameraMotion|undefined,time:number,duration:number):CameraPose {
 if(!camera?.enabled)return {x:50,y:50,zoom:1};
 const start=clamp(camera.start,0,99,0),end=clamp(camera.end,start+1,100,100);
 const progress=clamp((duration>0?time/duration*100:0)-start,0,end-start,0)/(end-start);
 // Ease-in/out are the depart/settle pair from layer entrances
 // (timeline easeInSettle / easeOutDepart): ease-in is back-loaded
 // (33% by midpoint, accelerating like weight) but lands at rest;
 // ease-out is front-loaded (70% by midpoint) but departs gently
 // at 0.6x mean. Plain sine-in/out velocity is maximal at the
 // land/depart end (1.57x mean), so a short camera window (0.55s)
 // teleported 4.76% of the whole move in its first/last 60fps
 // frame, then stopped dead / lurched from rest. Now first/last
 // frame ~2.1% / ~0.41% at that window; peaks ~1.79x / ~1.65x.
 // 'smooth' stays smoothstep: peak 1.5x, gentle at both ends.
 const p=camera.easing==='linear'?progress:camera.easing==='ease-in'?(1-Math.cos(Math.PI*Math.pow(progress,1.35)))/2:camera.easing==='ease-out'?(progress<=0?0:progress>=1?1:progress*(0.6+progress*(3.4+progress*(-3.8+0.8*progress*progress)))):progress**2*(3-2*progress);
 const a=camera.from??defaultCamera().from,b=camera.to??defaultCamera().to;
 // Zoom in log space: perceived zoom speed is d(ln zoom)/dt, so a
 // linear zoom ramp under a symmetric easing still felt 1.5x faster
 // at the start than the end for 1->1.5 (3.7x for 1->4) — push-in
 // rushed, then crawled. Geometric interpolation makes the easing
 // alone shape the zoom rate, symmetric in and out.
 const zoomFrom=clamp(a.zoom,1,4,1),zoomTo=clamp(b.zoom,1,4,1);
 const zoom=p<=0?zoomFrom:p>=1?zoomTo:Math.exp(Math.log(zoomFrom)*(1-p)+Math.log(zoomTo)*p);
 const margin=50/zoom;
 // Pan in screen space, not scene space: the eye sees the focus
 // offset multiplied by zoom, so a scene-linear pan under a
 // push-in accelerated on screen — measured last/first screen
 // pan rate 2.0x (zoom 1->1.5), 3.2x (1->2), 8.5x (1->4) with
 // linear easing: the camera crawled, then rushed sideways.
 // Interpolating the screen offset (50-focus)*zoom makes the
 // easing alone shape the perceived pan rate, exactly as
 // log-space zoom does for the push-in. Endpoints are exact.
 const pan=(v:number,w:number)=>{
  const from=clamp(v,0,100,50),to=clamp(w,0,100,50);
  if(p<=0)return from;if(p>=1)return to;
  const screen=(50-from)*zoomFrom*(1-p)+(50-to)*zoomTo*p;
  const focus=50-screen/zoom;
  // With a zoom ratio above e the screen-linear path would
  // overshoot the target focus then drift back — the camera
  // centre reversing mid-move. Cap at the target instead:
  // focus stays monotonic, the late pan rate rises modestly.
  return to>from?Math.min(focus,to):Math.max(focus,to);
 };
 return {zoom,x:clamp(pan(a.x,b.x),margin,100-margin,50),y:clamp(pan(a.y,b.y),margin,100-margin,50)};
}
export function applyCamera(ctx:Pick<CanvasRenderingContext2D,'translate'|'scale'>,pose:CameraPose,width:number,height:number){ctx.translate(width/2,height/2);ctx.scale(pose.zoom,pose.zoom);ctx.translate(-pose.x*width/100,-pose.y*height/100);}
