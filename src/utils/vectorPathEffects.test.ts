import test from 'node:test';
import assert from 'node:assert/strict';
import {vectorSvg, type VectorGraphic,type VectorPath} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {vectorPathEffect} from './vectorPathEffects';

const base:VectorPath={name:'Rounded cabin',closed:true,fill:'#227799',stroke:'none',width:0,
  nodes:[{x:940,y:920},{x:980,y:920},{x:980,y:980},{x:940,y:980}]};
const shadow={color:'#361919',offsetX:62,offsetY:56,blur:14,opacity:.7};
const glow={mode:'outer' as const,color:'#ffee00',radius:12,opacity:.4};
const styled:VectorPath={...base,shadow,glow,appearance:{opacity:.8,blendMode:'screen'}};
const graphic=(path:VectorPath):VectorGraphic=>({title:'Lighting proof',paths:[path]});
const tight={mode:'tight',longEdge:700,background:'transparent'} as const;

test('full document preserves effect settings and SVG uses one independent lighting filter with group blending',()=>{
 const doc=createKinoVectorDocument(graphic(styled));
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 const svg=vectorSvg(doc.graphic);
 assert.match(svg,/<g style="isolation:isolate"><g opacity="0.8" style="mix-blend-mode:screen"><g filter="url\(#effect-0\)">/);
 assert.equal((svg.match(/<filter /g)??[]).length,1);
 assert.equal((svg.match(/<feGaussianBlur in="SourceAlpha"/g)??[]).length,2);
 assert.match(svg,/<feMergeNode in="shadow-painted"\/><feMergeNode in="glow-painted"\/><feMergeNode in="SourceGraphic"/);
 for (const [key,value] of [['shadow',{...shadow,url:'https://example.net'}],['glow',{...glow,mode:'unknown'}],['appearance',{blendMode:'screen',href:'outside'}]] as const)
   assert.throws(()=>createKinoVectorDocument(graphic({...styled,[key]:value})));
});
test('tight export extent includes directional shadow and outer glow past the old artboard edge',()=>{
 const result=createVectorSvgFile(graphic(styled),tight);
 assert.deepEqual(result.frame,{x:892,y:872,width:206,height:220});
 const effect=vectorPathEffect(styled,'effect-0')!;
 assert.deepEqual(effect.region,{x:890,y:870,width:210,height:224});
 assert.match(result.svg,/id="effect-0" x="890" y="870" width="210" height="224"/);
 assert.equal(createVectorSvgFile(graphic(styled),{...tight,mode:'drawing'}).frame.width,1000);
});
test('inner glow does not enlarge tight crop; invisible paths with effects are skipped',()=>{
 const inner:VectorPath={...base,glow:{...glow,mode:'inner'}};
 assert.deepEqual(createVectorSvgFile(graphic(inner),tight).frame,{x:940,y:920,width:40,height:60});
 const invisible:VectorPath={...styled,appearance:{opacity:0}};
 assert.throws(()=>createVectorSvgFile(graphic(invisible),tight),/visible/);
 assert.equal(vectorPathEffect(invisible,'effect-0'),undefined);
 assert.doesNotMatch(vectorSvg(graphic(base)),/mix-blend-mode|isolation|<filter/);
});
