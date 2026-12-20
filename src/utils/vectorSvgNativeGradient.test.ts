import assert from 'node:assert/strict';
import {test} from 'node:test';
import {vectorSvg,type VectorGraphic} from './vectorForge';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {vectorGradientSvg,type EditableVectorGradient} from './vectorGradient';

const stops:EditableVectorGradient['stops']=[
 {offset:0,color:'#113355',opacity:.75,midpoint:.23,easing:'ease-in'},
 {offset:.62,color:'#bbcc44',midpoint:.71,easing:'smooth'},
 {offset:1,color:'#113322',opacity:.45},
];
const lighting:EditableVectorGradient[]=[
 {kind:'linear',angle:201.375,stops},{kind:'radial',centerX:28,centerY:70,radius:65,stops},
];
const drawing=(gradient:EditableVectorGradient):VectorGraphic=>({title:'Portable gradient',paths:[{
 name:'একা আলো',fill:'none',stroke:'none',width:0,closed:true,gradient,
 nodes:[{x:130,y:120},{x:430,y:120},{x:430,y:400},{x:130,y:400}],
}]});
const marker=/ data-kinocraft-gradient-transition="[^"]+"/g;

test('standalone linear and radial authored stops survive ordinary and configured SVG without changing rendering',()=>{
 for(const gradient of lighting){
  const doc=drawing(gradient),svg=vectorSvg(doc);
  assert.match(svg,marker);
  assert.ok((svg.match(/<stop /g)??[]).length>12,'render subdivisions exceed ordinary import cap');
  assert.ok(svg.replace(marker,'').includes(vectorGradientSvg(gradient,'g0')));
  for(const content of [svg,
   createVectorSvgFile(doc,{mode:'drawing',longEdge:1440,background:'transparent'}).svg,
   createVectorSvgFile(doc,{mode:'tight',longEdge:1200,padding:3,background:'transparent'}).svg,
  ]){
   const opened=importSvgToVectorGraphic(content);
   assert.deepEqual(opened.paths[0].gradient,gradient);
   assert.equal(opened.paths[0].paintStack,undefined);
   assert.equal(opened.paths[0].name,'একা আলো');
   assert.deepEqual(parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(opened))).graphic.paths[0].gradient,gradient);
  }
  assert.equal(vectorSvg(importSvgToVectorGraphic(svg)),svg);
 }
});

test('canonical gradient rejects schema tampering, altered geometry/paint, and duplicate IDs',()=>{
 const svg=vectorSvg(drawing(lighting[0]));
 for(const bad of [
  svg.replace(/stop-color="#[0-9a-f]{6}"/,'stop-color="#000000"'),
  svg.replace('<linearGradient ','<linearGradient href="https://example.invalid/other.svg#make" '),
  svg.replace(marker,' data-kinocraft-gradient-transition="%FF"'),
  svg.replace(marker,' data-kinocraft-gradient-transition="'+encodeURIComponent(JSON.stringify({...lighting[0],remote:'https://example.invalid'}))+'"'),
 ])assert.throws(()=>importSvgToVectorGraphic(bad),/SVG import: (?:Native gradient|Invalid (?:or duplicate )?native gradient)/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('id="g0"','id="g1"')),/referenced local gradient was not found/);
 const one=/<linearGradient[\s\S]+?<\/linearGradient>/.exec(svg)?.[0];
 assert.ok(one);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('</defs>',one+'</defs>')),/duplicate native gradient/);
});

test('legacy SVG gradients without transition metadata continue through ordinary safe import',()=>{
 const gradient={kind:'linear' as const,angle:10,stops:[{offset:0,color:'#224466'},{offset:1,color:'#88aacc'}]};
 const plain=vectorSvg(drawing(gradient));
 assert.doesNotMatch(plain,marker);
 const imported=importSvgToVectorGraphic(plain);
 assert.deepEqual(imported.paths[0].gradient,gradient);
});
