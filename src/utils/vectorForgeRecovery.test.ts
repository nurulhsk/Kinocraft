import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorGraphic} from './vectorForge';
import {
 emptyVectorRecovery,parseVectorRecovery,recoveryDrawing,recoverySignature,VECTOR_RECOVERY_KEY,
 VECTOR_RECOVERY_MAX_CHARS,writeVectorRecovery,
} from './vectorForgeRecovery';

const imported:VectorGraphic={title:'Private external brief',description:'https://private.example/raw memo',
 paths:[{name:'private path source',closed:true,fill:'#001155',stroke:'#ee6677',width:2,
  nodes:[{x:100,y:100,out:[108,230]},{x:600,y:100},{x:600,y:600},{x:100,y:600}],
  contours:[[{x:240,y:250},{x:340,y:250},{x:340,y:350},{x:240,y:350}]],fillRule:'evenodd',
  gradient:{kind:'linear',angle:44,stops:[{offset:0,color:'#001155'},{offset:.4,color:'#aa4433',opacity:.6},{offset:1,color:'#eeddaa'}]},
  strokeStyle:{cap:'square',join:'bevel',dash:[4,6],dashOffset:3,opacity:.6},
  appearance:{opacity:.62,blendMode:'multiply'},
  shadow:{color:'#223344',offsetX:14,offsetY:-9,blur:11,opacity:.48},
  glow:{mode:'inner',color:'#ff7722',radius:22,opacity:.71},
 }]};
function memory(){
 let raw:string|null=null;
 return {getItem:()=>raw,setItem:(key:string,next:string)=>{assert.equal(key,VECTOR_RECOVERY_KEY);raw=next;}};
}
test('projects validated recovery geometry and full compound paint without descriptions, names or other data',()=>{
 const dirty={...imported,prompt:'MODEL INPUT',source:'https://private.example/file'};
 const saved=recoveryDrawing(dirty),raw=JSON.stringify(saved);
 assert.equal(saved.title,'Recovered vector draft');
 assert.equal(saved.paths[0].name,'Path 1');
 for(const secret of ['Private external','private.example','private path','MODEL INPUT','description','prompt','source'])
  assert.ok(!raw.includes(secret));
 for(const field of ['nodes','contours','fillRule','strokeStyle','gradient','appearance','shadow','glow'] as const)
  assert.deepEqual(saved.paths[0][field],imported.paths[0][field]);
 assert.equal(recoverySignature(imported),recoverySignature({...imported,title:'Changed name only',description:'Changed'}));
 assert.notEqual(recoverySignature(imported),recoverySignature({...imported,paths:[{...imported.paths[0],fill:'#334455'}]}));
 saved.paths[0].nodes[0].out![0]=102;
 assert.equal(imported.paths[0].nodes[0].out![0],108);
});

test('one versioned snapshot is read/replaced only when expected local revision matches',()=>{
 const store=memory();
 assert.deepEqual(parseVectorRecovery(null),{version:1,enabled:false,draft:null});
 const enabled=writeVectorRecovery(store,null,emptyVectorRecovery(true));
 const draft={version:1 as const,enabled:true,draft:{capturedAt:123,graphic:recoveryDrawing(imported)}};
 const saved=writeVectorRecovery(store,enabled,draft);
 assert.deepEqual(parseVectorRecovery(saved),draft);
 assert.throws(()=>writeVectorRecovery(store,enabled,emptyVectorRecovery(false)),/another tab/);
 assert.equal(store.getItem(),saved);
 writeVectorRecovery(store,saved,emptyVectorRecovery(true));
 assert.equal(parseVectorRecovery(store.getItem()).draft,null);
});

test('corrupt/private/unknown or oversized state is rejected and never auto-replaced',()=>{
 const valid={version:1,enabled:true,draft:{capturedAt:123,graphic:recoveryDrawing(imported)}};
 for(const value of ['not-json',JSON.stringify({...valid,version:2}),JSON.stringify({...valid,enabled:false}),
  JSON.stringify({...valid,prompt:'x'}),
  JSON.stringify({...valid,draft:{...valid.draft,external:'x'}}),
  JSON.stringify({...valid,draft:{...valid.draft,graphic:{...valid.draft.graphic,title:'Secret'}}}),
  JSON.stringify({...valid,draft:{...valid.draft,graphic:{...valid.draft.graphic,description:'Secret'}}}),
  JSON.stringify({...valid,draft:{...valid.draft,graphic:{...valid.draft.graphic,paths:[{...valid.draft.graphic.paths[0],glow:{mode:'outer',color:'url(https://invalid.example)',radius:5,opacity:.3}}]}}}),
  ' '.repeat(VECTOR_RECOVERY_MAX_CHARS+1)])assert.throws(()=>parseVectorRecovery(value));
 const store=memory();
 store.setItem(VECTOR_RECOVERY_KEY,'invalid legacy text');
 assert.throws(()=>parseVectorRecovery(store.getItem()),/No drawing was restored or overwritten/);
 assert.equal(store.getItem(),'invalid legacy text');
 assert.doesNotThrow(()=>writeVectorRecovery(store,'invalid legacy text',emptyVectorRecovery(false)));
});

test('unavailable browser storage never reports success or changes existing contents',()=>{
 const store=memory();
 const raw=writeVectorRecovery(store,null,emptyVectorRecovery(false));
 const limited={...store,setItem:()=>{throw Error('QuotaExceededError');}};
 assert.throws(()=>writeVectorRecovery(limited,raw,emptyVectorRecovery(true)),/Browser storage/);
 assert.equal(store.getItem(),raw);
});

test('recovery keeps validated local clip indices without names, hrefs, or dangling links',()=>{
 const target={...imported.paths[0],shadow:undefined,glow:undefined};
 const source={...target,name:'private mask path',fill:'none',stroke:'none',width:0,gradient:undefined};
 const g:VectorGraphic={...imported,paths:[target,source],clips:[{target:0,source:1,rule:'evenodd'}]};
 const captured=recoveryDrawing(g);
 assert.deepEqual(captured.clips,g.clips);
 assert.equal(captured.paths[1].name,'Path 2');
 assert.ok(!JSON.stringify(captured).includes('private'));
 assert.notEqual(recoverySignature(g),recoverySignature({...g,clips:undefined}));
 const store=memory();
 const valid=writeVectorRecovery(store,null,{...emptyVectorRecovery(true),draft:{capturedAt:10,graphic:captured}});
 assert.deepEqual(parseVectorRecovery(valid).draft?.graphic.clips,g.clips);
 for(const clip of [{target:0,source:42},{target:0,source:1,href:'https://private.example'},
  {target:0,source:0},{target:1,source:0,rule:'invalid'}]){
  const corrupt=JSON.parse(valid);corrupt.draft.graphic.clips=[clip];
  assert.throws(()=>parseVectorRecovery(JSON.stringify(corrupt)),/could not be validated/);
  assert.equal(store.getItem(),valid);
 }
});
