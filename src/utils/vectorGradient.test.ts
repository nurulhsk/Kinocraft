import test from 'node:test';
import assert from 'node:assert/strict';
import {addVectorGradientStop, editableVectorGradient, validateVectorGradient, vectorGradientDefinition, vectorGradientSvg} from './vectorGradient';

const legacy={from:'#112233',to:'#abcdef',angle:90};
const stops=[{offset:1,color:'#aabbcc'},{offset:0,color:'#112233'},
  {offset:.5,color:'#010203',opacity:.3},{offset:.5,color:'#fedcba'}];

test('legacy fields round-trip and preserve original axis, stop offsets, and SVG',()=>{
  assert.deepEqual(validateVectorGradient(legacy),legacy);
  assert.deepEqual(editableVectorGradient(legacy),{kind:'linear',angle:90,stops:[
    {offset:0,color:'#112233'},{offset:1,color:'#abcdef'}]});
  assert.equal(vectorGradientSvg(legacy,'g0'),'<linearGradient id="g0" x1="50%" y1="0%" x2="50%" y2="100%"><stop offset="0" stop-color="#112233"/><stop offset="1" stop-color="#abcdef"/></linearGradient>');
});

test('radial stage descriptor and serialized export have identical center, radius, and ordered stops',()=>{
  const gradient={kind:'radial' as const,centerX:28,centerY:71,radius:125,stops};
  const def=vectorGradientDefinition(gradient);
  assert.deepEqual(def,{tag:'radialGradient',attributes:{cx:'28%',cy:'71%',r:'125%'},stops:[
    {offset:0,stopColor:'#112233',stopOpacity:1},{offset:.5,stopColor:'#010203',stopOpacity:.3},
    {offset:.5,stopColor:'#fedcba',stopOpacity:1},{offset:1,stopColor:'#aabbcc',stopOpacity:1}]});
  assert.equal(vectorGradientSvg(gradient,'g1'),'<radialGradient id="g1" cx="28%" cy="71%" r="125%"><stop offset="0" stop-color="#112233"/><stop offset="0.5" stop-color="#010203" stop-opacity="0.3"/><stop offset="0.5" stop-color="#fedcba"/><stop offset="1" stop-color="#aabbcc"/></radialGradient>');
  assert.equal(stops[0].offset,1,'validation does not mutate undo/history input');
});

test('adds a bounded midpoint while retaining all original stops and transparency',()=>{
  const input={kind:'linear' as const,angle:140,stops:[{offset:0,color:'#000000',opacity:0},{offset:1,color:'#ffffff',opacity:1}]};
  let result=addVectorGradientStop(input);
  assert.deepEqual(result.stops[1],{offset:.5,color:'#808080',opacity:.5});
  assert.equal(result.kind,'linear');
  for(let i=0;i<20;i++) result=addVectorGradientStop(result);
  assert.equal(result.stops.length,12);
});

test('rejects injected SVG, bad offsets, bad radius and unbounded payloads',()=>{
  for(const bad of [
    {kind:'linear',angle:Infinity,stops},{kind:'radial',centerX:0,centerY:100,radius:0,stops},
    {kind:'linear',angle:0,stops:[...stops,{offset:NaN,color:'#000000'}]},
    {kind:'linear',angle:0,stops:[...stops,{offset:0,color:'url(http://example.org)'}]},
    {kind:'linear',angle:0,stops:Array(13).fill(stops[0])}
  ]) assert.throws(()=>validateVectorGradient(bad),/gradient/i);
  assert.throws(()=>vectorGradientSvg(legacy,'g" onload="x'),/identifier/);
});
