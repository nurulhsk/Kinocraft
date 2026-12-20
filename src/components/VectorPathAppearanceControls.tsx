import {useRef} from 'react';
import {validateVectorPathAppearance,VECTOR_BLEND_MODES,type VectorPathAppearance,type VectorBlendMode} from '../utils/vectorPathAppearance';

const modeLabel:Record<VectorBlendMode,string>={normal:'Normal',multiply:'Multiply',screen:'Screen',overlay:'Overlay'};
export function VectorPathAppearanceControls({appearance,onChange,onOpacityStart,onOpacityEnd}:{
  appearance?:VectorPathAppearance;onChange:(value:VectorPathAppearance|undefined)=>void;
  onOpacityStart?:()=>void;onOpacityEnd?:(commit:boolean)=>void;
}){
  const pointer=useRef<number|null>(null);
  const stop=(id:number,commit:boolean)=>{if(pointer.current!==id)return;pointer.current=null;onOpacityEnd?.(commit);};
  const current=appearance??{};
  const opacity=Math.round((current.opacity??1)*100);
  const patch=(value:VectorPathAppearance)=>onChange(validateVectorPathAppearance({...current,...value}));
  return <fieldset className="space-y-2">
    <legend>Path appearance</legend>
    <label className="flex justify-between">Path blend mode
      <select value={current.blendMode??'normal'} onChange={e=>patch({blendMode:e.target.value as VectorBlendMode})}>
        {VECTOR_BLEND_MODES.map(mode=><option key={mode} value={mode}>{modeLabel[mode]}</option>)}
      </select>
    </label>
    <label className="flex items-center justify-between gap-2">Path opacity
      <input type="range" min={0} max={100} value={opacity}
        onPointerDown={e=>{if(e.button!==0||pointer.current!==null)return;pointer.current=e.pointerId;
          if(onOpacityStart){onOpacityStart();e.currentTarget.setPointerCapture?.(e.pointerId);}}}
        onPointerUp={e=>stop(e.pointerId,true)} onPointerCancel={e=>stop(e.pointerId,false)} onLostPointerCapture={e=>stop(e.pointerId,false)}
        onChange={e=>patch({opacity:Number(e.target.value)/100})}/>
      <output>{opacity}%</output>
    </label>
    <p className="text-xs">Blends the whole path and its paints with paths behind it, not the editor background.</p>
    <button type="button" onClick={()=>onChange(undefined)} disabled={!validateVectorPathAppearance(appearance)}>Reset path appearance</button>
  </fieldset>;
}
