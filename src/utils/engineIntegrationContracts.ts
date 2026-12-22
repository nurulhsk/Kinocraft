import {listEngineCapabilities,resolveEngineId} from './engineCapabilityRegistry';
export type RouteMode='asset'|'template'|'motion'|'foley'|'contract';
// Every engine is reachable: legacy direct routes keep their mode, the
// rest are instructed through the PulseCut engine contract
// (pulseEngineContract.ts), which validates payloads before execution.
// Engine merge stage 1 (2026-12-22): 15 PulseCut-facing engines.
// Pre-merge ids remain valid aliases resolving to their merged engine
// (editorial-studio -> documentary-studio, depth-motion ->
// camera-motion, vector-motion/scene-builder -> scene-template,
// data-motion/geo-motion -> evidence), so saved plans keep working.
const routes:Readonly<Record<string,RouteMode>>=Object.freeze({'asset-vault':'asset','scene-template':'template','evidence':'template','documentary-studio':'template','motion-composer':'motion','camera-motion':'motion','kineti-foley':'foley','vector-forge':'contract','physics-motion':'contract','particle-forge':'contract','caption-studio':'contract','type-motion':'contract','chroma-craft':'contract','vox-score':'contract','audio-master':'contract'});
// Alias routes keep the mode the old engine had, for saved plans.
const aliasRoutes:Readonly<Record<string,RouteMode>>=Object.freeze({'vector-motion':'template','scene-builder':'template','data-motion':'template','geo-motion':'template','depth-motion':'contract','editorial-studio':'contract'});
export function listIntegrationContracts(){return listEngineCapabilities().map(e=>({...e,route:routes[e.id]??null,fallback:'preserve-existing' as const}));}
export function validateEnginePlan(input:unknown):{ok:boolean;reason?:string}{
 // Up to 19 entries: a saved pre-merge plan may list sub-modules.
 if(!Array.isArray(input)||input.length>19)return {ok:false,reason:'invalid plan size'};
 const seen=new Set<string>();
 const templateEngines=new Set<string>();
 for(const item of input){
  if(!item||typeof item!=='object'||typeof item.engine!=='string'||typeof item.mode!=='string')return {ok:false,reason:'unsupported engine access'};
  const route=Object.prototype.hasOwnProperty.call(routes,item.engine)?routes[item.engine]
    :Object.prototype.hasOwnProperty.call(aliasRoutes,item.engine)?aliasRoutes[item.engine]:undefined;
  if(route===undefined||route!==item.mode)return {ok:false,reason:'unsupported engine access'};
  if(seen.has(item.engine))return {ok:false,reason:'duplicate engine'};
  seen.add(item.engine);
  // Template budget counts merged engines, so data+geo (evidence)
  // together no longer consume two template slots.
  if(item.mode==='template')templateEngines.add(resolveEngineId(item.engine)?.engine??item.engine);
 }
 if(templateEngines.size>2)return {ok:false,reason:'template budget exceeded'};
 return {ok:true};
}
