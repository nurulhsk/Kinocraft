import { useEffect, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';
import { generateVectorGraphic, gradientBounds, moveVectorPoint, moveVectorPath, pathData, splitVectorSegment, vectorDataUrl, type VectorGraphic, type VectorPath } from '../utils/vectorForge';

type Marker = { node:number; kind:'node'|'in'|'out'; x:number; y:number };
const button='rounded-md border border-white/20 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
const field='rounded-md border border-white/20 bg-[#12151c] px-3 py-2 text-sm w-full';

export function VectorForgeDialog({initial,onClose,onApply}:{initial?:VectorGraphic;onClose:()=>void;onApply:(graphic:VectorGraphic,replacing:boolean)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const svg=useRef<SVGSVGElement>(null);
  const request=useRef<AbortController|null>(null);
  const drag=useRef<Marker|null>(null);
  const [prompt,setPrompt]=useState('');
  const [model,setModel]=useState('');
  const [graphic,setGraphic]=useState(initial);
  const [selected,setSelected]=useState(0);
  const [activeNode,setActiveNode]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [newPath,setNewPath]=useState(false);
  const [replacing,setReplacing]=useState(Boolean(initial));
  const path=graphic?.paths[selected];
  useEffect(()=>{dialog.current?.showModal();return ()=>request.current?.abort();},[]);
  function point(event:PointerEvent){
    const root=svg.current;
    const matrix=root?.getScreenCTM();
    if(!root||!matrix)return null;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    return [Math.min(1000,Math.max(0,Math.round(p.x))),Math.min(1000,Math.max(0,Math.round(p.y)))] as const;
  }
  const editPath=(patch:Partial<VectorPath>)=>setGraphic(g=>g&&({...g,paths:g.paths.map((p,i)=>i===selected?{...p,...patch}:p)}));
  async function generate(event:FormEvent){
    event.preventDefault();
    if(request.current)return;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),180000);
    request.current=controller;setBusy(true);setError('');
    try{
      const result=await generateVectorGraphic(prompt,model,controller.signal);
      if(!controller.signal.aborted){setGraphic(result);setSelected(0);setActiveNode(0);setNewPath(false);setReplacing(false);}
    }catch(e){
      if(request.current===controller) setError(controller.signal.aborted?'Local generation cancelled or timed out.':e instanceof Error?e.message:'Could not generate the drawing.');
    }finally{
      window.clearTimeout(timeout);
      if(request.current===controller){request.current=null;setBusy(false);}
    }
  }
  function startPath(){
    if((graphic?.paths.length??0)>=40)return;
    const next:VectorPath={name:'Drawn path '+((graphic?.paths.length??0)+1),nodes:[],closed:false,fill:'none',stroke:'#66e0c2',width:8};
    setSelected(graphic?.paths.length??0);setActiveNode(0);setNewPath(true);
    setGraphic(g=>g?{...g,paths:[...g.paths,next]}:{title:'Original vector',paths:[next]});
  }
  const markers:Marker[]=path?.nodes.flatMap((n,i):Marker[]=>[
    {node:i,kind:'node',x:n.x,y:n.y},
    ...(i===activeNode?(['in','out'] as const).flatMap(kind=>n[kind]?[{node:i,kind,x:n[kind]![0],y:n[kind]![1]}]:[]):[]),
  ])??[];
  const ready=graphic?.paths.length&&graphic.paths.every(p=>p.nodes.length>=(p.closed?3:2));
  return <dialog ref={dialog} aria-label="Vector Forge" onCancel={e=>{e.preventDefault();onClose();}} className="m-auto max-h-[94vh] w-[min(920px,96vw)] rounded-xl bg-[#1a1e27] text-white p-5 border border-white/15 backdrop:bg-black/75 overflow-auto">
    <header className="flex justify-between gap-3 items-center mb-4"><h2 className="text-xl font-semibold">Vector Forge</h2><button type="button" className={button} onClick={onClose}>Close</button></header>
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <svg ref={svg} aria-label="Vector preview" viewBox="0 0 1000 1000" className="w-full max-h-[60vh] aspect-square bg-[#10141b] border border-white/15 rounded-lg touch-none"
          onPointerDown={event=>{if(!newPath||!path||path.nodes.length>=48)return;const p=point(event);if(p){editPath({nodes:[...path.nodes,{x:p[0],y:p[1]}]});setActiveNode(path.nodes.length);}}}
          onPointerMove={event=>{const m=drag.current,p=point(event);if(m&&p)setGraphic(g=>g&&moveVectorPoint(g,selected,m.node,m.kind,p[0],p[1]));}}
          onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
          <defs>{graphic?.paths.map((p,i)=>p.gradient&&p.closed?<linearGradient key={i} id={`forge-g${i}`} {...gradientBounds(p.gradient.angle)}><stop offset="0" stopColor={p.gradient.from}/><stop offset="1" stopColor={p.gradient.to}/></linearGradient>:null)}</defs>
          {graphic?.paths.map((p,i)=><path key={i} d={pathData(p)} fill={p.gradient&&p.closed?`url(#forge-g${i})`:p.fill} stroke={p.stroke} strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/>)}
          {!newPath&&markers.map(m=>m.kind==='node'?null:<line key={m.kind} x1={path?.nodes[m.node].x} y1={path?.nodes[m.node].y} x2={m.x} y2={m.y} stroke="#fff" strokeWidth={2} pointerEvents="none"/>)}
          {markers.map(m=><circle key={m.node+m.kind} cx={m.x} cy={m.y} r={m.kind==='node'?13:10} fill={m.kind==='node'?'#66e0c2':'white'} stroke="#141820" strokeWidth={3}
            aria-label={`Point ${m.node+1} ${m.kind}`} onPointerDown={event=>{if(newPath)return;event.stopPropagation();setActiveNode(m.node);drag.current=m;svg.current?.setPointerCapture(event.pointerId);}}/>)}
        </svg>
        <p className="mt-2 text-xs text-white/65">{newPath?'Click the canvas to place points.':'Drag anchors or curve handles to change the shape.'}</p>
      </div>
      <div className="space-y-3">
        <form className="space-y-2" onSubmit={generate}>
          <p className="text-xs text-white/65">Local generation is a preview and requires an installed Ollama model. Nothing is sent to a cloud API.</p>
          <label className="block text-sm">Describe the graphic<textarea value={prompt} maxLength={3000} required onChange={e=>setPrompt(e.target.value)} className={field} rows={3} placeholder="A tall blue tank with a domed top, a narrow base, and two copper outlets"/></label>
          <label className="block text-sm">Installed local Ollama model<input value={model} maxLength={120} required onChange={e=>setModel(e.target.value)} className={field} placeholder="Enter the model name"/></label>
          <button className={button} disabled={busy} type="submit">{busy?'Drawing…':'Generate vector'}</button>
          {busy&&<button className={button} type="button" onClick={()=>request.current?.abort()}>Cancel drawing</button>}
          {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
        </form>
        <div className="space-y-2 border-t border-white/15 pt-3">
          {newPath?<button className={button} disabled={!path||path.nodes.length<2} onClick={()=>setNewPath(false)}>Finish path</button>:<button className={button} disabled={(graphic?.paths.length??0)>=40} onClick={startPath}>Draw new path</button>}
          {graphic&&path&&<>
            <label className="block text-sm">Path<select className={field} value={selected} disabled={newPath} onChange={e=>{setSelected(+e.target.value);setActiveNode(0);}}>{graphic.paths.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label><input type="checkbox" checked={path.closed} disabled={path.nodes.length<3} onChange={e=>editPath({closed:e.target.checked,fill:e.target.checked?'#1f766c':'none',gradient:undefined})}/> Close shape</label>
              <label>Fill <input aria-label="Fill color" type="color" disabled={!path.closed} value={path.fill==='none'?'#1f766c':path.fill} onChange={e=>editPath({fill:e.target.value})}/></label>
              <label>Stroke <input aria-label="Stroke color" type="color" value={path.stroke==='none'?'#66e0c2':path.stroke} onChange={e=>editPath({stroke:e.target.value,width:path.width||4})}/></label>
              <label>Width <input type="number" min={0} max={80} className="bg-black/25 w-16" value={path.width} onChange={e=>editPath({width:Math.max(0,Math.min(80,+e.target.value))})}/></label>
            </div>
            {path.closed&&<div className="flex flex-wrap items-center gap-2 text-sm">
              <label><input type="checkbox" checked={Boolean(path.gradient)} onChange={e=>editPath({gradient:e.target.checked?{from:path.fill==='none'?'#1f766c':path.fill,to:'#0d263f',angle:90}:undefined})}/> Gradient</label>
              {path.gradient&&<>
                <input aria-label="Gradient start color" type="color" value={path.gradient.from} onChange={e=>editPath({gradient:{...path.gradient!,from:e.target.value}})}/>
                <input aria-label="Gradient end color" type="color" value={path.gradient.to} onChange={e=>editPath({gradient:{...path.gradient!,to:e.target.value}})}/>
                <label>Angle <input type="number" min={0} max={360} className="bg-black/25 w-16" value={path.gradient.angle} onChange={e=>editPath({gradient:{...path.gradient!,angle:Math.max(0,Math.min(360,+e.target.value))}})}/></label>
              </>}
            </div>}
            {!newPath&&path.nodes[activeNode]&&<button className={button} type="button" onClick={()=>{
              const n=path.nodes[activeNode];editPath({nodes:path.nodes.map((other,i)=>i===activeNode?{...n,in:n.in??[n.x-55,n.y],out:n.out??[n.x+55,n.y]}:other)});
            }}>Add curve handles</button>}
            {!newPath&&<>
              <label className="block text-sm">Anchor point <select className={field} value={activeNode} onChange={e=>setActiveNode(+e.target.value)}>
                {path.nodes.map((_,i)=><option key={i} value={i}>Point {i+1}</option>)}
              </select></label>
              <div className="flex flex-wrap gap-2">
                <button className={button} type="button" disabled={path.nodes.length>=48||(!path.closed&&activeNode===path.nodes.length-1)} onClick={()=>{
                  const result=splitVectorSegment(path,activeNode);
                  if(result!==path){editPath(result);setActiveNode(activeNode+1);}
                }}>Insert anchor</button>
                <button className={button} type="button" disabled={path.nodes.length<=(path.closed?3:2)} onClick={()=>{
                  editPath({nodes:path.nodes.filter((_,i)=>i!==activeNode)});setActiveNode(Math.max(0,activeNode-1));
                }}>Delete anchor</button>
                <button className={button} type="button" disabled={selected===graphic.paths.length-1} onClick={()=>{setGraphic(moveVectorPath(graphic,selected,1));setSelected(selected+1);}}>Bring forward</button>
                <button className={button} type="button" disabled={selected===0} onClick={()=>{setGraphic(moveVectorPath(graphic,selected,-1));setSelected(selected-1);}}>Send backward</button>
              </div>
            </>}
            {!newPath&&graphic.paths.length>1&&<button className={button} type="button" onClick={()=>{setGraphic({...graphic,paths:graphic.paths.filter((_,i)=>i!==selected)});setSelected(0);setActiveNode(0);}}>Remove path</button>}
          </>}
        </div>
        {ready&&graphic&&!newPath&&<a className={button+' inline-block mr-2'} href={vectorDataUrl(graphic)} download="kinocraft-vector.svg">Download SVG</a>}
        <button type="button" disabled={!ready||busy||newPath} className={button+' bg-[#075e52]'} onClick={()=>graphic&&onApply(graphic,replacing)}>{replacing?'Update vector layer':'Add vector to scene'}</button>
      </div>
    </div>
  </dialog>;
}
