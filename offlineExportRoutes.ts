import {reviewSceneCandidates} from './pulseSceneRepair.mjs';
import {createDisposalGate} from './renderResourceBudget.mjs';
import { sampleFrame, inspectRenderedFrame, planSceneSamples } from './pulseFrameInspection.mjs';
import express from 'express';
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { ExportCheckpoint } from './exportCheckpoint.mjs';
import { homedir } from 'node:os';
import { createServer } from 'node:net';
import { mkdir, readdir, lstat, readFile, writeFile, realpath } from 'node:fs/promises';
import { stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { OfflineEncoder } from './offlineEncoder.mjs';
import { LayoutFrameRenderer } from './layoutFrameRenderer';
import { renderLayoutBatch, validateLayoutBatch } from './layoutFrameBatch.mjs';

export function registerOfflineExport(app: express.Express) {
  const router = express.Router();
  // Opt-in external-frame recovery. A machine-local TCP lease is released by the OS on process death.
  let root=join(homedir(),'.kinocraft','export-checkpoints');
  let lease: ReturnType<typeof createServer> | undefined;
  let leasePending: Promise<void> | undefined;
  const acquire=()=>leasePending??=(async()=>{
    const socket=createServer(c=>c.destroy());
    await new Promise<void>((resolve,reject)=>{socket.once('error',reject);socket.listen(47839,'127.0.0.1',()=>resolve());});
    lease=socket;lease.unref();
    // Canonicalize the OS-provided home first (Windows may expand short names or junctions).
    const canonicalHome=await realpath(homedir());
    const parent=join(canonicalHome,'.kinocraft');
    for(const dir of [parent,join(parent,'export-checkpoints')]){
      await mkdir(dir,{recursive:true,mode:0o700});
      const st=await lstat(dir);
      if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe recovery root');
    }
    root=await realpath(join(parent,'export-checkpoints'));
  })().catch(e=>{lease?.close();lease=undefined;leasePending=undefined;throw e;});
  const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
  const validId=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
  const tokenFor=(req:express.Request)=>{const t=req.get('x-export-token')??'';if(!/^[0-9a-f]{64}$/.test(t))throw Error('Recovery authorization required');return t;};
  const authorize=async(req:express.Request,id:string)=>{
    if(!validId(id))throw Error('Invalid recovery identity');
    const dir=join(root,id),p=join(dir,'owner');
    const d=await lstat(dir),f=await lstat(p);
    if(!d.isDirectory()||d.isSymbolicLink()||!f.isFile()||f.isSymbolicLink()||f.size!==64)throw Error('Invalid recovery ownership');
    const expected=await readFile(p,'utf8');
    if(!/^[0-9a-f]{64}$/.test(expected)||!timingSafeEqual(Buffer.from(expected),Buffer.from(tokenHash(tokenFor(req)))))throw Error('Recovery authorization failed');
  };
  // Reserve the full per-session quota; cap retained sessions at four (8 GiB of payload).
  const reserve=async()=>{
    const entries=await readdir(root,{withFileTypes:true});
    let count=0;
    for(const e of entries){
      if(!validId(e.name))continue;
      const p=join(root,e.name),st=await lstat(p);
      if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe recovery storage');
      if(!jobs.has(e.name)&&Date.now()-st.mtimeMs>24*60*60*1000){await rm(p,{recursive:true,force:true});continue;}
      count++;
    }
    if(count>=4)throw Error('Recovery storage quota reached');
  };
  const jobs = new Map<string, { encoder: OfflineEncoder; checkpoint?: ExportCheckpoint; touched: number; finishing?: boolean; renderer?: LayoutFrameRenderer; rendering?: boolean; samples?: Map<number,number>; inspection?: {index:number; sceneIndex?:number; flags:string[]}[] }>();
  const completed = new Map<string, {encoder: OfflineEncoder; file: string; size: number; expires: number; readers: number; recoverable?: boolean}>();
  const dropCompleted = async (id: string) => { const done=completed.get(id); if (!done || done.readers) return; completed.delete(id); await done.encoder.dispose(); };
  let creating: { id: string; cancelled: boolean; recoverable?: boolean } | null = null;
  const cancelled = new Map<string, number>();
  const disposal=createDisposalGate();
  let initializing=0;
  const drop = async (id: string) => { const job = jobs.get(id); jobs.delete(id); if(job) await disposal.run(()=>Promise.allSettled([job.encoder.dispose(),job.renderer?.dispose()])); };
  const sweep = setInterval(() => { for (const [id, job] of jobs) if (!job.finishing && !job.rendering && !job.encoder.busy && Date.now()-job.touched>3*60*1000) void drop(id).catch(console.error); for (const [id, done] of completed) if (!done.readers && done.expires < Date.now()) void dropCompleted(id).catch(console.error); for (const [id, time] of cancelled) if (Date.now()-time>60000) cancelled.delete(id); }, 60000); sweep.unref();
  router.use((req,res,next) => {
    const ip = req.socket.remoteAddress;
    const origin = req.get('origin');
    const host = req.get('host');
    // Local encoding only. Reject cross-origin requests and non-loopback connections.
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip ?? '') || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? '') || (origin && origin !== `http://${host}` && origin !== `https://${host}`) || req.get('sec-fetch-site') === 'cross-site') {res.status(403).json({error:'Offline encoding is available only on localhost'});return;}
    next();
  });
  router.post('/', express.json({limit:'4kb'}), async(req,res)=>{
    if(creating || jobs.size || disposal.busy || initializing) {res.status(409).json({error:'An export is already running'});return;}
    const id = typeof req.body?.id === 'string' && /^[a-f0-9-]{36}$/i.test(req.body.id) ? req.body.id : randomUUID();
    if (completed.has(id) || cancelled.has(id)) { res.status(409).json({error:'Export cancelled'}); return; }
    const pending = {id, cancelled: false, recoverable:req.body?.recoverable===true}; creating = pending;
    res.once('close', () => { if (!res.writableFinished) { pending.cancelled = true; void drop(id).catch(console.error); } });
    try {
      let checkpoint:ExportCheckpoint|undefined;
      if(req.body?.recoverable===true){
        if(!validId(id))throw Error('Invalid recovery identity');
        const token=tokenFor(req);
        await acquire();await reserve();
        checkpoint=await ExportCheckpoint.open(root,id,req.body);
        await writeFile(join(checkpoint.dir,'owner'),tokenHash(token),{flag:'wx',mode:0o600});
      }
      const encoder = await OfflineEncoder.create(req.body);
      if (pending.cancelled || res.destroyed) { await encoder.dispose(); if(!res.destroyed)res.status(409).json({error:'Export cancelled'}); return; }
      jobs.set(id, {encoder, checkpoint, touched:Date.now()}); res.json({id});
    } catch(e) { if (!res.destroyed) res.status(400).json({error:String(e)}); }
    finally { creating = null; }
  });
  router.use('/:id',async(req,res,next)=>{
    res.set('Cache-Control','no-store');
    const entry=jobs.get(req.params.id);
    if(!entry?.checkpoint && !completed.get(req.params.id)?.recoverable && !(creating?.id===req.params.id && creating.recoverable)){next();return;}
    try{await authorize(req,req.params.id);next();}catch{res.status(403).json({error:'Recovery authorization failed'});}
  });
  router.post('/:id/resume',async(req,res)=>{
    if(creating||jobs.size||completed.has(req.params.id)||disposal.busy||initializing){res.status(409).json({error:'An export is already running'});return;}
    const id=req.params.id;const pending={id,cancelled:false,recoverable:true};creating=pending;
    let encoder:OfflineEncoder|undefined;
    try{
      await acquire();
      try{await authorize(req,id);}catch{res.status(403).json({error:'Recovery authorization failed'});return;}
      if(Date.now()-(await lstat(join(root,id))).mtimeMs>24*60*60*1000)throw Error('Checkpoint expired');
      const checkpoint=await ExportCheckpoint.open(root,id);
      encoder=await OfflineEncoder.create(checkpoint.state.settings);
      await checkpoint.replay(encoder);
      if(pending.cancelled||res.destroyed)throw Error('Export cancelled');
      jobs.set(id,{encoder,checkpoint,touched:Date.now()});
      res.json({id,next:encoder.count,audioSamples:encoder.audioSamples});
    }catch{await encoder?.dispose();if(!res.destroyed)res.status(400).json({error:'Unable to resume checkpoint'});}
    finally{creating=null;}
  });
  function job(req:express.Request){const entry=jobs.get(req.params.id);if(!entry)throw new Error('Export session expired');entry.touched=Date.now();return entry.encoder;}
  const handle = (fn:(req:express.Request,res:express.Response)=>Promise<void>) => async(req:express.Request,res:express.Response)=>{try{await fn(req,res);}catch(e){if(!res.destroyed && !res.headersSent)res.status(400).json({error:e instanceof Error?e.message:String(e)});}};
  router.post('/:id/pause',handle(async(req,res)=>{
    const id=req.params.id;await acquire();await authorize(req,id);
    const active=jobs.get(id);if(active?.rendering||active?.finishing||active?.encoder.busy)throw Error('Export busy; retry after current batch');
    await drop(id);res.json({ok:true});
  }));
  router.post('/:id/discard',handle(async(req,res)=>{
    const id=req.params.id;await acquire();await authorize(req,id);
    const active=jobs.get(id);if(creating||active?.rendering||active?.finishing||active?.encoder.busy||completed.get(id)?.readers)throw Error('Export busy');
    const pending={id,cancelled:false,recoverable:true};creating=pending;
    try{await drop(id);await dropCompleted(id);await rm(join(root,id),{recursive:true,force:true});res.json({ok:true});}finally{creating=null;}
  }));
  router.put('/:id/audio', express.raw({type:'audio/wav',limit:'350mb'}),handle(async(req,res)=>{if(jobs.get(req.params.id)?.checkpoint)throw Error('Recoverable exports require PCM chunks');await job(req).setAudio(req.body);res.json({ok:true});}));
  router.put('/:id/audio-chunk/:offset', express.raw({type:'application/octet-stream',limit:'8mb'}),handle(async(req,res)=>{const encoder=job(req),entry=jobs.get(req.params.id)!;if(entry.checkpoint){if(entry.rendering||entry.finishing)throw Error('Export busy');entry.rendering=true;try{await entry.checkpoint.appendAudio(Number(req.params.offset),req.body);await encoder.appendAudio(Number(req.params.offset),req.body);}catch(e){await drop(req.params.id);throw e;}finally{entry.rendering=false;}}else await encoder.appendAudio(Number(req.params.offset),req.body);res.json({ok:true});}));
  router.post('/:id/heartbeat',handle(async(req,res)=>{job(req);res.json({ok:true});}));
  // The new path renders the same React/HTML/SVG stage as Edit Layout, locally.
  router.post('/:id/layout-init',express.json({limit:'128mb'}),handle(async(req,res)=>{
    const encoder=job(req);const entry=jobs.get(req.params.id)!;
    if(entry.checkpoint && req.body.repairGeneratedColors===true)throw Error('Recoverable layout exports do not support experimental color repair');
    if(entry.renderer||entry.rendering||entry.finishing||(!entry.checkpoint && encoder.count!==0))throw Error('Layout renderer already initialized');
    entry.rendering=true;
    const cleanup=()=>{if(!res.writableFinished)void drop(req.params.id).catch(console.error);};
    res.once('close',cleanup);
    let renderer:LayoutFrameRenderer|undefined;
    initializing++;
    try{
      if(entry.checkpoint){
        const fingerprint=createHash('sha256').update(JSON.stringify(req.body)).digest('hex');
        const file=join(entry.checkpoint.dir,'layout.sha256');
        try{await writeFile(file,fingerprint,{flag:'wx',mode:0o600});}
        catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;const st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size!==64||await readFile(file,'utf8')!==fingerprint)throw Error('Recovery layout snapshot differs');}
      }
      // A resumed checkpoint locks the encoder to its stored frame format.
      renderer=await LayoutFrameRenderer.create(`http://${req.get('host')}`,req.body,encoder.settings.width,encoder.settings.height,encoder.frameFormat??'jpeg');
      if(jobs.get(req.params.id)!==entry||res.destroyed){await renderer.dispose();throw Error('Export cancelled');}
      entry.samples=new Map(planSceneSamples(req.body.project.scenes,encoder.settings.fps,encoder.settings.frames).map(s=>[s.index,s.sceneIndex]));
      const repair=req.body.repairGeneratedColors===true ? await reviewSceneCandidates({scenes:req.body.project.scenes,samples:Array.from(entry.samples,([index,sceneIndex])=>({index,sceneIndex})),fps:encoder.settings.fps,renderer,inspect:inspectRenderedFrame,check:()=>{if(jobs.get(req.params.id)!==entry||res.destroyed)throw Error("Export cancelled");}}):null;
      entry.renderer=renderer;entry.touched=Date.now();res.json({ok:true,repair});
    }catch(e){await renderer?.dispose();await drop(req.params.id);throw e;}finally{initializing--;entry.rendering=false;res.removeListener('close',cleanup);}
  }));
  const layoutFrames=async(req:express.Request,res:express.Response)=>{
    const encoder=job(req);const entry=jobs.get(req.params.id)!;
    const start=Number(req.params.index),count=req.params.count===undefined?1:Number(req.params.count);
    if(!entry.renderer||entry.rendering||entry.finishing)throw Error('Unexpected shared layout frame sequence');
    validateLayoutBatch(start,count,encoder.count,encoder.settings.frames);
    entry.rendering=true;
    const cleanup=()=>{if(!res.writableFinished)void drop(req.params.id).catch(console.error);};
    const check=()=>{if(jobs.get(req.params.id)!==entry||res.destroyed)throw Error('Export cancelled');};
    res.once('close',cleanup);
    try{
      const checkpoint=entry.checkpoint;
      const next=await renderLayoutBatch({start,count,encoder,renderer:entry.renderer,check,persist:checkpoint?async(index:number,bytes:Buffer)=>checkpoint.append(index,bytes):undefined,inspect:async(index:number,bytes:Buffer)=>{
        if(entry.samples ? !entry.samples.has(index) : !sampleFrame(index,encoder.settings.frames))return;
        const sceneIndex=entry.samples?.get(index);
        try{const result=await inspectRenderedFrame(bytes);if(result.flags.length)(entry.inspection??=[]).push({index,sceneIndex,flags:result.flags});}
        catch{(entry.inspection??=[]).push({index,sceneIndex,flags:['inspection-unavailable']});}
      }});
      entry.touched=Date.now();res.json({ok:true,next,...(next===encoder.settings.frames?{inspection:entry.inspection??[],sampleCount:entry.samples?.size??0}:{})});
    }catch(e){await drop(req.params.id);throw e;}
    finally{entry.rendering=false;res.removeListener('close',cleanup);}
  };
  router.post('/:id/layout-frame/:index',handle(layoutFrames));
  router.post('/:id/layout-batch/:index/:count',handle(layoutFrames));
  router.put('/:id/frame/:index', express.raw({type:'image/png',limit:'16mb'}),handle(async(req,res)=>{const encoder=job(req);const entry=jobs.get(req.params.id)!;if(entry.renderer||entry.rendering)throw Error('Cannot mix layout-rendered and external frames');if(entry.checkpoint){if(entry.finishing)throw Error('Export busy');entry.rendering=true;try{await entry.checkpoint.append(Number(req.params.index),req.body);await encoder.addFrame(Number(req.params.index),req.body);}catch(e){await drop(req.params.id);throw e;}finally{entry.rendering=false;}}else await encoder.addFrame(Number(req.params.index),req.body);res.json({ok:true});}));
  router.post('/:id/finish',handle(async(req,res)=>{
    const encoder=job(req); const entry=jobs.get(req.params.id)!;
    if (entry.finishing || entry.rendering) throw new Error('Export already finishing or rendering');
    entry.finishing=true;
    const cleanup=()=>{void drop(req.params.id).catch(console.error);};
    res.once('close', cleanup);
    try {
      await entry.renderer?.dispose(); entry.renderer=undefined;
      const file=await encoder.finish(); const size=(await stat(file)).size;
      await rm(join(encoder.dir,'audio.wav'),{force:true}).catch(()=>{});
      if (res.destroyed || jobs.get(req.params.id)!==entry) { cleanup(); return; }
      // Transfer ownership before sending JSON. The actual video is streamed by a normal browser download.
      jobs.delete(req.params.id); res.removeListener('close', cleanup);
      completed.set(req.params.id,{encoder,file,size,expires:Date.now()+60*60*1000,readers:0,recoverable:!!entry.checkpoint});
      res.once('close',()=>{if(!res.writableFinished)void dropCompleted(req.params.id).catch(console.error);});
      res.json({size,downloadUrl:`/api/offline-export/${req.params.id}/download`});
    }
    catch(e) { cleanup(); throw e; }
  }));
  router.get('/:id/download',(req,res)=>{
    const done=completed.get(req.params.id);
    if(!done || done.expires<Date.now()){res.status(410).send('Export expired. Render the video again.');return;}
    done.readers++; let released=false;
    const release=()=>{if(!released){released=true;done.readers--;}};
    res.once('close',release);
    const requested=typeof req.query.filename==='string'?req.query.filename:'';
    const filename=/^[a-zA-Z0-9_-]{1,180}\.(mp4|webm)$/.test(requested)&&requested.endsWith(`.${done.encoder.settings.format}`)?requested:`video.${done.encoder.settings.format}`;
    res.set('Cache-Control','no-store');
    res.download(done.file,filename,{cacheControl:false},error=>{release();if(error&&!res.headersSent&&!res.destroyed)res.status(500).send('Unable to deliver encoded video');});
  });
  router.delete('/:id',handle(async(req,res)=>{if (/^[a-f0-9-]{36}$/i.test(req.params.id)) { cancelled.set(req.params.id,Date.now()); if (creating?.id===req.params.id) creating.cancelled=true; } const active=jobs.get(req.params.id);if(active?.checkpoint && active.rendering)throw Error('Export busy');await drop(req.params.id); await dropCompleted(req.params.id);res.json({ok:true});}));
  app.use('/api/offline-export',router);
}
