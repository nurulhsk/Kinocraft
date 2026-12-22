import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {createWriteStream} from 'node:fs';
import {startTreeMonitor} from './process-tree-memory.mjs';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { OfflineEncoder } from '../offlineEncoder.mjs';

const origin = 'http://127.0.0.1:43147';
const server = spawn(process.execPath, ['--import','tsx','server.ts','--production'], {
  env: {...process.env, PORT:'43147'}, stdio:'inherit', windowsHide:true
});
let browser, parityDir;
const budgetMiB=Number(process.env.KINOCRAFT_TREE_BUDGET_MIB||4096);
assert.ok(Number.isFinite(budgetMiB)&&budgetMiB>0,'Invalid memory budget');
const treeMonitor=startTreeMonitor();
const ids = [];
const api = async (path, options, status=200) => {
  const response = await fetch(origin+path, options);
  if(response.status!==status)assert.equal(response.status,status,await response.text());
  return response;
};
const json = (body) => ({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
try {
  let ready=false;
  for(let i=0;i<120;i++){
    if(server.exitCode!==null) throw Error('Production server exited');
    try { if((await fetch(origin+'/api/health')).ok){ready=true;break;} } catch {}
    await delay(500);
  }
  assert.ok(ready,'Production server readiness');
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  await page.getByTestId('video-stage').waitFor({timeout:60000});
  const nav=page.getByRole('navigation',{name:'Primary Studio Navigation'});
  for(const name of ['Projects','Templates','Library','Editor']){
    const button=nav.getByRole('button',{name,exact:true});
    await button.click();
    assert.equal(await button.getAttribute('aria-current'),'page');
  }
  await page.getByTestId('video-stage').waitFor();
  if(process.env.KINOCRAFT_EXTENDED==='1'){
    const strip=page.getByTestId('scene-strip');
    const duplicates=strip.getByRole('button',{name:/^Duplicate scene /});
    const before=await duplicates.count();
    await strip.getByRole('button',{name:'Add Scene',exact:true}).click();
    await duplicates.nth(before).waitFor();
    assert.equal(await duplicates.count(),before+1);
    await duplicates.last().click();
    await duplicates.nth(before+1).waitFor();
    assert.equal(await duplicates.count(),before+2);
    console.log('PASS interactive scene add and duplicate');
  }
  // Checkpoint storage contract across a real browser reload (not a simulated crash).
  const key='kinocraft:pulsecut:checkpoint:v1';
  const checkpoint={version:1,key:'p14-fixture',story:{groups:[]},batches:[{scenes:[]}]};
  await page.evaluate(({key,checkpoint})=>localStorage.setItem(key,JSON.stringify(checkpoint)),{key,checkpoint});
  await page.reload();
  await page.getByTestId('video-stage').waitFor();
  assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),checkpoint);
  await page.evaluate(key=>localStorage.removeItem(key),key);
  assert.deepEqual(errors,[]);
  console.log('PASS production editor navigation and browser storage reload');
  // Small phone viewport: controls must remain reachable while content scrolls.
  const phone=await browser.newPage({viewport:{width:320,height:480},isMobile:true,hasTouch:true});
  try {
    await phone.goto(origin);
    await phone.getByTestId('video-stage').waitFor({timeout:60000});
    await phone.getByRole('button',{name:'PulseCut voiceover',exact:true}).click();
    const body=phone.getByTestId('pulsecut-scroll-body');
    await body.waitFor();
    const dimensions=await body.evaluate(el=>({height:el.clientHeight,scrollHeight:el.scrollHeight}));
    assert.ok(dimensions.height>80 && dimensions.scrollHeight>dimensions.height,'PulseCut must have a usable overflowing scroll area');
    await body.hover();
    await phone.mouse.wheel(0,400);
    await phone.waitForFunction(()=>document.querySelector('[data-testid="pulsecut-scroll-body"]').scrollTop>0);
    await body.getByText('Scene generation options',{exact:true}).scrollIntoViewIfNeeded();
    const button=phone.getByTestId('pulsecut-build-scenes-btn');
    const bounds=await button.boundingBox();
    assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=480,'Build button must stay inside phone viewport');
    await phone.getByRole('button',{name:'Close PulseCut Studio'}).click();
    console.log('PASS PulseCut small-screen scrolling and fixed actions');
  } finally {await phone.close();}

  await api('/api/health',{headers:{Origin:'https://example.invalid'}},403);
  await api('/api/health',{headers:{'Sec-Fetch-Site':'cross-site'}},403);
  // Fetch may normalize Host; exercise the actual HTTP wire header.
  const hostileHostStatus=await new Promise((resolve,reject)=>{
    const req=request(origin+'/api/health',{headers:{Host:'example.invalid'}},res=>{
      res.resume();res.once('end',()=>resolve(res.statusCode));res.once('error',reject);
    });
    req.setTimeout(10000,()=>req.destroy(Error('Host policy request timed out')));
    req.once('error',reject);req.end();
  });
  assert.equal(hostileHostStatus,403,'Host rebinding request must be rejected');
  await api('/api/p14-unknown',{},404);
  await api('/api/offline-export',json({width:1,height:1,frames:1,fps:24,format:'mp4'}),400);
  const id=randomUUID();ids.push(id);
  await api('/api/offline-export',json({id,width:720,height:720,frames:24,fps:24,format:'mp4',audio:false}));
  await api('/api/offline-export/'+id+'/frame/1',{method:'PUT',headers:{'Content-Type':'image/png'},body:Buffer.alloc(24)},400);
  await api('/api/offline-export/'+id,{method:'DELETE'});
  await api('/api/offline-export/'+id+'/download',{},410);
  await api('/api/offline-export/'+id+'/heartbeat',{method:'POST'},400);
  console.log('PASS live request policy, invalid export and cancellation');
  if(process.env.KINOCRAFT_EXTENDED==='1'){
    const retry=randomUUID();ids.push(retry);
    const settings={width:720,height:720,frames:24,fps:24,format:'mp4',audio:false};
    const png=await sharp({create:{width:720,height:720,channels:3,background:'black'}}).png().toBuffer();
    const put={method:'PUT',headers:{'Content-Type':'image/png'},body:png};
    await api('/api/offline-export',json({...settings,id:retry}));
    await api('/api/offline-export/'+retry+'/frame/0',put);
    await api('/api/offline-export/'+retry+'/frame/0',put,400);
    await api('/api/offline-export/'+retry+'/finish',{method:'POST'},400);
    await api('/api/offline-export/'+retry,{method:'DELETE'});
    await api('/api/offline-export',json({...settings,id:retry}),409);
    const fresh=randomUUID();ids.push(fresh);
    // Cancellation can leave the disposal admission gate busy briefly.
    // Retry only the explicit transient busy response, with a bounded deadline.
    const deadline=Date.now()+15000;
    for(;;){
      const response=await fetch(origin+'/api/offline-export',json({...settings,id:fresh}));
      const body=await response.json();
      if(response.status===200){assert.equal(body.id,fresh);break;}
      assert.equal(response.status,409,JSON.stringify(body));
      assert.equal(body.error,'An export is already running');
      assert.ok(Date.now()<deadline,'Export admission remained busy after cancellation');
      await delay(100);
    }
    for(let i=0;i<24;i++)await api('/api/offline-export/'+fresh+'/frame/'+i,put);
    const receipt=await (await api('/api/offline-export/'+fresh+'/finish',{method:'POST'})).json();
    for(const name of ['..%2Fsecret.mp4','..%5Csecret.mp4','C%3A%5Csecret.mp4','evil.webm','%00.mp4','%0d%0aInjected.mp4','..%252Fsecret.mp4','%2Fetc%2Fpasswd','file.mp4%3Astream']){
      const response=await api(receipt.downloadUrl+'?filename='+name);
      assert.match(response.headers.get('content-disposition'),/video\.mp4/);
      await response.arrayBuffer();
    }
    await api('/api/offline-export/'+fresh,{method:'DELETE'});
    console.log('PASS interrupted export cancellation, fresh restart and unsafe filename fallback');
  }
  // Shared-stage pixel reference vs actual layout API encoded frame.
  const fixture={logicalSize:{width:720,height:720},fonts:[],images:[],project:{name:'P14 fixture',aspectRatio:'1:1',showCaptions:false,scenes:[{id:'s1',title:'Fixture',duration:1,caption:'',backgroundType:'solid',backgroundColor:'#336699',transition:'none',elements:[]}]}};
  if(process.env.KINOCRAFT_EXTENDED==='1'){
    const layer={type:'shape',label:'Arrow',x:10,y:20,width:30,height:30,opacity:1,rotation:0,zIndex:1,color:'#ffffff',animation:'none',delay:0};
    fixture.project.scenes[0].elements=[{...layer,id:'arrow1'},{...layer,id:'arrow2',x:50,y:50,rotation:45,zIndex:2,color:'#ffcc00'}];
    fixture.project.scenes.push({...fixture.project.scenes[0],id:'s2',title:'Second scene',backgroundColor:'#663399',elements:[{...layer,id:'arrow3',x:35,y:35,rotation:90}]});
  }
  if(process.env.KINOCRAFT_ANIMATED==='1'){
    const base=fixture.project.scenes[0].elements[0];
    for(let n=0;n<6;n++){
      const scene={...fixture.project.scenes[0],id:'animated-'+n,title:'Animated chapter '+n,backgroundColor:n%2?'#663399':'#336699',elements:Array.from({length:8},(_,j)=>({...base,id:'layer-'+n+'-'+j,x:5+j*10,y:10+(j%3)*25,width:15,height:15,rotation:j*20,zIndex:j+1,animation:'fade',delay:j*0.04}))};
      fixture.project.scenes.push(scene);
    }
  }
  const longAnimated=process.env.KINOCRAFT_LONG_ANIMATED==='1';
  const animatedSeconds=Number(process.env.KINOCRAFT_ANIMATED_SECONDS||300);
  assert.ok([300,900,1800].includes(animatedSeconds));
  if(longAnimated){
    assert.equal(process.env.KINOCRAFT_ANIMATED,'1');
    const originals=fixture.project.scenes.slice();
    fixture.project.scenes=Array.from({length:animatedSeconds/5},(_,i)=>({...originals[i%originals.length],id:'chapter-'+i,duration:5}));
  }
  const layoutFrames=fixture.project.scenes.reduce((n,s)=>n+s.duration*24,0);
  const stage=await browser.newPage({viewport:fixture.logicalSize});
  await stage.goto(origin+'/?kinocraft-render=1');
  await stage.waitForFunction(()=>Boolean(window.kinocraftOfflineStage));
  await stage.evaluate(async p=>{await window.kinocraftOfflineStage.init(p);await window.kinocraftOfflineStage.frame(0);},fixture);
  const reference=await stage.screenshot();
  const extended=process.env.KINOCRAFT_EXTENDED==='1';
  let secondReference;
  const secondTime=longAnimated?7.5:1.5;
  if(extended){
    await stage.evaluate(t=>window.kinocraftOfflineStage.frame(t),secondTime);
    secondReference=await stage.screenshot();
    assert.notDeepEqual(reference,secondReference,'Scene change must alter reference pixels');
  }
  const renderId=randomUUID();ids.push(renderId);
  const base='/api/offline-export/'+renderId;
  await api('/api/offline-export',json({id:renderId,width:720,height:720,frames:layoutFrames,fps:24,format:'mp4',audio:false}));
  await api(base+'/layout-init',json(fixture));
  for(let i=0;i<layoutFrames;i++)await api(base+'/layout-frame/'+i,{method:'POST'});
  const receipt=await (await api(base+'/finish',{method:'POST'})).json();
  const download=await api(receipt.downloadUrl+'?filename=..%2Fsecret.mp4');
  assert.match(download.headers.get('content-disposition'),/video\.mp4/);
  parityDir=await mkdtemp(join(tmpdir(),'kino-parity-'));
  const videoFile=join(parityDir,'output.mp4');
  await pipeline(Readable.fromWeb(download.body),createWriteStream(videoFile));
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_packets','-show_streams','-of','json',videoFile],{encoding:'utf8'}));
  assert.equal(Number(probe.streams.find(s=>s.codec_type==='video').nb_read_packets),layoutFrames);
  const decoded=execFileSync('ffmpeg',['-v','error','-i',videoFile,'-frames:v','1','-f','image2pipe','-c:v','png','-threads','1','pipe:1'],{maxBuffer:8*1024*1024});
  const pixels=async b=>sharp(b).removeAlpha().raw().toBuffer();
  const a=await pixels(reference),b=await pixels(decoded);
  assert.equal(a.length,b.length);
  let error=0;for(let i=0;i<a.length;i++)error+=Math.abs(a[i]-b[i]);
  assert.ok(error/a.length<5,'Shared stage mean pixel error: '+error/a.length);
  console.log('PASS shared-stage to encoded-frame parity; MAE='+error/a.length);
  if(extended){
    const second=execFileSync('ffmpeg',['-v','error','-i',videoFile,'-vf','select=eq(n\\,'+Math.floor(secondTime*24)+')','-frames:v','1','-f','image2pipe','-c:v','png','-threads','1','pipe:1'],{maxBuffer:8*1024*1024});
    const x=await pixels(secondReference),y=await pixels(second);
    assert.equal(x.length,y.length);
    let delta=0;for(let i=0;i<x.length;i++)delta+=Math.abs(x[i]-y[i]);
    assert.ok(delta/x.length<5,'Second scene pixel error: '+delta/x.length);
    console.log('PASS multilayer multi-scene parity; second scene MAE='+delta/x.length);
  }
  if(process.env.KINOCRAFT_ANIMATED==='1'){
    const last=layoutFrames/24-0.5;
    await stage.evaluate(t=>window.kinocraftOfflineStage.frame(t),last);
    const expected=await pixels(await stage.screenshot());
    const actual=await pixels(execFileSync('ffmpeg',['-v','error','-i',videoFile,'-vf','select=eq(n\\,'+Math.floor(last*24)+')','-frames:v','1','-f','image2pipe','-c:v','png','-threads','1','pipe:1'],{maxBuffer:8*1024*1024}));
    assert.equal(expected.length,actual.length);let delta=0;for(let i=0;i<expected.length;i++)delta+=Math.abs(expected[i]-actual[i]);assert.ok(delta/expected.length<5,'Animated final scene parity');console.log('PASS animated multi-scene final frame parity');
  }
  await rm(parityDir,{recursive:true,force:true});parityDir=undefined;
  await api(base,{method:'DELETE'});
  // Sustained encoder test: synthetic alternating visual and audio markers.
  const seconds=Number(process.env.KINOCRAFT_TEST_SECONDS||60),fps=24;
  assert.ok(Number.isInteger(seconds)&&seconds>=60&&seconds<=1800);
  const frames=seconds*fps;
  const job=await OfflineEncoder.create({width:720,height:720,frames,fps,format:'mp4',audio:true});
  let peakRss=process.memoryUsage().rss;
  const sample=()=>{peakRss=Math.max(peakRss,process.memoryUsage().rss);};
  const sampler=setInterval(sample,100);
  try{
    const pngs=await Promise.all(['black','white'].map(background=>sharp({create:{width:720,height:720,channels:3,background}}).png().toBuffer()));
    for(let s=0;s<seconds;s++){
      const pcm=Buffer.alloc(48000*4);
      if(s%2===1)for(let i=0;i<48000;i++){const v=Math.round(10000*Math.sin(2*Math.PI*440*i/48000));pcm.writeInt16LE(v,i*4);pcm.writeInt16LE(v,i*4+2);}
      await job.appendAudio(s*48000,pcm);sample();
    }
    for(let i=0;i<frames;i++){await job.addFrame(i,pngs[Math.floor(i/fps)%2]);if(i%24===0)sample();}
    const file=await job.finish();
    const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file],{encoding:'utf8'}));
    const v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio');
    assert.ok(Math.abs(Number(v.duration)-Number(a.duration))<0.05);
    const boundaries=[1,Math.floor(seconds/4)|1,Math.floor(seconds/2)|1,Math.floor(seconds*3/4)|1,seconds-1];
    const times=process.env.KINOCRAFT_EXTENDED==='1'?[...new Set(boundaries.flatMap(t=>[t-0.125,t+0.125]))]:[0.5,1.5,seconds-1.5,seconds-0.5];
    for(const t of times){
      const image=execFileSync('ffmpeg',['-v','error','-ss',String(t),'-i',file,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
      const pcm=execFileSync('ffmpeg',['-v','error','-ss',String(t),'-i',file,'-t','0.1','-vn','-ac','1','-ar','48000','-f','s16le','pipe:1']);
      let sum=0;for(let i=0;i<pcm.length;i+=2)sum+=pcm.readInt16LE(i)**2;
      const rms=Math.sqrt(sum/(pcm.length/2)),bright=Math.floor(t)%2===1;
      assert.ok(bright?image[0]>220:image[0]<30);
      assert.ok(bright?rms>1000:rms<200);
    }
    if(process.env.KINOCRAFT_EXTENDED==='1'){
      // Locate tone onset using 1 ms RMS windows around known rising edges.
      for(const edge of [...new Set(boundaries)]){
        const pcm=execFileSync('ffmpeg',['-v','error','-ss',String(edge-0.2),'-i',file,'-t','0.4','-vn','-ac','1','-ar','48000','-f','s16le','pipe:1']);
        let onset=-1;
        for(let i=0;i+96<=pcm.length;i+=96){
          let energy=0;for(let j=i;j<i+96;j+=2)energy+=pcm.readInt16LE(j)**2;
          if(Math.sqrt(energy/48)>1000){onset=i/2;break;}
        }
        assert.ok(onset>=0,'Missing audio onset');
        const offsetMs=(onset-9600)/48;
        assert.ok(Math.abs(offsetMs)<=20,'Audio onset offset: '+offsetMs+' ms');
        console.log('Audio onset at '+edge+'s: '+offsetMs+' ms relative to scheduled video boundary');
      }
    }
    console.log('PASS sustained synthetic A/V marker alignment: '+seconds+' seconds; Node RSS '+process.memoryUsage().rss);
    sample();console.log('Sampled peak Node RSS bytes: '+peakRss+'; stream duration delta seconds: '+Math.abs(Number(v.duration)-Number(a.duration)));
  }finally{clearInterval(sampler);await job.dispose();assert.equal(existsSync(job.dir),false,'Encoder temporary directory must be removed');}
}finally{
  for(const id of ids)await fetch(origin+'/api/offline-export/'+id,{method:'DELETE'}).catch(()=>{});
  try{const metrics=await treeMonitor.stop();console.log('Process tree memory:',JSON.stringify(metrics));
const report={...metrics,longAnimated:process.env.KINOCRAFT_LONG_ANIMATED==='1',animatedSeconds:Number(process.env.KINOCRAFT_ANIMATED_SECONDS||300),budgetMiB,platform:process.platform,seconds:Number(process.env.KINOCRAFT_TEST_SECONDS||60),animated:process.env.KINOCRAFT_ANIMATED==='1',withinBudget:metrics.peakTreeRssBytes<=budgetMiB*1048576};
await mkdir('p14-performance',{recursive:true});
await writeFile('p14-performance/'+(report.longAnimated?'long-animated-':report.animated?'animated-':'standard-')+(report.longAnimated?report.animatedSeconds:report.seconds)+'.json',JSON.stringify(report,null,2));
assert.ok(metrics.processNames.some(n=>/chrome/i.test(n)),'Chromium not observed');
assert.ok(metrics.processNames.some(n=>/ffmpeg/i.test(n)),'FFmpeg not observed');
assert.ok(report.withinBudget,'Process tree memory budget exceeded');}finally{try{await browser?.close();}finally{server.kill();if(parityDir)await rm(parityDir,{recursive:true,force:true});}}
}
