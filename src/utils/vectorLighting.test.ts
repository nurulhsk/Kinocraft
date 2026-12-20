import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_GLOW} from './vectorGlow';
import {DEFAULT_VECTOR_SHADOW} from './vectorShadow';
import {vectorLightingDefinition,vectorLightingReference,vectorLightingSvg} from './vectorLighting';

test('shadow and outer glow are independently authored from the same exact SourceAlpha',()=>{
 const d=vectorLightingDefinition(DEFAULT_VECTOR_SHADOW,DEFAULT_VECTOR_GLOW,'p-light')!;
 assert.equal(d.cast.blur.in,'SourceAlpha');assert.equal(d.rim.blur.in,'SourceAlpha');
 assert.equal(d.cast.offset.in,'shadow-blur');assert.equal(d.rim.edge.in2,'SourceAlpha');
 assert.equal(d.innerSource,undefined);
 assert.deepEqual(d.merge,['shadow-painted','glow-painted','SourceGraphic']);
 assert.equal(d.filter.width,1448);
 assert.equal(vectorLightingReference(DEFAULT_VECTOR_SHADOW,DEFAULT_VECTOR_GLOW,'p-light'),'url(#p-light)');
 const svg=vectorLightingSvg(DEFAULT_VECTOR_SHADOW,DEFAULT_VECTOR_GLOW,'p-light');
 assert.equal((svg.match(/<filter /g)??[]).length,1);
 assert.equal((svg.match(/<feGaussianBlur in="SourceAlpha"/g)??[]).length,2);
});
test('inner glow preserves original alpha before compositing on the independent shadow',()=>{
 const glow={...DEFAULT_VECTOR_GLOW,mode:'inner' as const};
 const d=vectorLightingDefinition(DEFAULT_VECTOR_SHADOW,glow,'p-light')!;
 assert.deepEqual(d.innerSource,{in:'glow-painted',in2:'SourceGraphic',operator:'atop',result:'glow-inner-source'});
 assert.deepEqual(d.merge,['shadow-painted','glow-inner-source']);
 const svg=vectorLightingSvg(DEFAULT_VECTOR_SHADOW,glow,'p-light');
 assert.match(svg,/<feComposite in="glow-painted" in2="SourceGraphic" operator="atop" result="glow-inner-source"/);
 assert.doesNotMatch(svg,/<feOffset in="glow/);
});
test('existing single effect paths remain eligible for their unchanged individual filters',()=>{
 assert.equal(vectorLightingReference(undefined,DEFAULT_VECTOR_GLOW,'p-light'),undefined);
 assert.equal(vectorLightingSvg(DEFAULT_VECTOR_SHADOW,{...DEFAULT_VECTOR_GLOW,radius:0},'p-light'),'');
 assert.equal(vectorLightingDefinition({...DEFAULT_VECTOR_SHADOW,opacity:0},DEFAULT_VECTOR_GLOW,'p-light'),undefined);
 assert.throws(()=>vectorLightingSvg(DEFAULT_VECTOR_SHADOW,DEFAULT_VECTOR_GLOW,'x"bad'),/identifier/);
});
