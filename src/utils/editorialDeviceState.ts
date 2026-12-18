import type {AspectRatio,CanvasElement} from '../types/studio';
import type {VectorDocument,VectorPath} from './vectorForge';

type Subject='valve'|'switch';
type State='closed'|'open'|'off'|'on';
export type DeviceStateChange={subject:Subject;before:State;after:State;revealAtWord:number};
const wordIndex=(text:string)=>Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)).length;
const device=/\b(?:valve|switch)\b/giu;
const states:Record<Subject,readonly State[]>={valve:['closed','open'],switch:['off','on']};
function classify(subject:Subject,text:string):State|undefined {
 const input=text.toLowerCase();
 if(subject==='valve'){
  if(/^(?:open|opens|opened)$/u.test(input))return 'open';
  if(/^(?:closed|closes)$/u.test(input))return 'closed';
 }else{
  const state=input.match(/\b(off|on)$/u)?.[1];
  if(state==='off'||state==='on')return state;
 }
}
export function planDeviceStateChange(caption:string):DeviceStateChange|undefined{
 const s=caption.trim();
 if(!s||/[?？]/u.test(s)||/\b(?:not|never|might|may|could|should|possibly|if|without|whether|would)\b/iu.test(s))return;
 const named=[...s.matchAll(device)].map(m=>m[0].toLowerCase() as Subject);
 if(!named.length||named.some(n=>n!==named[0]))return;
 const subject=named[0];
 const start='(?:the\\s+)?'+subject;
 const result='(?:(?:the\\s+)?'+subject+'|it)';
 const two=new RegExp(`^(?:first\\s*,?\\s+|initially\\s*,?\\s+)?${start}\\s+(?:is\\s+|starts?\\s+)?(closed|open|off|on)\\s*[,.;]?\\s+(?:and\\s+)?(?:then|after that)\\s*,?\\s+${result}\\s+(?:is\\s+|becomes\\s+)?(closed|open(?:s|ed)?|closes|(?:turns?\\s+)?(?:off|on))[.!]?$`,'idu').exec(s);
 const from=new RegExp(`^${start}\\s+(?:goes|moves|changes|turns)\\s+from\\s+(closed|open|off|on)\\s+to\\s+(closed|open|off|on)[.!]?$`,'idu').exec(s);
 const m=two??from;
 if(!m?.indices?.[2])return;
 const before=classify(subject,m[1]),after=classify(subject,m[2]);
 if(!before||!after||before===after||!states[subject].includes(before)||!states[subject].includes(after))return;
 return {subject,before,after,revealAtWord:wordIndex(s.slice(0,m.indices[2][0]))};
}

const line=(d:string,stroke:string,strokeWidth=4):VectorPath=>({d,stroke,strokeWidth,fill:'none',opacity:1});
const solid=(d:string,fill:string):VectorPath=>({d,fill,stroke:'none',strokeWidth:0,opacity:1});
const neutral='#A7B8CB', muted='#4E6879', open='#62E6BE', closed='#FFC988';
export function deviceStateVector(subject:Subject,state:State):VectorDocument{
 const enabled=state==='open'||state==='on',accent=enabled?open:closed;
 if(subject==='valve'){
  // Stylized cross-section only: a gate clears or blocks an otherwise identical bore.
  const gateY=enabled?37:81;
  return {viewBox:[0,0,120,94],paths:[
   line('M 6 56 H 40 L 45 49 H 75 L 80 56 H 114 M 6 80 H 40 L 45 86 H 75 L 80 80 H 114',neutral,4),
   line('M 8 57 V 79 M 112 57 V 79 M 43 52 V 84 M 77 52 V 84',muted,2),
   line('M 60 12 V '+gateY+' M 51 13 H 69',accent,4),
   solid(`M 54 ${gateY-22} H 66 V ${gateY} H 54 Z`,accent),
   line('M 50 29 H 70 M 50 34 H 70',neutral,2),
  ]};
 }
 // Schematic contacts, not a circuit diagram. No current or load is inferred.
 return {viewBox:[0,0,120,94],paths:[
  line('M 10 66 H 36 M 84 66 H 110',neutral,4),
  line('M 38 66 A 5 5 0 1 0 48 66 A 5 5 0 1 0 38 66 Z M 74 66 A 5 5 0 1 0 84 66 A 5 5 0 1 0 74 66 Z',neutral,3),
  line(enabled?'M 43 65 L 79 65':'M 43 64 L 76 37',accent,6),
  line('M 18 79 H 102',muted,2),
 ]};
}

export function composeDeviceStateChange(plan:DeviceStateChange,ratio:AspectRatio,start:number,reveal:number,end:number):Partial<CanvasElement>[] {
 if(end-start<2||!Number.isFinite(reveal)||reveal<start+.18||end-reveal<.42)return [];
 const wide=ratio==='16:9';
 const places=wide?[[8,23,35,42],[57,23,35,42]]:[[16,11,68,25],[16,49,68,25]];
 const layers:Partial<CanvasElement>[]=places.flatMap(([x,y,width,height],i)=>{
  const state=i?plan.after:plan.before, at=i?reveal:start, label=i?'After':'Before';
  return [{type:'image',label:`Narrated state change · ${label} ${plan.subject} vector`,x,y,width,height,vectorForge:deviceStateVector(plan.subject,state),animation:'fade',animDuration:.18,clipWindow:{start:at,end}},
  {type:'body',label:`Narrated state change · ${label} state text`,x,y:y+height,width,height:9,text:`${label.toUpperCase()} · ${state.toUpperCase()}`,fontSize:wide?25:23,color:i?'#62E6BE':'#FFC988',animation:'slide-up',animDuration:.20,clipWindow:{start:at,end}}];
 });
 return [...layers,{type:'image',label:'Narrated state change · Transition vector',x:wide?44:44,y:wide?40:42,width:wide?12:12,height:wide?15:6,vectorForge:{viewBox:[0,0,100,100],paths:[line(wide?'M 16 50 H 81 M 64 31 L 83 50 L 64 69':'M 50 16 V 81 M 31 64 L 50 83 L 69 64',open,7)]},animation:'none',clipWindow:{start:reveal,end},motionTracks:{scale:[{at:0,value:.7,easing:'linear'},{at:.28,value:1.08,easing:'ease-out'},{at:1,value:1,easing:'smooth'}],opacity:[{at:0,value:.3,easing:'linear'},{at:.3,value:1,easing:'ease-out'},{at:1,value:1,easing:'linear'}]}}];
}
