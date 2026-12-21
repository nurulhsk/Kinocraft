import {useState} from 'react';
import {convertVectorAnchor,type VectorAnchorConversion,type VectorAnchorReference} from '../utils/vectorAnchorConvert';
import type {VectorGraphic,VectorPath} from '../utils/vectorForge';

export function VectorAnchorConvertPanel({graphic,index,contour,node,disabled=false,onApply}:{
  graphic:VectorGraphic;index:number;contour:number;node:number;disabled?:boolean;
  onApply:(before:VectorPath,after:VectorPath)=>void;
}){
  const [reference,setReference]=useState<VectorAnchorReference>('out');
  const [notice,setNotice]=useState('');
  function convert(mode:VectorAnchorConversion){
    const result=convertVectorAnchor(graphic,index,contour,node,mode,reference);
    if(!result.ok){setNotice(result.reason);return;}
    if(result.changed){onApply(graphic.paths[index],result.path);setNotice('Anchor controls updated.');}
    else setNotice('Anchor controls are already set.');
  }
  return <fieldset className="space-y-2 text-sm" disabled={disabled} aria-label="Convert anchor controls">
    <label>Keep reference direction<select value={reference} className="rounded border border-white/15 bg-transparent px-1"
      onChange={e=>{setReference(e.target.value as VectorAnchorReference);setNotice('');}}>
      <option value="out">Outgoing</option><option value="in">Incoming</option>
    </select></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={()=>convert('smooth')}>Make anchor smooth</button>
      <button type="button" onClick={()=>convert('symmetric')}>Make handles symmetric</button>
      <button type="button" onClick={()=>convert('corner')}>Remove both handles</button>
    </div>
    <p className="text-xs text-white/65">Smooth aligns directions while retaining distinct existing control lengths. Symmetric also mirrors the length.</p>
    {notice&&<output aria-live="polite">{notice}</output>}
  </fieldset>;
}
