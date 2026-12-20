import test from 'node:test';
import assert from 'node:assert/strict';
import {pathData,type VectorGraphic} from './vectorForge';
import {validateVectorClips,setVectorClip,remapVectorClips,replaceUnlinkedVectorPath,vectorClipPlan,vectorClipDefsSvg} from './vectorClip';

const doc:VectorGraphic={title:'Artwork',paths:['Paint','Window','Open stroke','Second'].map((name,i)=>({
 name,closed:i!==2,fill:'#336699',stroke:'none',width:0,nodes:[{x:0,y:0,out:[10,20]},{x:200,y:0},{x:100,y:400}]}))};
test('preview and export share the same bounded artboard-space clip geometry, and paint geometry stays editable',()=>{
 const clipped=setVectorClip(doc,0,1,'evenodd');
 assert.equal(clipped.paths,doc.paths);
 const plan=vectorClipPlan(clipped,'sample',pathData);
 assert.deepEqual(plan.definitions,[{id:'sample-clip-0',d:pathData(doc.paths[1]),rule:'evenodd'}]);
 assert.equal(plan.references[0],'url(#sample-clip-0)');
 assert.equal(plan.references[1],undefined);
 assert.match(vectorClipDefsSvg(plan),/<clipPath id="sample-clip-0" clipPathUnits="userSpaceOnUse"><path d="M 0 0 C 10 20/);
 assert.match(vectorClipDefsSvg(plan),/clip-rule="evenodd"/);
 assert.equal(setVectorClip(clipped,0).clips,undefined);
});
test('rejects self references, out-of-range paths, open sources, duplicates and nested/cyclic clips',()=>{
 for(const invalid of [
  [{source:0,target:0}], [{source:9,target:0}], [{source:2,target:0}],
  [{source:1,target:0},{source:3,target:0}], [{source:1,target:0},{source:3,target:1}],
  [{source:1,target:0},{source:0,target:1}], [{source:1,target:0,rule:'other'}],
 ])assert.throws(()=>validateVectorClips(invalid,doc.paths));
 assert.throws(()=>vectorClipPlan(doc,'" onload="boom',pathData));
});
test('multiple paint paths can reuse one window; reordering preserves links; removing either path removes link',()=>{
 const clipped=setVectorClip(setVectorClip(doc,2,1),0,1);
 assert.deepEqual(remapVectorClips(clipped,[2,0,1,3]).clips,[{target:0,source:2},{target:1,source:2}]);
 assert.equal(remapVectorClips(clipped,[0,2,3]).clips,undefined);
 assert.equal(remapVectorClips(clipped,[1,3]).clips,undefined);
 assert.throws(()=>remapVectorClips(clipped,[1,1]));
});
test('escapes serialized geometry attributes',()=>{
 const clipped=setVectorClip(doc,0,1);
 assert.match(vectorClipDefsSvg(vectorClipPlan(clipped,'sample',()=>'" onload="<"' )),/&quot; onload=&quot;&lt;&quot;/);
});

test('targets sharing a source and winding rule share one serialized definition',()=>{
 const shared=setVectorClip(setVectorClip(doc,0,1,'evenodd'),3,1,'evenodd');
 const plan=vectorClipPlan(shared,'sample',pathData);
 assert.equal(plan.definitions.length,1);
 assert.equal(plan.references[0],plan.references[3]);
 const distinct=setVectorClip(shared,3,1,'nonzero');
 assert.equal(vectorClipPlan(distinct,'sample',pathData).definitions.length,2);
});
test('a repair split shifts unrelated links atomically, and cannot cut a clip mask or paint target',()=>{
 const before=setVectorClip(doc,2,3,'evenodd');
 const replacements=[{...doc.paths[0],name:'Seam A'},{...doc.paths[0],name:'Seam B'}];
 const result=replaceUnlinkedVectorPath(before,0,replacements);
 assert.equal(result.paths[3],doc.paths[2]);
 assert.equal(result.paths[4],doc.paths[3]);
 assert.deepEqual(result.clips,[{target:3,source:4,rule:'evenodd'}]);
 assert.deepEqual(before.clips,[{target:2,source:3,rule:'evenodd'}]);
 for(const i of [2,3])assert.throws(()=>replaceUnlinkedVectorPath(before,i,replacements),/part of a clipping link/);
});
test('clip guard rejects active target lighting without dropping paint; inactive settings and unrelated effects remain',()=>{
 const shadow={color:'#223344',offsetX:10,offsetY:14,blur:5,opacity:.5};
 const glow={mode:'outer' as const,color:'#ff9955',radius:10,opacity:.8};
 for(const fx of [{shadow},{glow},{shadow,glow}]){
  const drawn:VectorGraphic={...doc,paths:doc.paths.map((p,i)=>i===0?{...p,...fx}:p)};
  const before=structuredClone(drawn);
  assert.throws(()=>setVectorClip(drawn,0,1),/not supported on clipped artwork/);
  assert.deepEqual(drawn,before);
 }
 const drawn:VectorGraphic={...doc,paths:doc.paths.map((p,i)=>i===0?{...p,shadow:{...shadow,opacity:0}}:i===3?{...p,shadow,glow}:p)};
 const applied=setVectorClip(drawn,0,1);
 assert.deepEqual(applied.paths[0].shadow,{...shadow,opacity:0});
 assert.deepEqual(applied.paths[3].glow,glow);
 assert.deepEqual(applied.clips,[{target:0,source:1}]);
});
