import test from 'node:test';
import assert from 'node:assert/strict';
import {moveVectorPaint,promoteVectorPaintStack,validateVectorPaintStack,vectorPaintDefinition,vectorPaintStackSvg,vectorPaintStackVisible,type VectorPaintEntry} from './vectorPaintStack';

const stack:VectorPaintEntry[]=[
  {kind:'stroke',stroke:'#111122',width:26,strokeStyle:{join:'bevel'}},
  {kind:'gradient',gradient:{kind:'radial',centerX:20,centerY:60,radius:100,stops:[{offset:0,color:'#ff0000'},{offset:1,color:'#0000ff'}]}},
  {kind:'fill',color:'#00ff88',opacity:.3},
  {kind:'stroke',stroke:'#fffabc',width:3,strokeStyle:{dash:[6,5],opacity:.6}},
];
const d='M 5 5 L 100 5 L 80 120 Z';
test('one geometry gets fully ordered independent fills, gradients and strokes',()=>{
  const layers=vectorPaintDefinition(stack,true,'path-a');
  assert.deepEqual(layers.map(({index,paint})=>[index,paint.kind]),[[0,'stroke'],[1,'gradient'],[2,'fill'],[3,'stroke']]);
  assert.equal(layers[1].props.fill,'url(#path-a-paint-1)');
  assert.equal(layers[2].props.fillOpacity,.3);
  assert.equal(layers[3].props.strokeDasharray,'6 5');
  const svg=vectorPaintStackSvg(stack,true,'path-a',d);
  assert.ok(svg.indexOf('radialGradient id="path-a-paint-1"')>0);
  assert.ok(svg.indexOf('stroke="#111122"')<svg.indexOf('fill="url(#path-a-paint-1)"'));
  assert.ok(svg.indexOf('fill="#00ff88"')<svg.indexOf('stroke="#fffabc"'));
  assert.equal((svg.match(/<path/g)??[]).length,4);
  assert.doesNotMatch(vectorPaintStackSvg(stack,true,'path-b',d),/path-a/);
});
test('reorder is immutable; disabled, transparent and open-fill treatments do not render',()=>{
  const moved=moveVectorPaint(stack,3,0);
  assert.equal(moved[0].kind,'stroke');
  assert.deepEqual(moved[0],stack[3]);
  assert.equal(stack[1].kind,'gradient');
  assert.deepEqual(vectorPaintDefinition(stack,false,'open').map(l=>l.paint.kind),['stroke','stroke']);
  assert.equal(vectorPaintStackVisible([{kind:'fill',color:'#aaccee',opacity:0}],true),false);
  assert.equal(vectorPaintStackVisible([{kind:'stroke',stroke:'#aaccee',width:2,enabled:false}],true),false);
  assert.equal(vectorPaintStackVisible([{kind:'stroke',stroke:'#aaccee',width:2,strokeStyle:{opacity:0}}],true),false);
});
test('promotion preserves the visible legacy styling with no duplicate paint payload',()=>{
  const gradient={from:'#ff2222',to:'#000022',angle:70};
  const converted=promoteVectorPaintStack({closed:true,fill:'#112233',gradient,stroke:'#446688',width:12,strokeStyle:{cap:'square'}});
  assert.deepEqual(converted.paintStack,[{kind:'gradient',gradient},{kind:'stroke',stroke:'#446688',width:12,strokeStyle:{cap:'square'}}]);
  assert.equal(converted.fill,'none');
  assert.equal(converted.stroke,'none');
  assert.equal(converted.gradient,undefined);
  assert.equal(converted.strokeStyle,undefined);
  assert.equal(vectorPaintStackVisible(promoteVectorPaintStack({closed:false,fill:'#aaccff',stroke:'none',width:0}).paintStack,false),false);
});
test('stack size and nested values are safe; no custom attributes or injection',()=>{
  for(const invalid of [[],Array(7).fill(stack[0]),[{kind:'fill',color:'url(http://example.org)'}],
    [{kind:'fill',color:'#aaaaff',opacity:-1}],[{kind:'fill',color:'#aaaaff',enabled:'yes'}],
    [{kind:'stroke',stroke:'#ffffff',width:100}],[{kind:'fill',color:'#aaaaff',gradient:stack[1]}],
    [{kind:'stroke',stroke:'#ffffff',width:8,strokeStyle:{dash:[0,0]}}],
    [{kind:'gradient',gradient:{from:'#ffffff',to:'none',angle:90}}],
  ])assert.throws(()=>validateVectorPaintStack(invalid));
  assert.throws(()=>vectorPaintStackSvg(stack,true,'id" onload="bad',d),/identifier/);
  assert.throws(()=>vectorPaintStackSvg(stack,true,'id','" onload="bad'),/geometry/);
});
