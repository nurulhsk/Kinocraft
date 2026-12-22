import express from 'express';
import type {Request,Response} from 'express';
import {localAiGuard} from './localAiGuard';
import {limits,prepareOutput,runTool} from './engines/productionTools.mjs';
import {engineStatus} from './engines/registry.mjs';
export function registerProductionTools(app:express.Express){
 const guard=localAiGuard();let busy=false;
 app.get('/api/production/status',guard,async (_req,res)=>{
  const probe=async (cmd:string)=>{try{await runTool(cmd,['--version'],{timeout:5000});return true}catch{return false}};
  const [autoEditor,piper]=await Promise.all([probe(process.env.KINOCRAFT_AUTO_EDITOR||'auto-editor'),probe(process.env.KINOCRAFT_PIPER||'piper')]);
  res.json({engines:engineStatus(),autoEditor,piper,piperModelConfigured:Boolean(process.env.KINOCRAFT_PIPER_MODEL),busy});
 });
 const handler=(kind:string)=>async(req:Request,res:Response)=>{
  if(busy){res.status(409).json({error:'Another production tool is running'});return;}
  busy=true;const controller=new AbortController();const cancel=()=>{if(!res.writableFinished)controller.abort()};res.once('close',cancel);
  let result:Awaited<ReturnType<typeof prepareOutput>>|undefined;
  try{
   result=await prepareOutput(kind,req.body,{ext:req.query.ext,threshold:Number(req.query.threshold??0.04),margin:Number(req.query.margin??0.2)},controller.signal);
   if(controller.signal.aborted)return;
   await new Promise<void>((resolve,reject)=>res.download(result!.output,err=>err?reject(err):resolve()));
  }catch(e){if(!res.headersSent&&!res.destroyed)res.status(422).json({error:e instanceof Error?e.message:'Production tool failed'});else if(!res.writableEnded)res.destroy();}
  finally{res.removeListener('close',cancel);try{await result?.cleanup()}finally{busy=false}}
 };
 app.post('/api/production/cut',guard,express.raw({type:'application/octet-stream',limit:limits.video}),handler('cut'));
 app.post('/api/production/speech',guard,express.json({limit:'64kb'}),handler('speech'));
 app.post('/api/production/graphics',guard,express.json({limit:limits.graphics}),handler('graphics'));
}
