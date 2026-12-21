import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_GLOW,validateVectorGlow,vectorGlowDefinition,vectorGlowReference,vectorGlowSvg} from './vectorGlow';

test('outer glow is blurred alpha minus original alpha, then placed behind original',()=>{
  const g=vectorGlowDefinition(DEFAULT_VECTOR_GLOW,'path-glow-1');
  assert.deepEqual(g.blur,{in:'SourceAlpha',stdDeviation:9,result:'glow-blur'});
  assert.equal(g.edge.in,'glow-blur');assert.equal(g.edge.in2,'SourceAlpha');
  assert.equal(g.edge.k2,1);assert.equal(g.edge.k3,-1);
  assert.deepEqual(g.outer,['glow-painted','SourceGraphic']);
  assert.equal(g.filter.width,1256);
  assert.match(vectorGlowSvg(DEFAULT_VECTOR_GLOW,'path-glow-1'),/<feMergeNode in="SourceGraphic"/);
});
test('inner mask is the reverse difference; source-atop preserves original alpha',()=>{
  const inner={...DEFAULT_VECTOR_GLOW,mode:'inner' as const,color:'#22aaff',opacity:.4};
  const d=vectorGlowDefinition(inner,'path-glow-2');
  assert.equal(d.edge.in,'SourceAlpha');assert.equal(d.edge.in2,'glow-blur');
  assert.deepEqual(d.inner,{in:'glow-painted',in2:'SourceGraphic',operator:'atop'});
  assert.match(vectorGlowSvg(inner,'path-glow-2'),/<feFlood flood-color="#22aaff" flood-opacity="0.4"/);
});
test('inactive parameters preserve legacy SVG and invalid expressions are rejected',()=>{
  for(const glow of [undefined,{...DEFAULT_VECTOR_GLOW,radius:0},{...DEFAULT_VECTOR_GLOW,opacity:0}]){
    assert.equal(vectorGlowSvg(glow,'none'),'');assert.equal(vectorGlowReference(glow,'none'),undefined);
  }
  for(const bad of [{mode:'offset'},{radius:33},{radius:NaN},{opacity:-1},{color:'url(test)'},{filter:'custom'}])
    assert.throws(()=>validateVectorGlow({...DEFAULT_VECTOR_GLOW,...bad}));
  assert.throws(()=>vectorGlowSvg(DEFAULT_VECTOR_GLOW,'g" onload="bad'),/identifier/);
});
