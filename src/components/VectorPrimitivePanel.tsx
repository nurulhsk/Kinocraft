import {useState} from 'react';
import {makeVectorPrimitive,type VectorPrimitiveSpec} from '../utils/vectorPrimitives';
import {pathData,type VectorPath} from '../utils/vectorForge';

type Props={disabled?:boolean;onAdd:(path:VectorPath)=>void};
const DEFAULT={x:'300',y:'300',width:'400',height:'400',radius:'40',sides:'5',points:'5',innerRatio:'50'};
type Field=keyof typeof DEFAULT;
const parse=(v:string)=>v.trim()?Number(v):NaN;
const field='w-full rounded border border-white/15 bg-transparent px-2 py-1';

export function VectorPrimitivePanel({disabled,onAdd}:Props){
  const [kind,setKind]=useState<VectorPrimitiveSpec['kind']>('ellipse');
  const [input,setInput]=useState(DEFAULT);
  const [error,setError]=useState('');
  const number=(f:Field)=>parse(input[f]);
  const box={x:number('x'),y:number('y'),width:number('width'),height:number('height')};
  const spec:VectorPrimitiveSpec=kind==='ellipse'?{...box,kind}:
    kind==='rectangle'?{...box,kind,radius:number('radius')}:
    kind==='polygon'?{...box,kind,sides:number('sides')}:
    {...box,kind,points:number('points'),innerRatio:number('innerRatio')/100};
  let shape:VectorPath|undefined,shapeError='';
  try{shape=makeVectorPrimitive(spec);}
  catch(e){shapeError=e instanceof Error?e.message:'Invalid shape.';}
  const control=(f:Field,label:string,min:number,max:number,step:number|'any'='any')=>
    <label className="block">{label}<input className={field} type="number" value={input[f]} min={min} max={max} step={step}
      disabled={disabled} onChange={e=>{setError('');setInput({...input,[f]:e.target.value});}}/></label>;
  return <details className="text-sm rounded-md border border-white/15 p-2">
    <summary className="cursor-pointer">Draw a basic shape</summary>
    <div className="mt-2 space-y-2">
      <label className="block">Shape<select className={field} value={kind} disabled={disabled} onChange={e=>{setError('');setKind(e.target.value as VectorPrimitiveSpec['kind']);}}>
        <option value="ellipse">Ellipse</option><option value="rectangle">Rectangle</option>
        <option value="polygon">Polygon</option><option value="star">Star</option>
      </select></label>
      <div className="grid grid-cols-2 gap-2">
        {control('x','Left',0,999)}{control('y','Top',0,999)}
        {control('width','Width',1,1000)}{control('height','Height',1,1000)}
      </div>
      {kind==='rectangle'&&control('radius','Corner radius',0,500)}
      {kind==='polygon'&&control('sides','Sides',3,48,1)}
      {kind==='star'&&<div className="grid grid-cols-2 gap-2">
        {control('points','Star points',3,24,1)}{control('innerRatio','Inner radius (%)',5,95)}
      </div>}
      {shape&&<svg aria-label="Shape preview" role="img" viewBox="0 0 1000 1000" className="h-20 w-20 rounded border border-white/15">
        <path d={pathData(shape)} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width}/>
      </svg>}
      {(error||shapeError)&&<p role="status">{error||shapeError}</p>}
      <button className="rounded border border-white/20 px-2 py-1 disabled:opacity-50" type="button" disabled={disabled||!shape}
        onClick={()=>{if(shape){try{onAdd(shape);setError('');}catch(e){setError(e instanceof Error?e.message:'Could not add shape.');}}}}>Add editable shape</button>
    </div>
  </details>;
}
