import type {VectorCanvasBackdrop} from '../utils/vectorCanvasBackdrop';
export function VectorCanvasBackdropControls({mode,custom,disabled,onMode,onCustom}:{
 mode:VectorCanvasBackdrop;custom:string;disabled:boolean;
 onMode:(mode:VectorCanvasBackdrop)=>void;onCustom:(color:string)=>void;
}){
 return <div className="my-1 flex flex-wrap items-center gap-2 text-xs">
  <label className="flex items-center gap-1">Canvas preview backdrop
   <select aria-label="Canvas preview backdrop" disabled={disabled} value={mode}
    onChange={event=>onMode(event.target.value as VectorCanvasBackdrop)} className="rounded border border-white/20 bg-[#161d29] px-2 py-1">
    <option value="editor">Editor default</option><option value="light">Light</option>
    <option value="dark">Dark slate</option><option value="custom">Custom color</option>
   </select>
  </label>
  {mode==='custom'&&<label className="flex items-center gap-1">Backdrop color
   <input type="color" aria-label="Backdrop color" disabled={disabled} value={custom} onChange={event=>onCustom(event.target.value)}/>
  </label>}
  {mode!=='editor'&&<span className="text-white/65">Canvas only. Not exported.</span>}
 </div>;
}
