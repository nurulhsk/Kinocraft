import type {AspectRatio,VideoProject} from '../types/studio';
import {isCustomCaptionFont,listCaptionFonts} from './captionFonts';

const encode=(bytes:ArrayBuffer)=>{const a=new Uint8Array(bytes);let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);};
/** Use the visible layout's CSS scale, not the output's pixel dimensions. */
export function layoutLogicalSize(ratio:AspectRatio,referenceWidth:number){
  const [x,y]=ratio.split(':').map(Number);
  const n=Math.max(1,Math.round(referenceWidth/x));
  return {width:n*x,height:n*y};
}
export async function makeLayoutExportPayload(project:VideoProject,ratio:AspectRatio,signal?:AbortSignal){
  const stage=document.querySelector<HTMLElement>('[data-testid="video-stage"]');
  const width=stage?.dataset.aspectRatio===ratio ? stage.getBoundingClientRect().width : 0;
  const defaults:Record<AspectRatio,number>={'16:9':780,'9:16':292.5,'1:1':490,'4:5':408};
  const logicalSize=layoutLogicalSize(ratio,width||defaults[ratio]);
  const copy=structuredClone(project);copy.aspectRatio=ratio;
  // Transfer only visual blob assets, not voiceover/music; audio is streamed separately.
  const urls=new Map<string,string>();
  const images:{key:string;data:string}[]=[];
  let transferredBytes=0;
  async function portable(url:string|undefined){
    if(!url?.startsWith('blob:'))return url;
    const cached=urls.get(url);if(cached)return cached;
    signal?.throwIfAborted();const res=await fetch(url,{signal});if(!res.ok)throw Error('Missing project image');
    const blob=await res.blob();
    transferredBytes+=blob.size;if(transferredBytes>80*1024*1024)throw Error('Local visual media exceeds the shared renderer transfer limit (80 MB). Reduce imported image sizes and retry.');
    const data=`data:${blob.type||'application/octet-stream'};base64,${encode(await blob.arrayBuffer())}`;
    // Keep original references in project data; transmit each visual blob once.
    urls.set(url,url);images.push({key:url,data});return url;
  }
  for(const scene of copy.scenes){
    if(scene.backgroundImage)scene.backgroundImage=await portable(scene.backgroundImage);
    for(const el of scene.elements)if(!el.hidden&&el.imageUrl)el.imageUrl=await portable(el.imageUrl);
  }
  const ids=new Set<string>();
  if(copy.showCaptions&&isCustomCaptionFont(copy.captionStyle?.fontFamily))ids.add(copy.captionStyle.fontFamily);
  for(const scene of copy.scenes)for(const el of scene.elements)if(!el.hidden&&isCustomCaptionFont(el.fontFamily))ids.add(el.fontFamily);
  const fonts=ids.size?(await listCaptionFonts()).filter(f=>ids.has(f.id)).map(f=>({id:f.id,data:encode(f.bytes)})):[];
  if(fonts.length!==ids.size)throw Error('Required custom fonts are missing');
  signal?.throwIfAborted();
  return {project:copy,logicalSize,fonts,images};
}
