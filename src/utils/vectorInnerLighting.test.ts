import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_GLOW} from './vectorGlow';
import {DEFAULT_VECTOR_SHADOW} from './vectorShadow';
import {DEFAULT_VECTOR_INNER_SHADOW} from './vectorInnerShadow';
import {vectorInnerLightingDefinition,vectorInnerLightingSvg} from './vectorInnerLighting';
import {vectorPathEffect} from './vectorPathEffects';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {recoveryDrawing,parseVectorRecovery} from './vectorForgeRecovery';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import type {VectorPath} from './vectorForge';

const ring:VectorPath={name:'Ring',closed:true,fillRule:'evenodd',fill:'#5588aa',stroke:'none',width:0,
 nodes:[{x:100,y:100},{x:420,y:100},{x:420,y:360},{x:100,y:360}],
 contours:[[{x:180,y:170},{x:340,y:170},{x:340,y:270},{x:180,y:270}]],
};
const drawing=(path:VectorPath)=>({title:'Fixture',paths:[path]});
const i=DEFAULT_VECTOR_INNER_SHADOW,s=DEFAULT_VECTOR_SHADOW,g=DEFAULT_VECTOR_GLOW;
test('all three independently use source alpha; outside effects stay below the original inner composite',()=>{
 for(const mode of ['inner','outer'] as const){
  const glow={...g,mode};
  const frame={x:12,y:34,width:567,height:890};
  const d=vectorInnerLightingDefinition(i,s,glow,'inner-fx',frame)!;
  assert.equal(d.layers.filter(p=>p.tag==='feGaussianBlur'&&p.props.in==='SourceAlpha').length,3);
  const innerMask=d.layers.find(p=>p.props.result==='inner-shadow-mask')!;
  assert.equal(innerMask.props.in,'SourceAlpha');
  assert.equal(innerMask.props.in2,'inner-shadow-offset');
  const finish=d.layers.find(p=>p.props.result==='inner-shadow-source')!;
  assert.equal(finish.props.in2,mode==='inner'?'glow-inner-source':'SourceGraphic');
  assert.deepEqual(d.merge,mode==='inner'?['shadow-painted','inner-shadow-source']:['shadow-painted','glow-painted','inner-shadow-source']);
  const svg=vectorInnerLightingSvg(i,s,glow,'inner-fx',frame);
  assert.match(svg,/id="inner-fx" x="12" y="34" width="567" height="890"/);
  assert.equal((svg.match(/<filter /g)??[]).length,1);
 }
});
test('inner shadow alone does not expand crop or change original editable geometry; existing fallback remains unchanged when disabled',()=>{
 const unstyled=drawing(ring);
 const inner=drawing({...ring,innerShadow:i});
 const tight={mode:'tight',longEdge:550,background:'transparent'} as const;
 assert.deepEqual(createVectorSvgFile(inner,tight).frame,createVectorSvgFile(unstyled,tight).frame);
 const combined={...ring,innerShadow:i,shadow:s,glow:g};
 assert.deepEqual(createVectorSvgFile(drawing(combined),tight).frame,createVectorSvgFile(drawing({...ring,shadow:s,glow:g}),tight).frame);
 assert.equal(vectorPathEffect(combined,'test-fx')?.kind,'inner-lighting');
 assert.equal(vectorPathEffect({...combined,innerShadow:{...i,opacity:0}},'test-fx')?.kind,'lighting');
});
test('strict native and sanitized project recovery preserve inner settings and reject unexpected nested properties',()=>{
 const doc=createKinoVectorDocument(drawing({...ring,innerShadow:i,shadow:s,glow:g}));
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 const recovery=recoveryDrawing(doc.graphic);
 const restored=parseVectorRecovery(JSON.stringify({version:1,enabled:true,draft:{capturedAt:1,graphic:recovery}})).draft!.graphic;
 assert.deepEqual(restored.paths[0].innerShadow,i);
 assert.deepEqual(restored.paths[0].contours,ring.contours);
 for(const invalid of [{offsetY:97},{blur:99},{opacity:'opaque'},{color:'url(bad)'},{src:'https://example.org'}]){
  assert.throws(()=>createKinoVectorDocument(drawing({...ring,innerShadow:({...i,...invalid} as unknown) as VectorPath['innerShadow']})));
 }
});

test('layered native compound data roundtrips and clipped targets refuse active inner shadow',()=>{
 const stacked:VectorPath={...ring,fill:'none',paintStack:[
  {kind:'fill',color:'#225588',opacity:.65},
  {kind:'stroke',stroke:'#bb5533',width:12,strokeStyle:{dash:[6,8],opacity:.3}},
 ],innerShadow:i};
 const doc=createKinoVectorDocument(drawing(stacked));
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 assert.deepEqual(recoveryDrawing(doc.graphic).paths[0].paintStack,stacked.paintStack);
 const source:VectorPath={...ring,fill:'none',name:'Hidden mask'};
 const clip={title:'Clipped paint',paths:[stacked,source],clips:[{target:0,source:1,rule:'evenodd' as const}]};
 assert.throws(()=>createKinoVectorDocument(clip),/Inner shadow is not supported on clipped artwork/);
 const safe={...clip,paths:[{...stacked,innerShadow:{...i,opacity:0}},source]};
 assert.deepEqual(createKinoVectorDocument(safe).graphic.clips,clip.clips);
});
