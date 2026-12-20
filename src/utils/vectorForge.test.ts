import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic,moveVectorPoint,vectorSvg,type VectorGraphic} from './vectorForge';

const art:VectorGraphic={title:'Curved vessel',paths:[{name:'Body',closed:true,fill:'#336688',stroke:'#112233',width:5,
  gradient:{from:'#5588aa',to:'#112244',angle:45},
  nodes:[{x:100,y:200,out:[200,20]},{x:900,y:200,in:[800,20]},{x:500,y:880}]}]};

test('editable cubic and gradient are serialized into one self-contained SVG',()=>{
 const svg=vectorSvg(art);
 assert.match(svg,/viewBox="0 0 1000 1000">/);
 assert.match(svg,/C 200 20 800 20 900 200/);
 assert.match(svg,/fill="url\(#g0\)"/);
 assert.match(svg,/stop-color="#112244"/);
 const next=moveVectorPoint(art,0,0,'out',310,60);
 assert.match(vectorSvg(next),/C 310 60 800 20 900 200/);
 assert.deepEqual(art.paths[0].nodes[0].out,[200,20]);
});

test('rejects executable paints, nonfinite coordinates and degenerate closed geometry',()=>{
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],fill:'url(https://example.com/a)'}]}));
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],nodes:[{x:NaN,y:1},{x:1,y:2},{x:3,y:4}]}]}));
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],nodes:art.paths[0].nodes.slice(0,2)}]}));
});
