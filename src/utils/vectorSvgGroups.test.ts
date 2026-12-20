import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {vectorSvg} from './vectorForge';
import {groupVectorPaths,transformVectorGroup} from './vectorGroup';
const sample='<svg viewBox="0 0 1000 1000"><g fill="#cc5500"><rect id="Left" x="130" y="120" width="170" height="150"/><rect id="Middle" x="220" y="200" width="170" height="160" fill="#9933cc"/><rect id="Right" x="330" y="260" width="210" height="180"/></g></svg>';
const grouped=()=>groupVectorPaths(importSvgToVectorGraphic(sample),[0,2],'pair','দুটি & "Shapes" <safe>');
test('native SVG roundtrip keeps editable groups, geometry, and noncontiguous paint order',()=>{
 const doc=grouped(),svg=vectorSvg(doc),reopened=importSvgToVectorGraphic(svg);
 assert.deepEqual(reopened.groups,doc.groups);
 assert.deepEqual(reopened.paths.map(p=>p.name),['Left','Middle','Right']);
 assert.deepEqual(reopened.paths.map(p=>p.fill),['#cc5500','#9933cc','#cc5500']);
 assert.equal(vectorSvg(reopened),svg);
 const moved=transformVectorGroup(reopened,'pair',{kind:'translate',x:10,y:20});
 assert.ok(moved.ok);
 assert.deepEqual(moved.graphic.paths.map((p,i)=>p.nodes[0].x-reopened.paths[i].nodes[0].x),[10,0,10]);
});
test('rejects incomplete group identities and unsafe, malformed, or extended metadata',()=>{
 const svg=vectorSvg(grouped());
 assert.throws(()=>importSvgToVectorGraphic(svg.replace(' data-kinocraft-path-id="path-1"','')),/group metadata/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('data-kinocraft-path-id="path-2"','data-kinocraft-path-id="path-1"')),/group metadata/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace(/data-kinocraft-groups="[^"]+"/,'data-kinocraft-groups="%ff"')),/group metadata/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace(/data-kinocraft-groups="[^"]+"/,'data-kinocraft-groups="'+encodeURIComponent(JSON.stringify([{id:'pair',name:'Pair',members:['path-1','path-2'],href:'https://example.invalid'}]))+'"')),/group metadata/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('</svg>','<script>alert(1)</script></svg>')),/Only SVG/);
});

test('mixed full SVG roundtrip retains a group across a hidden native mask and stacked target, plus an independent stack',()=>{
 const plain=importSvgToVectorGraphic(sample);
 const paints=[{kind:'fill' as const,color:'#bb4400',opacity:.7},{kind:'stroke' as const,stroke:'#123456',width:4}];
 const paths=plain.paths.map((p,i)=>i===0?{...p,appearance:{opacity:0}}:{...p,paintStack:paints});
 const doc=groupVectorPaths({...plain,paths,clips:[{source:0,target:1,rule:'evenodd'}]},[0,1],'pair','Clipped paint');
 const svg=vectorSvg(doc),reopened=importSvgToVectorGraphic(svg);
 assert.deepEqual(reopened.groups,doc.groups);
 assert.deepEqual(reopened.clips,doc.clips);
 assert.deepEqual(reopened.paths[0].appearance,{opacity:0});
 assert.deepEqual(reopened.paths[1].paintStack,paints);
 assert.deepEqual(reopened.paths[2].paintStack,paints);
 assert.equal(reopened.paths.length,3);
 assert.equal(vectorSvg(reopened),svg);
 const moved=transformVectorGroup(reopened,'pair',{kind:'translate',x:15,y:4});
 assert.ok(moved.ok);
 assert.deepEqual(moved.graphic.paths.map((p,i)=>p.nodes[0].x-reopened.paths[i].nodes[0].x),[15,15,0]);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(moved.graphic)).groups,doc.groups);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('stroke="#123456"','stroke="#123457"')),/rendered layers/);
});
test('Outline-hidden clip rows remain absent from display SVG, while visible targets stay clipped and importable',()=>{
 const plain=importSvgToVectorGraphic(sample);
 const paths=plain.paths.map((p,i)=>i===0?{...p,hidden:true}:p);
 const svg=vectorSvg({...plain,paths,clips:[{source:0,target:1}]});
 assert.doesNotMatch(svg,/data-kinocraft-source|<title>Left/);
 const reopened=importSvgToVectorGraphic(svg);
 assert.deepEqual(reopened.clips,[{source:2,target:0,rule:'nonzero'}]);
 assert.equal(reopened.paths[0].name,'Middle');
});

test('patterned stacks retain ordinary SVG rendering and native editability, but refuse lossy SVG reopen',async()=>{
 const {createKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const plain=importSvgToVectorGraphic(sample);
 const pattern={type:'stripes' as const,size:40,angle:0,weight:50,foreground:'#dd3300',background:'none'};
 const settings={kind:'pattern' as const,pattern};
 const patterned={...plain,paths:[{...plain.paths[0],fill:'none',strokeStyle:undefined,paintStack:[settings]},...plain.paths.slice(1)]};
 const svg=vectorSvg(patterned);
 assert.match(svg,/<pattern [^>]*patternTransform="translate\(130 120\) rotate\(0\)"/);
 assert.match(svg,/data-kinocraft-uneditable-paint="pattern"/);
 assert.doesNotMatch(svg,/data-kinocraft-paint-stack=/);
 assert.throws(()=>importSvgToVectorGraphic(svg),/Pattern paint renders in SVG.*kinovector/);
 const native=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(patterned)));
 assert.deepEqual(native.graphic.paths[0].paintStack,[settings]);
 const disabled={...patterned,paths:[{...patterned.paths[0],paintStack:[{...settings,enabled:false as const}]},...plain.paths.slice(1)]};
 const inactive=vectorSvg(disabled);
 assert.doesNotMatch(inactive,/<pattern /);
 assert.throws(()=>importSvgToVectorGraphic(inactive),/Pattern paint renders in SVG/);
 const hidden={...patterned,paths:[{...patterned.paths[0],appearance:{opacity:0}},...plain.paths.slice(1)],
  clips:[{source:0,target:1,rule:'evenodd' as const}]};
 assert.match(vectorSvg(hidden),/<g id="forge-clip-source-0" opacity="0" data-kinocraft-uneditable-paint="pattern"/);
});
