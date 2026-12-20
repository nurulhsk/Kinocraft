import {MAX_VECTOR_CORNER_RADIUS,supportsVectorCornerRadius, type CornerPath} from '../utils/vectorCornerRadius';

export function VectorCornerRadiusControls({path,onChange}:{
  path:CornerPath;onChange:(radius:number|undefined)=>void;
}){
  const enabled=supportsVectorCornerRadius(path);
  const radius=path.cornerRadius??0;
  return <fieldset className="space-y-2">
    <legend>Live corner rounding</legend>
    <label className="flex items-center justify-between gap-2">Corner radius
      <input type="range" min={0} max={MAX_VECTOR_CORNER_RADIUS} value={radius} disabled={!enabled}
        onChange={event=>onChange(Number(event.target.value)||undefined)}/>
      <output>{radius}</output>
    </label>
    {enabled?<p className="text-xs">Rounds corners without moving the editable anchors. Short edges limit the effective radius.</p>:
      <p className="text-xs">Use one closed straight-edged contour. Compound, curved, and open paths retain their original shape.</p>}
    <button type="button" disabled={!radius} onClick={()=>onChange(undefined)}>Reset corner rounding</button>
  </fieldset>;
}
