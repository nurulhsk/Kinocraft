import type {VectorGraphic} from './vectorForge';
import {applyVectorMoveEdits,type VectorMoveEdit} from './vectorDirectMove';

export type VectorGroupMovePlan={ids:number[];added:number[]};

/** Complete every selected mask component, including other targets of a shared mask.
 * Scope expansion is reported so the user can opt into moving the entire component. */
export function vectorGroupMovePlan(graphic:VectorGraphic|undefined,ids:readonly number[]):VectorGroupMovePlan|undefined {
  if(!graphic||!ids.length)return;
  const valid=(id:number)=>Number.isInteger(id)&&id>=0&&id<graphic.paths.length;
  if(!ids.every(valid))return;
  const requested=new Set(ids),complete=new Set(ids);
  const clips=graphic.clips??[];
  if(!clips.every(c=>valid(c.source)&&valid(c.target)&&c.source!==c.target))return;
  let changed=true;
  while(changed){
    changed=false;
    for(const {source,target} of clips){
      if(complete.has(source)===complete.has(target))continue;
      complete.add(source);complete.add(target);changed=true;
    }
  }
  const order=[...complete].sort((a,b)=>a-b);
  return {ids:order,added:order.filter(id=>!requested.has(id))};
}

/** Commit a complete linked batch or reject it; clip indexes and unselected paths are preserved. */
export function applyVectorGroupMove(graphic:VectorGraphic,ids:readonly number[],edits:readonly VectorMoveEdit<number>[]):VectorGraphic|undefined{
  const plan=vectorGroupMovePlan(graphic,ids);
  if(!plan||plan.added.length||plan.ids.length!==edits.length||plan.ids.some(id=>graphic.paths[id].locked))return;
  const expected=new Set(plan.ids);
  if(!edits.every(e=>expected.delete(e.id))||expected.size)return;
  const next=applyVectorMoveEdits(graphic.paths.map((path,id)=>({id,path})),edits);
  return next?{...graphic,paths:next.map(t=>t.path)}:undefined;
}
