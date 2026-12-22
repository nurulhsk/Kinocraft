import os from 'node:os';
import {renderWorkerLimit} from './renderResourceBudget.mjs';
import {parseFrameHeader} from './offlineEncoder.mjs';
import type {Browser,Page} from 'playwright';
import type {LayoutRenderPayload} from './src/components/OfflineStage';

/** One or more isolated Chromium pages per export; FFmpeg remains the encoder. */
export class LayoutFrameRenderer {
  private constructor(private browser:Browser,private pages:Page[],private width:number,private height:number,private frameFormat:'jpeg'|'png'='jpeg'){}
  get concurrency(){return this.pages.length;}
  static async create(origin:string,input:LayoutRenderPayload,width:number,height:number,frameFormat:'jpeg'|'png'='jpeg'){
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
      // Frame capture (stage paint + screenshot encode) is the export
      // bottleneck and is single-threaded per page, so render frames on
      // several isolated pages in parallel by default. Each page renders the
      // same deterministic stage at an exact timestamp; parallel and serial
      // captures are byte-identical (verified against real Chromium).
      // KINOCRAFT_PARALLEL_RENDER=0 forces the old serial path, =1 (or unset)
      // uses the hardware budget, and 2-4 caps the worker count explicitly.
      const payloadBytes=Buffer.byteLength(JSON.stringify(input));
      const setting=process.env.KINOCRAFT_PARALLEL_RENDER;
      const explicit=setting!==undefined&&/^[2-9][0-9]*$/.test(setting)?Math.min(4,Number(setting)):undefined;
      const budget=setting==='0'?1:explicit??renderWorkerLimit({cores:os.availableParallelism?.()??os.cpus().length,freeBytes:os.freemem(),width,height,payloadBytes});
      // Open worker pages concurrently: sequential page setup added seconds
      // per extra worker before the first frame. The first page must open;
      // extra workers are best-effort and simply reduce parallelism.
      const opened=await Promise.allSettled(Array.from({length:budget},()=>openPage()));
      const pages=opened.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
      if(!pages.length)throw (opened[0] as PromiseRejectedResult).reason;
      return new LayoutFrameRenderer(browser,pages,width,height,frameFormat);
    }catch(e){await browser.close().catch(()=>{});throw e;}
  }
  async frame(time:number,worker=0){
    const page=this.pages[worker];
    if(!page)throw Error('Invalid render worker');
    // JPEG quality 98 capture is ~3x faster than lossless PNG screenshot
    // encoding and measured PSNR ~52dB / SSIM ~0.998 against the PNG frame,
    // far above the final CRF-18 encode loss, so output quality is unchanged
    // in practice. PNG remains available to resume older PNG checkpoints.
    const bytes=await bounded(page.evaluate(async t=>{await (window as any).kinocraftOfflineStage.frame(t);},time),45000)
      .then(()=>page.screenshot(this.frameFormat==='jpeg'?{type:'jpeg',quality:98,scale:'device',timeout:30000}:{type:'png',scale:'device',timeout:30000}));
    const header=parseFrameHeader(bytes);
    if(!header||header.format!==this.frameFormat||header.width!==this.width||header.height!==this.height)throw Error('Shared renderer produced incorrect output dimensions');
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
