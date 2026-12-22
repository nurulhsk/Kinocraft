import { defaultCamera, type CameraMotion } from './cameraMotion';
import type { NarrativeScene } from './pulseNarrative';
import type { CanvasElement } from '../types/studio';

// Conservative camera grammar: only isolated image compositions, never data or captions.
export function planPulseCamera(elements:readonly CanvasElement[], duration:number, context:Pick<NarrativeScene,'role'|'relation'>, text:string, previous?:CameraMotion):CameraMotion|undefined {
 if(!Number.isFinite(duration)||duration<3||elements.length!==1||elements[0].type!=='image'||context.relation==='continuation'||context.relation==='contrast')return;
 const e=elements[0];
 if(e.hidden||e.locked||e.physicsMotion||e.depthMotion||e.layerLink||(e.loopAnimation&&e.loopAnimation!=='none')||(e.rotation??0)!==0||![e.x,e.y,e.width,e.height].every(Number.isFinite)||e.width<=0||e.height<=0)return;
 if((e.clipWindow?.start??0)>.25||Object.values(e.motionTracks??{}).some(keys=>keys.length>0))return;
 const reflective=/\b(?:loss|grief|silence|lonely|remember|memory|peace|quiet|hope)\b/i.test(text);
 const urgent=/\b(?:danger|urgent|crisis|suddenly|threat|warning)\b/i.test(text);
 const pull=context.role==='closing'||context.relation==='conclusion'||reflective;
 const zoom=urgent&&!reflective?1.055:1.035;
 const from={x:50,y:50,zoom:pull?zoom:1},to={x:50,y:50,zoom:pull?1:zoom};
 // Avoid repeating identical camera moves on consecutive scenes.
 if(previous?.enabled&&previous.from.zoom===from.zoom&&previous.to.zoom===to.zoom)return;
 // Ensure the static visual remains inside the camera viewport at both endpoints.
 const margin=50/zoom;
 if(e.x<50-margin||e.y<50-margin||e.x+e.width>50+margin||e.y+e.height>50+margin)return;
 return {...defaultCamera(),enabled:true,from,to,start:10,end:95,easing:'smooth'};
}
