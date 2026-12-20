import {useMemo} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {summarizeVectorCandidate} from '../utils/vectorCandidateStructure';

const count=(n:number,label:string,plural=label+'s')=>n+' '+(n===1?label:plural);
export function VectorCandidateStructure({graphic,label}:{graphic:VectorGraphic;label:string}){
 const structure=useMemo(()=>summarizeVectorCandidate(graphic),[graphic]);
 return <details className="rounded border border-white/10 px-2 py-1 text-xs" aria-label={label+' structure'}>
  <summary className="cursor-pointer font-medium">Structure: {count(structure.paths,'editable path')}</summary>
  <p className="mt-1 text-white/75">{[
   structure.paintedPaths+' with paint',count(structure.openPaths,'open path'),count(structure.compoundPaths,'compound path'),
   count(structure.gradients,'editable gradient'),count(structure.anchorCount,'anchor'),
   ...(structure.clipLinks?[count(structure.clipLinks,'clip link')]:[]),
  ].join(' · ')}</p>
  <p className="mt-1 text-white/60">Paint counts exclude fully transparent paths. Joined contours stay part of the same path.</p>
  <ol className="mt-1 max-h-28 space-y-1 overflow-auto" aria-label="Candidate paths">
   {structure.parts.map((part,index)=><li key={index}>
    <span className="break-words font-medium">{index+1}. {part.name}</span>
    <span className="block text-white/65">{[
     part.open?'open':'closed',count(part.anchors,'anchor'),
     ...(part.contours?[count(part.contours,'linked contour')]:[]),
     ...(part.gradients?[count(part.gradients,'gradient')]:[]),
     ...(!part.painted?['no visible paint']:[]),...(part.clipped?['clipped']:[]),...(part.clipSource?['clip source']:[]),
    ].join(' · ')}</span>
   </li>)}
  </ol>
 </details>;
}
