import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateComposition} from './composition/contract.mjs';
export const limits={video:100*1024*1024,text:12000,graphics:1024*1024};
/** @param {string} executable @param {string[]} args @param {{cwd?:string,timeout?:number,input?:string,signal?:AbortSignal}} [options] */
export function runTool(executable,args,{cwd,timeout=600000,input,signal}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(Error('Cancelled'));return;}
  const child=spawn(executable,args,{cwd,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let log='',failure;const append=b=>{log=(log+b.toString()).slice(-5000)};
  child.stdout.on('data',append);child.stderr.on('data',append);child.stdin.on('error',()=>{});
  const stop=reason=>{failure=reason;child.kill()};const abort=()=>stop('Cancelled');
  const timer=setTimeout(()=>stop('Engine timed out'),timeout);signal?.addEventListener('abort',abort,{once:true});
  const clean=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort)};
  child.once('error',e=>{clean();reject(e)});child.once('close',code=>{clean();if(failure||code!==0)reject(Error(failure||`Engine exited ${code}: ${log}`));else resolve(log)});
  child.stdin.end(input);
 });
}
export function cutArgs(input,output,threshold,margin){
 if(!Number.isFinite(threshold)||threshold<0.001||threshold>1||!Number.isFinite(margin)||margin<0||margin>5)throw Error('Invalid cut settings');
 return [input,'--edit',`audio:threshold=${threshold}`,'--margin',`${margin}s`,'--output',output];
}
export function speechInput(text){if(typeof text!=='string'||!text.trim()||text.length>limits.text||text.includes('\0'))throw Error('Invalid narration text');return text.trim()+'\n'}
/** @param {string} kind @param {any} body @param {{ext?:unknown,threshold?:number,margin?:number}} [options] @param {AbortSignal} [signal] */
export async function prepareOutput(kind,body,options={},signal){
 const dir=await mkdtemp(join(tmpdir(),'kinocraft-tools-'));const cleanup=()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 try{
  let output;
  if(kind==='cut'){
   if(!Buffer.isBuffer(body)||!body.length||body.length>limits.video)throw Error('Invalid video upload');
   const ext=options.ext;if(!['mp4','mov','mkv','webm'].includes(ext))throw Error('Unsupported video extension');
   const input=join(dir,'input.'+ext);output=join(dir,'edited.mp4');const args=cutArgs(input,output,options.threshold??0.04,options.margin??0.2);await writeFile(input,body);await runTool(process.env.KINOCRAFT_AUTO_EDITOR||'auto-editor',args,{signal});
  }else if(kind==='speech'){
   const input=speechInput(body?.text);const model=process.env.KINOCRAFT_PIPER_MODEL;if(!model)throw Error('Set KINOCRAFT_PIPER_MODEL in .env first');await stat(model);output=join(dir,'narration.wav');await runTool(process.env.KINOCRAFT_PIPER||'piper',['--model',resolve(model),'--output_file',output],{input,signal});
  }else if(kind==='graphics'){
   const spec=validateComposition(body);const input=join(dir,'composition.json');output=join(dir,'graphics.mp4');await writeFile(input,JSON.stringify(spec));await runTool(process.execPath,[fileURLToPath(new URL('./composition/render.mjs',import.meta.url)),input,output],{signal,timeout:900000});
  }else throw Error('Unknown tool');
  const info=await stat(output);if(!info.isFile()||info.size===0)throw Error('Engine produced no output');return {output,cleanup};
 }catch(e){await cleanup();throw e}
}
