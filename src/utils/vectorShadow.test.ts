import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_SHADOW,validateVectorShadow,vectorShadowDefinition,vectorShadowReference,vectorShadowSvg} from './vectorShadow';
test('legacy and zero-opacity shadows do not produce an empty visual filter',()=>{
  assert.equal(validateVectorShadow(undefined),undefined);
  assert.equal(vectorShadowSvg(undefined,'g0-shadow'),'');
  const invisible={...DEFAULT_VECTOR_SHADOW,opacity:0};
  assert.equal(vectorShadowSvg(invisible,'g0-shadow'),'');
  assert.equal(vectorShadowReference(invisible,'g0-shadow'),undefined);
});
test('shadow is rendered from exact source alpha, with native separate blur, offset, tint and original merge',()=>{
  const s={...DEFAULT_VECTOR_SHADOW,offsetX:-36,offsetY:15,blur:9,opacity:.7,color:'#ff5500'};
  const d=vectorShadowDefinition(s,'forge-shadow-2');
  assert.equal(d.blur.in,'SourceAlpha');
  assert.deepEqual(d.merge,['shadow-painted','SourceGraphic']);
  assert.deepEqual(d.offset,{in:'shadow-blur',dx:-36,dy:15,result:'shadow-offset'});
  assert.equal(d.filter.width,1448);
  assert.equal(vectorShadowReference(s,d.filter.id),'url(#forge-shadow-2)');
  const svg=vectorShadowSvg(s,d.filter.id);
  assert.match(svg,/<feGaussianBlur in="SourceAlpha" stdDeviation="9"/);
  assert.match(svg,/<feFlood flood-color="#ff5500" flood-opacity="0.7"/);
  assert.match(svg,/<feComposite in="shadow-color" in2="shadow-offset" operator="in"/);
  assert.doesNotMatch(svg,/href|foreignObject|image/);
});
test('accepts extremes and rejects injected properties, invalid offsets/opacity or bad identifiers',()=>{
  assert.equal(validateVectorShadow({...DEFAULT_VECTOR_SHADOW,offsetX:-96,offsetY:96,blur:32})?.offsetY,96);
  for(const invalid of [{color:'url(example)'},{offsetX:97},{offsetY:-100},{blur:40},{opacity:NaN},{filter:'something'}])
    assert.throws(()=>validateVectorShadow({...DEFAULT_VECTOR_SHADOW,...invalid}));
  assert.throws(()=>vectorShadowSvg(DEFAULT_VECTOR_SHADOW,'x" onload="bad'),/identifier/);
});
