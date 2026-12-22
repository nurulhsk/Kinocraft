import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
import { mkdtemp, rm, stat, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const MAX_FRAMES = 60 * 60 * 30;
export function validateSettings(s) {
  if (!s || ![24,30,60].includes(s.fps) || !Number.isInteger(s.frames) || s.frames < 1 || s.frames > MAX_FRAMES || s.frames / s.fps > 1800 || !['mp4','webm'].includes(s.format)) throw new Error('Invalid export settings (maximum 30 minutes).');
  if (![720,900,1080,1280,1350,1920].includes(s.width) || ![720,900,1080,1280,1350,1920].includes(s.height) || s.width*s.height > 1920*1080) throw new Error('Unsupported output dimensions');
  return {fps:s.fps, frames:s.frames, width:s.width, height:s.height, format:s.format, audio:s.audio === true};
}
// Experimental, explicit opt-in. Probe the actual output dimensions and codec options.
export async function selectMp4Encoder(settings, enabled=process.env.KINOCRAFT_HARDWARE_ENCODE==='1', execute=run) {
  const software=['-c:v','libx264','-preset','veryfast','-crf','18'];
  if(!enabled || settings.format!=='mp4') return software;
  const candidates=[
    ['-c:v','h264_nvenc','-preset','p5','-rc','constqp','-qp','18'],
    ['-c:v','h264_qsv','-global_quality','18'],
    ['-c:v','h264_amf','-rc','cqp','-qp_i','18','-qp_p','18','-qp_b','18'],
  ];
  for(const args of candidates){
    try {
      await execute(process.env.KINOCRAFT_FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',`testsrc2=size=${settings.width}x${settings.height}:rate=${settings.fps}`,'-frames:v','3',...args,'-pix_fmt','yuv420p','-f','null','-'],{windowsHide:true,timeout:5000,maxBuffer:1024*1024});
      return args;
    } catch { /* Try the next encoder before accepting any frames. */ }
  }
  return software;
}
// Detect a PNG or JPEG frame and its dimensions from the header bytes.
export function parseFrameHeader(bytes) {
  if(!Buffer.isBuffer(bytes)||bytes.length<24) return null;
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    return {format:'png',width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
  if(bytes[0]===0xff&&bytes[1]===0xd8){
    let offset=2;
    while(offset+9<bytes.length){
      if(bytes[offset]!==0xff) return null;
      let marker=bytes[offset+1];
      while(marker===0xff){offset++;marker=bytes[offset+1];}
      if(marker===0xd9||marker===0x01||(marker>=0xd0&&marker<=0xd8)){offset+=2;continue;}
      const length=bytes.readUInt16BE(offset+2);
      if(length<2||offset+2+length>bytes.length) return null;
      if(marker===0xc0||marker===0xc1||marker===0xc2)
        return {format:'jpeg',width:bytes.readUInt16BE(offset+7),height:bytes.readUInt16BE(offset+5)};
      offset+=2+length;
    }
  }
  return null;
}
export class OfflineEncoder {
  static async create(settings) {
    const s = validateSettings(settings);
    try {
      await Promise.all([run(process.env.KINOCRAFT_FFMPEG || 'ffmpeg',['-version'],{windowsHide:true,timeout:10000}),run(process.env.KINOCRAFT_FFPROBE || 'ffprobe',['-version'],{windowsHide:true,timeout:10000})]);
    } catch { throw new Error('FFmpeg and FFprobe are required. Install FFmpeg, add its bin folder to PATH and restart Kinocraft.'); }
    const dir = await mkdtemp(join(tmpdir(),'kinocraft-export-'));
    const job=new OfflineEncoder(s,dir);
    job.mp4EncoderArgs=await selectMp4Encoder(s);
    return job;
  }
  constructor(settings,dir) {
    this.settings=settings; this.dir=dir; this.output=join(dir,`video.${settings.format}`); this.count=0; this.audioReady=!settings.audio; this.busy=false; this.closed=false; this.stderr=''; this.audioSamples=0; this.probeAbort=new AbortController();
    this.queue=[]; this.queuedBytes=0; this.adding=false; this.writing=false; this.writerError=null; this.waiters=[]; this.frameFormat=null;
  }
  async setAudio(bytes) {
    if (this.closed || this.child || !this.settings.audio || this.audioReady || this.busy || this.audioSamples) throw new Error('Unexpected audio upload');
    this.busy=true;
    try {
      const expected = 44 + Math.round(this.settings.frames / this.settings.fps * 48000) * 4;
      if (!Buffer.isBuffer(bytes) || bytes.length !== expected || bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WAVE') throw new Error('Invalid PCM audio length or format');
      await writeFile(join(this.dir,'audio.wav'),bytes); this.audioReady=true;
    } finally {this.busy=false;}
  }
  async appendAudio(offset, bytes) {
    const total = Math.round(this.settings.frames / this.settings.fps * 48000);
    if (this.closed || this.child || !this.settings.audio || this.audioReady || this.busy || offset !== this.audioSamples || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length % 4 || offset + bytes.length/4 > total) throw new Error('Unexpected PCM audio chunk');
    this.busy=true;
    try {
      const path=join(this.dir,'audio.wav');
      if(offset===0) {
        const h=Buffer.alloc(44); h.write('RIFF',0);h.writeUInt32LE(36+total*4,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(2,22);h.writeUInt32LE(48000,24);h.writeUInt32LE(192000,28);h.writeUInt16LE(4,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(total*4,40);
        await writeFile(path,h);
      }
      await appendFile(path,bytes);
      this.audioSamples+=bytes.length/4; this.audioReady=this.audioSamples===total;
    } finally {this.busy=false;}
  }
  start() {
    if (!this.audioReady || this.closed) throw new Error('Export session not ready');
    if (this.child) return;
    const s=this.settings;
    const args=['-hide_banner','-loglevel','error','-xerror','-y','-f','image2pipe','-framerate',String(s.fps),'-c:v',this.frameFormat==='jpeg'?'mjpeg':'png','-i','pipe:0'];
    if(s.audio) args.push('-i',join(this.dir,'audio.wav'));
    args.push('-map','0:v:0'); if(s.audio) args.push('-map','1:a:0');
    if(s.format==='mp4') args.push(...(this.mp4EncoderArgs??['-c:v','libx264','-preset','veryfast','-crf','18']),'-pix_fmt','yuv420p','-movflags','+faststart',...(s.audio?['-c:a','aac','-b:a','192k']:[]));
    else args.push('-c:v','libvpx-vp9','-deadline','good','-cpu-used','4','-crf','24','-b:v','0','-pix_fmt','yuv420p',...(s.audio?['-c:a','libopus','-b:a','160k']:[]));
    // Frames are validated at exactly the output dimensions before queueing,
    // so no scale filter pass is needed here.
    args.push('-r',String(s.fps),'-t',String(s.frames/s.fps),this.output);
    const child=spawn(process.env.KINOCRAFT_FFMPEG || 'ffmpeg',args,{windowsHide:true,stdio:['pipe','ignore','pipe']}); this.child=child;
    child.stderr.on('data',b=>{this.stderr=(this.stderr+b.toString()).slice(-8000)});
    child.stdin.on('error',()=>{});
    this.done=new Promise((resolve,reject)=>{
      child.once('error',e=>reject(new Error(`FFmpeg unavailable: ${e.message}. Install FFmpeg and add it to PATH.`)));
      child.once('close',code=>code===0?resolve():reject(new Error(`FFmpeg failed (${code}): ${this.stderr}`)));
    }); this.done.catch(()=>{});
  }
  // Frames are queued (bounded) and written to FFmpeg by a background pump,
  // so Chromium capture of the next frames overlaps FFmpeg consuming and
  // encoding the previous ones instead of blocking on the pipe each frame.
  notifyWaiters() { const waiters=this.waiters; this.waiters=[]; for(const resolve of waiters) resolve(); }
  waitForChange() { return new Promise(resolve=>this.waiters.push(resolve)); }
  async pump() {
    if(this.writing) return;
    this.writing=true;
    try {
      while(this.queue.length && !this.closed && !this.writerError) {
        const bytes=this.queue[0];
        await new Promise((resolve,reject)=>{
          const child=this.child;
          const cleanup=()=>{child.off('error',onError);child.off('close',onClose);};
          const onError=e=>{cleanup();reject(e);};
          const onClose=()=>onError(new Error(`FFmpeg stopped: ${this.stderr}`));
          child.once('error',onError);child.once('close',onClose);
          if(child.exitCode!==null || child.stdin.destroyed){onClose();return;}
          child.stdin.write(bytes,e=>{cleanup();e?reject(e):resolve();});
        });
        this.queue.shift(); this.queuedBytes-=bytes.length; this.notifyWaiters();
      }
    } catch(e) {
      if(!this.closed && !this.writerError) this.writerError=e;
      this.queue=[]; this.queuedBytes=0; this.notifyWaiters();
    } finally { this.writing=false; this.notifyWaiters(); }
  }
  async addFrame(index,bytes) {
    if(this.closed || this.adding || index!==this.count || index>=this.settings.frames) throw new Error('Unexpected frame sequence');
    const header=parseFrameHeader(bytes);
    if(!header||header.width!==this.settings.width||header.height!==this.settings.height) throw new Error('Invalid frame dimensions');
    // The first frame locks the pipe codec for the whole session (checkpoint
    // replays keep their original format; see layout renderer selection).
    if(this.frameFormat&&header.format!==this.frameFormat) throw new Error('Mixed frame formats in one export');
    if(this.writerError) throw this.writerError;
    const locking=!this.frameFormat;
    this.frameFormat??=header.format;
    try{this.start();}catch(e){if(locking)this.frameFormat=null;throw e;}
    this.adding=true;
    try {
      // Backpressure: at most 8 frames / 64MiB waiting for FFmpeg.
      while(this.queue.length>=8 || (this.queue.length>0 && this.queuedBytes+bytes.length>64*1024*1024)) {
        await this.waitForChange();
        if(this.closed) throw new Error('Unexpected frame sequence');
        if(this.writerError) throw this.writerError;
      }
      this.queue.push(bytes); this.queuedBytes+=bytes.length; this.count++;
      void this.pump();
    } finally { this.adding=false; }
  }
  async finish() {
    if(this.closed || this.adding || this.count!==this.settings.frames) throw new Error('Incomplete export');
    this.busy=true;
    while((this.queue.length || this.writing) && !this.writerError && !this.closed) await this.waitForChange();
    if(this.writerError) throw this.writerError;
    if(this.closed) throw new Error('Incomplete export');
    this.child.stdin.end(); await this.done;
    if (!(await stat(this.output)).size) throw new Error('FFmpeg produced an empty file');
    const {stdout} = await run(process.env.KINOCRAFT_FFPROBE || 'ffprobe', ['-v','error','-count_packets','-show_streams','-show_format','-of','json',this.output], {windowsHide:true,timeout:600000,maxBuffer:1024*1024,signal:this.probeAbort.signal});
    const info=JSON.parse(stdout); const video=info.streams.find(s=>s.codec_type==='video'); const audio=info.streams.find(s=>s.codec_type==='audio');
    const rate=video?.avg_frame_rate?.split('/').map(Number) ?? [];
    if (!video || Number(video.nb_read_packets)!==this.settings.frames || rate[0]/rate[1]!==this.settings.fps || video.width!==this.settings.width || video.height!==this.settings.height || Boolean(audio)!==this.settings.audio || Math.abs(Number(info.format.duration)-this.settings.frames/this.settings.fps)>0.05) throw new Error('Encoded video failed frame count, audio or duration verification');
    return this.output;
  }
  dispose() {
    return this.disposal ??= this.disposeResources();
  }
  async disposeResources() {
    this.closed=true; this.probeAbort.abort();
    this.queue=[]; this.queuedBytes=0; this.notifyWaiters();
    if(this.child){this.child.stdin.destroy(); if(this.child.exitCode===null)this.child.kill(); await this.done.catch(()=>{});}
    await rm(this.dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
}
