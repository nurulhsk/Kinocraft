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
      cp.state={version:1,settings:validateSettings(settings),frames:[],bytes:0};
      if(cp.state.settings.audio) throw Error('Audio checkpoints not yet supported');
      await cp.save();
    } else {
      cp.state=JSON.parse(await regular(join(dir,'manifest.json'),32*1024*1024));
      const s=cp.state;
      if(s.version!==1 || !Array.isArray(s.frames) || validateSettings(s.settings).audio || s.frames.length>s.settings.frames) throw Error('Invalid checkpoint manifest');
      let total=0;
      for(let i=0;i<s.frames.length;i++){const b=await cp.read(i);total+=b.length;if(total>MAX_BYTES)throw Error('Checkpoint quota exceeded');}
      if(total!==s.bytes)throw Error('Checkpoint byte count mismatch');
    }
    return cp;
  }
  constructor(dir){this.dir=dir;this.busy=false;}
  async save(){await atomic(join(this.dir,'manifest.json'),JSON.stringify(this.state));}
  async read(i){
    if(!Number.isInteger(i)||i<0||i>=this.state.frames.length)throw Error('Invalid checkpoint index');
    const b=await regular(join(this.dir,i+'.png'),16*1024*1024);
    if(digest(b)!==this.state.frames[i])throw Error('Checkpoint integrity mismatch');
    return b;
  }
  async append(i,b){
    if(this.busy||i!==this.state.frames.length||i>=this.state.settings.frames)throw Error('Unexpected checkpoint sequence');
    if(!Buffer.isBuffer(b)||b.length<24||b.length>16*1024*1024||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(16)!==this.state.settings.width||b.readUInt32BE(20)!==this.state.settings.height)throw Error('Invalid checkpoint frame');
    if(this.state.bytes+b.length>MAX_BYTES)throw Error('Checkpoint quota exceeded');
    this.busy=true;
    try{
      await atomic(join(this.dir,i+'.png'),b);
      this.state.frames.push(digest(b));this.state.bytes+=b.length;
      try{await this.save();}catch(e){this.state.frames.pop();this.state.bytes-=b.length;throw e;}
    }finally{this.busy=false;}
  }
  async replay(encoder){for(let i=0;i<this.state.frames.length;i++)await encoder.addFrame(i,await this.read(i));}
}
