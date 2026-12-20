import {useMemo,useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import type {VectorExportOptions} from '../utils/vectorForgeSvgExport';
import {createVectorSprite} from '../utils/vectorSpriteExport';

export function VectorForgeSpriteExport({graphic,selected,options}:{graphic:VectorGraphic;selected:readonly number[];options:VectorExportOptions}){
 const [open,setOpen]=useState(false);
 const result=useMemo(()=>{
  if(!open||!selected.length)return {};
  try{return {sprite:createVectorSprite(graphic,selected,options)};}
  catch(error){return {problem:error instanceof Error?error.message:'Unable to generate the SVG sprite.'};}
 },[graphic,open,options,selected]);
 const downloads='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 inline-block';
 return <details className="rounded border border-white/10 px-2 py-1" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary className="cursor-pointer text-xs font-semibold">Reusable SVG sprite</summary>
  <div className="mt-2 space-y-2 text-xs">
   <p className="text-white/65">Each checked path becomes a separate symbol. Tight crop is calculated per symbol. Symbols are transparent; the editor’s background and drawing are unchanged.</p>
   {!selected.length&&<p>Check paths above to build the sprite.</p>}
   {result.problem&&<p role="status" className="text-red-300">{result.problem}</p>}
   {result.sprite&&<>
    <a className={downloads} download={result.sprite.filename}
     href={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.sprite.svg)}>Download SVG sprite</a>
    <ul className="max-h-28 overflow-auto" aria-label="Sprite symbols">{result.sprite.symbols.map(symbol=>
     <li key={symbol.id}><code>#{symbol.id}</code> · {symbol.name}</li>
    )}</ul>
    <p className="text-white/65">Reference a symbol from another SVG with <code>{'<use href="vector-sprite.svg#'+result.sprite.symbols[0].id+'"/>'}</code>.</p>
   </>}
  </div>
 </details>;
}
