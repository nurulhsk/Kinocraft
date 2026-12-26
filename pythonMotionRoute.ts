import express from 'express';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const MAX_INPUT=384*1024,MAX_OUTPUT=6*1024*1024;
/** The same Python module serving the hosted function also executes
 * locally. A missing interpreter is an explicit error, not silent legacy
 * motion fallback. No temporary files, network or ML dependencies. */
export function registerPythonMotion(app:express.Express){
 app.post('/motion-compose',express.raw({type:'application/json',limit:MAX_INPUT}),async(req,res)=>{
  if(!Buffer.isBuffer(req.body)||!req.body.length){res.status(400).json({error:'Motion source required.'});return;}
  const cmd=process.env.PULSECUT_PYTHON||(process.platform==='win32'?'python':'python3');
  const script=fileURLToPath(new URL('./api/pulse-motion.py',import.meta.url));
  try{
   const result=await new Promise<Buffer>((resolve,reject)=>{
    const child=spawn(cmd,[script],{shell:false,windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'}});
    let size=0;const parts:Buffer[]=[];let finished=false;
    const disconnected=()=>{if(!res.writableEnded)child.kill();};
    res.once('close',disconnected);
    const done=(error?:Error)=>{if(finished)return;finished=true;clearTimeout(timer);res.removeListener('close',disconnected);error?reject(error):resolve(Buffer.concat(parts));};
    const timer=setTimeout(()=>{child.kill();done(new Error('Python motion composer timed out.'));},30000);
    child.stdout.on('data',(b:Buffer)=>{size+=b.length;if(size>MAX_OUTPUT){child.kill();done(new Error('Motion result exceeds size limit.'));}else parts.push(b);});
    child.stderr.resume(); // do not log private narration
    child.once('error',()=>done(new Error('Local Python is unavailable. Install Python 3 or set PULSECUT_PYTHON.')));
    child.once('close',c=>done(c===0?undefined:new Error('Python motion composer rejected the source or could not complete.')));
    child.stdin.on('error',()=>{child.kill();done(new Error('Python did not accept the motion source.'));});
    child.stdin.end(req.body);
   });
   if(!res.destroyed)res.set('Cache-Control','no-store').type('application/json').send(result);
  }catch(error){if(!res.destroyed)res.status(503).json({error:error instanceof Error?error.message:'Python motion composer unavailable.'});}
 });
}
