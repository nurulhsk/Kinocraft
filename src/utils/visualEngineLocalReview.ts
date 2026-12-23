import type {AspectRatio,CanvasElement,LibraryAsset,Scene} from '../types/studio';
import type {EngineReviewRequest,EngineReviewReply} from './engineLocalReviewProtocol';
import {literalDataRows} from './rendererSelection';
import {buildVaultGraphic} from './vaultGraphicsBuilder';
import {readGeo,type GeoKind} from './geoMotion';
import {readData,type DataKind} from './dataMotion';
import {canonicalTerms} from './pulseAssetNames';
import {routePulseEngines} from './pulseEngineRouting';
import {validateTemplateSelection} from './pulseCommands';
import {hasVisiblePulsePhoto} from './pulseVisualRetention';
import {countriesInCaption} from './evidenceIntelligence';

export interface VisualEngineReviewInput {
 originalScene:Scene; sceneIndex:number; assets:readonly LibraryAsset[]; aspectRatio:AspectRatio; appliedLog:readonly string[];
}
type Review={scene:Scene;applied:boolean;reason:string};
type Candidate={request:EngineReviewRequest;apply:(correction:unknown)=>Review};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const unchanged=(scene:Scene,reason:string):Review=>({scene,applied:false,reason});
const replace=(scene:Scene,id:string,update:Partial<CanvasElement>,reason:string):Review=>{
 const p=scene.elements.find(e=>e.id===id);if(!p)return unchanged(scene,'owned layer no longer exists');
 const next={...p,...update};if(same(p,next))return unchanged(scene,'no change');
 return {scene:{...scene,elements:scene.elements.map(e=>e.id===id?next:e)},applied:true,reason};
};
const literalCaption=(scene:Scene,input:VisualEngineReviewInput)=>scene.caption===input.originalScene.caption;
const owned=(scene:Scene,input:VisualEngineReviewInput,e:CanvasElement,prefix:string)=>
 !e.hidden&&!e.locked&&e.opacity>0&&e.id.startsWith(scene.id+prefix)&&
 scene.elements.filter(x=>x.id===e.id).length===1&&!input.originalScene.elements.some(x=>x.id===e.id);
