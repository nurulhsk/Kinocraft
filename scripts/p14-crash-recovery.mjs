import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { ExportCheckpoint } from '../exportCheckpoint.mjs';
import { OfflineEncoder } from '../offlineEncoder.mjs';
const settings={width:720,height:720,frames:24,fps:24,format:'mp4',audio:true};
const png=()=>sharp({create:{width:720,height:720,channels:3,background:'blue'}}).png().toBuffer();
if(process.argv[2]==='writer'){
  const cp=await ExportCheckpoint.open(process.argv[3],process.argv[4],settings);
  await cp.appendAudio(0,Buffer.alloc(96000));
  await cp.appendAudio(24000,Buffer.alloc(96000));
  const b=await png();
  for(let i=0;i<12;i++)await cp.append(i,b);
  process.send('checkpoint-ready');
  setInterval(()=>{},1000);
}else{
  const root=await mkdtemp(join(tmpdir(),'kinocraft-recovery-test-')),id=randomUUID();
  let child,encoder;
  try{
    child=spawn(process.execPath,[process.argv[1],'writer',root,id],{stdio:['ignore','inherit','inherit','ipc']});
    const exited=once(child,'exit');
    await Promise.race([once(child,'message').then(([m])=>assert.equal(m,'checkpoint-ready')),exited.then(()=>{throw Error('Writer exited early');}),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Checkpoint timeout')),30000);t.unref();})]);
    child.kill('SIGKILL');await exited;
    const cp=await ExportCheckpoint.open(root,id);
    assert.equal(cp.state.frames.length,12);
    assert.equal(cp.state.samples,48000);
    encoder=await OfflineEncoder.create(settings);
    await cp.replay(encoder);
    const b=await png();
    for(let i=12;i<24;i++){await cp.append(i,b);await encoder.addFrame(i,b);}
    await encoder.finish();
    await assert.rejects(ExportCheckpoint.open(root,'../escape'));
    await writeFile(join(cp.dir,'audio-0.pcm'),Buffer.alloc(4));
    await assert.rejects(ExportCheckpoint.open(root,id),/audio integrity mismatch/);
    await writeFile(join(cp.dir,'audio-0.pcm'),Buffer.alloc(96000));
    await writeFile(join(cp.dir,'0.png'),Buffer.from('corrupt'));
    await assert.rejects(ExportCheckpoint.open(root,id),/integrity mismatch/);
    console.log('PASS killed writer, reopened checkpoint, replayed and completed export; corruption and traversal rejected');
  }finally{if(child&&child.exitCode===null&&child.signalCode===null)child.kill();await encoder?.dispose();await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
