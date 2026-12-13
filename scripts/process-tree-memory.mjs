import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export function startTreeMonitor(root=process.pid,interval=1000){
 let peak=0,samples=0,pending,error;const names=new Set();
 async function sample(){
  const win=process.platform==='win32';
  const {stdout}=await exec(win?'powershell.exe':'ps',win?['-NoProfile','-NonInteractive','-Command','Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,Name | ConvertTo-Json -Compress']:['-eo','pid=,ppid=,rss=,comm='],{timeout:15000,maxBuffer:16*1024*1024,windowsHide:true});
  const rows=win?[JSON.parse(stdout)].flat().map(p=>[Number(p.ProcessId),Number(p.ParentProcessId),Number(p.WorkingSetSize),p.Name]):stdout.trim().split('\n').map(l=>{const [pid,ppid,rss,...name]=l.trim().split(/\s+/);return [+pid,+ppid,+rss*1024,name.join(' ')];});
  const ids=new Set([root]);let changed=true;while(changed){changed=false;for(const [pid,ppid] of rows)if(ids.has(ppid)&&!ids.has(pid)){ids.add(pid);changed=true;}}
  let total=0;for(const [pid,,rss,name] of rows)if(ids.has(pid)){if(!Number.isFinite(rss))throw Error('Invalid process memory sample');total+=rss;names.add(name);}
  if(total<=0)throw Error('Process tree missing');peak=Math.max(peak,total);samples++;
 }
 const tick=()=>{if(!pending)pending=sample().catch(e=>{error=e;}).finally(()=>{pending=undefined;});};
 tick();const timer=setInterval(tick,interval);timer.unref();
 return {async stop(){clearInterval(timer);await pending;if(error)throw error;if(!samples)throw Error('No process memory samples');return {peakTreeRssBytes:peak,samples,processNames:[...names].sort()};}};
}
