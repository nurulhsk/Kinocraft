import {useMemo,useState} from 'react';
import {groupVectorPaths,ungroupVectorPaths,type GroupGraphic,type GroupPath} from '../utils/vectorGroup';
import {vectorDataUrl} from '../utils/vectorForge';
import {currentVectorGroupDraft,stageVectorGroupTransform,type GroupTransformFields} from '../utils/vectorGroupTransformDraft';
type Props={graphic:GroupGraphic;onChange:(graphic:GroupGraphic)=>void};
const button='rounded border border-white/20 px-2 py-1 hover:bg-white/10 disabled:opacity-40';
const field='w-full rounded border border-white/20 bg-[#12151c] px-2 py-1';
export function VectorGroupsPanel({graphic,onChange}:Props){
 const [selected,setSelected]=useState<GroupPath[]>([]);
 const [name,setName]=useState('');
 const [groupId,setGroupId]=useState('');
 const [kind,setKind]=useState<'translate'|'rotate'|'scale'>('translate');
 const [x,setX]=useState('0'),[y,setY]=useState('0'),[angle,setAngle]=useState('0'),[percent,setPercent]=useState('100');
 const [pivot,setPivot]=useState<GroupTransformFields['pivot']>('center'),[pivotX,setPivotX]=useState('500'),[pivotY,setPivotY]=useState('500');
 const [draft,setDraft]=useState<Extract<ReturnType<typeof stageVectorGroupTransform>,{ok:true}>['draft']|null>(null);
 const [error,setError]=useState('');
 const groups=graphic.groups??[];
 const current=groups.find(group=>group.id===groupId)??groups[0];
 const fields:GroupTransformFields={kind,x,y,angle,percent,pivot,pivotX,pivotY};
 const preview=currentVectorGroupDraft(draft,graphic,current?.id,fields);
 const comparison=useMemo(()=>preview?{before:vectorDataUrl(graphic),after:vectorDataUrl(preview)}:undefined,[graphic,preview]);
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
 const stage=()=>{
  if(!current)return;
  try{
   const result=stageVectorGroupTransform(graphic,current.id,fields);
   if(!result.ok){setDraft(null);setError(result.message);return;}
   setDraft(result.draft);setError('');
  }catch(error){setDraft(null);setError(error instanceof Error?error.message:'Could not preview the group transform.');}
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
   {kind!=='translate'&&<>
    <label className="block">Group pivot<select aria-label="Group pivot" className={field} value={pivot}
     onChange={event=>setPivot(event.target.value as GroupTransformFields['pivot'])}>
     <option value="center">Group center</option><option value="custom">Custom artboard point</option>
    </select></label>
    {pivot==='custom'&&<div className="grid grid-cols-2 gap-2">
     <label>Group pivot X<input type="number" min={0} max={1000} className={field} value={pivotX} onChange={event=>setPivotX(event.target.value)}/></label>
     <label>Group pivot Y<input type="number" min={0} max={1000} className={field} value={pivotY} onChange={event=>setPivotY(event.target.value)}/></label>
    </div>}
   </>}
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} onClick={stage}>Preview group transform</button>
    <button type="button" className={button} disabled={!preview} onClick={()=>{
     if(!preview)return;
     onChange(preview);setDraft(null);setError('');
    }}>Apply group transform</button>
    <button type="button" className={button} onClick={()=>onChange(ungroupVectorPaths(graphic,current.id))}>Ungroup paths</button>
   </div>
   {comparison&&<div className="space-y-1" aria-label="Group transform preview">
    <div className="grid grid-cols-2 gap-1">
     <figure><img src={comparison.before} alt="Current group artwork" className="aspect-square w-full bg-[#243040]"/><figcaption>Before</figcaption></figure>
     <figure><img src={comparison.after} alt="Proposed group artwork" className="aspect-square w-full bg-[#243040]"/><figcaption>Preview</figcaption></figure>
    </div>
    <button type="button" className={button} onClick={()=>{setDraft(null);setError('');}}>Discard group preview</button>
   </div>}
  </div>}
  {error&&<p className="mt-2 text-red-300" role="alert">{error}</p>}
 </details>;
}
