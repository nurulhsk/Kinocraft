import {validateMotionTracks} from './motionValidation';
import type {MotionTracks,KeyEasing} from './motionComposer';
import {getMotionPreset} from './motionPresetLibrary';
import {listChoreographies} from './motionChoreographyLibrary';
export interface MotionControls {clipDuration:number; start?:number; duration?:number; intensity?:number; easing?:'linear'|'smooth'|'ease-in'|'ease-out'; opacity?:number; rotation?:number; stagger?:number; reverseRotation?:boolean}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export function fitMotionTracks(tracks:MotionTracks, options:MotionControls, defaultDuration:number):MotionTracks|undefined {
 const {clipDuration,start=0,duration=defaultDuration,intensity=1,opacity=1,rotation=0,easing,reverseRotation=false}=options;
 if(![clipDuration,start,duration,intensity,opacity,rotation].every(Number.isFinite)||clipDuration<=0||start<0||start>=clipDuration||duration<=0||intensity<0||intensity>2||opacity<0||opacity>1||Math.abs(rotation)>3600)return undefined;
 if(validateMotionTracks(tracks).length||tracks.x?.length||tracks.y?.length)return undefined;
 const span=Math.min(duration,clipDuration-start); const out:MotionTracks={};
 for(const channel of ['scale','opacity','rotation'] as const){const keys=tracks[channel];if(!keys?.length)continue;
 const mapped=keys.map(k=>({...k,at:(start+k.at*span)/clipDuration,value:channel==='scale'?clamp(1+(k.value-1)*intensity,.01,8):channel==='opacity'?clamp(k.value*opacity,0,1):clamp(rotation+k.value*intensity*(reverseRotation?-1:1),-3600,3600),easing:(k.easing==='hold'? 'hold':easing??k.easing) as KeyEasing}));
 if(start>0)mapped.unshift({...mapped[0],at:0,easing:'hold'});
 if(mapped[mapped.length-1].at<1)mapped.push({...mapped[mapped.length-1],at:1});
 out[channel]=mapped;
 }return validateMotionTracks(out).length?undefined:out;
}
export function fitMotionPreset(id:string,options:MotionControls):MotionTracks|undefined {const p=getMotionPreset(id);return p?fitMotionTracks(p.tracks,options,p.duration):undefined;}
export function fitMotionChoreography(id:string,options:MotionControls):{role:string;tracks:MotionTracks}[]|undefined {
 const d=listChoreographies().find(x=>x.id===id);if(!d)return undefined;
 const {start=0,duration=d.duration,stagger=1,clipDuration}=options;
 if(![start,duration,stagger,clipDuration].every(Number.isFinite)||start<0||duration<=0||stagger<0||stagger>2||start>=clipDuration)return undefined;
 const extent=Math.max(...d.roles.map(r=>r.start*stagger+r.end-r.start));const span=Math.min(duration,(clipDuration-start)/extent);const result:{role:string;tracks:MotionTracks}[]=[];
 for(const r of d.roles){const tracks=fitMotionPreset(r.presetId,{...options,start:start+r.start*stagger*span,duration:(r.end-r.start)*span});if(!tracks)return undefined;result.push({role:r.role,tracks});}return result;
}
