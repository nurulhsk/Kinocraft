import type {CanvasElement, Scene} from '../types/studio';
/** Generated scenes only. Camera is subordinate to layer motion and final layout. */
export function resolvePulseConflicts(input:readonly Scene[]):{scenes:Scene[];suppressedCameraIds:string[]} {
 const suppressedCameraIds:string[]=[];
 const scenes=input.map(scene=>{
  const camera=scene.cameraMotion;
  if(!camera?.enabled)return scene;
  const visible=scene.elements.filter(e=>!e.hidden);
  const e=visible[0];
  const compatible=visible.length===1&&e.type==='image'&&e.label.startsWith('AssetVault · ')&&!e.locked&&!e.layerLink&&!e.physicsMotion&&!e.depthMotion&&!e.particleForge&&!e.typeMotion&&(!e.loopAnimation||e.loopAnimation==='none')&&(!e.exitAnimation||e.exitAnimation==='none')&&!(e.rotation??0)&&!Object.values(e.motionTracks??{}).some(keys=>keys.length>0)&&safeCameraBounds(e,camera);
  if(compatible)return scene;
  suppressedCameraIds.push(scene.id);
  return {...scene,cameraMotion:undefined};
 });
 return {scenes,suppressedCameraIds};
}
function safeCameraBounds(e:CanvasElement,camera:NonNullable<Scene['cameraMotion']>):boolean {
 if(![e.x,e.y,e.width,e.height].every(Number.isFinite)||e.width<=0||e.height<=0)return false;
 // Automatic camera grammar is centered; other camera paths are not authorized here.
 return [camera.from,camera.to].every(p=>{
  if(!p||p.x!==50||p.y!==50||!Number.isFinite(p.zoom)||p.zoom<1||p.zoom>4)return false;
  const m=50/p.zoom;
  return e.x>=50-m&&e.y>=50-m&&e.x+e.width<=50+m&&e.y+e.height<=50+m;
 });
}
