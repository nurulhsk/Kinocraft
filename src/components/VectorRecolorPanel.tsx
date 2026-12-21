import {useMemo,useState} from 'react';
import {previewVectorRecolor,vectorArtworkSwatches,type RecolorArtwork,type RecolorMode} from '../utils/vectorRecolor';

export function VectorRecolorPanel<T extends RecolorArtwork>({graphic,onApply,renderPreview}:{
  graphic:T;onApply:(graphic:T)=>void;renderPreview:(graphic:T)=>string;
}){
  const [swatch,setSwatch]=useState('');
  const [target,setTarget]=useState('#ef7b45');
  const [threshold,setThreshold]=useState(0);
  const [mode,setMode]=useState<RecolorMode>('replace');
  const [show,setShow]=useState(true);
  const palette=useMemo(()=>vectorArtworkSwatches(graphic,true),[graphic]);
  const source=palette.some(item=>item.color===swatch)?swatch:palette[0]?.color;
  const diff=useMemo(()=>source?previewVectorRecolor(graphic,{from:source,to:target,threshold,mode}):undefined,
    [graphic,source,target,threshold,mode]);
  const before=useMemo(()=>source&&show?renderPreview(graphic):undefined,[source,show,renderPreview,graphic]);
  const after=useMemo(()=>diff&&show?renderPreview(diff.artwork):undefined,[diff,show,renderPreview]);
  return <fieldset className="space-y-2">
    <legend>Recolor artwork</legend>
    {!source?<p>No editable swatches.</p>:<>
      <div className="flex max-h-24 flex-wrap gap-1 overflow-auto" aria-label="Artwork swatches">
        {palette.map(({color,count})=><button key={color} type="button" onClick={()=>setSwatch(color)}
          aria-label={`${color}, ${count} ${count===1?'use':'uses'}`} aria-pressed={color===source} title={`${color} · ${count}`}
          className={`h-7 w-7 rounded border ${color===source?'border-white ring-2 ring-cyan-300':'border-white/30'}`}
          style={{backgroundColor:color}}/>)}
      </div>
      <label>Replacement color <input type="color" value={target} onChange={e=>setTarget(e.target.value)}/></label>
      <label className="flex items-center gap-2">Similarity <input type="range" min={0} max={30} value={threshold}
        onChange={e=>setThreshold(Number(e.target.value))}/><output>{threshold===0?'Exact':threshold}</output></label>
      {threshold>0&&<label>Matching shades <select value={mode} onChange={e=>setMode(e.target.value as RecolorMode)}>
        <option value="replace">Use replacement color</option><option value="shift">Keep shade differences</option>
      </select></label>}
      <p className="text-xs">Only visible, unlocked paths are recolored. Opacity, lighting, and protected paths stay unchanged.</p>
      <button type="button" aria-pressed={show} onClick={()=>setShow(value=>!value)}>{show?'Hide preview':'Show preview'}</button>
      {show&&before&&after&&<div className="grid grid-cols-2 gap-2">
        <figure><img src={before} alt="Original artwork" className="w-full"/><figcaption>Before</figcaption></figure>
        <figure><img src={after} alt="Recolored artwork preview" className="w-full"/><figcaption>After</figcaption></figure>
      </div>}
      <p role="status">{diff?.changeCount??0} color {diff?.changeCount===1?'use':'uses'} across {diff?.pathCount??0} {diff?.pathCount===1?'path':'paths'} will change.</p>
      {diff&&diff.swatches.length>0&&<ul className="max-h-20 overflow-auto text-xs">{diff.swatches.map(change=><li key={change.from}>
        <span>{change.from} → {change.to} ({change.count})</span></li>)}</ul>}
      <button type="button" disabled={!diff?.changeCount} onClick={()=>{if(diff?.changeCount)onApply(diff.artwork);}}>Apply recolor</button>
    </>}
  </fieldset>;
}
