import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VectorPath} from './vectorForge';
import {selectVectorMarquee,vectorMarqueeBounds,vectorMarqueeHits,vectorMarqueeMode,vectorMarqueePathBounds} from './vectorMarquee';
const line:VectorPath={name:'Line',closed:false,fill:'none',stroke:'#aabbcc',width:2,nodes:[{x:20,y:20},{x:40,y:40}]};

test('drag direction changes contains vs intersects; normalized geometry is identical',()=>{
  const a={x:10,y:30},b={x:30,y:10};
  assert.deepEqual(vectorMarqueeBounds(a,b),vectorMarqueeBounds(b,a));
  assert.equal(vectorMarqueeMode(a,b),'contains');
  assert.equal(vectorMarqueeMode(b,a),'intersects');
  const region=vectorMarqueeBounds(a,b),bounds=vectorMarqueePathBounds(line)!;
  assert.equal(vectorMarqueeHits(bounds,region,'intersects'),true);
  assert.equal(vectorMarqueeHits(bounds,region,'contains'),false);
});
test('cubic extrema count but unused open handles do not',()=>{
  const arch={...line,nodes:[{x:0,y:0,in:[-500,-500] as [number,number],out:[0,100] as [number,number]},
    {x:100,y:0,in:[100,100] as [number,number],out:[600,600] as [number,number]}]};
  assert.deepEqual(vectorMarqueePathBounds(arch),{left:-1,top:-1,right:101,bottom:76});
});
test('closed seam cubic and stroke miter are included in boundary',()=>{
  const fill:VectorPath={...line,closed:true,fill:'#000000',stroke:'none',nodes:[
    {x:0,y:0,in:[0,-100]},{x:10,y:10},{x:20,y:0,out:[20,-100]}]};
  assert.deepEqual(vectorMarqueePathBounds(fill),{left:0,top:-75,right:20,bottom:10});
  assert.deepEqual(vectorMarqueePathBounds({...line,strokeStyle:{join:'miter',miterLimit:6}}),{left:14,top:14,right:46,bottom:46});
});
test('stable ids are unioned only for additive selection; invisible paths ignored',()=>{
  const paths=[{id:'line',path:line},{id:'hidden',path:{...line,strokeStyle:{opacity:0}}}];
  const region={left:15,top:15,right:50,bottom:50};
  assert.deepEqual(selectVectorMarquee(paths,region,'contains',['other','line'],true),['other','line']);
  assert.deepEqual(selectVectorMarquee(paths,region,'contains',['other'],false),['line']);
});
test('touching stroked bounds count; disjoint boxes do not',()=>{
  const bounds=vectorMarqueePathBounds(line)!;
  assert.equal(vectorMarqueeHits(bounds,{left:41,right:50,top:41,bottom:50},'intersects'),true);
  assert.equal(vectorMarqueeHits(bounds,{left:41.01,right:50,top:41,bottom:50},'intersects'),false);
});

test('compound bounds include secondary rings; transparent whole-path paint is ignored',()=>{
  const c:VectorPath={...line,closed:true,fill:'#abcdef',stroke:'none',
    nodes:[{x:10,y:10},{x:10,y:80},{x:80,y:80}],
    contours:[[{x:200,y:200},{x:250,y:210},{x:220,y:230}]],
  };
  assert.deepEqual(vectorMarqueePathBounds(c),{left:10,top:10,right:250,bottom:230});
  assert.equal(vectorMarqueePathBounds({...c,appearance:{opacity:0}}),undefined);
});

test('visible stacked strokes enlarge marquee bounds like renderer/export',()=>{
  const stack:VectorPath={...line,stroke:'none',width:0,paintStack:[{kind:'stroke',stroke:'#ffffff',width:20}]};
  assert.deepEqual(vectorMarqueePathBounds(stack),{left:10,top:10,right:50,bottom:50});
  assert.deepEqual(vectorMarqueePathBounds(stack,true),{left:20,top:20,right:40,bottom:40});
});
