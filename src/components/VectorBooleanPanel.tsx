import {isVectorClipLinked,replaceVectorPathsPreservingClips} from '../utils/vectorClip';
import {useState} from 'react';
import {type VectorBooleanOperation} from '../utils/vectorBoolean';
import {curvedVectorBoolean} from '../utils/vectorBooleanCurved';
import {validateVectorGraphic, type VectorGraphic, type VectorPath} from '../utils/vectorForge';

export function VectorBooleanPanel({graphic,index,onChange}:{graphic:VectorGraphic;index:number;onChange:(graphic:VectorGraphic,index:number)=>void}){
  const [other,setOther]=useState('');
  const [error,setError]=useState('');
  const selected=graphic.paths[index];
  const eligible=(p?:VectorPath)=>Boolean(p?.closed&&!p.contours&&p.nodes.length>=3);
  const choices=graphic.paths.flatMap((p,i)=>i!==index&&eligible(p)&&!isVectorClipLinked(graphic,i)?[{p,i}]:[]);
  if(!selected||!eligible(selected)||isVectorClipLinked(graphic,index)||!choices.length)return null;
  function apply(op:VectorBooleanOperation){
    const j=other===''?choices[0]?.i:Number(other);
    const b=j===undefined?undefined:graphic.paths[j];
    if(!b||j===index||!eligible(b)||isVectorClipLinked(graphic,j))return;
    try{
      const polygons=curvedVectorBoolean(op,selected,b).polygons;
      if(!polygons.length)throw new Error('This operation would leave no visible shape. The drawing was not changed.');
      const nextPaths=polygons.map((nodes,i):VectorPath=>({
        name:`${selected.name.slice(0,70)} · ${op} ${i+1}`,nodes:nodes.map(n=>({...n})),closed:true,
        fill:selected.fill==='none'?(selected.stroke==='none'?'#66e0c2':selected.stroke):selected.fill,stroke:'none',width:0,
      }));
      let nextIndex=0;
      const paths=graphic.paths.flatMap((p,i)=>{
        if(i===j)return [];
        if(i===index){nextIndex=index-Number(j<index);return nextPaths;}
        return [p];
      });
      const next=replaceVectorPathsPreservingClips(graphic,paths);
      validateVectorGraphic(next);
      onChange(next,nextIndex);
      setError('');
    }catch(e){setError(e instanceof Error?e.message:'Could not combine these shapes.');}
  }
  return <details className="text-sm border border-white/15 rounded-md p-2">
    <summary className="cursor-pointer">Pathfinder: combine shapes</summary>
    <p className="text-xs text-white/65 mt-2">Unite, cut out or keep overlap for closed shapes, curved anchors included (curves are flattened to a small tolerance). Both paths are replaced by the result as editable fills.</p>
    <label className="block mt-2">Second shape <select value={other||String(choices[0].i)} onChange={e=>setOther(e.target.value)} className="bg-[#12151c] border border-white/20 w-full rounded p-1">
      {choices.map(({p,i})=><option key={i} value={i}>{p.name}</option>)}
    </select></label>
    <div className="flex flex-wrap gap-2 mt-2">
      <button type="button" onClick={()=>apply('union')}>Unite</button>
      <button type="button" onClick={()=>apply('subtract')}>Cut out</button>
      <button type="button" onClick={()=>apply('intersect')}>Keep overlap</button>
    </div>
    {error&&<p role="alert" className="text-red-300">{error}</p>}
  </details>;
}
