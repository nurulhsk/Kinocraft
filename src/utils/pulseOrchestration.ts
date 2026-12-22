import type {Scene} from '../types/studio';
export type PulseStage = {id:string; after:readonly string[]; run:(scenes:Scene[])=>Scene[]};
/** Resolve dependencies before executing anything; stable ordering for independent stages. */
export function orchestratePulse(input:Scene[], stages:readonly PulseStage[]) {
 const ids=new Set(stages.map(s=>s.id));
 if(ids.size!==stages.length)throw new Error('Duplicate PulseCut stage');
 for(const s of stages)for(const dep of s.after)if(!ids.has(dep))throw new Error(`Missing PulseCut dependency: ${dep}`);
 const ordered:PulseStage[]=[];const done=new Set<string>();
 while(ordered.length<stages.length){const next=stages.find(s=>!done.has(s.id)&&s.after.every(d=>done.has(d)));if(!next)throw new Error('Cyclic PulseCut dependencies');ordered.push(next);done.add(next.id);}
 let scenes=input;const completed:string[]=[];
 const signature=(s:Scene)=>JSON.stringify([s.id,s.duration,s.caption,s.captionWindow]);
 const baseline=input.map(signature);
 for(const stage of ordered){
  const candidate=stage.run(scenes);
  if(candidate.length!==baseline.length||candidate.some((s,i)=>signature(s)!==baseline[i]))throw new Error(`PulseCut stage ${stage.id} changed narration timing or scene identity`);
  scenes=candidate;completed.push(stage.id);
 }
 return {scenes,completed};
}
