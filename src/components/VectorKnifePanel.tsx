import {useRef,useState,type PointerEvent} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import type {KnifeLine} from '../utils/vectorKnife';
import {cutVectorPathWithKnife,defaultUnifiedKnifeLine,vectorUnifiedKnifeRestriction,type VectorUnifiedKnifeResult} from '../utils/vectorUnifiedKnife';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 min-w-0 w-full';
const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';
type Entered={source:VectorGraphic;points:readonly (readonly [string,string])[]};

export function VectorKnifePanel({graphic,index,disabled,onApply}:{graphic:VectorGraphic;index:number;disabled:boolean;onApply:(next:VectorGraphic,selectIndex:number)=>void}){
  const [open,setOpen]=useState(false);
  const [entered,setEntered]=useState<Entered>();
  const drag=useRef<number|null>(null);
  const restriction=vectorUnifiedKnifeRestriction(graphic,index);
  const path=graphic.paths[index];
  let fields:Entered['points']=[];
  let line:KnifeLine|undefined;
  let result:VectorUnifiedKnifeResult|undefined;
  let error='';
  if(open&&path&&!restriction){
    const defaultLine=defaultUnifiedKnifeLine(path);
    fields=entered?.source===graphic?entered.points:defaultLine.map(([x,y])=>[String(x),String(y)]);
    try{
      if(fields.some(p=>p.some(v=>!v.trim())))throw new Error('Enter a coordinate for both knife endpoints.');
      line=fields.map(([x,y])=>[Number(x),Number(y)]) as unknown as KnifeLine;
      result=cutVectorPathWithKnife(graphic,index,line);
    }catch(e){error=e instanceof Error?e.message:'This knife line could not be previewed.';}
  }
  const reset=()=>{setEntered(undefined);drag.current=null;};
  function change(index:number,axis:0|1,value:string){
    if(disabled)return;
    setEntered({source:graphic,points:fields.map((p,i)=>i===index?(axis===0?[value,p[1]]:[p[0],value]):p)});
  }
  function move(e:PointerEvent<SVGSVGElement>){
    if(disabled||drag.current===null)return;
    const matrix=e.currentTarget.getScreenCTM();
    if(!matrix)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const v=(a:number)=>String(Math.round(Math.max(0,Math.min(1000,a))*10)/10);
    setEntered({source:graphic,points:fields.map((old,i)=>i===drag.current?[v(p.x),v(p.y)]:old)});
  }
  const endpoints=line?.every(p=>p.every(Number.isFinite))?line:undefined;
  return <details className="text-sm border border-white/15 rounded-md p-2" onToggle={e=>{setOpen(e.currentTarget.open);drag.current=null;}}>
    <summary className="cursor-pointer">Knife · split along a line</summary>
    {restriction?<p role="status" className="text-xs text-white/65 mt-2">{restriction}</p>:open&&<>
      <p className="text-xs text-white/65 my-2">{path?.closed?'Closed polygons: fully crossed areas become closed pieces. No fill is deleted.':'Open lines and curves: true crossings make open pieces. Touches do not cut.'}</p>
      <div className="relative mx-auto max-w-60 aspect-square bg-[#10141b] border border-white/15 rounded overflow-hidden">
        <img alt="Unapplied knife cut preview" src={vectorDataUrl(result?.graphic??graphic)} className="block w-full h-full"/>
        <svg aria-hidden="true" className="absolute inset-0 w-full h-full touch-none" viewBox="0 0 1000 1000"
          onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
          {endpoints&&<line x1={endpoints[0][0]} y1={endpoints[0][1]} x2={endpoints[1][0]} y2={endpoints[1][1]} stroke={error?'#f88d8d':'#ecc369'}
            strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
          {result?.mode==='polygon'&&result.seams.map(([a,b],i)=><line key={i} data-knife-seam={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
            stroke="#62e4c2" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none"/>)}
          {result?.mode==='open'&&result.hits.map((hit,i)=><circle key={i} data-knife-hit={hit.kind} cx={hit.x} cy={hit.y} r={12} fill={hit.kind==='crossing'?'#62e4c2':'#ecc369'} pointerEvents="none"/>)}
          {endpoints?.map(([x,y],i)=><circle key={i} data-knife-endpoint={i} cx={x} cy={y} r={25} fill="transparent" stroke="#ecc369"
            strokeWidth={2} vectorEffect="non-scaling-stroke" className="cursor-move"
            onPointerDown={e=>{if(disabled)return;e.preventDefault();drag.current=i;e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);}}/>)}
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        {fields.map((p,i)=><div key={i} className="text-xs">
          <span>{i===0?'Start':'End'}</span>
          <div className="grid grid-cols-2 gap-1">
            {p.map((v,axis)=><input key={axis} aria-label={`Knife ${i===0?'start':'end'} ${axis===0?'X':'Y'}`} className={field} type="number"
              min={0} max={1000} step="any" value={v} disabled={disabled} onChange={e=>change(i,axis as 0|1,e.target.value)}/>)}
          </div>
        </div>)}
      </div>
      {error&&<p role="alert" className="text-red-300 mt-2">{error}</p>}
      {result&&<p role="status" className="text-xs text-white/65 mt-2">{result.pieceIndices.length?result.pieceIndices.length+' editable '+(result.mode==='open'?'open':'closed')+' pieces. The drawing is unchanged until Apply.':'No crossing to cut. Move the knife through the path.'}</p>}
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" className={button} disabled={disabled||!result?.pieceIndices.length} onClick={()=>{if(result?.pieceIndices.length){onApply(result.graphic,result.pieceIndices[0]);reset();}}}>Apply knife cut</button>
        <button type="button" className={button} onClick={reset} disabled={entered?.source!==graphic}>Reset knife line</button>
      </div>
    </>}
  </details>;
}
