import {test} from 'node:test';
import assert from 'node:assert/strict';
import {vectorSvg} from './vectorForge';
import {quantizeFlatTraceColors,traceFlatVectorColors} from './vectorColorTrace';

const defaults={maxColors:2,alphaThreshold:128,simplification:0};
const defaultColors={'R':[180,21,31,255],'B':[22,73,175,255],'.':[250,250,250,0],'l':[248,130,86,50]};
function pixels(rows:string[],colors:Record<string,number[]>=defaultColors){
 return {width:rows[0].length,height:rows.length,data:Uint8ClampedArray.from(rows.flatMap(row=>Array.from(row).flatMap(k=>colors[k])))};
}
test('exact flat colors survive deterministic quantization, while low-alpha pixels stay unlabeled',()=>{
 const source=pixels(['RRl.','RBBB','....']);
 const a=quantizeFlatTraceColors(source,defaults),b=quantizeFlatTraceColors(source,defaults);
 assert.deepEqual(a,b);
 assert.deepEqual(a.palette,[{hex:'#1649af',pixels:3},{hex:'#b4151f',pixels:3}]);
 assert.deepEqual(Array.from(a.labels),[1,1,-1,-1,1,0,0,0,-1,-1,-1,-1]);
});
test('median-cut picks actual source swatches up to the requested maximum, never fabricated blended colors',()=>{
 const colors={A:[12,50,150,255],B:[11,49,145,255],C:[250,200,61,255],D:[240,199,55,255],
  E:[160,72,40,255],F:[162,74,38,255],G:[12,100,58,255]};
 const source=pixels(['ABAABBCCD','ABCCDDCDE','EEFFEFFGG','GGGGGGGGG'],colors);
 const converted=quantizeFlatTraceColors(source,{...defaults,maxColors:4});
 assert.equal(converted.palette.length,4);
 const allowed=Object.values(colors).map(rgb=>'#'+rgb.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join(''));
 assert.ok(converted.palette.every(p=>allowed.includes(p.hex)));
 assert.equal(converted.palette.reduce((sum,item)=>sum+item.pixels,0),source.width*source.height);
 assert.throws(()=>quantizeFlatTraceColors(source,{...defaults,maxColors:1}),/2 and 6/);
});
test('transparent counters remain honest transparent holes in native editable even-odd color regions',()=>{
 const rows=['...........','.RRRRR.....','.R...R..BB.','.R...R..BB.','.RRRRR.....','...........'];
 const source=pixels(rows),old=source.data.slice();
 const made=traceFlatVectorColors(source,defaults);
 assert.equal(made.graphic.paths.length,2);
 assert.equal(made.holes,1);
 const red=made.graphic.paths.find(p=>p.fill==='#b4151f')!;
 assert.equal(red.fillRule,'evenodd');
 assert.deepEqual(red.contours?.map(p=>p.length),[4]);
 assert.equal(made.quantizedRgba[(2*source.width+3)*4+3],0);
 const svg=vectorSvg(made.graphic);
 assert.ok(svg.includes('fill-rule="evenodd"')&&!svg.includes('<image'));
 assert.deepEqual(source.data,old);
});
test('a ring inside another color yields separate actual compound and region data',()=>{
 const source=pixels(['RRRRRRR','RBBBBBR','RB...BR','RB...BR','RBBBBBR','RRRRRRR']);
 const out=traceFlatVectorColors(source,defaults);
 assert.equal(out.graphic.paths.length,2);
 assert.equal(out.holes,2);
 assert.ok(out.graphic.paths.every(p=>p.contours?.length===1));
});
test('fails closed rather than dropping holes when the native contour count is exceeded',()=>{
 const rows=Array.from({length:13},(_,y)=>Array.from({length:13},(_,x)=>[3,6,9].includes(x)&&[3,6,9].includes(y)?'.':'R').join(''));
 assert.throws(()=>traceFlatVectorColors(pixels(rows),defaults),/compound-path limit/);
 assert.throws(()=>traceFlatVectorColors(pixels(['....']),defaults),/No opaque colors/);
});
