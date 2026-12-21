import test from 'node:test';
import assert from 'node:assert/strict';
import {captureVectorAppearance,previewVectorAppearance,type VectorAppearanceStyle} from './vectorAppearanceCopy';
import type {VectorGraphic,VectorPath} from './vectorForge';

const box=(x:number,y:number)=>[{x,y},{x:x+180,y},{x:x+180,y:y+125},{x,y:y+125}];
const src:VectorPath={name:'Style donor',closed:true,fill:'none',stroke:'none',width:0,nodes:box(100,100),
 cornerRadius:30,appearance:{opacity:.65,blendMode:'multiply'},shadow:{offsetX:12,offsetY:8,color:'#223344',opacity:.5,blur:8},
 paintStack:[{kind:'gradient',gradient:{kind:'radial',centerX:30,centerY:70,radius:68,stops:[{offset:0,color:'#ff7722',opacity:.6},{offset:1,color:'#633399'}]}},
  {kind:'stroke',stroke:'#226699',width:7,strokeStyle:{dash:[6,3],opacity:.5}}],
};
const target:VectorPath={name:'Compound target',closed:true,fillRule:'evenodd',fill:'#991100',stroke:'none',width:0,
 nodes:box(310,300),contours:[[{x:350,y:330},{x:400,y:330},{x:380,y:390}]]};
const mask:VectorPath={name:'Mask',closed:true,fill:'none',stroke:'none',width:0,nodes:box(310,300)};
const shape:VectorGraphic={title:'Styles',paths:[src,target,mask],clips:[{target:1,source:2,rule:'evenodd'}]};
const full={paint:true,compositing:true,lighting:true};
test('appearance copy contains only detached data, and paint change preserves target geometry and live clip',()=>{
 const copied=captureVectorAppearance(src);
 assert.deepEqual(Object.keys(copied),['paint','compositing','lighting']);
 assert.deepEqual(copied.paint.paintStack,src.paintStack);
 assert.notEqual(copied.paint.paintStack,src.paintStack);
 assert.doesNotMatch(JSON.stringify(copied),/Style donor|nodes|cornerRadius/);
 const next=previewVectorAppearance(shape,1,copied,{...full,compositing:false,lighting:false});
 assert.deepEqual(next.changed,['paint']);
 assert.equal(next.graphic.clips,shape.clips);
 assert.equal(next.graphic.paths[0],src);
 const applied=next.graphic.paths[1];
 assert.equal(applied.nodes,target.nodes);assert.equal(applied.contours,target.contours);assert.equal(applied.fillRule,'evenodd');
 assert.equal(applied.name,'Compound target');assert.equal(applied.cornerRadius,undefined);
 assert.equal(applied.shadow,undefined);assert.equal(applied.fill,'none');
 assert.notEqual(applied.paintStack,copied.paint.paintStack);
});
test('only explicitly selected composition or lighting transfers, including removing a missing source setting',()=>{
 const art={...shape,clips:undefined};
 const copied=captureVectorAppearance(src);
 const separate=previewVectorAppearance(art,1,copied,{...full,paint:false,lighting:false});
 assert.deepEqual(separate.changed,['compositing']);
 assert.deepEqual(separate.graphic.paths[1].appearance,src.appearance);
 assert.equal(separate.graphic.paths[1].fill,target.fill);
 assert.equal(separate.graphic.paths[1].shadow,undefined);
 const all=previewVectorAppearance(art,1,copied,full);
 assert.deepEqual(all.graphic.paths[1].shadow,src.shadow);
 assert.equal(previewVectorAppearance(all.graphic,1,copied,full).graphic,all.graphic);
 const cleared=previewVectorAppearance(all.graphic,1,captureVectorAppearance(target),{...full,paint:false,compositing:false});
 assert.equal(cleared.graphic.paths[1].shadow,undefined);
});
test('validator refuses lighting on clipped targets and source fills on open paths without changing the drawing',()=>{
 const before=JSON.stringify(shape);
 const copied=captureVectorAppearance(src);
 assert.throws(()=>previewVectorAppearance(shape,1,copied,full),/not supported on clipped artwork/);
 assert.equal(JSON.stringify(shape),before);
 const open={...shape,clips:undefined,paths:[src,{...target,closed:false,contours:undefined,fill:'none'}]};
 assert.throws(()=>previewVectorAppearance(open,1,copied,{...full,compositing:false,lighting:false}),/contains a fill/);
 assert.doesNotThrow(()=>previewVectorAppearance(open,1,copied,{...full,paint:false}));
});
test('unexpected appearance properties cannot overwrite geometry or clip data',()=>{
 const good=captureVectorAppearance(src);
 const malicious={...good,paint:{...good.paint,nodes:box(900,900),name:'Wrong'},
  compositing:{...good.compositing,cornerRadius:99},lighting:{...good.lighting,contours:[]}} as VectorAppearanceStyle;
 const art={...shape,clips:undefined};
 const next=previewVectorAppearance(art,1,malicious,full);
 assert.equal(next.graphic.paths[1].nodes,target.nodes);
 assert.equal(next.graphic.paths[1].name,target.name);
 assert.equal(next.graphic.paths[1].contours,target.contours);
 assert.equal(next.graphic.paths[1].cornerRadius,undefined);
});
