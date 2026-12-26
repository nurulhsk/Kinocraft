import {validateEnginePlan,resolveOperationAccess} from './engineIntegrationContracts';
export type TemplateEngine='data-motion'|'geo-motion'|'documentary-studio'|'vector-motion'|'scene-builder';
export type PulseTemplateCommand={engine:'pulsecut';capability:TemplateEngine;mode:'template';operation:'select-template';target:{sceneId:string};parameters:{assetId:string;graphicKind:string};fallback:'preserve-existing'};
const families:Readonly<Record<string,TemplateEngine>>=Object.freeze({dm:'data-motion',gm:'geo-motion',ds:'documentary-studio',vm:'vector-motion',sb:'scene-builder'});
const identifier=(v:unknown):v is string=>typeof v==='string'&&v.length<=256&&v.trim().length>0&&v===v.trim();
export function createTemplateCommand(sceneId:string,assetId:string,graphicKind:string):PulseTemplateCommand|undefined{
 const capability=families[graphicKind.split('-')[0]];
 if(!capability||!Object.values(families).includes(capability))return;
 const command:PulseTemplateCommand={engine:'pulsecut',capability,mode:'template',operation:'select-template',target:{sceneId},parameters:{assetId,graphicKind},fallback:'preserve-existing'};
 return validatePulseCommands([command],sceneId).ok?command:undefined;
}
export function validatePulseCommands(input:unknown,sceneId:string):{ok:boolean;reason?:string}{
 const fail=(reason:string)=>({ok:false,reason});
 if(!identifier(sceneId)||!Array.isArray(input)||input.length>2)return fail('invalid scene or command budget');
 const access=validateEnginePlan(input);if(!access.ok)return access;
 for(const c of input){
  if(c.mode!=='template'||c.operation!=='select-template'||c.fallback!=='preserve-existing'||c.target?.sceneId!==sceneId||!identifier(c.parameters?.assetId)||!identifier(c.parameters?.graphicKind))return fail('invalid template command');
  if(!/^(dm|gm|ds|vm|sb)-[a-z0-9-]+$/.test(c.parameters.graphicKind)||families[c.parameters.graphicKind.split('-')[0]]!==resolveOperationAccess(c)?.access.subModule)return fail('template family mismatch');
 }
 return {ok:true};
}

// Preserve the configured route objects; validate identity against the approved catalog.
import type {LibraryAsset} from '../types/studio';
export function validateTemplateSelection(sceneId:string,selected:readonly LibraryAsset[],catalog:readonly LibraryAsset[]):boolean{
 const commands=selected.map(a=>createTemplateCommand(sceneId,a.id,a.elementTemplate.graphicKind??''));
 if(commands.some(c=>!c)||!validatePulseCommands(commands,sceneId).ok)return false;
 const ids=new Set<string>();
 return selected.every(a=>{
  if(ids.has(a.id))return false;
  ids.add(a.id);
  const matches=catalog.filter(b=>b.id===a.id);
  const b=matches[0];
  return matches.length===1&&a.elementTemplate.type==='animated-graphic'&&!a.elementTemplate.hidden&&!a.elementTemplate.layerLink&&b.elementTemplate.type==='animated-graphic'&&b.elementTemplate.graphicKind===a.elementTemplate.graphicKind&&!b.elementTemplate.hidden&&!b.elementTemplate.layerLink;
 });
}
