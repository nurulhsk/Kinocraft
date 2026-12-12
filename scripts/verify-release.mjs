import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const windows=process.platform==='win32';
const steps=[['Node','node',['--version']],['FFmpeg','ffmpeg',['-version']],['FFprobe','ffprobe',['-version']],['Full verification','npm',['run','verify']],['Encoder benchmark','npm',['run','benchmark:render']],['Dependency audit','npm',['audit','--audit-level=high']]];
const results=[];
for(const [name,command,args] of steps){
 console.log(`\n=== ${name} ===`);
 const r=spawnSync(command,args,{stdio:'inherit',shell:windows&&command==='npm',timeout:30*60*1000});
 results.push({name,status:r.status,signal:r.signal,error:r.error?.message??null,passed:r.status===0&&!r.error});
 if(!results.at(-1).passed) console.error(`${name}: failed or blocked`);
}
const passed=results.every(r=>r.passed);
writeFileSync('P14-LOCAL-VERIFICATION.json',JSON.stringify({platform:process.platform,date:new Date().toISOString(),automatedGatesPassed:passed,productionCertified:false,manualGatesPending:['Windows workflow','Browser preview/export parity','Long-form audio/video export','Recovery and live security','License review'],results},null,2));
process.exitCode=passed?0:1;
