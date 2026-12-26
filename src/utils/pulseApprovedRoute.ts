import type {CanvasElement,LibraryAsset,Scene} from '../types/studio';
import {routePulseOperations} from './pulseEngineRouting';
import {validateTemplateSelection} from './pulseCommands';
/** Independently validate generated route ownership against the actual approved
 * source catalog and literal route parser. A display label alone is not proof. */
export function approvedStructuredRoutes(scene:Scene,caption:string,assets:readonly LibraryAsset[]):ReadonlySet<string>{
 const routes=routePulseOperations(caption,assets,scene.duration);
 if(!validateTemplateSelection(scene.id,routes,assets))return new Set();
 const matches=(e:CanvasElement,a:LibraryAsset)=>{
  if(e.type!=='animated-graphic'||e.hidden||e.locked||!e.id.startsWith(scene.id+'-directed-')||
   !/^\d+$/.test(e.id.slice((scene.id+'-directed-').length))||e.label!==`AssetVault · ${a.name}`||e.graphicKind!==a.elementTemplate.graphicKind)return false;
  const t=a.elementTemplate;
  if(t.dataMotion&&e.dataMotion)return t.dataMotion.csv===e.dataMotion.csv&&t.dataMotion.unit===e.dataMotion.unit;
  if(t.geoMotion&&e.geoMotion)return t.geoMotion.csv===e.geoMotion.csv&&t.geoMotion.unit===e.geoMotion.unit;
  if(t.sceneParts&&e.sceneParts)return JSON.stringify(t.sceneParts)===JSON.stringify(e.sceneParts);
  if(t.graphicKind?.startsWith('vm-')&&e.graphicKind===t.graphicKind&&!e.dataMotion&&!e.geoMotion&&!e.sceneParts&&!e.documentary)return true;
  if(t.documentary&&e.documentary)return JSON.stringify({...t.documentary,duration:e.documentary.duration})===JSON.stringify(e.documentary);
  return false;
 };
 return new Set(scene.elements.filter(e=>scene.elements.filter(x=>x.id===e.id).length===1&&routes.some(a=>matches(e,a))).map(e=>e.id));
}
