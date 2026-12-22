import type {CanvasElement,Scene} from '../types/studio';
import type {CameraMotion} from './cameraMotion';
import type {NarrativeScene} from './pulseNarrative';

type Context=Pick<NarrativeScene,'role'|'relation'>;
/** Fit the complete native illustration, including supported translation keyframes.
 * Decline unknown/rotating/scaling geometry rather than risking a cropped subject.
 */
export function planNativeCamera(elements:readonly CanvasElement[],duration:number,context:Context,previous?:CameraMotion):CameraMotion|undefined{
 if(!Number.isFinite(duration)||duration<4||!elements.length||context.relation==='contrast'||context.relation==='continuation')return;
 let minX=100,minY=100,maxX=0,maxY=0;
 for(const e of elements){
  if(!e.vectorForge||e.hidden||e.locked||e.depthMotion||e.physicsMotion||e.layerLink||e.rotation||e.animation!=='none'||(e.loopAnimation&&e.loopAnimation!=='none')||e.clipWindow)return;
  if(![e.x,e.y,e.width,e.height].every(Number.isFinite)||e.width<=0||e.height<=0)return;
  const tracks=e.motionTracks??{};
  if(Object.keys(tracks).some(k=>!['x','y','opacity'].includes(k)))return;
  const xs=[e.x],ys=[e.y];
  for(const [channel,values] of [['x',xs],['y',ys]] as const){
   for(const key of tracks[channel]??[]){
    if(!Number.isFinite(key.value)||!['linear','smooth','hold','ease-in','ease-out'].includes(key.easing))return;
    values.push(key.value);
   }
  }
  minX=Math.min(minX,...xs);minY=Math.min(minY,...ys);
  maxX=Math.max(maxX,...xs.map(x=>x+e.width));maxY=Math.max(maxY,...ys.map(y=>y+e.height));
 }
 // Reserve a 1% safety margin and use a small, centered move.
 const extent=Math.max(50-minX,50-minY,maxX-50,maxY-50);
 const zoom=Math.floor(Math.min(1.045,49/Math.max(1,extent))*1000)/1000;
 if(zoom<1.015)return;
 const pull=context.role==='closing'||context.relation==='conclusion';
 const from={x:50,y:50,zoom:pull?zoom:1},to={x:50,y:50,zoom:pull?1:zoom};
 if(previous?.enabled&&previous.from.zoom===from.zoom&&previous.to.zoom===to.zoom)return;
 return {enabled:true,from,to,easing:'smooth',start:18,end:92};
}

type BridgeScene=Pick<Scene,'duration'|'captionWindow'|'transition'|'transitionSource'|'cameraMotion'>;
/** An incoming dissolve must finish before speech starts, and the previous
 * caption must have ended. Never modify manual bridges or scene duration.
 */
export function planSilentBridge(previous:BridgeScene,current:BridgeScene,context:Context):Pick<Scene,'transition'|'transitionDuration'|'transitionSource'|'transitionReason'>|undefined{
 if(current.transitionSource!=='smart'||current.transition!=='cut'||previous.cameraMotion?.enabled||current.cameraMotion?.enabled||context.relation==='contrast'||context.relation==='continuation')return;
 const a=previous.captionWindow,b=current.captionWindow;
 if(!a||!b||![previous.duration,current.duration,a.startSec,a.endSec,b.startSec,b.endSec].every(Number.isFinite))return;
 if(previous.duration<=0||current.duration<=0||a.startSec<0||a.endSec<=a.startSec||a.endSec>previous.duration||b.startSec<0||b.endSec<=b.startSec||b.endSec>current.duration)return;
 if(previous.duration-a.endSec<.2)return;
 const duration=Math.floor(Math.min(.4,b.startSec-.05,current.duration*.2)*100)/100;
 if(duration<.2)return;
 return {transition:'dissolve',transitionDuration:duration,transitionSource:'smart',transitionReason:'Dissolve within explicit narration gap'};
}
