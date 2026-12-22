import { mkdir, open, readFile, rename, lstat, realpath, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { validateSettings } from './offlineEncoder.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const MAX_BYTES = 2 * 1024 ** 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
async function atomic(path, bytes) {
  const temp = path + '.' + randomUUID() + '.tmp';
  const fd = await open(temp, 'wx', 0o600);
  try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
  await rename(temp, path);
}
async function regular(path, max) {
  const st = await lstat(path);
  if (!st.isFile() || st.isSymbolicLink() || st.size > max) throw Error('Unsafe checkpoint file');
  return readFile(path);
}
// Single writer only; root must be private to the local application account.
export class ExportCheckpoint {
  static async open(root, id, settings) {
    if (!UUID.test(id)) throw Error('Invalid checkpoint identity');
    await mkdir(root, {recursive:true, mode:0o700});
    root = await realpath(root);
    const dir = join(root,id);
    if (settings) await mkdir(dir,{mode:0o700});
    const st = await lstat(dir);
    if (!st.isDirectory() || st.isSymbolicLink() || await realpath(dir)!==resolve(dir)) throw Error('Unsafe checkpoint directory');
    const cp = new ExportCheckpoint(dir);
    if(settings) {
      cp.state={version:1,settings:validateSettings(settings),frames:[],audio:[],samples:0,bytes:0};
      await cp.save();
    } else {
      cp.state=JSON.parse(await regular(join(dir,'manifest.json'),32*1024*1024));
      const s=cp.state;
      s.settings=validateSettings(s.settings);
      if(s.version!==1 || !Array.isArray(s.frames) || !Array.isArray(s.audio) || !Number.isSafeInteger(s.samples) || s.samples<0 || s.frames.length>s.settings.frames) throw Error('Invalid checkpoint manifest');
      let total=0;
      for(let i=0;i<s.frames.length;i++){const b=await cp.read(i);total+=b.length;if(total>MAX_BYTES)throw Error('Checkpoint quota exceeded');}
      let samples=0;
      for(let i=0;i<s.audio.length;i++){
        const b=await cp.readAudio(i);
        samples+=b.length/4;total+=b.length;
        if(total>MAX_BYTES)throw Error('Checkpoint quota exceeded');
      }
      if(samples!==s.samples || samples>Math.round(s.settings.frames/s.settings.fps*48000) || (!s.settings.audio && samples))throw Error('Invalid checkpoint audio count');
      if(total!==s.bytes)throw Error('Checkpoint byte count mismatch');
    }
    return cp;
  }
  constructor(dir){this.dir=dir;this.busy=false;
    /** @type {{version:number,settings:ReturnType<typeof validateSettings>,frames:string[],audio:string[],samples:number,bytes:number}} */
    this.state={version:1,settings:validateSettings({width:720,height:720,frames:1,fps:24,format:'mp4',audio:false}),frames:[],audio:[],samples:0,bytes:0};
  }
  async save(){await atomic(join(this.dir,'manifest.json'),JSON.stringify(this.state));}
  async read(i){
    if(!Number.isInteger(i)||i<0||i>=this.state.frames.length)throw Error('Invalid checkpoint index');
    const b=await regular(join(this.dir,i+'.png'),16*1024*1024);
    if(digest(b)!==this.state.frames[i])throw Error('Checkpoint integrity mismatch');
    return b;
  }
  async readAudio(i){
    if(!Number.isInteger(i)||i<0||i>=this.state.audio.length)throw Error('Invalid audio index');
    const b=await regular(join(this.dir,'audio-'+i+'.pcm'),8*1024*1024);
    if(!b.length||b.length%4||digest(b)!==this.state.audio[i])throw Error('Checkpoint audio integrity mismatch');
    return b;
  }
  async appendAudio(offset,b){
    const s=this.state,total=Math.round(s.settings.frames/s.settings.fps*48000);
    if(this.busy||!s.settings.audio||s.frames.length||offset!==s.samples||!Buffer.isBuffer(b)||!b.length||b.length%4||b.length>8*1024*1024||offset+b.length/4>total)throw Error('Unexpected checkpoint audio sequence');
    if(s.bytes+b.length>MAX_BYTES)throw Error('Checkpoint quota exceeded');
    this.busy=true;
    try{
      await atomic(join(this.dir,'audio-'+s.audio.length+'.pcm'),b);
      s.audio.push(digest(b));s.samples+=b.length/4;s.bytes+=b.length;
      try{await this.save();}catch(e){s.audio.pop();s.samples-=b.length/4;s.bytes-=b.length;throw e;}
    }finally{this.busy=false;}
  }
  async append(i,b){
    if((this.state.settings.audio && this.state.samples!==Math.round(this.state.settings.frames/this.state.settings.fps*48000))||this.busy||i!==this.state.frames.length||i>=this.state.settings.frames)throw Error('Unexpected checkpoint sequence');
    if(!Buffer.isBuffer(b)||b.length<24||b.length>16*1024*1024||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(16)!==this.state.settings.width||b.readUInt32BE(20)!==this.state.settings.height)throw Error('Invalid checkpoint frame');
    if(this.state.bytes+b.length>MAX_BYTES)throw Error('Checkpoint quota exceeded');
    this.busy=true;
    try{
      await atomic(join(this.dir,i+'.png'),b);
      this.state.frames.push(digest(b));this.state.bytes+=b.length;
      try{await this.save();}catch(e){this.state.frames.pop();this.state.bytes-=b.length;throw e;}
    }finally{this.busy=false;}
  }
  async replay(encoder){let offset=0;for(let i=0;i<this.state.audio.length;i++){const b=await this.readAudio(i);await encoder.appendAudio(offset,b);offset+=b.length/4;}for(let i=0;i<this.state.frames.length;i++)await encoder.addFrame(i,await this.read(i));}
}
