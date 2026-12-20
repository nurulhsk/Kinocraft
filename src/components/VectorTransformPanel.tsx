import {useId, useState, type FormEvent} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {transformVectorPath, type VectorTransform} from '../utils/vectorTransform';

type Props = {graphic:VectorGraphic; pathIndex:number; onChange:(graphic:VectorGraphic)=>void};
type Tool = 'move'|'rotate'|'scale';
const numberField='w-full rounded border border-white/15 bg-black/25 px-2 py-1 text-white';
const button='min-h-8 rounded border border-white/20 px-2 py-1 hover:bg-white/10';

/** Key by pathIndex in the parent and mount only for a finished path. */
export function VectorTransformPanel({graphic,pathIndex,onChange}:Props){
 const errorId=useId();
 const [tool,setTool]=useState<Tool>('move');
 const [x,setX]=useState('0'),[y,setY]=useState('0'),[angle,setAngle]=useState('0');
 const [percent,setPercent]=useState('100'),[error,setError]=useState('');
 const apply=(operation:VectorTransform)=>{
  const result=transformVectorPath(graphic,pathIndex,operation);
  if(!result.ok){setError(result.message);return;}
  onChange(result.graphic);setError('');
 };
 const submit=(event:FormEvent)=>{
  event.preventDefault();
  const values=tool==='move'?[x,y]:[tool==='rotate'?angle:percent];
  if(values.some(value=>!value.trim()||!Number.isFinite(Number(value)))){setError('Enter a number for each transform value.');return;}
  if(tool==='move')apply({kind:'translate',x:Number(x),y:Number(y)});
  else if(tool==='rotate')apply({kind:'rotate',degrees:Number(angle)});
  else apply({kind:'scale',x:Number(percent)/100,y:Number(percent)/100});
 };
 return <details className="rounded border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Transform path</summary>
  <form className="mt-2 space-y-2" onSubmit={submit} aria-describedby={error?errorId:undefined}>
   <label className="block">Operation
    <select className={numberField} value={tool} onChange={event=>{setTool(event.target.value as Tool);setError('');}}>
     <option value="move">Move</option><option value="rotate">Rotate</option><option value="scale">Scale</option>
    </select>
   </label>
   {tool==='move'?<div className="grid grid-cols-2 gap-2">
    <label>Horizontal<input className={numberField} type="number" step="any" value={x} onChange={event=>setX(event.target.value)} required/></label>
    <label>Vertical<input className={numberField} type="number" step="any" value={y} onChange={event=>setY(event.target.value)} required/></label>
   </div>:tool==='rotate'?<label className="block">Clockwise degrees<input className={numberField} type="number" step="any" value={angle} onChange={event=>setAngle(event.target.value)} required/></label>
   :<label className="block">Scale %<input className={numberField} type="number" step="any" value={percent} onChange={event=>setPercent(event.target.value)} required/></label>}
   <div className="flex flex-wrap gap-2">
    <button type="submit" className={button}>Apply transform</button>
    <button type="button" className={button} onClick={()=>apply({kind:'mirror',direction:'horizontal'})}>Flip horizontally</button>
    <button type="button" className={button} onClick={()=>apply({kind:'mirror',direction:'vertical'})}>Flip vertically</button>
   </div>
   {error&&<p id={errorId} role="alert" className="text-red-300">{error}</p>}
  </form>
 </details>;
}
