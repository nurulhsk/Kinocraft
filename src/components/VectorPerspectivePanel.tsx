import {useRef,useState,type PointerEvent} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {VECTOR_PERSPECTIVE_MAX_PATHS,vectorPerspectiveRestriction,vectorPerspectiveSourceQuad,warpVectorPerspective,type PerspectiveQuad} from '../utils/vectorPerspective';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 min-w-0 w-full';
const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';
const cornerLabels=['Top left','Top right','Bottom right','Bottom left'];
type Entered={source:VectorGraphic;selection:string;corners:readonly (readonly [string,string])[]};

export function VectorPerspectivePanel({graphic,index,disabled,onApply}:{graphic:VectorGraphic;index:number;disabled:boolean;onApply:(next:VectorGraphic)=>void}){
  const [open,setOpen]=useState(false);
  const [extra,setExtra]=useState<{source:VectorGraphic;indices:number[]}>();
  const [entered,setEntered]=useState<Entered>();
  const drag=useRef<number|null>(null);
  const reason=vectorPerspectiveRestriction(graphic,index);
  const added=extra?.source===graphic?extra.indices:[];
  const chosen=[index,...added.filter(i=>i!==index&&!vectorPerspectiveRestriction(graphic,i))];
  const selection=chosen.join(',');
  let source:PerspectiveQuad|undefined;
  let corners:PerspectiveQuad|undefined;
  let inputs:Entered['corners']=[];
  let result:ReturnType<typeof warpVectorPerspective>|undefined;
  let problem='';
  if(open&&!reason){
    try{
      source=vectorPerspectiveSourceQuad(graphic,chosen);
      inputs=entered?.source===graphic&&entered.selection===selection?entered.corners:source.map(([x,y])=>[String(x),String(y)]);
      if(inputs.some(p=>p.some(v=>!v.trim())))throw new Error('Enter a coordinate for each corner.');
      corners=inputs.map(([x,y])=>[Number(x),Number(y)]) as unknown as PerspectiveQuad;
      result=warpVectorPerspective(graphic,chosen,corners);
    }catch(e){problem=e instanceof Error?e.message:'Could not preview this perspective frame.';}
  }
  const current=entered?.source===graphic&&entered.selection===selection;
  const reset=()=>{setEntered(undefined);drag.current=null;};
  function setCorner(which:number,axis:0|1,value:string){
    if(disabled)return;
    setEntered({source:graphic,selection,corners:inputs.map((p,i)=>i===which?(axis===0?[value,p[1]]:[p[0],value]):p)});
  }
  function move(event:PointerEvent<SVGSVGElement>){
    if(disabled||drag.current===null)return;
    const m=event.currentTarget.getScreenCTM();
    if(!m)return;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(m.inverse());
    const clamped=(v:number)=>String(Math.round(Math.max(0,Math.min(1000,v))*10)/10);
    setEntered({source:graphic,selection,corners:inputs.map((old,i)=>i===drag.current?[clamped(p.x),clamped(p.y)]:old)});
  }
  const guide=corners?.every(p=>p.every(Number.isFinite))?corners:source;
  return <details className="text-sm border border-white/15 rounded-md p-2" onToggle={e=>{setOpen(e.currentTarget.open);drag.current=null;}}>
    <summary className="cursor-pointer">Four-corner perspective</summary>
    {reason?<p role="status" className="text-xs text-white/65 mt-2">{reason}</p>:open&&<>
      <p className="text-xs text-white/65 my-2">Warp exact straight edges, not pixels. Editable shapes and their holes remain.</p>
      <details className="text-xs mb-2">
        <summary className="cursor-pointer">Include more shapes ({chosen.length}/{VECTOR_PERSPECTIVE_MAX_PATHS})</summary>
        <div className="max-h-32 overflow-auto">
          {graphic.paths.map((path,i)=>{
            if(i===index)return null;
            const blocked=vectorPerspectiveRestriction(graphic,i);
            const checked=chosen.includes(i);
            return <label className="block" key={i}><input type="checkbox" checked={checked} disabled={disabled||Boolean(blocked)||(!checked&&chosen.length>=VECTOR_PERSPECTIVE_MAX_PATHS)}
              onChange={e=>{setExtra({source:graphic,indices:e.target.checked?[...added,i]:added.filter(j=>j!==i)});reset();}}/> {path.name}{blocked?` (not eligible)`:''}</label>;
          })}
        </div>
      </details>
      {source&&<>
        <div className="relative mx-auto max-w-60 aspect-square bg-[#10141b] border border-white/15 rounded overflow-hidden">
          <img alt="Perspective artwork preview" src={vectorDataUrl(result?.graphic??graphic)} className="block w-full h-full"/>
          <svg aria-hidden="true" className="absolute inset-0 w-full h-full touch-none" viewBox="0 0 1000 1000"
            onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
            <polygon points={source.map(p=>p.join(',')).join(' ')} fill="none" stroke="#aeb8c9" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" pointerEvents="none"/>
            {guide&&<polygon points={guide.map(p=>p.join(',')).join(' ')} fill="none" stroke={problem?'#f88d8d':'#62e4c2'} strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
            {guide?.map(([x,y],i)=><circle key={i} data-perspective-corner={i} cx={x} cy={y} r={24} fill="transparent" stroke="#62e4c2" strokeWidth={2}
              vectorEffect="non-scaling-stroke" className="cursor-move"
              onPointerDown={e=>{if(disabled)return;e.preventDefault();drag.current=i;e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);}}/>)}
          </svg>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-2">
          {inputs.map((entry,i)=><div key={i} className="text-xs">
            <span>{cornerLabels[i]}</span>
            <div className="grid grid-cols-2 gap-1">
              <input aria-label={`${cornerLabels[i]} X`} className={field} type="number" min={0} max={1000} step="any" value={entry[0]} disabled={disabled}
                onChange={e=>setCorner(i,0,e.target.value)}/>
              <input aria-label={`${cornerLabels[i]} Y`} className={field} type="number" min={0} max={1000} step="any" value={entry[1]} disabled={disabled}
                onChange={e=>setCorner(i,1,e.target.value)}/>
            </div>
          </div>)}
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          <button type="button" className={button} disabled={disabled||!result?.changed} onClick={()=>{if(!disabled&&result?.changed){onApply(result.graphic);setExtra(undefined);reset();}}}>Apply perspective</button>
          <button type="button" className={button} disabled={!current} onClick={reset}>Reset perspective preview</button>
        </div>
        {result?.changed&&<p className="text-xs text-white/65 mt-2" role="status">Preview only. Apply makes one editable change undoable with Undo vector edit.</p>}
      </>}
      {problem&&<p role="alert" className="text-red-300 mt-2">{problem}</p>}
    </>}
  </details>;
}
