import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {moveVectorPoint,vectorSvg} from './vectorForge';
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

test('procedural patterns retain editable settings and exact native SVG while using the existing visual painter',async()=>{
 const {createKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const plain=importSvgToVectorGraphic(sample);
 for(const [index,type] of (['stripes','dots','grid'] as const).entries()){
  const pattern={type,size:40+5*index,angle:13+index,weight:50,foreground:'#dd3300',background:'none'};
  const settings={kind:'pattern' as const,pattern,opacity:.85};
  const path={...plain.paths[0],fill:'none',strokeStyle:undefined,paintStack:[settings]};
  const doc=groupVectorPaths({...plain,paths:[path,...plain.paths.slice(1)]},[0,2],'pattern-pair','রঙের প্যাটার্ন');
  const svg=vectorSvg(doc),reopened=importSvgToVectorGraphic(svg);
  assert.match(svg,/<pattern [^>]*patternTransform="translate\(130 120\) rotate\(/);
  assert.match(svg,/data-kinocraft-paint-stack=/);
  assert.doesNotMatch(svg,/data-kinocraft-uneditable-paint/);
  assert.deepEqual(reopened.paths[0].paintStack,[settings]);
  assert.deepEqual(reopened.groups,doc.groups);
  assert.equal(vectorSvg(reopened),svg);
  const shifted=moveVectorPoint(reopened,0,0,'node',140,144);
  assert.match(vectorSvg(shifted),/translate\(140 144\)/);
  assert.deepEqual(importSvgToVectorGraphic(vectorSvg(shifted)).paths[0].paintStack,[settings]);
  const native=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(doc)));
  assert.deepEqual(native.graphic.paths[0].paintStack,[settings]);
  assert.throws(()=>importSvgToVectorGraphic(svg.replace(`rotate(${pattern.angle})`,`rotate(${pattern.angle+1})`)),/does not match its rendered layers/);
  assert.throws(()=>importSvgToVectorGraphic(svg.replace('fill="#dd3300"','fill="#dd3301"')),/does not match its rendered layers/);
  assert.throws(()=>importSvgToVectorGraphic(svg.replace('<pattern ','<pattern href="https://example.invalid/tile.svg#pattern" ')),/does not match its rendered layers/);
  const disabled={...doc,paths:[{...doc.paths[0],paintStack:[{...settings,enabled:false as const}]},...doc.paths.slice(1)]};
  const inactive=vectorSvg(disabled);
  assert.doesNotMatch(inactive,/<pattern /);
  assert.deepEqual(importSvgToVectorGraphic(inactive).paths[0].paintStack,[{...settings,enabled:false}]);
  const hidden={...doc,paths:[{...doc.paths[0],appearance:{opacity:0}},...doc.paths.slice(1)],clips:[{source:0,target:1,rule:'evenodd' as const}]};
  assert.deepEqual(importSvgToVectorGraphic(vectorSvg(hidden)).paths[0].appearance,{opacity:0});
  assert.deepEqual(importSvgToVectorGraphic(vectorSvg(hidden)).clips,hidden.clips);
 }
});

test('noncanonical external and unsupported pattern wrappers cannot be projected as editable patterns',()=>{
 const plain=importSvgToVectorGraphic(sample);
 const handmade=sample.replace('</svg>','<defs><pattern id="foreign"><rect width="10" height="10"/></pattern></defs></svg>');
 assert.throws(()=>importSvgToVectorGraphic(handmade),/Only exact native Vector Forge patterns/);
 const settings={kind:'pattern' as const,pattern:{type:'dots' as const,size:40,angle:0,weight:50,foreground:'#dd3300',background:'none'}};
 const rounded={...plain,paths:[{...plain.paths[0],cornerRadius:15,paintStack:[settings]},...plain.paths.slice(1)]};
 const unsupported=vectorSvg(rounded);
 assert.match(unsupported,/<pattern [^>]*patternTransform="translate\(130 120\) rotate\(0\)"/);
 assert.match(unsupported,/data-kinocraft-uneditable-paint="pattern"/);
 assert.throws(()=>importSvgToVectorGraphic(unsupported),/Only exact native Vector Forge patterns/);
});

test('patterns exceeding the editable metadata budget still render as ordinary SVG',()=>{
 const n=(a:number)=>({x:200+Math.cos(a)*73.43554325123454,y:210+Math.sin(a)*73.43434523563451,
  in:[211.23422625234233,241.3453435437333] as [number,number],
  out:[253.53434213533435,254.35134343223442] as [number,number]});
 const ring=(r:number)=>Array.from({length:30},(_,i)=>n(Math.PI*2*i/30+r*.00123453473));
 const source=importSvgToVectorGraphic(sample);
 const pattern={kind:'pattern' as const,pattern:{type:'grid' as const,size:40,angle:4,weight:52,foreground:'#dd3300',background:'none'}};
 const doc={...source,paths:[{...source.paths[0],nodes:ring(0),contours:Array.from({length:7},(_,i)=>ring(i+1)),paintStack:[pattern]}]};
 const svg=vectorSvg(doc);
 assert.match(svg,/<pattern /);
 assert.match(svg,/data-kinocraft-uneditable-paint="pattern"/);
 assert.doesNotMatch(svg,/data-kinocraft-paint-stack=/);
 assert.throws(()=>importSvgToVectorGraphic(svg),/Only exact native Vector Forge patterns/);
});

test('same native path keeps procedural pattern origin and authored gradient timing through whole SVG',async()=>{
 const {createVectorSvgFile}=await import('./vectorForgeSvgExport');
 const {createKinoVectorDocument,parseKinoVectorDocument}=await import('./vectorForgeDocument');
 const drawing=importSvgToVectorGraphic(sample);
 const stops=[{offset:0,color:'#123355',opacity:.65,midpoint:.28,easing:'ease-in' as const},
  {offset:.72,color:'#87ddaa',midpoint:.68,easing:'smooth' as const},{offset:1,color:'#ffce90'}];
 const paints=[
  {kind:'gradient' as const,gradient:{kind:'linear' as const,angle:24,stops}},
  {kind:'pattern' as const,pattern:{type:'grid' as const,size:38,angle:13,weight:44,foreground:'#dd3300',background:'none'}},
 ];
 const doc=groupVectorPaths({...drawing,paths:[{...drawing.paths[0],fill:'none',strokeStyle:undefined,paintStack:paints},...drawing.paths.slice(1)]},
  [0,2],'treatment','প্যাটার্ন ও রঙের মিশ্রণ');
 const svg=vectorSvg(doc);
 assert.match(svg,/patternTransform="translate\(130 120\) rotate\(13\)"/);
 assert.ok((svg.match(/<stop /g)??[]).length>stops.length);
 for(const source of [svg,createVectorSvgFile(doc,{mode:'drawing',longEdge:1440,background:'transparent'}).svg]){
  const reopened=importSvgToVectorGraphic(source);
  assert.deepEqual(reopened.paths[0].paintStack,paints);
  assert.deepEqual(reopened.groups,doc.groups);
  assert.equal(vectorSvg(reopened),svg);
  const native=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(reopened)));
  assert.deepEqual(native.graphic.paths[0].paintStack,paints);
 }
 assert.throws(()=>importSvgToVectorGraphic(svg.replace(/stop-color="#[a-f0-9]{6}"/,'stop-color="#000000"')),/does not match its rendered layers/);
});
