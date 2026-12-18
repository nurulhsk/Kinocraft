import {analyzeNarrationRelation} from './offlineDirector';
import type {AspectRatio,CanvasElement} from '../types/studio';

export function composeEditorialRelation(text:string,ratio:AspectRatio,start:number,spokenConnector:number,duration:number):Partial<CanvasElement>[] {
 const relation=analyzeNarrationRelation(text);
 if(!relation||duration-start<2||relation.parts.some(p=>p.length>75))return [];
 const wide=ratio==='16:9', second=Math.max(start+.15,Math.min(duration-.35,spokenConnector));
 const positions=wide?[[8,26,35,43],[57,26,35,43]]:[[10,14,80,23],[10,52,80,23]];
 const roles=relation.kind==='sequence'?['First step','Next step']:relation.kind==='contrast'?['First position','Contrasting position']:/^(?:because|due to|কারণ|क्योंकि)$/iu.test(relation.connector)?['Effect','Cause']:['Cause','Effect'];
 const panels=positions.flatMap(([x,y,width,height],i)=>{
  const from=i?second:start;
  return [{
   type:'shape' as const,label:`Narrated relation · ${roles[i]} panel`,x,y,width,height,shapeKind:'rect' as const,color:i?'#18364A':'#202E41',animation:'fade' as const,animDuration:.22,clipWindow:{start:from,end:duration}
  },{
   type:'body' as const,label:`Narrated relation · ${roles[i]}`,x:x+3,y:y+3,width:width-6,height:height-6,text:relation.parts[i],fontSize:wide?31:28,color:'#F5FAFF',animation:'slide-up' as const,animDuration:.24,clipWindow:{start:from,end:duration}
  }];
 });
 const reverse=roles[0]==='Effect';
 const icon=relation.kind==='contrast'?(wide?'arrow-left-right':'arrow-up-down'):wide?(reverse?'arrow-left':'arrow-right'):(reverse?'arrow-up':'arrow-down');
 return [...panels,{type:'vector-icon',label:`Narrated relation · ${relation.connector}`,x:wide?45:46,y:wide?42:40,width:wide?10:8,height:wide?16:9,lucideIconName:icon,color:'#78DECB',animation:'pop',animDuration:.18,clipWindow:{start:second,end:duration},motionTracks:{scale:[{at:0,value:.75,easing:'linear'},{at:.24,value:1.12,easing:'ease-out'},{at:1,value:1,easing:'smooth'}]}}];
}
