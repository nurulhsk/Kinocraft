import type {VectorGraphic} from './vectorForge';
import {createVectorSvgFile,type VectorExportOptions} from './vectorForgeSvgExport';

export const VECTOR_PNG_MAX_PIXELS=16_777_216;
const MAX_EDGE=8192;
const TIMEOUT_MS=12_000;
export type VectorPngFile={blob:Blob;filename:string;width:number;height:number};
type BrowserApi={
 createCanvas():HTMLCanvasElement;
 createImage():HTMLImageElement;
 createObjectURL(blob:Blob):string;
 revokeObjectURL(url:string):void;
};

const browserApi=():BrowserApi=>({
 createCanvas:()=>document.createElement('canvas'),
 createImage:()=>new Image(),
 createObjectURL:blob=>URL.createObjectURL(blob),
 revokeObjectURL:url=>URL.revokeObjectURL(url),
});

export function assertVectorPngDimensions(width:number,height:number):void{
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MAX_EDGE||height>MAX_EDGE)
  throw Error('PNG size must be between 1 and 8192 pixels on each side.');
 if(width*height>VECTOR_PNG_MAX_PIXELS)
  throw Error('PNG exceeds the 16.8 megapixel limit. Reduce the long edge or use SVG for larger output.');
}

function cancelled(){return new DOMException('PNG export cancelled.','AbortError');}
function waitFor<T>(operation:(resolve:(value:T)=>void,reject:(reason:Error)=>void)=>void|(()=>void),
 signal:AbortSignal|undefined,message:string):Promise<T>{
 if(signal?.aborted)return Promise.reject(cancelled());
 return new Promise<T>((resolve,reject)=>{
  let done=false,cleanup:(()=>void)|void;
  const finish=(fn:()=>void)=>{
   if(done)return;
   done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
   if(cleanup)cleanup();fn();
  };
  const abort=()=>finish(()=>reject(cancelled()));
  const timer=setTimeout(()=>finish(()=>reject(Error(message))),TIMEOUT_MS);
  signal?.addEventListener('abort',abort,{once:true});
  try{
   cleanup=operation(value=>finish(()=>resolve(value)),error=>finish(()=>reject(error)));
   if(done&&cleanup)cleanup();
  }catch(error){
   finish(()=>reject(error instanceof Error?error:Error(message)));
  }
 });
}
function loadLocalSvg(image:HTMLImageElement,url:string,signal?:AbortSignal):Promise<HTMLImageElement>{
 return waitFor<HTMLImageElement>((resolve,reject)=>{
  image.onload=()=>resolve(image);
  image.onerror=()=>reject(Error('The browser could not decode this drawing as an image. SVG download is still available.'));
  image.src=url;
  return ()=>{image.onload=null;image.onerror=null;};
 },signal,'The browser took too long to decode this drawing. Try a smaller export.');
}
function encodeCanvas(canvas:HTMLCanvasElement,signal?:AbortSignal):Promise<Blob>{
 return waitFor<Blob>((resolve,reject)=>{
  canvas.toBlob(blob=>{
   if(!blob||blob.size===0||blob.type!=='image/png')
    reject(Error('The browser could not encode a PNG. Try a smaller export or download SVG instead.'));
   else resolve(blob);
  },'image/png');
 },signal,'PNG encoding took too long. Try a smaller export.');
}

/** Serializes this drawing itself; accepts neither imported SVG markup nor remote image URLs. */
export async function rasterizeVectorPng(graphic:VectorGraphic,options:VectorExportOptions,signal?:AbortSignal,api?:BrowserApi):Promise<VectorPngFile>{
 if(signal?.aborted)throw cancelled();
 const file=createVectorSvgFile(graphic,options);
 assertVectorPngDimensions(file.width,file.height);
 const runtime=api??browserApi();
 const url=runtime.createObjectURL(new Blob([file.svg],{type:'image/svg+xml;charset=utf-8'}));
 let canvas:HTMLCanvasElement|undefined;
 let image:HTMLImageElement|undefined;
 try{
  image=runtime.createImage();
  await loadLocalSvg(image,url,signal);
  if(signal?.aborted)throw cancelled();
  if(image.naturalWidth!==file.width||image.naturalHeight!==file.height)
   throw Error('Decoded SVG size did not match the requested PNG dimensions.');
  canvas=runtime.createCanvas();
  canvas.width=file.width;canvas.height=file.height;
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)throw Error('This browser could not allocate a PNG canvas. Try a smaller size.');
  ctx.clearRect(0,0,file.width,file.height);
  try{ctx.drawImage(image,0,0,file.width,file.height);}
  catch{throw Error('The browser could not draw the SVG to the PNG canvas. SVG download is still available.');}
  const blob=await encodeCanvas(canvas,signal);
  return {blob,filename:file.filename.replace(/\.svg$/i,'')+'.png',width:file.width,height:file.height};
 }finally{
  try{if(image)image.removeAttribute('src');}
  finally{try{runtime.revokeObjectURL(url);}
   finally{if(canvas){canvas.width=0;canvas.height=0;}}}
 }
}
