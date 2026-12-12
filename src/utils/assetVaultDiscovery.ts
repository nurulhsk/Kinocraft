/** On-demand Wikimedia Commons CC0/Public Domain discovery. No stock assets bundled. */
export interface OpenAsset {id:string; title:string; preview:string; original:string; page:string; license:string; author:string}
const strip=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&(?:amp|quot|lt|gt|nbsp);/g,' ').trim();
export function isOpenLicense(name:string,usage:string):boolean {
  return /^(CC0(?:\s|[-\d])|Public domain(?:\s|$)|PD-)/i.test(name.trim()) || /\bCC0\b/i.test(usage);
}
export async function searchOpenAssets(query:string,signal?:AbortSignal):Promise<OpenAsset[]> {
 const q=query.trim().slice(0,120);if(q.length<2)return [];
 const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:`filetype:bitmap ${q}`,gsrnamespace:'6',gsrlimit:'24',prop:'imageinfo',iiprop:'url|extmetadata|size',iiurlwidth:'420',format:'json',origin:'*'});
 const response=await fetch(`https://commons.wikimedia.org/w/api.php?${params}`,{signal});
 if(!response.ok)throw Error('Online search unavailable. Check your internet connection.');
 const json=await response.json();const pages=Object.values(json?.query?.pages??{}) as any[];
 return pages.flatMap((page):OpenAsset[]=>{
  const i=page.imageinfo?.[0];const m=i?.extmetadata??{};const license=strip(m.LicenseShortName?.value??'');
  const usage=strip(m.UsageTerms?.value??'');
  if(!isOpenLicense(license,usage)||!i?.thumburl||!i?.url||!i?.descriptionurl||i.width<800||i.height<500)return [];
  if(!/^https:\/\//.test(i.url)||!/^https:\/\//.test(i.thumburl))return [];
  return [{id:String(page.pageid),title:String(page.title).replace(/^File:/,''),preview:i.thumburl,original:i.url,page:i.descriptionurl,license,author:strip(m.Artist?.value??'')}];
 });
}
