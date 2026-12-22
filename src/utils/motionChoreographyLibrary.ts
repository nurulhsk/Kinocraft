import {getMotionPreset} from './motionPresetLibrary';
import type {MotionTracks} from './motionComposer';
export interface ChoreographyRole {role:string; presetId:string; start:number; end:number}
export interface ChoreographyDefinition {id:string; name:string; duration:number; roles:ChoreographyRole[]}
const definitions:ChoreographyDefinition[]=[
 {id:'cascade-reveal',name:'Cascade reveal',duration:1.5,roles:[{role:'first',presetId:'editorial-reveal',start:0,end:.45},{role:'second',presetId:'editorial-reveal',start:.25,end:.7},{role:'third',presetId:'editorial-reveal',start:.5,end:.95}]},
 {id:'cause-response',name:'Cause and response',duration:1.8,roles:[{role:'cause',presetId:'anticipatory-accent',start:0,end:.45},{role:'effect',presetId:'focus-pulse',start:.45,end:.85}]},
 {id:'opposing-change',name:'Opposing change',duration:1.2,roles:[{role:'growing',presetId:'measured-growth',start:0,end:1},{role:'declining',presetId:'measured-decline',start:0,end:1}]},
 {id:'state-handoff',name:'State handoff',duration:1,roles:[{role:'outgoing',presetId:'quiet-departure',start:0,end:.6},{role:'incoming',presetId:'editorial-reveal',start:.4,end:1}]},
 {id:'shared-accent',name:'Shared accent',duration:.8,roles:[{role:'primary',presetId:'focus-pulse',start:0,end:1},{role:'support',presetId:'focus-pulse',start:0,end:1}]},
];
export function listChoreographies():ChoreographyDefinition[]{return definitions.map(d=>({...d,roles:d.roles.map(r=>({...r}))}));}
/** All roles share a normalized window. Output assumes neutral base opacity/rotation and no existing tracks. */
export function compileChoreography(id:string):{role:string;tracks:MotionTracks}[]|undefined {
 const definition=listChoreographies().find(d=>d.id===id);if(!definition)return undefined;
 return definition.roles.map(r=>{const preset=getMotionPreset(r.presetId)!;const tracks:MotionTracks={};
 for(const channel of ['scale','opacity','rotation'] as const){const keys=preset.tracks[channel];if(!keys?.length)continue;
 const mapped=keys.map(k=>({...k,at:r.start+k.at*(r.end-r.start)}));
 if(r.start>0)mapped.unshift({...mapped[0],at:0,easing:'hold'});
 if(r.end<1)mapped.push({...mapped[mapped.length-1],at:1});
 tracks[channel]=mapped;
 }return {role:r.role,tracks};});
}
