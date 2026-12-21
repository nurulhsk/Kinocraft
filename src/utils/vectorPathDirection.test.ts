import assert from 'node:assert/strict';
import test from 'node:test';
import {pathData,type VectorPath} from './vectorForge';
import {reverseVectorPath,reversedVectorAnchor} from './vectorPathDirection';

const open:VectorPath={name:'Open',pathId:'curve',closed:false,fill:'none',stroke:'#234567',width:5,
 strokeStyle:{dash:[4,7]},nodes:[{x:12,y:24,out:[17,89]},{x:66,y:108,in:[39,101],out:[90,115]},{x:160,y:105,in:[140,118]}]};
test('reversing a cubic exchanges endpoints and control points without changing styling, twice restores native data',()=>{
 const reversed=reverseVectorPath(open);
 assert.equal(pathData(open),'M 12 24 C 17 89 39 101 66 108 C 90 115 140 118 160 105');
 assert.equal(pathData(reversed),'M 160 105 C 140 118 90 115 66 108 C 39 101 17 89 12 24');
 assert.equal(reversed.pathId,open.pathId);
 assert.equal(reversed.strokeStyle,open.strokeStyle);
 assert.deepEqual(reverseVectorPath(reversed),open);
 assert.deepEqual([0,1,2].map(i=>reversedVectorAnchor(i,3,false)),[2,1,0]);
});
test('closed compounds keep each start anchor and reverse both rings with fill rule and coordinates intact',()=>{
 const compound:VectorPath={...open,closed:true,fill:'#224466',fillRule:'nonzero',
  contours:[[{x:50,y:85},{x:45,y:90},{x:58,y:91,out:[55,83]}]]};
 const reversed=reverseVectorPath(compound);
 assert.equal(reversed.fillRule,'nonzero');
 assert.deepEqual([reversed.nodes[0].x,reversed.contours![0][0].x],[12,50]);
 assert.equal(pathData(reversed),'M 12 24 L 160 105 C 140 118 90 115 66 108 C 39 101 17 89 12 24 Z M 50 85 C 50 85 55 83 58 91 L 45 90 L 50 85 Z');
 assert.deepEqual(reverseVectorPath(reversed),compound);
 assert.deepEqual([0,1,2,3].map(i=>reversedVectorAnchor(i,4,true)),[0,3,2,1]);
 assert.equal(reversedVectorAnchor(7,4,true),0);
});
