// Non-musical signal test only: two independent pure test tones, one
// gated into speech-shaped phrases. No downloaded/created music assets.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const vite=await createServer({configFile:false,server:{host:'127.0.0.1',port:4193},plugins:[{name:'pcm-probe',configureServer(s){s.middlewares.use('/__pcm_probe',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<html><body>PCM probe</body></html>');});}}]});
let browser;
try{
 await vite.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:4193/__pcm_probe');
 const result=await page.evaluate(async()=>{
  const {streamOfflineAudio}=await import('/src/utils/offlineExportAudio.ts');
  const {prepareExportAudio}=await import('/src/utils/exportAudio.ts');
  const {createDefaultBackgroundMusicConfig,computeVoxScoreReactionAtTime,extractVoiceEnvelopeCurve,VoxScoreAudioEngine}=await import('/src/utils/voxScoreEngine.ts');
  const {masterMusic}=await import('/src/utils/audioMaster.ts');
  const rate=48000,duration=8,bedHz=223,voiceHz=1021;
  const active=t=>(t>=2&&t<3)||(t>=5&&t<6);
  const pcm=(fn)=>{const n=rate*duration,b=new ArrayBuffer(44+n*2),v=new DataView(b),str=(o,s)=>Array.from(s,(c,i)=>v.setUint8(o+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+n*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(fn(i/rate)*32767),true);return new Blob([b],{type:'audio/wav'});};
  const narration=pcm(t=>active(t)?.18*Math.sin(2*Math.PI*voiceHz*t):0);
  const bed=pcm(t=>.85*Math.sin(2*Math.PI*bedHz*t));
  const vurl=URL.createObjectURL(narration),burl=URL.createObjectURL(bed);
  const p={id:'p',name:'synthetic fixture',category:'test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[{id:'s',title:'S',duration,backgroundType:'solid',backgroundColor:'#000',transition:'fade',caption:'',elements:[]}],voiceover:{name:'synthetic',audioUrl:vurl,durationSec:duration,waveform:Array.from({length:321},(_,i)=>active(i/40)?.9:.05),beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'documentary'},backgroundMusic:{...createDefaultBackgroundMusicConfig(null),enabled:true,source:'custom',customAudioUrl:burl,baseVolume:1,fadeInSec:0,fadeOutSec:0}};
  const measure=(samples,sr,begin,end,hz)=>{let s=0,c=0,n=0;for(let i=Math.round(begin*sr);i<Math.min(samples.length,Math.round(end*sr));i++){const t=i/sr;s+=samples[i]*Math.sin(2*Math.PI*hz*t);c+=samples[i]*Math.cos(2*Math.PI*hz*t);n++;}return 2*Math.hypot(s,c)/n;};
  const describe=(samples,sr)=>({speechVoice:measure(samples,sr,2.35,2.75,voiceHz),speechBed:measure(samples,sr,2.35,2.75,bedHz),pauseBed:measure(samples,sr,1,1.5,bedHz),holdBed:measure(samples,sr,3.07,3.2,bedHz),releasedBed:measure(samples,sr,3.85,4.3,bedHz),peak:samples.reduce((a,x)=>Math.max(a,Math.abs(x)),0)});
  const blocks=[];await streamOfflineAudio(p,duration,async(offset,bytes)=>{blocks.push({offset,bytes});});
  const out=new Float32Array(rate*duration);for(const{offset,bytes} of blocks){const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);for(let i=0;i<bytes.byteLength/4;i++)out[offset+i]=v.getInt16(i*4,true)/32767;}
  // Use the actual preview engine routing on decoded buffers, no export
  // compressor. This isolates the shared gain/effects graph from codec delay.
  const ctx=new OfflineAudioContext(2,rate*duration,rate),engine=new VoxScoreAudioEngine(ctx,ctx.destination),source=ctx.createBufferSource();source.buffer=await ctx.decodeAudioData(await narration.arrayBuffer());source.connect(ctx.destination);source.start();
  const bb=await ctx.decodeAudioData(await bed.arrayBuffer()),envelope=extractVoiceEnvelopeCurve(p.voiceover,p.scenes),r=t=>masterMusic(p,computeVoxScoreReactionAtTime({config:p.backgroundMusic,envelope,timeSec:t,totalDurationSec:duration}));
  engine.startBuffer(bb,r(0),0,duration);for(let i=1;i<duration*20;i++)engine.updateReaction(r(i/20),false,i/20);
  const preview=await ctx.startRendering();
  // Actual realtime export path plus browser codec round-trip.
  const rt=await prepareExportAudio(p,duration);const recorder=new MediaRecorder(rt.stream);let chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);const stopped=new Promise(resolve=>recorder.onstop=resolve);recorder.start();rt.start();await new Promise(resolve=>{const id=setInterval(()=>{const t=rt.time();rt.tick(t);if(t>=duration){clearInterval(id);resolve();}},20);});recorder.stop();await stopped;await rt.close();
  const ac=new OfflineAudioContext(2,1,rate);const decoded=await ac.decodeAudioData(await new Blob(chunks,{type:recorder.mimeType}).arrayBuffer());
  URL.revokeObjectURL(vurl);URL.revokeObjectURL(burl);
  return {offline:describe(out,rate),previewGraph:describe(preview.getChannelData(0),rate),realtimeExport:describe(decoded.getChannelData(0),decoded.sampleRate),offlineFrames:out.length,realtimeFrames:decoded.length};
 });
 console.log(JSON.stringify(result,null,2));
 for(const [name,m] of Object.entries({offline:result.offline,preview:result.previewGraph,realtime:result.realtimeExport})){
  assert.ok(m.speechVoice>.13,name+': narration remained audible');
  assert.ok(m.speechBed<m.speechVoice*.2,name+': voice at least 14dB above bed');
  assert.ok(m.pauseBed>m.speechBed*2,name+': pause bed recovers');
  assert.ok(m.holdBed<m.releasedBed,name+': release follows hold');
  assert.ok(m.peak<.98,name+': no clipping');
 }
 assert.equal(result.offlineFrames,384000);
 assert.ok(Math.abs(result.offline.speechBed-result.previewGraph.speechBed)<.004,'preview/export bed gain parity');
 assert.ok(Math.abs(result.offline.speechVoice-result.previewGraph.speechVoice)<.012,'preview/export voice level parity');
 console.log('PASS actual decoded PCM preview graph, streamed offline export and realtime encoded/decoded export');
} finally {await browser?.close();await vite.close();}
