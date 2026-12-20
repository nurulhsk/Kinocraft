import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_PATTERN,validateVectorPattern,vectorPatternDefinition,vectorPatternSvg,type VectorPattern} from './vectorPattern';
import {vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {recoveryDrawing} from './vectorForgeRecovery';
import {previewVectorRecolor} from './vectorRecolor';
import {applyPaletteSwatch,drawingSwatches} from './vectorForgePresets';

const data:VectorPattern={type:'dots',size:48,angle:67,weight:42,foreground:'#abcddd',background:'none'};
const mask:VectorPath={name:'Mask',closed:true,fill:'none',stroke:'none',width:0,nodes:[{x:160,y:100},{x:270,y:100},{x:270,y:230},{x:160,y:230}]};
const path:VectorPath={name:'Pattern ring',closed:true,fill:'none',stroke:'none',width:0,fillRule:'evenodd',
 nodes:[{x:100,y:80},{x:300,y:80},{x:300,y:250},{x:100,y:250}],contours:[[{x:170,y:170},{x:235,y:170},{x:215,y:210}]],
 paintStack:[{kind:'pattern',pattern:data,opacity:.7}]};
const graphic:VectorGraphic={title:'Patterns',paths:[path,mask],clips:[{source:1,target:0,rule:'evenodd'}]};

test('native definition is exactly one bounded procedural tile for stripes, dots, or grid',()=>{
 const shape=(type:VectorPattern['type'])=>vectorPatternDefinition({...data,type},'p0',{x:110,y:49});
 assert.deepEqual(shape('stripes').tiles.map(a=>a.tag),['rect']);
 assert.deepEqual(shape('dots').tiles.map(a=>a.tag),['circle']);
 assert.deepEqual(shape('grid').tiles.map(a=>a.tag),['rect','rect']);
 assert.match(vectorPatternSvg({...data,background:'#224455'},'g0',{x:110,y:49}),/patternTransform="translate\(110 49\) rotate\(67\)"><rect[^>]*fill="#224455"\/><circle[^>]*fill="#abcddd"\/>/);
});
test('roundtrip preserves paint in native files and recovery, leaves hole clip data and avoids drawing duplicates',()=>{
 const native=createKinoVectorDocument(graphic);
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(native)),native);
 const restored=recoveryDrawing(native.graphic);
 assert.deepEqual(restored.paths[0].paintStack,path.paintStack);
 assert.deepEqual(restored.clips,graphic.clips);
 const svg=vectorSvg(graphic);
 assert.equal((svg.match(/<pattern /g)??[]).length,1);
 assert.equal((svg.match(/<circle/g)??[]).length,1);
 assert.equal((svg.match(/<path /g)??[]).length,2);
 assert.match(svg,/fill="url\(#g0-stack-pattern-0\)" stroke="none" fill-rule="evenodd" fill-opacity="0.7"/);
 assert.match(svg,/translate\(100 80\)/);
 assert.match(vectorSvg({...graphic,paths:[{...path,nodes:path.nodes.map(n=>({x:n.x+20,y:n.y+30}))},mask]}),/translate\(120 110\)/);
});
test('foreground becomes an editable palette target and recolor preserves a transparent gap',()=>{
 assert.ok(drawingSwatches(graphic).includes('#abcddd'));
 const next=previewVectorRecolor(graphic,{from:'#abcddd',to:'#004455'});
 assert.equal(next.changeCount,1);
 assert.deepEqual(next.artwork.paths[0].paintStack,[{kind:'pattern',pattern:{...data,foreground:'#004455'},opacity:.7}]);
 assert.deepEqual(applyPaletteSwatch(path,'stack-pattern:0:foreground','#ffffff').paintStack,
  [{kind:'pattern',pattern:{...data,foreground:'#ffffff'},opacity:.7}]);
});
test('rejects external markup and unsupported paint data; no pattern rendered for an open path',()=>{
 for(const invalid of [{type:'noise'},{size:1},{size:241},{angle:Infinity},{weight:0},{foreground:'none'},{background:'url(bad)'},{href:'https://bad.invalid'}]){
  assert.throws(()=>validateVectorPattern({...DEFAULT_VECTOR_PATTERN,...invalid}));
 }
 assert.throws(()=>vectorPatternSvg(data,'x" onload="bad'),/Invalid pattern ID/);
 assert.throws(()=>createKinoVectorDocument({...graphic,paths:[{...path,paintStack:[{kind:'pattern',pattern:{...data,url:'https://bad.invalid'}} as never]},mask]}));
 assert.doesNotMatch(vectorSvg({title:'Open path',paths:[{...path,closed:false,contours:undefined}]}),/<pattern /);
});
