import type {CanvasElement} from '../types/studio';
import {DEFAULT_PHYSICS,PHYSICS_MODES,normalizePhysics,type PhysicsSettings,type PhysicsMode} from '../utils/physicsMotion';
export function PhysicsMotionPanel({element,onChange}:{element:CanvasElement;onChange:(value:PhysicsSettings|undefined)=>void}){
 const p=normalizePhysics(element.physicsMotion);const set=(patch:Partial<PhysicsSettings>)=>onChange(normalizePhysics({...DEFAULT_PHYSICS,...p,...patch}));
 return <section className="rounded-lg border border-[#394353] bg-[#1B222D] p-3 space-y-2">
 <h3 className="text-sm font-semibold text-[#80D4C7]">PhysicsMotion™</h3>
 <p className="text-[10px] text-[#9AA3B2]">Deterministic motion relative to the clip start; offsets combine with keyframes. No inter-object collisions.</p>
 <fieldset disabled={element.locked} className="space-y-2">
 <label className="block text-xs">Motion type<select className="w-full rounded bg-[#141922] p-2" value={p?.mode??'off'} onChange={e=>e.target.value==='off'?onChange(undefined):set({mode:e.target.value as PhysicsMode})}><option value="off">Disabled</option>{PHYSICS_MODES.map(m=><option key={m} value={m}>{m}</option>)}</select></label>
 {p&&([['amplitude','Travel (% of stage)',0,50,.5],['speed','Speed (×)',0,4,.05],...( ['spring','pendulum','oscillate'].includes(p.mode)?[['damping','Damping',0,2,.05]]:[]),...(p.mode==='bounce'?[['restitution','Bounce restitution',0,.9,.05]]:[]),...(p.mode==='pendulum'?[['angle','Swing angle (°)',0,90,1]]:[])] as [keyof Omit<PhysicsSettings,'mode'>,string,number,number,number][]).map(([key,label,min,max,step])=><label key={key} className="block text-xs">{label}: {p[key]}<input aria-label={label} className="w-full accent-[#80D4C7]" type="range" min={min} max={max} step={step} value={p[key]} onChange={e=>set({[key]:e.target.valueAsNumber})}/></label>)}
 </fieldset></section>;
}
