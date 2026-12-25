import test from 'node:test';
import assert from 'node:assert/strict';
import {raceRowPositions,sampleSeries} from './dataMotion';
import {moveLayerOrder,paintOrder} from './layerOrder';
import {stageLayerZIndex,sortStageLayers} from './stageLayerCache';
import type {CanvasElement} from '../types/studio';

test('bar race crosses at actual value intersection; unequal values never invert',()=>{
 const values=[[0,20],[100,0]],actualCross=1/6;
 assert.deepEqual(sampleSeries(values,.25),[25,15]);
 assert.ok(raceRowPositions(values,.25)[0]<raceRowPositions(values,.25)[1]);
 assert.ok(raceRowPositions(values,.1)[0]>raceRowPositions(values,.1)[1]);
 const cross=raceRowPositions(values,actualCross);
 assert.ok(Math.abs(cross[0]-cross[1])<1e-9);
});
test('simultaneous/ordered/mixed crossovers cannot put larger values below smaller',()=>{
 const datasets=[
  [[30,0,15],[0,30,15]], [[11,20,1],[50,0,40],[0,45,30]],
  [[10,10,20],[20,10,0],[5,40,15]], [[100,0,50,10,40,75],[0,100,20,90,3,15],[40,60,80,20,5,70]],
  [[8,8,8],[8,8,8],[8,9,8]],
 ];
 for(const values of datasets)for(let p=0;p<=240;p++){
  const t=p/240,v=sampleSeries(values,t),rows=raceRowPositions(values,t);
  assert.equal(rows.length,v.length);
  rows.forEach(r=>assert.ok(Number.isFinite(r)&&r>=-1e-9&&r<=v.length-1+1e-9));
  for(let a=0;a<v.length;a++)for(let b=0;b<v.length;b++)
   if(v[a]>v[b]+1e-9)assert.ok(rows[a]<=rows[b]+1e-9,`rank contradicts data at ${t}: ${v} / ${rows}`);
 }
});
test('fractional model paint ranks become positive integer CSS ranks in the same order',()=>{
 const el=(id:string,zIndex:number):CanvasElement=>({id,label:id,type:'shape',x:2,y:3,width:20,height:20,color:'#fff',opacity:1,fontSize:12,animation:'none',delay:0,zIndex});
 const source=[el('backdrop',-12),el('one',20),el('two',20),el('three',20)];
 const moved=moveLayerOrder(source,'two','down');
 assert.ok(moved.some(e=>!Number.isInteger(e.zIndex)));
 const stage=sortStageLayers(moved).map((e,i)=>({id:e.id,zIndex:stageLayerZIndex(i)}));
 assert.ok(stage.every(e=>Number.isInteger(e.zIndex)&&e.zIndex>0));
 assert.deepEqual(stage.map(e=>e.id),paintOrder(moved).map(e=>e.id));
 assert.deepEqual(stage.map(e=>e.id),['backdrop','two','one','three']);
 assert.deepEqual(source.map(e=>e.zIndex),[-12,20,20,20]);
});
