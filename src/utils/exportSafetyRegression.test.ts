import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allocateOwnedOpfsExport} from './opfsExportOwnership';
import {ExportRasterBudget,BACKGROUND_RASTER_PIXEL_BUDGET,exportPrewarmCount} from './exportRasterBudget';
import {clearExportTextCaches,measureCached,wrapLines} from './exportTextCache';

class MockDirectory {
  readonly files=new Map<string,Uint8Array>();
  readonly deleted:string[]=[];
  async getFileHandle(name:string,opts?:{create?:boolean}){
    if(!this.files.has(name)){
      if(!opts?.create)throw new DOMException('missing','NotFoundError');
      this.files.set(name,new Uint8Array());
    }
    return {getFile:async()=>new File([this.files.get(name)!.slice()],name)};
  }
  async removeEntry(name:string){this.deleted.push(name);this.files.delete(name);}
}
const asDirectory=(d:MockDirectory)=>d as unknown as Pick<FileSystemDirectoryHandle,'getFileHandle'|'removeEntry'>;
test('OPFS concurrent outputs retain previous success and cancel only owned failure',async()=>{
 const d=new MockDirectory();
 const old='render-old-success-0000.mp4';d.files.set(old,new Uint8Array([7,8,9]));
 const a=await allocateOwnedOpfsExport(asDirectory(d),'mp4',()=> 'unique-job-a-0001');
 const b=await allocateOwnedOpfsExport(asDirectory(d),'mp4',()=> 'unique-job-b-0002');
 d.files.set(a.name,new Uint8Array([1,2,3]));
 d.files.set(b.name,new Uint8Array([4,5,6]));
 const ready=await a.finish('video/mp4');assert.equal(ready.size,3);
 await b.discardFailed();await a.discardFailed(); // finish may be followed by a late observer error
 assert.deepEqual(d.deleted,[b.name]);assert.deepEqual([...d.files.keys()],[old,a.name]);
 assert.deepEqual(new Uint8Array(await ready.arrayBuffer()),new Uint8Array([1,2,3]));
 assert.deepEqual(d.files.get(old),new Uint8Array([7,8,9]));
});
test('OPFS name collision never overwrites existing result, empty output can clean only itself',async()=>{
 const d=new MockDirectory();const tokens=['already-present-000','fresh-render-id-000'];
 const old='render-'+tokens[0]+'.webm';d.files.set(old,new Uint8Array([42]));
 const created=await allocateOwnedOpfsExport(asDirectory(d),'webm',()=>tokens.shift()!);
 assert.notEqual(created.name,old);await assert.rejects(created.finish('video/webm'),/no data/);
 await created.discardFailed();assert.deepEqual(d.deleted,[created.name]);assert.equal(d.files.get(old)![0],42);
});
test('full scene raster cache remains under 64MB even with 300 retained owners',()=>{
 const store=new ExportRasterBudget<object,string>(BACKGROUND_RASTER_PIXEL_BUDGET);
 const owners=Array.from({length:300},()=>({}));
 for(let i=0;i<owners.length;i++){
   assert.equal(store.set(owners[i],'1080p',String(i),1920*1080),true);
   assert.ok(store.retainedPixels<=BACKGROUND_RASTER_PIXEL_BUDGET);
 }
 assert.ok(store.size<=7);assert.equal(store.get(owners[0],'1080p'),undefined);
 assert.equal(store.get(owners[299],'1080p'),'299');
 assert.equal(store.set(owners[0],'oversize','x',BACKGROUND_RASTER_PIXEL_BUDGET+1),false);
 assert.ok(store.retainedPixels<=BACKGROUND_RASTER_PIXEL_BUDGET);
});
test('LRU refresh, replacement and prewarming stay bounded',()=>{
 const cache=new ExportRasterBudget<object,string>(10,2);
 const a={},b={},c={};
 cache.set(a,'x','first',4);cache.set(b,'x','second',4);
 assert.equal(cache.get(a,'x'),'first');
 cache.set(c,'x','third',4);assert.equal(cache.get(b,'x'),undefined);
 cache.set(a,'x','replacement',6);
 assert.equal(cache.retainedPixels,10);assert.equal(cache.get(a,'x'),'replacement');
 assert.equal(exportPrewarmCount(300,1920,1080),4);
 assert.ok(exportPrewarmCount(300,3840,2160)<=2);
 assert.equal(exportPrewarmCount(0,1920,1080),0);
});
test('text wrap cache uses letter and word spacing, rather than stale font-only widths',()=>{
 clearExportTextCaches();
 let called=0;
 const context={font:'20px sans-serif',letterSpacing:'0px',wordSpacing:'0px',
   measureText(text:string){called++;return {width:text.length*(10+parseFloat(this.letterSpacing))+text.split(' ').length*parseFloat(this.wordSpacing)} as TextMetrics;}};
 assert.equal(measureCached(context,'word word'),90);assert.deepEqual(wrapLines(context,'word word',95),['word word']);
 const before=called; assert.equal(measureCached(context,'word word'),90);assert.equal(called,before);
 context.letterSpacing='2px';assert.equal(measureCached(context,'word word'),108);assert.deepEqual(wrapLines(context,'word word',95),['word','word']);
 context.letterSpacing='0px';context.wordSpacing='10px';assert.deepEqual(wrapLines(context,'word word',95),['word','word']);
 clearExportTextCaches();const previous=called;measureCached(context,'word word');assert.ok(called>previous);
});
