import type {CanvasElement} from '../types/studio';
import {fitMotionChoreography,fitMotionPreset} from './motionPresetControls';
/** Conservative post-choreography integration. Keep native entrances and speech windows. */
export function applyPulseLibraryMotion(text:string,elements:CanvasElement[],protectedLayout:boolean):string|undefined {
 if(protectedLayout||/[?]|\b(?:not|never|without|might|could|would|if|no)\b/i.test(text))return;
 if(elements.length===2)return sharedAccent(text,elements);
 if(elements.length!==1)return;
 const e=elements[0];
 if(!e.label.startsWith('AssetVault · ')||e.type!=='vector-icon'||e.hidden||e.locked||e.exitAnimation!=='none'||Object.values(e.motionTracks??{}).some(k=>k.length))return;
 const length=(e.clipWindow?.end??0)-(e.clipWindow?.start??0),start=(e.animDuration??.24)+.12;
 if(!Number.isFinite(length)||length<2||!Number.isFinite(start)||start<0)return;
 const oscillation=/\b(?:oscillates|oscillating|oscillation|swings back and forth)\b/i.test(text);
 const accent=/\b(?:turning point|critical moment|decisive moment)\b/i.test(text);
 if(oscillation===accent)return;
 const id=oscillation?'gentle-oscillation':'anticipatory-accent';
 const duration=oscillation?1.6:.8;
 if(length-start<duration+.15)return;
 // Keep scale accents small and within the existing visual safe area.
 if(accent&&(e.x-e.width*.03<8||e.y-e.height*.03<10||e.x+e.width*1.03>92||e.y+e.height*1.03>82))return;
 const tracks=fitMotionPreset(id,{clipDuration:length,start,duration,intensity:oscillation?.6:.5,opacity:e.opacity??1,rotation:e.rotation??0});
 if(!tracks)return;
 e.motionTracks=tracks;return id;
}

/** Apply a shared accent only to two already visible, aligned, independent icons. */
function sharedAccent(text:string,elements:CanvasElement[]):string|undefined {
 if(!/\b(?:both pulse together|both pulse in unison|both pulsate together)\b/i.test(text))return;
 const [a,b]=elements;
 if(elements.some(e=>!e.label.startsWith('AssetVault · ')||e.type!=='vector-icon'||e.hidden||e.locked||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.exitAnimation!=='none'||(e.loopAnimation&&e.loopAnimation!=='none')||Object.values(e.motionTracks??{}).some(k=>k.length)||!e.clipWindow||![e.x,e.y,e.width,e.height,e.rotation??0,e.opacity??1,e.clipWindow.start,e.clipWindow.end,e.animDuration??.24].every(Number.isFinite)||e.width<=0||e.height<=0||(e.rotation??0)!==0))return;
 if(a.clipWindow!.start!==b.clipWindow!.start||a.clipWindow!.end!==b.clipWindow!.end)return;
 const length=a.clipWindow!.end-a.clipWindow!.start,start=Math.max(a.animDuration??.24,b.animDuration??.24)+.12;
 if(start<0||length-start<.95)return;
 const rect=(e:CanvasElement)=>({l:e.x-e.width*.02,r:e.x+e.width*1.02,t:e.y-e.height*.02,b:e.y+e.height*1.02});
 const x=rect(a),y=rect(b);
 if([x,y].some(r=>r.l<8||r.r>92||r.t<10||r.b>82)||!(x.r<=y.l||y.r<=x.l||x.b<=y.t||y.b<=x.t))return;
 const plan=fitMotionChoreography('shared-accent',{clipDuration:length,start,duration:.8,intensity:.5});
 if(!plan||plan.length!==2)return;
 a.motionTracks=plan[0].tracks;b.motionTracks=plan[1].tracks;return 'shared-accent';
}
