import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 copySavedVectorGraphic,listSavedVectorGraphics,MAX_VECTOR_LIBRARY_ITEMS,removeSavedVectorGraphic,
 renameSavedVectorGraphic,saveVectorGraphic,VECTOR_GRAPHIC_LIBRARY_KEY,
} from './vectorGraphicLibrary';
import {vectorSvg,type VectorGraphic} from './vectorForge';

function memoryStorage(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}
const graphic:VectorGraphic={title:'Water gate',paths:[{
 name:'Steel body',closed:true,fill:'#112233',stroke:'#55aabb',width:4,
 gradient:{from:'#336677',to:'#88aadd',angle:160},
 nodes:[{x:90,y:100,out:[125,87]},{x:250,y:140,in:[238,125]},{x:100,y:280}],
}]};

test('save preserves editable paths, gradients and Bézier handles as versioned JSON and reloads independently',()=>{
 const storage=memoryStorage(),source=structuredClone(graphic);
 const saved=saveVectorGraphic(storage,source);
 const raw=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY)!;
 assert.equal(JSON.parse(raw).version,1);
 assert.ok(!raw.includes('<svg'));
 source.paths[0].nodes[0].x=11;
 saved.graphic.paths[0].nodes[0].x=12;
 const restored=listSavedVectorGraphics(storage)[0];
 assert.deepEqual(vectorSvg(restored.graphic),vectorSvg(graphic));
 const reusable=copySavedVectorGraphic(storage,restored.id);
 reusable.paths[0].nodes[0].out![0]=100;
 assert.equal(copySavedVectorGraphic(storage,restored.id).paths[0].nodes[0].out![0],125);
});

test('rename/remove affect only the selected saved item, not open copies or another drawing',()=>{
 const storage=memoryStorage();
 const a=saveVectorGraphic(storage,graphic);
 const b=saveVectorGraphic(storage,graphic,'Gate V2');
 const opened=copySavedVectorGraphic(storage,a.id);
 renameSavedVectorGraphic(storage,a.id,' Intake Gate ');
 assert.equal(copySavedVectorGraphic(storage,a.id).title,'Intake Gate');
 assert.equal(copySavedVectorGraphic(storage,b.id).title,'Gate V2');
 assert.equal(opened.title,graphic.title);
 removeSavedVectorGraphic(storage,b.id);
 assert.deepEqual(listSavedVectorGraphics(storage).map(i=>i.id),[a.id]);
 assert.throws(()=>removeSavedVectorGraphic(storage,b.id),/no longer available/);
});

test('inspect every persisted field and block writes on malformed, unknown or tampered storage',()=>{
 for(const raw of ['not-json','{"version":2,"items":[]}',JSON.stringify({version:1,items:[{
  id:'svg-injected',createdAt:2,updatedAt:2,graphic:{...graphic,paths:[{...graphic.paths[0],stroke:'url(https://invalid.example)'}]},
 }]}),JSON.stringify({version:1,items:[{id:'same',createdAt:0,updatedAt:0,graphic},{id:'same',createdAt:0,updatedAt:0,graphic}]})]){
  const storage=memoryStorage();storage.setItem(VECTOR_GRAPHIC_LIBRARY_KEY,raw);
  assert.throws(()=>listSavedVectorGraphics(storage),/left unchanged/);
  assert.throws(()=>saveVectorGraphic(storage,graphic),/left unchanged/);
  assert.throws(()=>renameSavedVectorGraphic(storage,'same','test'),/left unchanged/);
  assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),raw);
 }
});

test('reject entry overflow, storage quota errors and an unfinished drawing without writing',()=>{
 const storage=memoryStorage();
 assert.throws(()=>saveVectorGraphic(storage,{title:'Unfinished',paths:[]}));
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),null);
 for(let i=0;i<MAX_VECTOR_LIBRARY_ITEMS;i++)saveVectorGraphic(storage,graphic,`Drawing ${i+1}`);
 const atCapacity=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.throws(()=>saveVectorGraphic(storage,graphic),/up to/);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),atCapacity);
 const quota={...storage,setItem:()=>{throw Error('quota');}};
 assert.throws(()=>renameSavedVectorGraphic(quota,listSavedVectorGraphics(storage)[0].id,'rename'),/left unchanged/);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),atCapacity);
 storage.setItem(VECTOR_GRAPHIC_LIBRARY_KEY,'a'.repeat(1_000_001));
 assert.throws(()=>listSavedVectorGraphics(storage),/exceed the local library/);
});

