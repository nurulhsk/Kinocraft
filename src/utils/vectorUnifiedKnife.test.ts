import assert from 'node:assert/strict';
import test from 'node:test';
import {cutVectorPathWithKnife as cut,vectorUnifiedKnifeRestriction} from './vectorUnifiedKnife';
import {createVectorHistory,vectorHistoryReducer} from './vectorHistory';
import {validateVectorGraphic,type VectorGraphic,type VectorPath} from './vectorForge';

const path=(name:string,pathId:string,closed:boolean,nodes:VectorPath['nodes']):VectorPath=>({name,pathId,closed,nodes,
  fill:closed?'#215588':'none',stroke:closed?'none':'#337799',width:closed?0:5});
const open=path('Cubic','open',false,[{x:100,y:420,out:[300,640]},{x:700,y:580,in:[500,360]}]);
const polygon=path('Panel','closed',true,[{x:100,y:100},{x:500,y:100},{x:500,y:500},{x:380,y:500},{x:380,y:220},{x:220,y:220},{x:220,y:500},{x:100,y:500}]);
const target=path('Clipped paint','target',true,[{x:650,y:300},{x:900,y:300},{x:900,y:600},{x:650,y:600}]);
const source={...target,name:'Window',pathId:'path-knife-1',fill:'none'};
const locked={...target,name:'Locked other',pathId:'protected',locked:true};
const g:VectorGraphic={title:'Knife dispatch',paths:[open,polygon,target,source,locked],
  groups:[{id:'working',name:'Working group',members:['open','closed']},{id:'unrelated',name:'Other group',members:['target','protected']}],
  clips:[{target:2,source:3,rule:'evenodd'}]};
test('two knife modes preserve original group member identity and append every new piece to that group',()=>{
  const a=cut(g,0,[[150,500],[650,500]]);
  assert.equal(a.mode,'open');
  assert.deepEqual(a.pieceIndices,[0,1,2,3]);
  const openIds=a.graphic.paths.slice(0,4).map(p=>p.pathId);
  assert.equal(openIds[0],'open');
  assert.deepEqual(a.graphic.groups?.[0].members,[...openIds,'closed']);
  assert.strictEqual(a.graphic.groups?.[1],g.groups?.[1]);
  assert.strictEqual(a.graphic.paths[7],locked);
  const b=cut(a.graphic,4,[[60,300],[540,300]]);
  assert.equal(b.mode,'polygon');
  assert.deepEqual(b.pieceIndices,[4,5,6]);
  const closedIds=b.graphic.paths.slice(4,7).map(p=>p.pathId);
  assert.equal(closedIds[0],'closed');
  assert.deepEqual(b.graphic.groups?.[0].members,[...openIds,...closedIds]);
  assert.strictEqual(b.graphic.groups?.[1],g.groups?.[1]);
  assert.strictEqual(b.graphic.paths[7],target);
  assert.strictEqual(b.graphic.paths[8],source);
  assert.strictEqual(b.graphic.paths[9],locked);
  assert.deepEqual(b.graphic.clips,[{target:7,source:8,rule:'evenodd'}]);
  assert.equal(new Set(b.graphic.paths.map(p=>p.pathId)).size,10);
  assert.ok(validateVectorGraphic(b.graphic));
});
test('each Apply is one history action restoring group, clip and locked rows on Undo/Redo',()=>{
  const first=cut(g,0,[[150,500],[650,500]]);
  const initial={graphic:g,selection:{path:0,node:0,contour:0}};
  const applied=vectorHistoryReducer(createVectorHistory(initial),{type:'replace',snapshot:{graphic:first.graphic,selection:initial.selection}});
  assert.equal(applied.past.length,1);
  const back=vectorHistoryReducer(applied,{type:'undo'});
  assert.deepEqual(back.now,initial);
  assert.deepEqual(vectorHistoryReducer(back,{type:'redo'}).now,applied.now);
});
test('locked, hidden and clip participants cannot use either knife mode even outside UI',()=>{
  for(const i of [2,3])assert.throws(()=>cut(g,i,[[150,500],[650,500]]),/linked to a clip/);
  assert.throws(()=>cut(g,4,[[150,500],[650,500]]),/Unlock/);
  assert.throws(()=>cut({...g,paths:[{...open,locked:true},...g.paths.slice(1)]},0,[[150,500],[650,500]]),/Unlock/);
  assert.match(vectorUnifiedKnifeRestriction({...g,paths:[{...open,hidden:true},...g.paths.slice(1)]},0),/Show this path/);
});
