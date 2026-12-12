import os from 'node:os';
import {renderWorkerLimit} from './renderResourceBudget.mjs';
import type {Browser,Page} from 'playwright';
import type {LayoutRenderPayload} from './src/components/OfflineStage';

/** One or more isolated Chromium pages per export; FFmpeg remains the encoder. */
export class LayoutFrameRenderer {
  private constructor(private browser:Browser,private pages:Page[],private width:number,private height:number){}
  get concurrency(){return this.pages.length;}
  static async create(origin:string,input:LayoutRenderPayload,width:number,height:number){
    const size=input?.logicalSize;
    if(!size||!Number.isInteger(size.width)||!Number.isInteger(size.height)||size.width<32||size.height<32||size.width>4096||size.height>4096||size.width*height!==size.height*width||!Array.isArray(input.fonts)||!Array.isArray(input.images)||!Array.isArray(input.project?.scenes)||!input.project.scenes.length)throw Error('Invalid shared layout render payload');
    const {chromium}=await import('playwright');
    let browser:Browser;
    try{browser=await chromium.launch({headless:true, executablePath:process.env.KINOCRAFT_CHROMIUM_PATH||undefined,timeout:30000});}
    catch(error){throw Error('Chromium could not start. Run npm run install:renderer, or set KINOCRAFT_CHROMIUM_PATH to a compatible local browser. '+String(error));}
    try{
      const openPage=async()=>{
      const page=await browser.newPage({viewport:size,deviceScaleFactor:width/size.width, reducedMotion:'no-preference',serviceWorkers:'block'});
      try{
      page.setDefaultTimeout(30000);
      // No editor storage or API access in the isolated render page.
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        return url.origin===origin && !url.pathname.startsWith('/api/') && url.pathname!=='/api' ? route.continue() : route.abort();
      });
      await page.goto(`${origin}/?kinocraft-render=1`,{waitUntil:'load',timeout:60000});
      await page.waitForFunction(()=>Boolean((window as any).kinocraftOfflineStage));
      await bounded(page.evaluate(async payload=>{await (window as any).kinocraftOfflineStage.init(payload);},input),60000);
      return page;
      }catch(e){await page.context().close().catch(()=>{});throw e;}
      };
      const pages=[await openPage()];
      // Opt-in until real Chromium pixel parity is verified.
      const payloadBytes=Buffer.byteLength(JSON.stringify(input));
      const budget=process.env.KINOCRAFT_PARALLEL_RENDER==='1' ? renderWorkerLimit({cores:os.availableParallelism?.()??os.cpus().length,freeBytes:os.freemem(),width,height,payloadBytes}) : 1;
      for(let i=1;i<budget;i++){
        if(os.freemem()<1024**3+768*1024**2)break;
        try{pages.push(await openPage());}catch{break;}
      }
      return new LayoutFrameRenderer(browser,pages,width,height);
    }catch(e){await browser.close().catch(()=>{});throw e;}
  }
  async frame(time:number,worker=0){
    const page=this.pages[worker];
    if(!page)throw Error('Invalid render worker');
    const bytes=await bounded(page.evaluate(async t=>{await (window as any).kinocraftOfflineStage.frame(t);},time),45000).then(()=>page.screenshot({type:'png',scale:'device',timeout:30000}));
    if(bytes.readUInt32BE(16)!==this.width||bytes.readUInt32BE(20)!==this.height)throw Error('Shared renderer produced incorrect output dimensions');
    return bytes;
  }
  async patchColors(sceneIndex:number,patches:{id:string;color:string}[]){
    await Promise.all(this.pages.map(page=>bounded(page.evaluate(({sceneIndex,patches})=>(window as any).kinocraftOfflineStage.patchColors(sceneIndex,patches),{sceneIndex,patches}),30000)));
  }
  private closing?: Promise<void>;
  async dispose(){await (this.closing??=this.browser.close().catch(()=>{}));}
}

async function bounded<T>(work:Promise<T>,ms:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([work,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Shared layout renderer timed out. Check fonts and media, then retry.')),ms);})]);}
  finally{if(timer)clearTimeout(timer);}
}
