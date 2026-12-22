import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const candidates=['h264_nvenc','h264_qsv','h264_amf','h264_videotoolbox','libx264','libvpx-vp9'];
export function workerBudget(cores,freeBytes){
  if(!Number.isFinite(cores)||!Number.isFinite(freeBytes))return 1;
  // Measured headless-Chromium render page RSS is roughly 175-350MB at 1080p.
  // Budget 512MB per worker and keep 768MB free for the editor/FFmpeg/OS so a
  // typical 8GB machine can still run several frame workers in parallel.
  return Math.max(1,Math.min(4,Math.floor(cores/2),Math.floor((freeBytes-768*1024**2)/(512*1024**2))));
}
export async function probeHardware(execute=run){
  const ffmpeg=process.env.KINOCRAFT_FFMPEG||'ffmpeg';
  const options={windowsHide:true,timeout:5000,maxBuffer:1024*1024};
  const cores=os.availableParallelism?.()??os.cpus().length;
  const freeBytes=os.freemem();
  const result={platform:os.platform(),architecture:os.arch(),cores,totalBytes:os.totalmem(),freeBytes,recommendedWorkers:workerBudget(cores,freeBytes),gpus:[],gpuInventoryKnown:false,encoders:[],recommendedEncoder:'libx264',ffmpegAvailable:false};
  try{
    let names=[];
    if(os.platform()==='win32'){
      const {stdout}=await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command','Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name'],options); names=stdout.split(/\r?\n/);
    }else if(os.platform()==='linux'){
      const {stdout}=await execute('lspci',[],options); names=stdout.split(/\r?\n/).filter(x=>/VGA compatible controller|3D controller|Display controller/i.test(x));
    }else if(os.platform()==='darwin'){
      const {stdout}=await execute('system_profiler',['SPDisplaysDataType','-json'],options); names=(JSON.parse(stdout).SPDisplaysDataType??[]).map(x=>x.sppci_model);
    }
    result.gpus=names.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim().slice(0,200)).slice(0,16); result.gpuInventoryKnown=result.gpus.length>0;
  }catch{}
  try{
    const {stdout}=await execute(ffmpeg,['-hide_banner','-encoders'],options); result.ffmpegAvailable=true;
    const advertised=new Set(stdout.split(/\r?\n/).map(x=>x.trim().split(/\s+/)[1]));
    for(const name of candidates){
      if(!advertised.has(name)){result.encoders.push({name,status:'not-listed'});continue;}
      try{await execute(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s=128x128:r=30','-frames:v','2','-pix_fmt','yuv420p','-c:v',name,'-f','null','-'],options);result.encoders.push({name,status:'usable'});}catch{result.encoders.push({name,status:'probe-failed'});}
    }
  }catch{}
  return result;
}
let cached,expires=0,pending;
export function getHardwareCapabilities(){
  if(cached&&Date.now()<expires)return Promise.resolve(cached);
  if(!pending)pending=probeHardware().then(value=>{cached=value;expires=Date.now()+60000;return value;}).finally(()=>{pending=undefined;});
  return pending;
}
