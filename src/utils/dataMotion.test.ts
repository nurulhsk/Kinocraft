import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,readData,defaultData,sampleSeries,treemap,comparisonMetrics,DATA_GRAPHICS,comparisonBarGeometry,fitDataFont} from './dataMotion';
test('CSV accepts BOM, quoted commas, escaped quotes, CRLF and embedded newlines',()=>{assert.deepEqual(parseCSV('\uFEFFtime,"A, B",C\r\n"first\nperiod",2,3\r\n'),[['time','A, B','C'],['first\nperiod','2','3']]);assert.equal(parseCSV('x,y\n"a""b",2')[1][0],'a"b');});
test('CSV rejects malformed, nonnumeric, negative and ragged data',()=>{for(const csv of ['x,y\n"bad,2','x,y\na,','x,y\na,NaN','x,y\na,2,3','x,y\na,-2'])assert.throws(()=>readData('dm-race',csv));assert.doesNotThrow(()=>readData('dm-line','time,A\n2020,-2'));});
test('linear interpolation preserves endpoints and series values',()=>{assert.deepEqual(sampleSeries([[10,20],[30,0]],.25),[15,15]);assert.deepEqual(sampleSeries([[10,20],[30,0]],1),[30,0]);assert.deepEqual(sampleSeries([[10,20]],.5),[10,20]);});
test('treemap areas proportional to input',()=>{const items=[{label:'a',value:40},{label:'b',value:30},{label:'c',value:20},{label:'d',value:10}];const boxes=treemap(items,0,0,200,100);for(const b of boxes)assert.ok(Math.abs(b.w*b.h/20000-b.value/100)<1e-9);});
test('default data valid and serializable for each graphic',()=>{for(const [kind] of DATA_GRAPHICS){const d=defaultData(kind);assert.deepEqual(d,JSON.parse(JSON.stringify(d)));assert.doesNotThrow(()=>readData(kind,d.csv));}});

test('comparison metrics preserve linear, area and share proportions',()=>{const m=comparisonMetrics([100,25,0]);assert.equal(m[1].linear,.25);assert.equal(m[1].areaRadius,.5);assert.equal(m[1].share,.2);assert.equal(m[1].ratio,.25);assert.equal(m[2].linear,0);});
test('comparison validates labels, nonnegative values, limits and reference',()=>{for(const csv of ['label,value\na,-1','label,value\na,0','label,value\na,2\na,3'])assert.throws(()=>readData('dm-compare',csv));assert.throws(()=>readData('dm-ratio','label,value\na,0\nb,1'));assert.throws(()=>readData('dm-circles','label,value\na,1\nb,2\nc,3\nd,4\ne,5'));assert.doesNotThrow(()=>readData('dm-share','label,value\na,0\nb,2'));});

test('comparison bars: both values proportional, capped, labels fitted not clipped',()=>{
 const bars=comparisonBarGeometry([40,85]);
 assert.equal(bars.length,2); assert.ok(Math.abs(bars[0].w/bars[1].w-40/85)<1e-9);
 assert.ok(bars.every(b=>b.w<=104&&b.h>=7));
 const measure=(t:string,fs:number)=>t.length*fs*.6;
 assert.ok(measure('85 percent',fitDataFont('85 percent',measure,54,10,7))<=54);
});
