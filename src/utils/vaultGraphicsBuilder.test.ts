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

test('Three.js depth scenes fill the panel, stay in frame, differ by subject',()=>{
  const subjects=['planet orbit','submersible sank deeper beneath the surface toward the trench','inside the tunnel','layers of rock stacked','atom molecule'];
  const svgs=new Set<string>();
  for(const subject of subjects)for(const [aspect,W,H] of [['16:9',1280,720],['9:16',720,1280]] as const){
    const svg=buildVaultGraphic('cube','',[],{subject,aspectRatio:aspect,background:'#101820',ink:'#e8f0f8',accent:'#48c7b1'});
    svgs.add(svg);
    const pts=[...svg.matchAll(/points="([^"]+)"/g)].flatMap(m=>m[1].split(' ').map(q=>q.split(',').map(Number)));
    const xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1]);
    // Meaningful visible use: geometry spans most of the panel width
    // and height, without spilling far outside the frame.
    assert.ok(Math.max(...xs)-Math.min(...xs)>W*0.45,`${subject} ${aspect} too narrow`);
    assert.ok(Math.max(...ys)-Math.min(...ys)>H*0.35,`${subject} ${aspect} too short`);
    assert.ok(Math.min(...xs)>-W*0.08&&Math.max(...xs)<W*1.08,`${subject} ${aspect} x spill`);
    assert.ok(Math.min(...ys)>-H*0.08&&Math.max(...ys)<H*1.08,`${subject} ${aspect} y spill`);
    assert.ok(svg.length<400_000,`${subject} svg ${svg.length} bytes too heavy for preview`);
  }
  assert.equal(svgs.size,subjects.length*2);
});
