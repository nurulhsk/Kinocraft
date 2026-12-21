import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {vectorGuideAnchors,vectorGuideMarqueeCandidates} from './vectorCanvasGuideClip';
import {selectVectorMarquee} from './vectorMarquee';
const box=(name:string,a:number,b:number,fill='#abc123'):VectorPath=>({
  name,closed:true,fill,stroke:'none',width:0,nodes:[{x:a,y:a},{x:b,y:a},{x:b,y:b},{x:a,y:b}],
});
const file:VectorGraphic={title:'Two targets',paths:[box('Outside',100,200),box('Overlaps',350,650),box('Mask',400,600,'none')],
  clips:[{target:0,source:2,rule:'evenodd'},{target:1,source:2,rule:'evenodd'}]};
test('shared mask intersects candidate bounds; empty intersection and invisible source omitted',()=>{
  const hits=vectorGuideMarqueeCandidates(file);
  assert.equal(hits.length,1);
  assert.deepEqual(hits[0].bounds,{left:400,top:400,right:600,bottom:600});
  assert.deepEqual(selectVectorMarquee(hits,{left:360,top:360,right:390,bottom:390},'intersects',[],false),[]);
  assert.deepEqual(selectVectorMarquee(hits,{left:399,top:399,right:601,bottom:601},'contains',[],false),[1]);
});
test('measurement checks exact mask predicate/rule and never snaps unpainted mask anchors',()=>{
  const fixture:VectorGraphic={...file,paths:[box('Outside',100,200),box('Overlaps',450,650),file.paths[2]]};
  const result=vectorGuideAnchors(fixture,(d,rule)=>{
    assert.match(d,/M 400 400/);assert.equal(rule,'evenodd');
    return p=>p.x>=400&&p.x<=600&&p.y>=400&&p.y<=600;
  });
  assert.deepEqual(result,[{x:450,y:450,anchorLabel:'Overlaps, contour 1, anchor 1'}]);
});
