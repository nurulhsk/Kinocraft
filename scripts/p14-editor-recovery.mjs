import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
const home=await mkdtemp(join(tmpdir(),'kino-editor-recovery-'));
const origin='http://127.0.0.1:43149';
let server,browser;
async function start(){
 server=spawn(process.execPath,['--import','tsx','server.ts','--production'],{env:{...process.env,PORT:'43149',HOME:home,USERPROFILE:home,KINOCRAFT_CHROMIUM_PATH:chromium.executablePath()},stdio:'inherit',windowsHide:true});
 for(let i=0;i<300;i++){if(server.exitCode!==null)throw Error('Server exited');try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)})).ok)return;}catch{}await delay(200);}
 throw Error('Server startup timeout');
}
async function stop(){if(server&&server.exitCode===null&&server.signalCode===null){const exit=once(server,'exit');server.kill('SIGKILL');await exit;}server=undefined;}
let id=randomUUID();const token=randomBytes(32).toString('hex');let expectedFrames=24;
const project={name:'Recovery fixture',aspectRatio:'1:1',showCaptions:false,audioMuted:true,scenes:[{id:'s1',title:'Fixture',duration:1,caption:'',backgroundType:'solid',backgroundColor:'#336699',transition:'none',elements:[]}]};
const payload={project,logicalSize:{width:720,height:720},fonts:[],images:[],repairGeneratedColors:false};
const settings={width:720,height:720,frames:24,fps:24,format:'mp4',audio:false,recoverable:true};
async function api(path,body,status=200,key=token){
 const r=await fetch(origin+'/api/offline-export'+path,{method:'POST',headers:{'Content-Type':'application/json','x-export-token':key},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
 assert.equal(r.status,status,await r.clone().text());return r.json();
}
try{
 await start();browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto(origin);await page.getByTestId('video-stage').waitFor({timeout:60000});
 if(process.env.KINOCRAFT_EDITOR_INITIATED==='1'){
   await page.getByRole('button',{name:'Export Video',exact:true}).click();
   await page.getByRole('checkbox',{name:/Keep a recoverable export/}).check();
   const batch=page.waitForResponse(r=>/\/layout-batch\/0\//.test(r.url())&&r.ok(),{timeout:240000});
   await page.getByRole('button',{name:'Render & Export Video',exact:true}).click();
   const response=await batch;
   const session=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('kinocraft-export-recovery',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const q=db.transaction('sessions').objectStore('sessions').get('current');q.onsuccess=()=>{db.close();resolve(q.result);};q.onerror=()=>reject(q.error);};}));
   assert.ok(session?.id);id=session.id;expectedFrames=session.settings.frames;
   assert.ok((await response.json()).next<expectedFrames,'Must interrupt before final frame');
 }else{
 await api('',{id,...settings});await api('/'+id+'/layout-init',payload);
 for(let i=0;i<12;i++)await api('/'+id+'/layout-frame/'+i);
 await page.evaluate(session=>new Promise((resolve,reject)=>{const r=indexedDB.open('kinocraft-export-recovery',1);r.onupgradeneeded=()=>r.result.createObjectStore('sessions');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').put(session,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};}),{id,token,project,payload,settings,created:Date.now(),ratio:'1:1'});
 }
 await stop();await delay(1500);await start();
 await page.reload();await page.getByTestId('video-stage').waitFor({timeout:60000});
 await page.getByRole('button',{name:'Export Video',exact:true}).click();
 await page.getByTestId('interrupted-export').waitFor();
 if(process.env.KINOCRAFT_EDITOR_INITIATED!=='1')assert.match(await page.getByTestId('interrupted-export').innerText(),/Recovery fixture/);
 page.on('response',r=>{if(r.url().includes('/api/offline-export')&&r.status()>=400)console.log('Recovery HTTP status:',r.status(),new URL(r.url()).pathname.replace(id,'[session]'));});
 await page.getByRole('button',{name:'Resume export',exact:true}).click();
 try{await page.getByText('Export ready to share',{exact:true}).waitFor({timeout:240000});}catch(e){console.error('Editor recovery status:',await page.getByTestId('export-status-panel').innerText().catch(()=> 'No status panel'));throw e;}
 const file=join(home,'recovered.mp4');
 const session=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('kinocraft-export-recovery',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const q=db.transaction('sessions').objectStore('sessions').get('current');q.onsuccess=()=>{db.close();resolve(q.result);};q.onerror=()=>reject(q.error);};}));
 const denied=await fetch(origin+'/api/offline-export/'+id+'/download',{headers:{'x-export-token':'invalid'}});
 assert.ok(!denied.ok);await denied.body?.cancel();
 await page.exposeFunction('writeRecoveryChunk',async bytes=>writeFile(file,Buffer.from(bytes),{flag:'a'}));
 await page.evaluate(()=>{window.showSaveFilePicker=async()=>({createWritable:async()=>new WritableStream({write:chunk=>window.writeRecoveryChunk(Array.from(chunk)),close:()=>{window.recoveryStreamComplete=true;}})});});
 const streamed=page.waitForResponse(r=>r.url().endsWith('/'+id+'/download')&&r.request().method()==='GET'&&r.ok());
 await page.getByRole('button',{name:'Stream saved video to disk'}).click();
 const response=await streamed;
 assert.equal((await response.request().allHeaders())['x-export-token'],session.token);
 await page.waitForFunction(()=>window.recoveryStreamComplete===true,{},{timeout:240000});
 console.log('PASS authenticated streaming download and invalid token rejection');
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-count_packets','-show_streams','-of','json',file],{encoding:'utf8'}));
 assert.equal(Number(info.streams.find(s=>s.codec_type==='video').nb_read_packets),expectedFrames);
 await page.getByRole('button',{name:'Discard saved export',exact:true}).click();
 await page.getByTestId('interrupted-export').waitFor({state:'hidden'});
 await page.reload();await page.getByTestId('video-stage').waitFor({timeout:60000});
 await page.getByRole('button',{name:'Export Video',exact:true}).click();
 await page.getByRole('checkbox',{name:/Keep a recoverable export/}).waitFor();
 assert.equal(await page.getByTestId('interrupted-export').count(),0);
 console.log('PASS shared-layout server crash, browser reload, editor resume, authenticated download and discard');
}finally{await browser?.close();await stop();await rm(home,{recursive:true,force:true,maxRetries:20,retryDelay:250});}
