import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {editableVectorMaskIndices,previewVectorClipEdit} from './vectorClipEditing';

const path=(name:string,x:number,closed=true):VectorPath=>({name,closed,fill:closed?'#3399cc':'none',stroke:'#995533',width:3,nodes:[
 {x,y:100},{x:x+50,y:100},{x:x+50,y:200},{x,y:200},
]});
const drawing:VectorGraphic={title:'Clip link',paths:[path('Target',100),path('Named closed mask',130),path('Open guide',330,false),path('Unrelated closed',380)]};

test('preview is immutable, keeps named mask paint by default and accepts an editable even–odd link',()=>{
 const old=structuredClone(drawing);
 assert.deepEqual(editableVectorMaskIndices(drawing,0),[1,3]);
 const next=previewVectorClipEdit(drawing,0,{kind:'link',source:1,rule:'evenodd',hideMaskPaint:false});
 assert.deepEqual(next.clips,[{target:0,source:1,rule:'evenodd'}]);
 assert.equal(next.paths,drawing.paths);
 assert.deepEqual(drawing,old);
 assert.throws(()=>previewVectorClipEdit(next,0,{kind:'link',source:1,rule:'evenodd',hideMaskPaint:false}),/already set/);
});
test('explicit hide changes only the shared mask’s opacity; unlink preserves the other link and mask paint data',()=>{
 const base:VectorGraphic={...drawing,clips:[{target:3,source:1}],paths:drawing.paths.map((p,i)=>i===1?{...p,appearance:{opacity:.3,blendMode:'multiply'}}:p)};
 const next=previewVectorClipEdit(base,0,{kind:'link',source:1,rule:'nonzero',hideMaskPaint:true});
 assert.equal(next.paths[0],base.paths[0]);
 assert.deepEqual(next.paths[1].appearance,{opacity:0,blendMode:'multiply'});
 assert.equal(next.paths[1].fill,base.paths[1].fill);
 assert.equal(next.paths[1].stroke,base.paths[1].stroke);
 assert.equal(next.paths[1].nodes,base.paths[1].nodes);
 const unlink=previewVectorClipEdit(next,0,{kind:'unlink'});
 assert.deepEqual(unlink.clips,[{target:3,source:1}]);
 assert.equal(unlink.paths,next.paths);
 assert.deepEqual(base.paths[1].appearance,{opacity:.3,blendMode:'multiply'});
});
test('rejects open, self, clipped or lighting-incompatible masks/targets without changing data',()=>{
 assert.throws(()=>previewVectorClipEdit(drawing,0,{kind:'link',source:2,rule:'evenodd',hideMaskPaint:true}),/different closed path/);
 assert.throws(()=>previewVectorClipEdit(drawing,0,{kind:'link',source:0,rule:'evenodd',hideMaskPaint:true}),/different closed path/);
 const linked=previewVectorClipEdit(drawing,0,{kind:'link',source:1,rule:'nonzero',hideMaskPaint:false});
 assert.throws(()=>previewVectorClipEdit(linked,3,{kind:'link',source:0,rule:'nonzero',hideMaskPaint:false}),/not itself clipped/);
 const lit:VectorGraphic={...drawing,paths:drawing.paths.map((p,i)=>i===0?{...p,glow:{mode:'outer',color:'#ffffff',radius:4,opacity:1}}:p)};
 const snapshot=structuredClone(lit);
 assert.throws(()=>previewVectorClipEdit(lit,0,{kind:'link',source:1,rule:'nonzero',hideMaskPaint:true}),/Shadow and glow/);
 assert.deepEqual(lit,snapshot);
});

test('applying or removing a preview is one global history edit, undo restores link and paint together',async()=>{
 const {createVectorHistory,vectorHistoryReducer}=await import('./vectorHistory');
 let state=createVectorHistory({graphic:drawing,selection:{path:0,node:2,contour:0}});
 const apply=(before:VectorGraphic,after:VectorGraphic)=>vectorHistoryReducer(state,
  {type:'update',apply:old=>old.graphic===before?{...old,graphic:after}:old});
 const preview=previewVectorClipEdit(drawing,0,{kind:'link',source:1,rule:'evenodd',hideMaskPaint:true});
 assert.equal(state.past.length,0);
 state=apply(drawing,preview);
 assert.equal(state.past.length,1);assert.equal(state.now.graphic.paths[1].appearance?.opacity,0);
 assert.deepEqual(state.now.graphic.clips,[{target:0,source:1,rule:'evenodd'}]);
 state=apply(preview,previewVectorClipEdit(preview,0,{kind:'unlink'}));
 assert.equal(state.past.length,2);assert.equal(state.now.graphic.clips,undefined);
 state=vectorHistoryReducer(state,{type:'undo'});
 assert.equal(state.now.graphic,preview);
 state=vectorHistoryReducer(state,{type:'undo'});
 assert.equal(state.now.graphic,drawing);assert.equal(state.now.graphic.paths[1].appearance,undefined);
 assert.deepEqual(state.now.selection,{path:0,node:2,contour:0});
 state=vectorHistoryReducer(state,{type:'redo'});
 assert.equal(state.now.graphic,preview);
 assert.equal(state.now.graphic.paths[1].appearance?.opacity,0);
 const stale=apply(drawing,previewVectorClipEdit(drawing,0,{kind:'link',source:3,rule:'nonzero',hideMaskPaint:false}));
 assert.equal(stale.now.graphic,preview);
 assert.equal(stale.past.length,state.past.length);
});
