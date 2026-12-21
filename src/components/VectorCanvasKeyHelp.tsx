import {useEffect,useRef} from 'react';
import {vectorCanvasHelp,type VectorCanvasHelpTool} from '../utils/vectorCanvasKeys';

export function VectorCanvasKeyHelp({id,tool,onClose}:{id:string;tool:VectorCanvasHelpTool;onClose:()=>void}){
 const close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{close.current?.focus({preventScroll:true});},[]);
 const {active,history}=vectorCanvasHelp(tool);
 const rows=(items:readonly (readonly [string,string])[])=><dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-3 gap-y-1">
  {items.map(([key,action])=><div key={key} className="contents"><dt><kbd className="font-mono text-white">{key}</kbd></dt><dd className="text-white/75">{action}</dd></div>)}
 </dl>;
 return <aside id={id} aria-label="Vector canvas shortcuts" className="absolute left-0 top-full z-20 mt-1 max-h-[55vh] w-[min(345px,76vw)] space-y-2 overflow-auto rounded-md border border-white/20 bg-[#161d29] p-2 text-xs"
  onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}}}>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-semibold">Keyboard &amp; gestures</h3>
   <button ref={close} type="button" className="rounded border border-white/20 px-2 py-1 hover:bg-white/10" onClick={onClose}>Close canvas shortcuts</button>
  </div>
  <p className="text-white/65">On the vector canvas, press <kbd>?</kbd> for help. Press <kbd>Esc</kbd> here to close just this panel.</p>
  <h4 className="font-semibold">Current tool: {active.name}</h4>
  {rows(active.rows)}
  {!!history.length&&<>
   <h4 className="font-semibold">Vector history</h4>
   {rows(history)}
  </>}
 </aside>;
}
