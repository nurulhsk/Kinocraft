import {PULSE_OPERATIONS,PULSE_OPERATION_IDS,PULSE_OWNERS,resolvePulseOperation,type PulseOperationAccess} from './pulseOperationOwnership';
export type RouteMode='asset'|'template'|'motion'|'foley'|'contract';
// Former per-capability access modes survive as compatibility validation,
// never as separate engine owners. Budget counts operations, not PulseCut.
// Only the historically different access modes need a compatibility
// exception; every other mode is defined once by the canonical operation.
const legacyModes:Readonly<Record<string,RouteMode>>=Object.freeze({
 'depth-motion':'contract','editorial-studio':'contract','physics-motion':'contract','particle-forge':'contract'
});
export function listIntegrationContracts(){return PULSE_OPERATION_IDS.map(id=>({id,engine:PULSE_OPERATIONS[id].owner,subModules:[...PULSE_OPERATIONS[id].modules],route:PULSE_OPERATIONS[id].mode,fallback:'preserve-existing' as const}));}
export function resolveOperationAccess(item:unknown):{access:PulseOperationAccess;mode:RouteMode}|undefined{
 if(!item||typeof item!=='object')return;
 const r=item as Record<string,unknown>;
 if(typeof r.engine!=='string'||typeof r.mode!=='string')return;
 const explicit=typeof r.capability==='string'?r.capability:typeof r.operation==='string'&&r.operation!=='select-template'?r.operation:undefined;
 const owner=PULSE_OWNERS.some(x=>x===r.engine);
 const key=explicit??r.engine;
 const access=resolvePulseOperation(key);
 if(!access||explicit&&(!owner||access.engine!==r.engine)||!explicit&&r.engine==='pulsecut')return;
 if(!explicit&&!owner&&!PULSE_OPERATION_IDS.some(op=>PULSE_OPERATIONS[op].legacy===key||PULSE_OPERATIONS[op].modules.some(m=>m===key))&&!['vox-core','voxcore','VoxCore'].includes(key))return;
 // Legacy direct callers may name only the exact approved compatibility
 // capability. Canonical callers explicitly name a capability/operation.
 const mode=Object.prototype.hasOwnProperty.call(legacyModes,key)?legacyModes[key]:PULSE_OPERATIONS[access.operation].mode;
 if(mode!==r.mode)return;
 return {access,mode};
}
export function validateEnginePlan(input:unknown):{ok:boolean;reason?:string}{
 if(!Array.isArray(input)||input.length>19)return {ok:false,reason:'invalid plan size'};
 const seen=new Set<string>(),templates=new Set<string>();
 for(const item of input){
  const result=resolveOperationAccess(item);
  if(!result)return {ok:false,reason:'unsupported operation access'};
  const {access,mode}=result,key=access.operation+':'+access.subModule;
  if(seen.has(key))return {ok:false,reason:'duplicate operation'};
  seen.add(key);
  if(mode==='template')templates.add(access.operation);
 }
 if(templates.size>2)return {ok:false,reason:'template budget exceeded'};
 return {ok:true};
}
