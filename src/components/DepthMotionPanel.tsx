import type { CanvasElement, Scene } from '../types/studio';
import { depthFactor, type DepthMotion } from '../utils/depthMotion';
import { parentChain } from '../utils/layerLink';
export function DepthMotionPanel({scene,element,onChange}:{scene:Scene;element:CanvasElement;onChange:(depthMotion:DepthMotion|undefined)=>void}){
 const root=parentChain(scene.elements,element.id)[0]; const factor=depthFactor((root??element).depthMotion);
 if(root)return <p className="text-xs text-[#9AA3B2]">This layer inherits depth from {root.label} ({factor.toFixed(2)}×). Select the root parent to change the linked composition's depth.</p>;
 const presets=[['Screen fixed',0],['Far background',.3],['Midground',.65],['Normal plane',1],['Foreground',1.5],['Near foreground',2]] as const;
 return <div className="space-y-3 text-xs text-[#CBD5E1]">
 <p className="text-[#9AA3B2]">Set how strongly this layer reacts to CameraMotion. Lower values move and zoom less; nearer planes move and zoom more.</p>
 {!scene.cameraMotion?.enabled&&<p className="text-amber-300">Enable CameraMotion in scene Motion controls to see depth movement.</p>}
 <div className="grid grid-cols-2 gap-1">{presets.map(([label,value])=><button key={label} className={`rounded border p-2 ${factor===value?'border-[#FF5722] text-white':'border-[#394353]'}`} onClick={()=>onChange({factor:value})}>{label}</button>)}</div>
 <label className="block">Camera response <span className="float-right">{factor.toFixed(2)}×</span><input aria-label="Camera response" className="w-full accent-[#FF5722]" type="range" min={0} max={2} step={.05} value={factor} onChange={e=>onChange({factor:Number(e.target.value)})}/></label>
 <button className="border border-[#394353] rounded p-2" onClick={()=>onChange(undefined)}>Reset depth</button>
 <p className="text-[#9AA3B2]">Use playback or Render Preview. Stacking order stays unchanged. Depth is simulated using flat layers, not 3D geometry. Captions remain fixed.</p></div>;
}
