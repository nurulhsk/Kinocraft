import test from 'node:test';
import assert from 'node:assert/strict';
import {readStrokeDashInput,validateVectorStroke,vectorStrokeAttributes,vectorStrokeProps,vectorStrokeVisible} from './vectorStroke';
const base={stroke:'#244466',width:8};
test('older drawings retain their exact original SVG defaults',()=>{
  assert.equal(vectorStrokeAttributes(base),'stroke="#244466" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"');
});
test('advanced React stage properties and SVG attributes agree',()=>{
  const styled={...base,strokeStyle:{cap:'square' as const,join:'miter' as const,miterLimit:11,dash:[15,3,2,3],dashOffset:-8,opacity:.7}};
  assert.deepEqual(vectorStrokeProps(styled),{stroke:'#244466',strokeWidth:8,strokeLinecap:'square',strokeLinejoin:'miter',
    strokeDasharray:'15 3 2 3',strokeDashoffset:-8,strokeMiterlimit:11,strokeOpacity:.7});
  assert.match(vectorStrokeAttributes(styled),/stroke-dasharray="15 3 2 3" stroke-dashoffset="-8" stroke-miterlimit="11" stroke-opacity="0.7"/);
  assert.doesNotMatch(vectorStrokeAttributes({...base,strokeStyle:{join:'bevel',dashOffset:2,miterLimit:4}}),/dashoffset|miterlimit/);
});
test('custom dash input accepts dot, fractional, odd and reset patterns without mutating data',()=>{
  assert.deepEqual(readStrokeDashInput('0, 2.5, .25'),[0,2.5,.25]);
  assert.equal(readStrokeDashInput('  '),undefined);
  const dash=[1,2];
  assert.notEqual(validateVectorStroke({dash}).dash,dash);
  assert.equal(vectorStrokeVisible({...base,strokeStyle:{opacity:0}}),false);
  assert.equal(vectorStrokeVisible({...base,strokeStyle:{opacity:.01}}),true);
});
test('invalid limits and injected SVG attributes are rejected',()=>{
  for(const bad of [{cap:'x'}, {dash:[0,0]}, {dash:Array(13).fill(1)}, {dash:[-1]}, {join:'x'}, {miterLimit:0}, {opacity:Infinity}])
    assert.throws(()=>validateVectorStroke(bad),/stroke/i);
  for(const bad of ['2;3','1,,3','1,','url(1)','1e7','-5,8'])assert.throws(()=>readStrokeDashInput(bad),/numbers/i);
  assert.throws(()=>vectorStrokeAttributes({width:2,stroke:'" onload="alert(1)'}),/stroke color/i);
});
