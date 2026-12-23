import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVaultGraphic} from './vaultGraphicsBuilder';
import {literalDataRows} from './rendererSelection';

test('actual D3 bar SVG renders normalized magnitude ratios and original literal displayed units',()=>{
  const rows=literalDataRows('Sales grew from 10 million to 2 billion.');
  const svg=buildVaultGraphic('bar','',rows);
  const widths=[...svg.matchAll(/<rect x="385" y="[^"]+" width="([^"]+)"/g)].map(m=>Number(m[1]));
  assert.deepEqual(widths,[3.5,700]);
  assert.match(svg,/>10 million<\/text>/);
  assert.match(svg,/>2 billion<\/text>/);
});
test('portrait D3 and Three geometry authored at the actual full-bleed aspect',()=>{
  const rows=literalDataRows('Sales grew from 10 million to 2 billion.');
  for(const [aspect,w,h] of [['9:16',720,1280],['4:5',800,1000],['1:1',1000,1000]] as const){
    const svg=buildVaultGraphic('bar','',rows,{aspectRatio:aspect});
    assert.match(svg,new RegExp(`viewBox="0 0 ${w} ${h}"`));
    assert.match(svg,/>10 million<\/text>/);
    assert.match(svg,/>2 billion<\/text>/);
    const geometry=buildVaultGraphic('cube','',[],{subject:'planet orbit',aspectRatio:aspect});
    assert.match(geometry,new RegExp(`viewBox="0 0 ${w} ${h}"`));
    assert.ok((geometry.match(/<polygon/g)??[]).length>100);
    assert.doesNotMatch(geometry,/NaN|Infinity/);
  }
});
