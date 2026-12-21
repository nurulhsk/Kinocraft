import test from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorPathAppearance,vectorPathAppearanceAttributes,vectorPathAppearanceProps,
  vectorPathAppearanceVisible,VECTOR_BLEND_ISOLATION_ATTRIBUTES,VECTOR_BLEND_ISOLATION_PROPS} from './vectorPathAppearance';

test('omits default appearance to preserve legacy projects and SVG',()=>{
  assert.equal(validateVectorPathAppearance(undefined),undefined);
  assert.equal(validateVectorPathAppearance({opacity:1,blendMode:'normal'}),undefined);
  assert.equal(vectorPathAppearanceAttributes({opacity:1,blendMode:'normal'}),'');
  assert.equal(vectorPathAppearanceVisible(undefined),true);
});
test('whole-path opacity and blend are equivalent native SVG attributes in React and serialization',()=>{
  const appearance={opacity:.62,blendMode:'multiply' as const};
  assert.deepEqual(vectorPathAppearanceProps(appearance),{opacity:.62,style:{mixBlendMode:'multiply'}});
  assert.equal(vectorPathAppearanceAttributes(appearance),' opacity="0.62" style="mix-blend-mode:multiply"');
  assert.equal(vectorPathAppearanceAttributes({blendMode:'screen'}),' style="mix-blend-mode:screen"');
  assert.equal(vectorPathAppearanceAttributes({blendMode:'overlay'}),' style="mix-blend-mode:overlay"');
  assert.equal(vectorPathAppearanceVisible({opacity:0,blendMode:'screen'}),false);
  assert.equal(VECTOR_BLEND_ISOLATION_PROPS.style.isolation,'isolate');
  assert.equal(VECTOR_BLEND_ISOLATION_ATTRIBUTES,' style="isolation:isolate"');
});
test('rejects unsafe, unsupported, or invalid opacity or blend metadata',()=>{
  for(const value of [false,null,[],{opacity:-1},{opacity:1.01},{opacity:NaN},{blendMode:'background:url(test)'},
    {blendMode:'color-dodge'},{style:{mixBlendMode:'screen'}}])assert.throws(()=>validateVectorPathAppearance(value));
});
