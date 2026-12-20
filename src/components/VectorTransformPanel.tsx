import {useId, useState, type FormEvent} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {isVectorClipLinked} from '../utils/vectorClip';
import {vectorGeometryBounds} from '../utils/vectorLayout';
import type {VectorPath} from '../utils/vectorForge';
import {vectorTransformOrigin} from '../utils/vectorTransformOrigin';
import {transformVectorPath, type VectorTransform} from '../utils/vectorTransform';

import {VectorShearPanel} from './VectorShearPanel';
import {VectorPerspectivePanel} from './VectorPerspectivePanel';

type Props = {graphic:VectorGraphic; pathIndex:number; disabled:boolean; onChange:(graphic:VectorGraphic)=>void};
type Tool = 'move'|'position'|'rotate'|'scale';
const numberField='w-full rounded border border-white/15 bg-black/25 px-2 py-1 text-white';
const button='min-h-8 rounded border border-white/20 px-2 py-1 hover:bg-white/10';

/** Key by pathIndex in the parent and mount only for a finished path. */
export function VectorTransformPanel({graphic,pathIndex,disabled,onChange}:Props){
 const errorId=useId();
 const [tool,setTool]=useState<Tool>('move');
 const [x,setX]=useState('0'),[y,setY]=useState('0'),[angle,setAngle]=useState('0');
 const [percent,setPercent]=useState('100'),[error,setError]=useState('');
 const [custom,setCustom]=useState(false);
 const [originX,setOriginX]=useState('500'),[originY,setOriginY]=useState('500');
 const [positionDraft,setPositionDraft]=useState<{source:VectorPath;x:string;y:string}>();
 const [status,setStatus]=useState('');
 const selected=graphic.paths[pathIndex];
 const bounds=tool==='position'&&selected?vectorGeometryBounds(selected):undefined;
 const position=positionDraft?.source===selected&&positionDraft?positionDraft:
   {x:bounds?String(Number(bounds.left.toFixed(8))):'',y:bounds?String(Number(bounds.top.toFixed(8))):''};
 const setPosition=(axis:'x'|'y',value:string)=>{
  if(selected)setPositionDraft({source:selected,...position,[axis]:value});
  setError('');setStatus('');
 };
 const blocked=!selected||selected.locked||selected.hidden||isVectorClipLinked(graphic,pathIndex);
 const origin=selected&&vectorTransformOrigin(selected,custom?[originX,originY]:undefined);
 const apply=(operation:VectorTransform)=>{
  if(blocked||disabled)return;
  setStatus('');
  if(operation.kind!=='translate'&&!origin){setError('Enter an origin between 0 and 1000 on both axes.');return;}
  if(operation.kind!=='translate')operation={...operation,pivot:origin};
  const result=transformVectorPath(graphic,pathIndex,operation);
  if(!result.ok){setError(result.message);return;}
  onChange(result.graphic);setError('');if(tool==='position')setStatus('Path position updated.');
 };
 const submit=(event:FormEvent)=>{
  event.preventDefault();
  const values=tool==='position'?[position.x,position.y]:tool==='move'?[x,y]:[tool==='rotate'?angle:percent];
  if(values.some(value=>!value.trim()||!Number.isFinite(Number(value)))){setError('Enter a number for each transform value.');return;}
  if(tool==='position'){
   if(!bounds){setError('Select a finished path to position.');return;}
   const dx=Number(position.x)-bounds.left,dy=Number(position.y)-bounds.top;
   if(Math.abs(dx)<1e-8&&Math.abs(dy)<1e-8){setError('');setStatus('Path is already at that position.');return;}
   apply({kind:'translate',x:Math.abs(dx)<1e-8?0:dx,y:Math.abs(dy)<1e-8?0:dy});
  }
  else if(tool==='move')apply({kind:'translate',x:Number(x),y:Number(y)});
  else if(tool==='rotate')apply({kind:'rotate',degrees:Number(angle)});
  else apply({kind:'scale',x:Number(percent)/100,y:Number(percent)/100});
 };
 return <details className="rounded border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Transform path</summary>
  {blocked?<p className="mt-2 text-xs text-white/65">Unlock, show, and unlink this path before transforming.</p>:<form className="mt-2 space-y-2" onSubmit={submit} aria-describedby={error?errorId:undefined}>
   <fieldset disabled={disabled} className="space-y-2">
   <label className="block">Operation
    <select className={numberField} value={tool} onChange={event=>{setTool(event.target.value as Tool);setError('');setStatus('');setPositionDraft(undefined);}}>
     <option value="move">Move</option><option value="position">Position on artboard</option><option value="rotate">Rotate</option><option value="scale">Scale</option>
    </select>
   </label>
   {tool==='position'?<>
    <div className="grid grid-cols-2 gap-2">
     <label>Left X<input className={numberField} type="number" step="any" value={position.x} onChange={event=>setPosition('x',event.target.value)} required/></label>
     <label>Top Y<input className={numberField} type="number" step="any" value={position.y} onChange={event=>setPosition('y',event.target.value)} required/></label>
    </div>
    <p className="text-xs text-white/65">Positions the exact curve bounds in artboard units, excluding stroke and effects.</p>
   </>:tool==='move'?<div className="grid grid-cols-2 gap-2">
    <label>Horizontal<input className={numberField} type="number" step="any" value={x} onChange={event=>setX(event.target.value)} required/></label>
    <label>Vertical<input className={numberField} type="number" step="any" value={y} onChange={event=>setY(event.target.value)} required/></label>
   </div>:tool==='rotate'?<label className="block">Clockwise degrees<input className={numberField} type="number" step="any" value={angle} onChange={event=>setAngle(event.target.value)} required/></label>
   :<label className="block">Scale %<input className={numberField} type="number" step="any" value={percent} onChange={event=>setPercent(event.target.value)} required/></label>}
   <label className="flex items-center gap-2"><input type="checkbox" checked={custom} onChange={e=>{if(e.target.checked&&origin){setOriginX(String(origin[0]));setOriginY(String(origin[1]));}setCustom(e.target.checked);setError('');}}/>Custom transform origin</label>
   {custom&&<div className="grid grid-cols-2 gap-2">
    <label>Origin X<input className={numberField} type="number" min={0} max={1000} step="any" value={originX} onChange={e=>setOriginX(e.target.value)}/></label>
    <label>Origin Y<input className={numberField} type="number" min={0} max={1000} step="any" value={originY} onChange={e=>setOriginY(e.target.value)}/></label>
   </div>}
   {custom&&origin&&<div className="relative mx-auto aspect-square max-w-36 overflow-hidden border border-white/15 rounded">
    <img className="w-full h-full" src={vectorDataUrl(graphic)} alt="Current artwork"/>
    <svg aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1000 1000">
     <path data-transform-origin={origin.join(',')} d={`M ${origin[0]-35} ${origin[1]} h 70 M ${origin[0]} ${origin[1]-35} v 70`} stroke="#f9cd75" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    </svg>
   </div>}
   <p className="text-xs text-white/65">The custom origin stays fixed while rotating, scaling, or flipping in this panel. Stroke width and paint settings stay unchanged.</p>
   <div className="flex flex-wrap gap-2">
    <button type="submit" className={button}>Apply transform</button>
    <button type="button" className={button} onClick={()=>apply({kind:'mirror',direction:'horizontal'})}>Flip horizontally</button>
    <button type="button" className={button} onClick={()=>apply({kind:'mirror',direction:'vertical'})}>Flip vertically</button>
   </div>
   {tool==='position'&&<p role="status" className="text-xs text-white/70">{status}</p>}
   {error&&<p id={errorId} role="alert" className="text-red-300">{error}</p>}
   </fieldset>
  </form>}
  <div className="mt-2 space-y-2">
   <VectorShearPanel graphic={graphic} index={pathIndex} disabled={disabled} onApply={onChange}/>
   <VectorPerspectivePanel graphic={graphic} index={pathIndex} disabled={disabled} onApply={onChange}/>
  </div>
 </details>;
}
