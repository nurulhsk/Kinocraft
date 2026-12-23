import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveCompound,changeLiveCompound,finishLiveCompound,preserveLiveCompounds,LIVE_COMPOUND_MODES} from './vectorLiveCompound';
import {validateVectorGraphic,vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';
import {downloadKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {recoveryDrawing,parseVectorRecovery} from './vectorForgeRecovery';
import {createVectorHistory,vectorHistoryReducer} from './vectorHistory';
const rect=(name:string,x:number,y:number,w:number,h:number,fill:string,id:string):VectorPath=>({name,pathId:id,nodes:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],fill,closed:true,stroke:'none',width:0});
const a=rect('Private back',100,100,400,400,'#ff0000','path-a'),b=rect('Private front',300,200,400,400,'#0000ff','path-b');
const graphic:VectorGraphic={title:'Document',paths:[a,b]};
const area=(path:VectorPath)=>[path.nodes,...(path.contours??[])].reduce((sum,n)=>sum+Math.abs(n.reduce((s,p,i)=>s+p.x*n[(i+1)%n.length].y-p.y*n[(i+1)%n.length].x,0))/2,0);
test('all four operations retain original geometry/paint and produce actual net area',()=>{
 const expected=[260000,100000,60000,200000];
 for(const [i,mode] of LIVE_COMPOUND_MODES.entries()){
  const output=createLiveCompound(graphic,1,0,mode).graphic;
  assert.equal(output.paths.length,1);assert.equal(area(output.paths[0]),expected[i]);assert.deepEqual(output.paths[0].liveCompound?.sources,[a,b]);
  assert.doesNotThrow(()=>validateVectorGraphic(output));assert.match(vectorSvg(output),/fill-rule="evenodd"/);
  assert.deepEqual(finishLiveCompound(output,0,'release').graphic,graphic);
 }
});
test('live operand movement and mode update recompute results through native saved document',()=>{
 const output=createLiveCompound(graphic,0,1,'intersect').graphic;
 const moved=changeLiveCompound(output,0,'intersect',1,100,0).graphic;
 assert.equal(area(moved.paths[0]),30000);
 const changed=changeLiveCompound(moved,0,'unite').graphic;
 assert.equal(area(changed.paths[0]),290000);
 const reopened=parseKinoVectorDocument(downloadKinoVectorDocument(changed).json).graphic;
 assert.deepEqual(reopened,validateVectorGraphic(changed));
 assert.equal(finishLiveCompound(reopened,0,'release').graphic.paths[1].nodes[0].x,400);
 const expanded=finishLiveCompound(reopened,0,'expand').graphic;
 assert.equal(expanded.paths[0].liveCompound,undefined);assert.equal(vectorSvg(expanded),vectorSvg(reopened));
});
test('native history records creation, operand change, release and undo without source loss',()=>{
 let h=createVectorHistory({graphic,selection:{path:0,node:0}});
 const edit=(g:VectorGraphic)=>{h=vectorHistoryReducer(h,{type:'update',apply:s=>({...s,graphic:g})});};
 edit(createLiveCompound(graphic,0,1,'unite').graphic);
 edit(changeLiveCompound(h.now.graphic,0,'exclude',1,50,0).graphic);
 edit(finishLiveCompound(h.now.graphic,0,'release').graphic);
 assert.equal(h.past.length,3);assert.equal(h.now.graphic.paths[1].nodes[0].x,350);
 h=vectorHistoryReducer(h,{type:'undo'});assert.equal(h.now.graphic.paths[0].liveCompound?.mode,'exclude');
 h=vectorHistoryReducer(h,{type:'undo'});assert.equal(h.now.graphic.paths[0].liveCompound?.mode,'unite');
 h=vectorHistoryReducer(h,{type:'undo'});assert.deepEqual(h.now.graphic,graphic);
});
test('reject unsupported operands, links, empty results, and stale authored geometry',()=>{
 assert.throws(()=>createLiveCompound({...graphic,paths:[{...a,stroke:'#000000',width:2},b]},0,1,'unite'),/simple .*solid/);
 assert.throws(()=>createLiveCompound({...graphic,paths:[{...a,locked:true},b]},0,1,'unite'),/unlocked/);
 assert.throws(()=>createLiveCompound({...graphic,clips:[{source:0,target:1}]},0,1,'unite'),/clip links/);
 assert.throws(()=>createLiveCompound({...graphic,paths:[a,rect('far',700,700,100,100,'#00ff00','far')]},0,1,'intersect'),/empty/);
 const live=createLiveCompound(graphic,0,1,'unite').graphic;
 const invalid={...live,paths:[{...live.paths[0],nodes:live.paths[0].nodes.map(p=>({...p,x:p.x+1}))}]};
 assert.throws(()=>validateVectorGraphic(invalid),/no longer matches/);assert.equal(preserveLiveCompounds(live,invalid),live);
 assert.throws(()=>changeLiveCompound(live,0,'unite',0,1000,0),/inside the artboard/);
 assert.throws(()=>parseKinoVectorDocument(JSON.stringify({format:'kinocraft.vector-forge',version:1,graphic:{...live,paths:[{...live.paths[0],liveCompound:{...live.paths[0].liveCompound,surprise:true}}]}})),/simple .*solid/);
});
test('recovery retains sources but removes names and identities',()=>{
 const live=createLiveCompound(graphic,0,1,'unite').graphic;
 const recovered=recoveryDrawing(live);
 assert.doesNotMatch(JSON.stringify(recovered),/Private|path-a|path-b/);
 assert.equal(recovered.paths[0].liveCompound?.sources.length,2);
 assert.doesNotThrow(()=>parseVectorRecovery(JSON.stringify({version:1,enabled:true,draft:{capturedAt:1,graphic:recovered}})));
 assert.equal(area(recovered.paths[0]),260000);
});
test('unrelated clip wiring is remapped while operand grouping is declined',()=>{
 const c=rect('mask',700,700,100,100,'#00ff00','path-c'),d=rect('clipped',720,720,100,100,'#00ff00','path-d');
 const source={...graphic,paths:[a,b,c,d],clips:[{source:2,target:3}]};
 const combined=createLiveCompound(source,0,1,'unite').graphic;
 assert.deepEqual(combined.clips,[{source:1,target:2}]);
 assert.deepEqual(finishLiveCompound(combined,0,'release').graphic.clips,source.clips);
 assert.throws(()=>createLiveCompound({...graphic,groups:[{id:'group',name:'Source group',members:['path-a','path-b']}]},0,1,'unite'),/groups/);
});
