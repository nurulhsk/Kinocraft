// Run with installed project dependencies and FFmpeg: npx tsx --test offlineExportRoutes.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { registerOfflineExport } from './offlineExportRoutes';

test('completed video streams via download endpoint without blocking a new export',async()=>{
  const app=express();registerOfflineExport(app);
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>((resolve,reject)=>{if(server.listening)resolve();else {server.once('listening',resolve);server.once('error',reject);}});
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/offline-export`;
  const id=randomUUID(), second=randomUUID();
  const settings={width:720,height:720,frames:24,fps:24,format:'mp4',audio:false};
  const start=async(id:string)=>{const r=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...settings,id})});assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).id,id);};
  try{
    await start(id);
    const frame=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=720x720','-frames:v','1','-threads','1','-f','image2pipe','-c:v','png','pipe:1']);
    for(let i=0;i<24;i++){const r=await fetch(`${base}/${id}/frame/${i}`,{method:'PUT',headers:{'Content-Type':'image/png'},body:new Uint8Array(frame)});assert.equal(r.status,200);await r.json();}
    const finish=await fetch(`${base}/${id}/finish`,{method:'POST'});assert.equal(finish.status,200);const receipt=await finish.json();assert.equal(receipt.downloadUrl,`/api/offline-export/${id}/download`);assert.ok(receipt.size>0);
    await start(second);
    const download=await fetch(`${base}/${id}/download?filename=kinocraft-test.mp4`);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition')??'',/kinocraft-test\.mp4/);assert.equal(Number(download.headers.get('content-length')),receipt.size);
    const reader=download.body!.getReader();let bytes=0;while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.length;}assert.equal(bytes,receipt.size);
    await (await fetch(`${base}/${id}`,{method:'DELETE'})).json();assert.equal((await fetch(`${base}/${id}/download`)).status,410);
  }finally{
    await Promise.all([id,second].map(key=>fetch(`${base}/${key}`,{method:'DELETE'}).catch(()=>{})));
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
