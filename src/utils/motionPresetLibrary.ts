import type { MotionTracks, KeyEasing } from './motionComposer';
export interface MotionPresetDefinition { id:string; name:string; purpose:string; duration:number; tracks:MotionTracks }
// Native clip-relative tracks; no renderer or engine dependency.
const track=(values:readonly [number,number][], easing:KeyEasing='smooth')=>values.map(([at,value])=>({at,value,easing}));
const definitions:MotionPresetDefinition[]=[
 {id:'editorial-reveal',name:'Editorial reveal',purpose:'Quiet introduction',duration:.45,tracks:{opacity:track([[0,0],[1,1]]),scale:track([[0,.96],[1,1]])}},
 {id:'focus-pulse',name:'Focus pulse',purpose:'Brief emphasis',duration:.6,tracks:{scale:track([[0,1],[.35,1.08],[1,1]])}},
 {id:'settle-in',name:'Settle in',purpose:'Energetic introduction',duration:.5,tracks:{scale:track([[0,.8],[.65,1.04],[1,1]]),opacity:track([[0,0],[.5,1],[1,1]])}},
 {id:'quiet-departure',name:'Quiet departure',purpose:'Gentle ending',duration:.45,tracks:{opacity:track([[0,1],[1,0]]),scale:track([[0,1],[1,.97]])}},
 {id:'soft-dissolve',name:'Soft dissolve',purpose:'Neutral entrance',duration:.55,tracks:{opacity:track([[0,0],[1,1]])}},
 {id:'precision-zoom',name:'Precision zoom',purpose:'Technical detail reveal',duration:.4,tracks:{scale:track([[0,.65],[1,1]],'ease-out'),opacity:track([[0,0],[.45,1],[1,1]])}},
 {id:'reverse-zoom',name:'Reverse zoom',purpose:'Reveal from close detail',duration:.55,tracks:{scale:track([[0,1.18],[1,1]],'ease-out'),opacity:track([[0,0],[1,1]])}},
 {id:'staged-reveal',name:'Staged reveal',purpose:'Reveal then settle',duration:.65,tracks:{opacity:track([[0,0],[.3,1],[1,1]]),scale:track([[0,.9],[.3,.9],[1,1]])}},
 {id:'clean-dissolve',name:'Clean dissolve',purpose:'Neutral exit',duration:.45,tracks:{opacity:track([[0,1],[1,0]])}},
 {id:'recede-exit',name:'Recede exit',purpose:'Withdraw from focus',duration:.5,tracks:{scale:track([[0,1],[1,.72]],'ease-in'),opacity:track([[0,1],[.35,1],[1,0]])}},
 {id:'expand-exit',name:'Expand exit',purpose:'Move toward viewer',duration:.4,tracks:{scale:track([[0,1],[1,1.18]],'ease-in'),opacity:track([[0,1],[1,0]])}},
 {id:'anticipation-exit',name:'Anticipation exit',purpose:'Brief anticipation before departure',duration:.6,tracks:{scale:track([[0,1],[.25,1.06],[1,.85]]),opacity:track([[0,1],[.25,1],[1,0]])}},

 {id:'measured-growth',name:'Measured growth',purpose:'Represent increasing magnitude',duration:1.2,tracks:{scale:track([[0,1],[.25,1.02],[1,1.16]])}},
 {id:'measured-decline',name:'Measured decline',purpose:'Represent decreasing magnitude',duration:1.2,tracks:{scale:track([[0,1],[.25,.98],[1,.84]])}},
 {id:'anticipatory-accent',name:'Anticipatory accent',purpose:'Prepare then emphasize a turning point',duration:.8,tracks:{scale:track([[0,1],[.22,.94],[.48,1.12],[1,1]])}},
 {id:'gentle-oscillation',name:'Gentle oscillation',purpose:'Represent alternating movement',duration:1.6,tracks:{rotation:track([[0,0],[.25,-5],[.75,5],[1,0]])}},
 {id:'double-accent',name:'Double accent',purpose:'Two successive emphasis beats',duration:1.1,tracks:{scale:track([[0,1],[.2,1.09],[.4,1],[.65,1.06],[1,1]])}},
 {id:'state-transition',name:'State transition',purpose:'Signal a change in the same object',duration:1,tracks:{scale:track([[0,1],[.45,.85],[1,1]]),opacity:track([[0,1],[.45,.45],[1,1]])}},

];
export function listMotionPresets():MotionPresetDefinition[]{return definitions.map(p=>({...p,tracks:JSON.parse(JSON.stringify(p.tracks)) as MotionTracks}));}
export function getMotionPreset(id:string):MotionPresetDefinition|undefined{return listMotionPresets().find(p=>p.id===id);}

// Explicit groups avoid guessing intent from a preset's display name.
const entranceIds=new Set(['editorial-reveal','settle-in','soft-dissolve','precision-zoom','reverse-zoom','staged-reveal']);
const exitIds=new Set(['quiet-departure','clean-dissolve','recede-exit','expand-exit','anticipation-exit']);
export function listTransitionPresets(kind:'entrance'|'exit'):MotionPresetDefinition[]{return listMotionPresets().filter(p=>(kind==='entrance'?entranceIds:exitIds).has(p.id));}

const expressiveIds=new Set(['focus-pulse','measured-growth','measured-decline','anticipatory-accent','gentle-oscillation','double-accent','state-transition']);
export function listExpressivePresets():MotionPresetDefinition[]{return listMotionPresets().filter(p=>expressiveIds.has(p.id));}