test('saved drawing search folds case and Unicode while preserving saved order and copies',async()=>{
 const {filterSavedVectorGraphics}=await import('./vectorGraphicLibrary');
 const {downloadKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const storage=memoryStorage();
 const first=saveVectorGraphic(storage,graphic,'Café আলো');
 const second=saveVectorGraphic(storage,graphic,'মেঘের ছবি');
 const baseline=listSavedVectorGraphics(storage);
 const before=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.deepEqual(filterSavedVectorGraphics(baseline,'CAFE\u0301 আলো').map(item=>item.id),[first.id]);
 assert.deepEqual(filterSavedVectorGraphics(baseline,' ছবি ').map(item=>item.id),[second.id]);
 assert.deepEqual(filterSavedVectorGraphics(baseline,' '),baseline);
 assert.deepEqual(filterSavedVectorGraphics(baseline,'missing'),[]);
 const file=downloadKinoVectorDocument(copySavedVectorGraphic(storage,first.id));
 assert.deepEqual(parseKinoVectorDocument(file.json).graphic,first.graphic);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),before);
});

test('local categories combine with title filters without altering artwork, then travel in append-only backups',async()=>{
 const {filterSavedVectorGraphics,listVectorLibraryCategories,setSavedVectorCategory,createVectorLibraryBackup,mergeVectorLibraryBackup,previewVectorLibraryRestore}=await import('./vectorGraphicLibrary');
 const source=memoryStorage(),local=memoryStorage();
 const copy=saveVectorGraphic(source,graphic,'Café আলো'),fresh=saveVectorGraphic(source,graphic,'মেঘ ছবি');
 setSavedVectorCategory(source,copy.id,' Café   প্রকল্প ');setSavedVectorCategory(source,fresh.id,'CAFE\u0301 প্রকল্প');
 const filed=listSavedVectorGraphics(source);
 assert.deepEqual(listVectorLibraryCategories(filed),[{id:'topic:café প্রকল্প',label:'Café প্রকল্প'}]);
 assert.deepEqual(filterSavedVectorGraphics(filed,'ছবি','topic:café প্রকল্প').map(item=>item.id),[fresh.id]);
 assert.deepEqual(copySavedVectorGraphic(source,copy.id),copy.graphic);
 assert.throws(()=>setSavedVectorCategory(source,copy.id,'X\nY'),/single-line/);
 const localDuplicate=saveVectorGraphic(local,graphic,'Café আলো');setSavedVectorCategory(local,localDuplicate.id,'Keep');
 const backup=createVectorLibraryBackup(source),before=local.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.doesNotMatch(backup,/createdAt|updatedAt/);
 assert.deepEqual(previewVectorLibraryRestore(local,backup),{titles:['মেঘ ছবি'],available:23,duplicates:1});
 assert.equal(local.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),before);
 assert.deepEqual(mergeVectorLibraryBackup(local,backup),{added:1,duplicates:1});
 assert.equal(listSavedVectorGraphics(local).find(item=>item.id===localDuplicate.id)?.category,'Keep');
 assert.equal(listSavedVectorGraphics(local).find(item=>item.graphic.title==='মেঘ ছবি')?.category,'Café প্রকল্প');
 const updated=local.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.deepEqual(mergeVectorLibraryBackup(local,backup),{added:0,duplicates:2});
 assert.throws(()=>mergeVectorLibraryBackup(local,backup.replace('"version":1','"version":9')),/not a supported/);
 assert.equal(local.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),updated);
});

test('explicit saved updates preserve catalog identity and refuse concurrent metadata or drawing changes',async()=>{
 const {listSavedVectorGraphics,setSavedVectorCategory,updateSavedVectorGraphic}=await import('./vectorGraphicLibrary');
 const storage=memoryStorage();
 const first=saveVectorGraphic(storage,graphic,'Approved archive title');
 const other=saveVectorGraphic(storage,graphic,'Other source');
 setSavedVectorCategory(storage,first.id,'Project group');
 const archived=listSavedVectorGraphics(storage).find(item=>item.id===first.id)!;
 const draft={...graphic,title:'Untitled active drawing',paths:graphic.paths.map(p=>({...p,fill:'#2255cc'}))};
 const draftBefore=JSON.stringify(draft);
 updateSavedVectorGraphic(storage,archived,draft);
 const result=listSavedVectorGraphics(storage),same=result.find(item=>item.id===first.id)!;
 assert.equal(same.graphic.paths[0].fill,'#2255cc');
 assert.equal(same.graphic.title,'Approved archive title');
 assert.equal(same.category,'Project group');assert.equal(same.createdAt,first.createdAt);
 assert.deepEqual(result.find(item=>item.id===other.id)?.graphic,other.graphic);
 assert.equal(JSON.stringify(draft),draftBefore);
 const updated=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.throws(()=>updateSavedVectorGraphic(storage,archived,draft),/saved copy changed/);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),updated);
 setSavedVectorCategory(storage,first.id,'Filed elsewhere');
 const filed=storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY);
 assert.throws(()=>updateSavedVectorGraphic(storage,same,draft),/saved copy changed/);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),filed);
 const fresh=listSavedVectorGraphics(storage).find(item=>item.id===first.id)!;
 updateSavedVectorGraphic(storage,fresh,draft);
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),filed);
 assert.throws(()=>updateSavedVectorGraphic(storage,fresh,{...draft,paths:[]}));
 assert.equal(storage.getItem(VECTOR_GRAPHIC_LIBRARY_KEY),filed);
});
