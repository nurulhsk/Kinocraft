import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_INNER_SHADOW,validateVectorInnerShadow,vectorInnerShadowDefinition,vectorInnerShadowReference,vectorInnerShadowSvg} from './vectorInnerShadow';

test('samples source alpha, reverses the offset for an intuitive inner edge and preserves exact source alpha',()=>{
  const d=vectorInnerShadowDefinition({...DEFAULT_VECTOR_INNER_SHADOW,offsetX:14,offsetY:-10,blur:5},'inner-g0');
  assert.deepEqual(d.blur,{in:'SourceAlpha',stdDeviation:5,result:'inner-shadow-blur'});
  assert.deepEqual(d.offset,{in:'inner-shadow-blur',dx:-14,dy:10,result:'inner-shadow-offset'});
  assert.deepEqual(d.mask,{in:'SourceAlpha',in2:'inner-shadow-offset',operator:'arithmetic',k2:1,k3:-1,result:'inner-shadow-mask'});
  assert.deepEqual(d.finish,{in:'inner-shadow-painted',in2:'SourceGraphic',operator:'atop'});
  assert.equal(d.filter.width,1448);
  assert.match(vectorInnerShadowSvg(DEFAULT_VECTOR_INNER_SHADOW,'inner-g0'),/<feComposite in="inner-shadow-painted" in2="SourceGraphic" operator="atop"/);
  assert.equal(vectorInnerShadowReference(DEFAULT_VECTOR_INNER_SHADOW,'inner-g0'),'url(#inner-g0)');
});
test('no-op configurations preserve original image and emit no filter',()=>{
  for(const shadow of [undefined,{...DEFAULT_VECTOR_INNER_SHADOW,opacity:0},
    {...DEFAULT_VECTOR_INNER_SHADOW,offsetX:0,offsetY:0,blur:0}]){
    assert.equal(vectorInnerShadowSvg(shadow,'g0'),'');
    assert.equal(vectorInnerShadowReference(shadow,'g0'),undefined);
  }
});
test('bounds and allowlist reject invalid values, payloads, and identifiers',()=>{
  for(const bad of [{offsetX:100},{blur:NaN},{opacity:1.01},{color:'url(test)'},{source:'glow'}])
    assert.throws(()=>validateVectorInnerShadow({...DEFAULT_VECTOR_INNER_SHADOW,...bad}));
  assert.throws(()=>vectorInnerShadowSvg(DEFAULT_VECTOR_INNER_SHADOW,'g"onload="bad'),/identifier/);
});