const tag=(scene:Scene,input:VisualEngineReviewInput)=>`scene ${input.sceneIndex+1} (${scene.id}): `;
const logged=(scene:Scene,input:VisualEngineReviewInput,prefix:string)=>input.appliedLog.some(s=>s.startsWith(tag(scene,input)+prefix));
function exact(raw:unknown,keys:readonly string[]):Record<string,unknown>|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const o=raw as Record<string,unknown>;
 return Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k))?o:null;
}
function lum(hex:string){const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;}
const contrast=(a:string,b:string)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
function candidates(scene:Scene,input:VisualEngineReviewInput):Candidate[]{
 if(scene.id!==input.originalScene.id||!literalCaption(scene,input))return [];
 const found:Candidate[]=[];
 const add=(engine:EngineReviewRequest['engine'],key:string,context:unknown,allowedActions:unknown,apply:Candidate['apply'])=>found.push({
  request:{engine,requestId:`${scene.id}:visual:${key}`,sceneId:scene.id,context,allowedActions},apply,
 });
 const index=input.sceneIndex;
 const proposedRoutes=routePulseEngines(scene.caption,input.assets,scene.duration);
 const approvedRoutes=validateTemplateSelection(scene.id,proposedRoutes,input.assets)?proposedRoutes:[];
 const boundRoute=(e:CanvasElement)=>owned(scene,input,e,'-directed-')?approvedRoutes.find(a=>e.label===`AssetVault · ${a.name}`&&e.graphicKind===a.elementTemplate.graphicKind):undefined;
 // Only a real generated Evidence layer verified by the engine application log.
 for(const e of scene.elements){
  const route=boundRoute(e),rtGeo=route?.elementTemplate.geoMotion,rtData=route?.elementTemplate.dataMotion;
  const engineOwned=owned(scene,input,e,`-pulse-evidence-${index}`);
  if(!engineOwned&&!route)continue;
  const validDuration=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=.5&&value<=Math.max(.5,Math.min(scene.duration,60));
  if(e.geoMotion&&e.graphicKind?.startsWith('gm-')&&(engineOwned&&logged(scene,input,'evidence geo-motion ')||rtGeo&&rtGeo.csv===e.geoMotion.csv&&rtGeo.unit===e.geoMotion.unit)){
   try{
    const data=readGeo(e.graphicKind as GeoKind,e.geoMotion.csv),g=e.geoMotion;
    if(data.type==='choropleth'&&route){
     add('evidence',e.id,{kind:'geo-choropleth',layerId:e.id,entries:data.entries,csv:g.csv,unit:g.unit,duration:g.duration,frame:[e.x,e.y,e.width,e.height]},
      {duration:{min:.5,max:Math.max(.5,Math.min(scene.duration,60))}},raw=>{
       const c=exact(raw,['duration']);if(!c||!validDuration(c.duration))return unchanged(scene,'invalid geographic data reveal correction');
       return replace(scene,e.id,{geoMotion:{...g,duration:c.duration as number}},'Qwen adjusted reveal on the same verified geographic values');
      });continue;
    }
    if(data.type!=='highlight'||data.entries.length<2||(!route&&!data.entries.every(country=>countriesInCaption(scene.caption).includes(country))))continue; // literal country sequence only
    add('evidence',e.id,{kind:'geo-highlight',layerId:e.id,countries:data.entries,csv:g.csv,duration:g.duration,simultaneous:g.simultaneous??false,frame:[e.x,e.y,e.width,e.height]},
      {simultaneous:[true,false],duration:{min:.5,max:Math.max(.5,Math.min(scene.duration,60))}},raw=>{
       const c=exact(raw,['simultaneous','duration']);
       if(!c||typeof c.simultaneous!=='boolean'||!validDuration(c.duration))return unchanged(scene,'invalid geographic presentation correction');
       return replace(scene,e.id,{geoMotion:{...g,simultaneous:c.simultaneous,duration:c.duration as number}},'Qwen adjusted reveal on the same literal geographic map');
      });
   }catch{/* no invalid dataset review */}
  }else if(e.dataMotion&&e.graphicKind?.startsWith('dm-')&&rtData&&rtData.csv===e.dataMotion.csv&&rtData.unit===e.dataMotion.unit){
   try{
    const d=e.dataMotion,parsed=readData(e.graphicKind as DataKind,d.csv);
    add('evidence',e.id,{kind:'data-motion',layerId:e.id,dataset:parsed,csv:d.csv,unit:d.unit,duration:d.duration,frame:[e.x,e.y,e.width,e.height]},
     {duration:{min:.5,max:Math.max(.5,Math.min(scene.duration,60))}},raw=>{
      const c=exact(raw,['duration']);if(!c||!validDuration(c.duration))return unchanged(scene,'invalid data reveal correction');
      return replace(scene,e.id,{dataMotion:{...d,duration:c.duration as number}},'Qwen adjusted reveal on the same verified dataset');
     });
   }catch{/* no invalid dataset review */}
  }
 }
 // D3's generated SVG is already concrete geometry. Reproduce its exact
 // baseline from literal rows before permitting a bounded palette change.
 const d3=scene.elements.find(e=>owned(scene,input,e,`-pulse-renderer-${index}`)&&e.label==='D3 data / narrated figures'&&e.type==='image'&&e.diagram&&e.fullBleed&&e.imageUrl?.startsWith('data:image/svg+xml;utf8,'));
 if(d3&&logged(scene,input,'renderer d3-data ')){
  try{
   const svg=decodeURIComponent(d3.imageUrl!.slice('data:image/svg+xml;utf8,'.length));
   const rows=literalDataRows(scene.caption);
   const background=svg.match(/<rect width="\d+" height="\d+" fill="(#[0-9a-f]{6})"\/>/i)?.[1];
   const ink=svg.match(/<text[^>]* fill="(#[0-9a-f]{6})"/i)?.[1];
   if(rows.length&&background&&ink){
    const style={background,ink,aspectRatio:input.aspectRatio};
    const baseline=['#176b6b','#48c7b1','#c65a33'].find(accent=>buildVaultGraphic('bar','',rows,{...style,accent})===svg);
    if(baseline){
     const palette=[baseline,'#005c73','#16589d','#774199','#23d3b5','#6cb7ff','#e7a95c'].filter((c,i,a)=>a.indexOf(c)===i&&(c===baseline||contrast(c,background)>=3.5));
     if(palette.length>1)add('evidence',d3.id,{kind:'d3-bar',layerId:d3.id,rows,aspectRatio:input.aspectRatio,background,ink,accent:baseline,
      barGeometry:[...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)].map(m=>m.slice(1).map(Number))},
      {accent:palette},raw=>{
       const c=exact(raw,['accent']);if(!c||typeof c.accent!=='string'||!palette.includes(c.accent))return unchanged(scene,'invalid D3 accent correction');
       const next=buildVaultGraphic('bar','',rows,{...style,accent:c.accent});
       return replace(scene,d3.id,{imageUrl:`data:image/svg+xml;utf8,${encodeURIComponent(next)}`},'Qwen regenerated D3 bar appearance without modifying literal rows or chart proportions');
      });
    }
   }
  }catch{/* not a reproducible owned D3 graphic */}
 }
 // Actual modular Scene Builder output, not its pre-authoring template name.
 // Safe corrections alter a single animated environmental part's speed only.
 for(const e of scene.elements){
  const route=boundRoute(e),parts=e.sceneParts;
  if(!route||!e.graphicKind?.startsWith('sb-')||!parts?.length||!same(parts,route.elementTemplate.sceneParts))continue;
  const moving=parts.filter(p=>p.visible&&['cloud','smoke','truck','boat','rain','turbine','solar','river','tree','sun'].includes(p.kind));
  if(!moving.length)continue;
  add('scene-template',e.id,{kind:'modular-setting',layerId:e.id,parts,frame:[e.x,e.y,e.width,e.height]},
   {partId:moving.map(p=>p.id),speed:[.7,.85,1,1.15,1.3]},raw=>{
    const c=exact(raw,['partId','speed']);if(!c||!moving.some(p=>p.id===c.partId)||typeof c.speed!=='number'||![.7,.85,1,1.15,1.3].includes(c.speed))return unchanged(scene,'invalid modular environment motion correction');
    return replace(scene,e.id,{sceneParts:parts.map(p=>p.id===c.partId?{...p,speed:c.speed as number}:p)},'Qwen adjusted motion of an existing editable setting part');
   });
 }
 // Scene Template's own real output is the setting background gradient.
 // Never review a user background, photo, or covered full-bleed setting.
 if(input.originalScene.backgroundType==='solid'&&!input.originalScene.backgroundImage&&!input.originalScene.backgroundGradient&&
    scene.backgroundType==='gradient'&&!hasVisiblePulsePhoto(scene)&&!scene.elements.some(e=>!e.hidden&&e.fullBleed)&&
    logged(scene,input,'scene-template setting gradient applied (')){
  const g=scene.backgroundGradient;
  const stops=g?.match(/^linear-gradient\(135deg, (#[0-9a-f]{6}) 0%, (#[0-9a-f]{6}) 140%\)$/i);
  if(stops&&input.appliedLog.includes(tag(scene,input)+`scene-template setting gradient applied (${g})`)){
   const angles=[45,90,135,180];
   add('scene-template','setting',{kind:'setting-gradient',gradient:g,colors:[stops[1],stops[2]],visibleLayers:scene.elements.filter(e=>!e.hidden).map(e=>({id:e.id,type:e.type,frame:[e.x,e.y,e.width,e.height]}))},
    {angle:angles},raw=>{
     const c=exact(raw,['angle']);if(!c||typeof c.angle!=='number'||!angles.includes(c.angle))return unchanged(scene,'invalid setting angle correction');
     const gradient=`linear-gradient(${c.angle}deg, ${stops[1]} 0%, ${stops[2]} 140%)`;
     return gradient===g?unchanged(scene,'no change'):{scene:{...scene,backgroundGradient:gradient},applied:true,reason:'Qwen adjusted the actual visible Scene Template setting gradient'};
    });
  }
 }
 // AssetVault review is restricted to already-bound icon/shape assets and
 // exact semantic alternatives in the same approved catalog. No photo is
 // replaced, added, hidden, re-cropped, or sent to the local model.
 if(!hasVisiblePulsePhoto(scene)&&!hasVisiblePulsePhoto(input.originalScene)){
  for(const e of scene.elements){
   if(!owned(scene,input,e,'-directed-')||!e.label.startsWith('AssetVault · ')||!['vector-icon','graphic-shape'].includes(e.type))continue;
   const name=e.label.slice('AssetVault · '.length);
   const termSet=canonicalTerms(name);
   const narration=new Set(canonicalTerms(scene.caption));
   if(!termSet.length||!termSet.every(t=>narration.has(t)))continue;
   const sameName=(asset:LibraryAsset)=>{
    const terms=canonicalTerms(asset.name);
    return terms.length===termSet.length&&termSet.every(t=>terms.includes(t));
   };
   const selector=(asset:LibraryAsset)=>e.type==='vector-icon'
    ? {lucideIconName:asset.elementTemplate.lucideIconName,glyphKind:asset.elementTemplate.glyphKind}
    : {graphicShapeKind:asset.elementTemplate.graphicShapeKind};
   const current=e.type==='vector-icon'?{lucideIconName:e.lucideIconName,glyphKind:e.glyphKind}:{graphicShapeKind:e.graphicShapeKind};
   const valid=input.assets.filter(a=>a.elementTemplate.type===e.type&&sameName(a)&&!a.elementTemplate.imageUrl&&!a.elementTemplate.vectorForge&&!a.elementTemplate.vectorGraphic&&
     Object.values(selector(a)).some(v=>typeof v==='string'&&v.length>0)&&input.assets.filter(x=>x.id===a.id).length===1);
   const original=valid.find(a=>a.name===name&&same(selector(a),current));
   const alternatives=valid.filter(a=>!same(selector(a),current)).slice(0,5);
   if(!original||!alternatives.length)continue;
   add('asset-vault',e.id,{kind:'approved-asset-alternative',layerId:e.id,selected:{id:original.id,name:original.name,geometry:current},alternatives:alternatives.map(a=>({id:a.id,name:a.name,geometry:selector(a)})),
      frame:[e.x,e.y,e.width,e.height]},
    {assetId:alternatives.map(a=>a.id)},raw=>{
     const c=exact(raw,['assetId']);const a=c&&alternatives.find(asset=>asset.id===c.assetId);
     if(!a)return unchanged(scene,'unapproved or unrelated asset correction');
     const update=selector(a);
     return replace(scene,e.id,{...update,label:`AssetVault · ${a.name}`},'Qwen selected an exact-narration, same-type approved AssetVault alternative');
    });
  }
 }
 return found;
}
export function prepareVisualEngineReviews(scene:Scene,input:VisualEngineReviewInput):EngineReviewRequest[]{return candidates(scene,input).map(c=>structuredClone(c.request));}
export function applyVisualEngineReview(scene:Scene,request:EngineReviewRequest,reply:EngineReviewReply,input:VisualEngineReviewInput):Review{
 if(reply.requestId!==request.requestId||reply.sceneId!==scene.id||reply.engine!==request.engine||request.sceneId!==scene.id)
  return unchanged(scene,'mismatched engine review identity');
 const candidate=candidates(scene,input).find(c=>same(c.request,request));
 if(!candidate)return unchanged(scene,'stale or unsupported visual engine review');
 return candidate.apply(reply.correction);
}
