import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const base=resolve(process.env.KINOCRAFT_RENDER_TEMP || '.render-temp');
await mkdir(base,{recursive:true});
const temp=await mkdtemp(join(base,'graphics-'));
try {
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL('./render-worker.mjs',import.meta.url)),...process.argv.slice(2)],{stdio:'inherit',env:{...process.env,TEMP:temp,TMP:temp,TMPDIR:temp}});
  child.once('error',reject);
  child.once('exit',(code,signal)=>resolve(code??1));
 });
 process.exitCode=code;
} finally {await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
