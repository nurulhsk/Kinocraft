import {useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {cloneVectorSymmetry,type VectorSymmetry} from '../utils/vectorSymmetry';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 w-full';
const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';
type Draft={source:VectorGraphic;index:number;result:VectorGraphic;cloneIndices:number[];guide:VectorSymmetry};

function inputCoordinates(value:string){
  const number=Number(value);
  if(!value.trim()||!Number.isFinite(number)||number<0||number>1000)throw new Error('Enter artboard coordinates from 0 to 1000.');
  return number;
}
function Guide({guide}:{guide:VectorSymmetry}) {
  if(guide.kind==='radial'){
    return <circle cx={guide.pivot[0]} cy={guide.pivot[1]} r={9} fill="#62e4c2" stroke="#10141b" strokeWidth={2} vectorEffect="non-scaling-stroke"/>;
  }
  const [a,b]=guide.axis;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]), dx=1500*(b[0]-a[0])/length,dy=1500*(b[1]-a[1])/length;
  return <line x1={a[0]-dx} y1={a[1]-dy} x2={a[0]+dx} y2={a[1]+dy} stroke="#62e4c2" strokeWidth={1.5} strokeDasharray="7 5" vectorEffect="non-scaling-stroke"/>;
}

export function VectorSymmetryPanel({graphic,index,onApply}:{graphic:VectorGraphic;index:number;onApply:(next:VectorGraphic,selectIndex:number)=>void}){
  const [mode,setMode]=useState<'reflect'|'radial'>('reflect');
  const [axis,setAxis]=useState<'vertical'|'horizontal'|'custom'>('vertical');
  const [axisOffset,setAxisOffset]=useState('500');
  const [x1,setX1]=useState('0'),[y1,setY1]=useState('0'),[x2,setX2]=useState('1000'),[y2,setY2]=useState('1000');
  const [px,setPx]=useState('500'),[py,setPy]=useState('500'),[count,setCount]=useState('4');
  const [rawDraft,setDraft]=useState<Draft>();
  const [error,setError]=useState('');
  if(!graphic.paths[index])return null;
  const draft=rawDraft?.source===graphic&&rawDraft.index===index?rawDraft:undefined;
  const invalidate=()=>{setDraft(undefined);setError('');};
  function preview(){
    invalidate();
    try{
      let guide:VectorSymmetry;
      if(mode==='radial'){
        guide={kind:'radial',pivot:[inputCoordinates(px),inputCoordinates(py)],sectors:Number(count)};
      }else if(axis==='custom'){
        guide={kind:'reflect',axis:[[inputCoordinates(x1),inputCoordinates(y1)],[inputCoordinates(x2),inputCoordinates(y2)]]};
      }else{
        const offset=inputCoordinates(axisOffset);
        guide={kind:'reflect',axis:axis==='vertical'?[[offset,0],[offset,1000]]:[[0,offset],[1000,offset]]};
      }
      const {graphic:result,cloneIndices}=cloneVectorSymmetry(graphic,index,guide);
      setDraft({source:graphic,index,result,cloneIndices,guide});
    }catch(e){setError(e instanceof Error?e.message:'Could not preview symmetry copies.');}
  }
  const coordinate=(label:string,value:string,set:(s:string)=>void)=><label className="block">{label}<input className={field} type="number" min={0} max={1000} step="any" value={value}
    onChange={e=>{set(e.target.value);invalidate();}}/></label>;
  return <details className="text-sm border border-white/15 rounded-md p-2">
    <summary className="cursor-pointer">Mirror and radial copies</summary>
    <p className="text-xs text-white/65 my-2">Copies are editable paths. The original, fills and lighting settings are kept.</p>
    <label className="block">Symmetry operation
      <select className={field} value={mode} onChange={e=>{setMode(e.target.value==='radial'?'radial':'reflect');invalidate();}}>
        <option value="reflect">Mirror across an axis</option><option value="radial">Radial copies around a point</option>
      </select>
    </label>
    {mode==='reflect'?<>
      <label className="block mt-2">Mirror axis
        <select className={field} value={axis} onChange={e=>{setAxis(e.target.value as typeof axis);invalidate();}}>
          <option value="vertical">Vertical line</option><option value="horizontal">Horizontal line</option><option value="custom">Line through two points</option>
        </select>
      </label>
      {axis==='custom'?<div className="grid grid-cols-2 gap-2 mt-2">
        {coordinate('First axis X',x1,setX1)}{coordinate('First axis Y',y1,setY1)}
        {coordinate('Second axis X',x2,setX2)}{coordinate('Second axis Y',y2,setY2)}
      </div>:coordinate(axis==='vertical'?'Mirror X':'Mirror Y',axisOffset,setAxisOffset)}
    </>:<>
      <div className="grid grid-cols-2 gap-2 mt-2">{coordinate('Center X',px,setPx)}{coordinate('Center Y',py,setPy)}</div>
      <label className="block mt-2">Sectors (including original)<input className={field} type="number" min={2} max={12} step={1} value={count}
        onChange={e=>{setCount(e.target.value);invalidate();}}/></label>
    </>}
    <button type="button" className={`mt-2 ${button}`} onClick={preview}>Preview symmetry</button>
    {error&&<p role="alert" className="text-red-300 mt-2">{error}</p>}
    {draft&&<div className="mt-2">
      <div className="relative mx-auto w-full max-w-52 aspect-square bg-[#10141b] border border-white/15 rounded overflow-hidden">
        <img alt="Unapplied symmetry preview" src={vectorDataUrl(draft.result)} className="block w-full h-full"/>
        <svg aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1000 1000"><Guide guide={draft.guide}/></svg>
      </div>
      <p role="status" className="text-xs text-white/65 mt-2">{draft.cloneIndices.length} editable {draft.cloneIndices.length===1?'copy':'copies'}. The drawing is unchanged until Apply.</p>
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" className={button} onClick={()=>{onApply(draft.result,draft.cloneIndices[0]);invalidate();}}>Apply symmetry</button>
        <button type="button" className={button} onClick={invalidate}>Cancel symmetry preview</button>
      </div>
    </div>}
  </details>;
}
