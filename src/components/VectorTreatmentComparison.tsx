import {createContext,useContext,useMemo,useState,type ReactNode} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {focusVectorComparison,panVectorComparison,VECTOR_COMPARISON_OVERVIEW,VECTOR_COMPARISON_ZOOMS,vectorComparisonBox,
 vectorComparisonFrame,type VectorComparisonFrame,type VectorComparisonZoom} from '../utils/vectorComparisonViewport';

const button='rounded border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const ViewportContext=createContext<{
 frame:VectorComparisonFrame;disabled:boolean;focus:(x:number,y:number)=>void;pan:(x:number,y:number)=>void;
}|null>(null);

export function VectorComparisonViewport({children,disabled=false}:{children:ReactNode;disabled?:boolean}){
 const [frame,setFrame]=useState(VECTOR_COMPARISON_OVERVIEW);
 const view=vectorComparisonBox(frame);
 const move=(x:number,y:number)=>setFrame(current=>panVectorComparison(current,x,y));
 const focus=(x:number,y:number)=>setFrame(current=>focusVectorComparison(current,x,y));
 return <ViewportContext.Provider value={{frame,disabled,focus,pan:move}}>
  <div className="flex flex-wrap items-center gap-1">
   <label className="text-xs">Comparison zoom <select aria-label="Comparison zoom" disabled={disabled} className={button+' bg-[#12151c]'}
    value={frame.zoom} onChange={event=>setFrame(vectorComparisonFrame(Number(event.target.value) as VectorComparisonZoom,frame.x,frame.y))}>
    {VECTOR_COMPARISON_ZOOMS.map(zoom=><option key={zoom} value={zoom}>{zoom===1?'Full artboard':zoom+'×'}</option>)}
   </select></label>
   {frame.zoom>1&&<>
    <button type="button" className={button} disabled={disabled||view.x===0} aria-label="Pan comparison left" onClick={()=>move(-1,0)}>←</button>
    <button type="button" className={button} disabled={disabled||view.y===0} aria-label="Pan comparison up" onClick={()=>move(0,-1)}>↑</button>
    <button type="button" className={button} disabled={disabled||view.y+view.span>=1000} aria-label="Pan comparison down" onClick={()=>move(0,1)}>↓</button>
    <button type="button" className={button} disabled={disabled||view.x+view.span>=1000} aria-label="Pan comparison right" onClick={()=>move(1,0)}>→</button>
    <button type="button" className={button} disabled={disabled} onClick={()=>setFrame(VECTOR_COMPARISON_OVERVIEW)}>Reset comparison</button>
   </>}
  </div>
  {children}
  {frame.zoom>1&&<p className="text-xs text-white/65">Click a preview, use the pan buttons, or focus a preview and press the arrow keys.</p>}
 </ViewportContext.Provider>;
}
export function VectorComparisonPreview({graphic,label}:{graphic:VectorGraphic;label:string}){
 const interaction=useContext(ViewportContext);
 const url=useMemo(()=>vectorDataUrl(graphic),[graphic]);
 const frame=interaction?.frame??VECTOR_COMPARISON_OVERVIEW;
 const view=vectorComparisonBox(frame);
 const viewBox=[view.x,view.y,view.span,view.span].join(' ');
 return <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} role="img" aria-label={label+' comparison preview'}
  tabIndex={frame.zoom>1&&!interaction?.disabled?0:undefined}
  aria-keyshortcuts={frame.zoom>1&&!interaction?.disabled?'ArrowLeft ArrowUp ArrowRight ArrowDown':undefined}
  overflow="hidden"
  onKeyDown={event=>{
   if(!interaction||interaction.disabled||frame.zoom===1||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
   const direction=event.key==='ArrowLeft'?[-1,0]:event.key==='ArrowRight'?[1,0]:
    event.key==='ArrowUp'?[0,-1]:event.key==='ArrowDown'?[0,1]:undefined;
   if(!direction)return;
   event.preventDefault();event.stopPropagation();
   interaction.pan(direction[0],direction[1]);
  }}
  className={'block w-full aspect-square bg-[#202b39] rounded '+(frame.zoom>1&&!interaction?.disabled?'cursor-crosshair':'')}
  onPointerDown={event=>{
   if(!interaction||interaction.disabled||frame.zoom===1||!event.isPrimary||event.button!==0)return;
   const box=event.currentTarget.getBoundingClientRect();
   if(!box.width||!box.height)return;
   interaction.focus((event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height);
  }}>
  <image href={url} x="0" y="0" width="1000" height="1000"/>
 </svg>;
}
