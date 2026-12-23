import {useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {outlineVectorStroke, vectorOutlineStrokeProblem} from '../utils/vectorStrokeOutline';

export function VectorStrokeOutlinePanel({graphic,index,disabled,onApply}:{
 graphic:VectorGraphic;index:number;disabled?:boolean;
 onApply:(before:VectorGraphic,after:VectorGraphic)=>void;
}){
 const [failure,setFailure]=useState<{graphic:VectorGraphic;message:string}>();
 const reason=vectorOutlineStrokeProblem(graphic,index);
 if(!graphic.paths[index]||graphic.paths[index].stroke==='none')return null;
 return <details className="text-sm border border-white/15 rounded-md p-2">
  <summary className="cursor-pointer">Outline stroke</summary>
  <p className="text-xs text-white/65 mt-2">Replace the stroke with editable filled contours. Straight supported edges stay exact; curves, round caps/joins and open dashes use bounded polygonal approximation. Closed solid outlines keep the center transparent.</p>
  {reason&&<p role="status" className="text-xs text-white/65 mt-2">{reason}</p>}
  <button type="button" className="mt-2 rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40"
   disabled={disabled||Boolean(reason)} onClick={()=>{
    if(disabled||reason)return;
    try{onApply(graphic,outlineVectorStroke(graphic,index));setFailure(undefined);}
    catch(error){setFailure({graphic,message:error instanceof Error?error.message:'Could not outline this stroke.'});}
   }}>Convert stroke to fill</button>
  {failure?.graphic===graphic&&<p role="alert" className="text-xs text-red-300 mt-2">{failure.message}</p>}
 </details>;
}
