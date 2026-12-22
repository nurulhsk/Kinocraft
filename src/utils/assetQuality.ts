import type { LibraryAsset } from '../types/studio';
export interface AssetQualityIssue { index:number; id:string; code:string }
const categories=new Set(['Icons','Graphics','Data Blocks','Text','UI Mockups','Diagrams','Visuals','Motion']);
const nonblank=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0;
/** Read-only structural audit; does not fetch media or remove assets. */
export function inspectAssetCatalog(assets:readonly LibraryAsset[]):AssetQualityIssue[]{
 const issues:AssetQualityIssue[]=[];const ids=new Set<string>();
 assets.forEach((a,index)=>{
 const report=(code:string)=>issues.push({index,id:typeof a.id==='string'?a.id:'',code});
 if(!nonblank(a.id))report('missing-id');else if(ids.has(a.id))report('duplicate-id');else ids.add(a.id);
 if(!nonblank(a.name)||!nonblank(a.description)||!nonblank(a.industry))report('incomplete-metadata');
 if(!categories.has(a.category))report('unknown-category');
 if(!Array.isArray(a.tags)||!a.tags.length||a.tags.some(t=>!nonblank(t)))report('invalid-tags');
 const e=a.elementTemplate;
 if(!e||!nonblank(e.type)){report('missing-template');return;}
 if(!Number.isFinite(e.width)||e.width<=0||!Number.isFinite(e.height)||e.height<=0)report('invalid-dimensions');
 if(e.type==='image'&&!nonblank(e.imageUrl)&&!e.vectorForge)report('missing-image-source');
 if(e.type==='animated-graphic'&&!nonblank(e.graphicKind))report('missing-graphic-kind');
 if(!a.isCustom&&a.category==='Icons'&&e.type!=='vector-icon')report('icon-category-mismatch');
 });return issues;
}
