import {useState} from 'react';
import {groupVectorPaths,transformVectorGroup,ungroupVectorPaths,type GroupGraphic,type GroupPath} from '../utils/vectorGroup';
import type {VectorTransform} from '../utils/vectorTransform';
type Props={graphic:GroupGraphic;onChange:(graphic:GroupGraphic)=>void};
const button='rounded border border-white/20 px-2 py-1 hover:bg-white/10 disabled:opacity-40';
const field='w-full rounded border border-white/20 bg-[#12151c] px-2 py-1';
export function VectorGroupsPanel({graphic,onChange}:Props){
 const [selected,setSelected]=useState<GroupPath[]>([]);
 const [name,setName]=useState('');
 const [groupId,setGroupId]=useState('');
 const [kind,setKind]=useState<'translate'|'rotate'|'scale'>('translate');
 const [x,setX]=useState('0'),[y,setY]=useState('0'),[angle,setAngle]=useState('0'),[percent,setPercent]=useState('100');
 const [error,setError]=useState('');
 const groups=graphic.groups??[];
 const current=groups.find(group=>group.id===groupId)??groups[0];
 const occupied=new Set(groups.flatMap(g=>g.members));
 const allowed=(i:number)=>!!graphic.paths[i]&&!occupied.has(graphic.paths[i].pathId??'');
 const matches=(a:GroupPath,b:GroupPath)=>a.pathId&&b.pathId?a.pathId===b.pathId:a===b;
 const picked=graphic.paths.flatMap((path,i)=>allowed(i)&&selected.some(ref=>matches(ref,path))?[i]:[]);
 const create=()=>{
  try{
   let n=1;while(groups.some(group=>group.id===`group-${n}`))n++;
   const id=`group-${n}`,next=groupVectorPaths(graphic,picked,id,name);
   onChange(next);setGroupId(id);setSelected([]);setName('');setError('');
  }catch(e){setError(e instanceof Error?e.message:'Could not group these paths.');}
 };
 const apply=(operation?:VectorTransform)=>{
  if(!current)return;
  let next=operation;
  if(!next){
   const required=kind==='translate'?[x,y]:[kind==='rotate'?angle:percent];
   if(required.some(s=>!s.trim()||!Number.isFinite(Number(s))))return setError('Enter a number in every transform field.');
   next=kind==='translate'?{kind,x:Number(x),y:Number(y)}:kind==='rotate'?{kind,degrees:Number(angle)}:
    {kind,x:Number(percent)/100,y:Number(percent)/100};
  }
  const result=transformVectorGroup(graphic,current.id,next);
  if(!result.ok)return setError(result.message);
  onChange(result.graphic);setError('');
 };
 return <details className="rounded border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Path groups</summary>
  <p className="my-2 text-xs text-white/65">Group several paths without changing their shapes or paint order.</p>
  <fieldset className="max-h-28 overflow-auto">
   <legend>Paths to group</legend>
   {graphic.paths.map((path,i)=><label className="block" key={path.pathId??i}>
    <input type="checkbox" aria-label={`Group path ${i+1}: ${path.name}`} checked={picked.includes(i)} disabled={!allowed(i)}
      onChange={event=>{const checked=event.target.checked;setSelected(prev=>checked?[...prev,path]:prev.filter(ref=>!matches(ref,path)));}}/> {i+1}. {path.name}{!allowed(i)?' · Grouped':''}
   </label>)}
  </fieldset>
  <label className="my-2 block">Group name<input className={field} value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label>
  <button type="button" className={button} disabled={picked.length<2||!name.trim()} onClick={create}>Create path group</button>
  {current&&<div className="mt-2 space-y-2 border-t border-white/15 pt-2">
   <label className="block">Active group<select className={field} value={current.id} onChange={e=>{setGroupId(e.target.value);setError('');}}>
    {groups.map(g=><option key={g.id} value={g.id}>{g.name} ({g.members.length} paths)</option>)}
   </select></label>
   <label className="block">Group transform<select className={field} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>
    <option value="translate">Move</option><option value="rotate">Rotate</option><option value="scale">Scale</option>
   </select></label>
   {kind==='translate'?<div className="grid grid-cols-2 gap-2">
    <label>Group horizontal offset<input type="number" className={field} value={x} onChange={e=>setX(e.target.value)}/></label>
    <label>Group vertical offset<input type="number" className={field} value={y} onChange={e=>setY(e.target.value)}/></label>
   </div>:kind==='rotate'?<label>Clockwise group degrees<input type="number" className={field} value={angle} onChange={e=>setAngle(e.target.value)}/></label>:
    <label>Group scale percent<input type="number" className={field} value={percent} onChange={e=>setPercent(e.target.value)}/></label>}
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} onClick={()=>apply()}>Apply group transform</button>
    <button type="button" className={button} onClick={()=>onChange(ungroupVectorPaths(graphic,current.id))}>Ungroup paths</button>
   </div>
  </div>}
  {error&&<p className="mt-2 text-red-300" role="alert">{error}</p>}
 </details>;
}
