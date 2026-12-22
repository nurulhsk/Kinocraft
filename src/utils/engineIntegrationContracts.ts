import {listEngineCapabilities} from './engineCapabilityRegistry';
export type RouteMode='asset'|'template'|'motion'|'foley'|'contract';
// Every engine is reachable: legacy direct routes keep their mode, the
// rest are instructed through the PulseCut engine contract
// (pulseEngineContract.ts), which validates payloads before execution.
const routes:Readonly<Record<string,RouteMode>>=Object.freeze({'asset-vault':'asset','vector-motion':'template','scene-builder':'template','data-motion':'template','geo-motion':'template','documentary-studio':'template','motion-composer':'motion','camera-motion':'motion','kineti-foley':'foley','vector-forge':'contract','depth-motion':'contract','physics-motion':'contract','particle-forge':'contract','editorial-studio':'contract','caption-studio':'contract','type-motion':'contract','chroma-craft':'contract','vox-score':'contract','audio-master':'contract'});
export function listIntegrationContracts(){return listEngineCapabilities().map(e=>({...e,route:routes[e.id]??null,fallback:'preserve-existing' as const}));}
export function validateEnginePlan(input:unknown):{ok:boolean;reason?:string}{
 if(!Array.isArray(input)||input.length>19)return {ok:false,reason:'invalid plan size'};
 const seen=new Set<string>();
 for(const item of input){
  if(!item||typeof item!=='object'||typeof item.engine!=='string'||typeof item.mode!=='string'||!Object.prototype.hasOwnProperty.call(routes,item.engine)||routes[item.engine]!==item.mode)return {ok:false,reason:'unsupported engine access'};
  if(seen.has(item.engine))return {ok:false,reason:'duplicate engine'};
  seen.add(item.engine);
 }
 if(input.filter(i=>i.mode==='template').length>2)return {ok:false,reason:'template budget exceeded'};
 return {ok:true};
}
