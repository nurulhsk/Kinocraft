import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp, mkdir, rm, writeFile, utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import sharp from 'sharp';
const home=await mkdtemp(join(tmpdir(),'kino-api-recovery-'));
const root=join(home,'.kinocraft','export-checkpoints');
const children=new Set();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function start(){
  const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
  const port=socket.address().port;await new Promise(r=>socket.close(r));
  const child=spawn(process.execPath,['--import','tsx','server.ts','--production'],{env:{...process.env,PORT:String(port),HOME:home,USERPROFILE:home,TMP:home,TEMP:home,TMPDIR:home},stdio:['ignore','inherit','inherit']});
  children.add(child);child.once('exit',()=>children.delete(child));
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<300;i++){if(child.exitCode!==null)throw Error('Server exited');try{if((await fetch(base+'/api/health',{signal:AbortSignal.timeout(1000)})).ok)return {child,base};}catch{}await sleep(100);}
  throw Error('Server startup timeout');
}
async function stop(s){const exited=once(s.child,'exit');s.child.kill('SIGKILL');await exited;}
const token=randomBytes(32).toString('hex'),wrong=randomBytes(32).toString('hex'),id=randomUUID();
const settings={width:720,height:720,frames:24,fps:24,format:'mp4',audio:true,recoverable:true};
async function req(s,method,path,body,key=token,status=200,type='application/json'){
  const headers={'content-type':type};if(key)headers['x-export-token']=key;
  const r=await fetch(s.base+'/api/offline-export'+path,{method,headers,body:body===undefined?undefined:type==='application/json'?JSON.stringify(body):body,signal:AbortSignal.timeout(60000)});
  if(r.status!==status)throw Error(method+' '+path+' expected '+status+' got '+r.status+' '+await r.text());
  return r;
}
try{
  let a=await start();
  await req(a,'POST','/',{...settings,id},null,400);
  await req(a,'POST','/',{...settings,id});
  const b=await start();
  await req(b,'POST','/',{...settings,id:randomUUID()},token,400);
  await stop(b);
  const pcm=Buffer.alloc(192000);
  for(let i=0;i<48000;i++){const v=Math.round(10000*Math.sin(2*Math.PI*440*i/48000));pcm.writeInt16LE(v,i*4);pcm.writeInt16LE(v,i*4+2);}
  const png=await sharp({create:{width:720,height:720,channels:3,background:'blue'}}).png().toBuffer();
  await req(a,'PUT','/'+id+'/audio-chunk/0',pcm,token,200,'application/octet-stream');
  await req(a,'PUT','/'+id+'/frame/0',png,wrong,403,'image/png');
  await req(a,'DELETE','/'+id,undefined,wrong,403);
  for(let i=0;i<12;i++)await req(a,'PUT','/'+id+'/frame/'+i,png,token,200,'image/png');
  await stop(a);
  a=await start();
  await req(a,'POST','/'+id+'/resume',undefined,wrong,403);
  await req(a,'POST','/'+id+'/resume',undefined,null,403);
  const resumed=await (await req(a,'POST','/'+id+'/resume')).json();
  assert.equal(resumed.next,12);assert.equal(resumed.audioSamples,48000);
  for(let i=12;i<24;i++)await req(a,'PUT','/'+id+'/frame/'+i,png,token,200,'image/png');
  await req(a,'POST','/'+id+'/finish');
  await req(a,'GET','/'+id+'/download',undefined,wrong,403);
  await req(a,'GET','/'+id+'/download',undefined,null,403);
  const out=join(home,'recovered.mp4');
  await writeFile(out,Buffer.from(await (await req(a,'GET','/'+id+'/download')).arrayBuffer()));
  const info=JSON.parse(execFileSync('ffprobe',['-v','error','-count_packets','-show_streams','-show_format','-of','json',out],{encoding:'utf8'}));
  assert.equal(Number(info.streams.find(s=>s.codec_type==='video').nb_read_packets),24);
  assert.equal(Number(info.streams.find(s=>s.codec_type==='audio').sample_rate),48000);
  assert.ok(Math.abs(Number(info.format.duration)-1)<0.05);
  const decoded=execFileSync('ffmpeg',['-v','error','-i',out,'-map','0:a:0','-f','s16le','-ac','2','-ar','48000','pipe:1']);
  let energy=0;for(let i=0;i<Math.min(decoded.length,192000);i+=2)energy+=decoded.readInt16LE(i)**2;
  assert.ok(energy>1e11,'Recovered audio is silent');
  const pixel=execFileSync('ffmpeg',['-v','error','-i',out,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  assert.ok(pixel[2]>200&&pixel[0]<40&&pixel[1]<40,'Recovered video differs');
  await req(a,'DELETE','/'+id);
  // Reserve three more sessions using real API creation and cancellation.
  for(let i=0;i<3;i++){const n=randomUUID();await req(a,'POST','/',{...settings,id:n});await req(a,'DELETE','/'+n);}
  await req(a,'POST','/',{...settings,id:randomUUID()},token,400);
  const old=new Date(Date.now()-25*3600000);await utimes(join(root,id),old,old);
  await req(a,'POST','/'+id+'/resume',undefined,token,400);
  const replacement=randomUUID();await req(a,'POST','/',{...settings,id:replacement});await req(a,'DELETE','/'+replacement);
  await stop(a);
  console.log('PASS production server kill/restart, token authorization, cross-process contention, quota, expiration and decoded AV recovery');
}finally{
  for(const child of [...children]){const exited=once(child,'exit');child.kill('SIGKILL');await exited;}
  await rm(home,{recursive:true,force:true,maxRetries:20,retryDelay:250});
}
