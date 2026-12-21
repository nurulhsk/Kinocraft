import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {compositeVectorExportGraphic,selectedVectorExportGraphic} from './vectorSelectedExport';

const selected:VectorPath={
 name:'Selected compound',closed:true,fill:'#113355',stroke:'#112233',width:2,fillRule:'evenodd',
 nodes:[{x:100,y:200},{x:400,y:200},{x:400,y:500},{x:100,y:500}],
 contours:[[{x:230,y:300,out:[250,300]},{x:280,y:300,in:[265,300]},{x:280,y:400},{x:230,y:400}]],
 appearance:{opacity:.8,blendMode:'multiply'},
 shadow:{color:'#223344',offsetX:18,offsetY:13,blur:15,opacity:.5},
 glow:{color:'#55ccdd',mode:'outer',radius:10,opacity:.4},
};
const unselected:VectorPath={name:'Keep out',closed:true,fill:'#ff11dd',stroke:'none',width:0,
 nodes:[{x:820,y:780},{x:970,y:780},{x:970,y:970},{x:820,y:970}]};
const artwork:VectorGraphic={title:'Full composition',description:'Do not copy whole drawing metadata',paths:[unselected,selected]};
test('selected export preserves complete detached compound, geometry and appearance without leaking other paths or drawing metadata',()=>{
 const before=structuredClone(artwork),isolated=selectedVectorExportGraphic(artwork,1);
 assert.equal(isolated.paths.length,1);
 assert.deepEqual(isolated.paths[0].contours,selected.contours);
 for(const key of ['nodes','appearance','shadow','glow','stroke','width','fillRule'] as const)
  assert.deepEqual(isolated.paths[0][key],selected[key]);
 const {svg,frame,filename}=createVectorSvgFile(isolated,{mode:'drawing',longEdge:640,background:'transparent'});
 assert.deepEqual(frame,{x:0,y:0,width:1000,height:1000});
 assert.equal(filename,'selected-compound.svg');
 assert.match(svg,/fill-rule="evenodd"/);
 assert.match(svg,/feGaussianBlur/);
 assert.doesNotMatch(svg,/Keep out|ff11dd|Do not copy/);
 isolated.paths[0].contours![0][0].out![0]=222;
 assert.deepEqual(artwork,before);
});
test('tight export uses selected ink and effect extents; original coordinates remain in the SVG geometry',()=>{
 const selection=selectedVectorExportGraphic(artwork,1);
 const options={mode:'tight',longEdge:512,background:'transparent',padding:0} as const;
 const file=createVectorSvgFile(selection,options);
 assert.ok(file.frame.x<100);
 assert.ok(file.frame.x+file.frame.width<820);
 assert.ok(createVectorSvgFile(artwork,options).frame.width>file.frame.width);
 assert.match(file.svg,/M 100 200/);
});
test('no scope fallback and future linked clip/mask fields fail closed',()=>{
 for(const index of [undefined,NaN,-1,3,1.1])assert.throws(()=>selectedVectorExportGraphic(artwork,index),/Select a path/);
 assert.throws(()=>selectedVectorExportGraphic({...artwork,maskStack:[1]} as VectorGraphic,1),/document-level dependencies/);
 const linked={...selected,clipPathId:'keep-out'};
 assert.throws(()=>selectedVectorExportGraphic({...artwork,paths:[unselected,linked]},1),/Unsupported field/);
 assert.equal(selectedVectorExportGraphic({...artwork,paths:[unselected,linked]},0).paths[0].name,unselected.name);
});

test('clip dependencies remap without exporting the mask paint; an explicitly selected mask keeps its own paint',()=>{
 const target:VectorPath={name:'Clipped red target',closed:true,fill:'#cc3344',stroke:'none',width:0,
  nodes:[{x:50,y:50},{x:850,y:50},{x:850,y:850},{x:50,y:850}]};
 const mask:VectorPath={name:'Visible green compound mask',closed:true,fill:'#66cc22',stroke:'#33ee11',width:10,fillRule:'evenodd',
  nodes:[{x:200,y:240},{x:660,y:240},{x:660,y:740},{x:200,y:740}],
  contours:[[{x:360,y:410},{x:490,y:410},{x:490,y:570},{x:360,y:570}]]};
 const drawing={title:'Source',paths:[mask,unselected,target],clips:[{target:2,source:0,rule:'evenodd' as const}]};
 const before=structuredClone(drawing);
 let isolated:VectorGraphic&{clips?:unknown};
 try{isolated=selectedVectorExportGraphic(drawing,2);}
 catch(error){
  // On public builds before f6, the existing strict native schema rejects the linked clip instead.
  assert.match(String(error),/Unsupported field|cannot export a linked clip/);
  assert.deepEqual(drawing,before);
  return;
 }
 assert.deepEqual(isolated.clips,[{target:0,source:1,rule:'evenodd'}]);
 assert.deepEqual(isolated.paths[1].contours,mask.contours);
 assert.equal(isolated.paths[1].fill,'none');assert.equal(isolated.paths[1].stroke,'none');
 const file=createVectorSvgFile(isolated,{mode:'tight',longEdge:500,background:'transparent',padding:0});
 assert.deepEqual(file.frame,{x:200,y:240,width:460,height:500});
 assert.match(file.svg,/<clipPath id="forge-clip-0"/);
 assert.match(file.svg,/clip-rule="evenodd"/);
 assert.doesNotMatch(file.svg,/Visible green compound mask|#66cc22|#33ee11|Keep out/);
 const explicit=selectedVectorExportGraphic(drawing,0);
 assert.equal(explicit.paths.length,1);
 assert.equal(explicit.paths[0].fill,'#66cc22');
 assert.deepEqual(drawing,before);
});

test('composite preserves stack order, deduplicates the clip shape and retains intentional mask paint',()=>{
 const path=(name:string,fill:string):VectorPath=>({...unselected,name,fill});
 const mask={...selected,name:'Painted mask',shadow:undefined,glow:undefined};
 const source={title:'Private original',description:'Not exported',paths:[path('Under','#ab1122'),mask,path('Omit','#abc123'),path('Over','#cc1111')],
  clips:[{target:0,source:1,rule:'evenodd' as const},{target:3,source:1,rule:'evenodd' as const}]};
 const before=JSON.stringify(source);
 const subset=compositeVectorExportGraphic(source,[3,0]);
 assert.deepEqual(subset.paths.map(p=>p.name),['Under','Clip geometry','Over']);
 assert.deepEqual((subset as typeof source).clips,[{target:0,source:1,rule:'evenodd'},{target:2,source:1,rule:'evenodd'}]);
 assert.equal(subset.paths[1].fill,'none');
 assert.equal(subset.paths[1].contours?.length,1);
 assert.equal(compositeVectorExportGraphic(source,[3,1]).paths[0].fill,mask.fill);
 assert.equal(JSON.stringify(source),before);
 for(const invalid of [[],[0,0],[4],[1.5],[-1]])assert.throws(()=>compositeVectorExportGraphic(source,invalid));
 assert.throws(()=>compositeVectorExportGraphic({title:'Large',paths:Array(21).fill(unselected)},Array.from({length:21},(_,i)=>i)),/20 distinct/);
});

test('selected/composite export accepts native group metadata and keeps hidden paint-stack mask geometry',async()=>{
 const {groupVectorPaths}=await import('./vectorGroup');
 const {setOutlineFlag}=await import('./vectorPathOutline');
 const {vectorSvg}=await import('./vectorForge');
 const {createVectorSvgFile}=await import('./vectorForgeSvgExport');
 const rectangle=(name:string,x:number,y:number,w:number,h:number):VectorPath=>({name,closed:true,fill:'none',stroke:'none',width:0,
  nodes:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]});
 const paint={...rectangle('Subject',100,100,600,600),paintStack:[{kind:'fill' as const,color:'#bc0033'}]};
 const mask={...rectangle('Stencil',220,250,200,100),cornerRadius:18,paintStack:[{kind:'stroke' as const,stroke:'#00ee77',width:70}]};
 const graphic=groupVectorPaths({title:'Project',paths:[paint,mask],clips:[{source:1,target:0,rule:'evenodd'}]},[0,1],'g1','Group');
 const hidden=setOutlineFlag(graphic,graphic.paths[1].pathId!,'hidden',true);
 for(const selected of [selectedVectorExportGraphic(hidden,0),compositeVectorExportGraphic(hidden,[0,1])]){
  assert.equal(selected.groups,undefined);
  const svg=vectorSvg(selected);
  assert.match(svg,/<clipPath [^>]+><path d="[^"]* C /);
  assert.equal(svg.match(/<clipPath [^>]+><path d="([^"]+)/)?.[1],vectorSvg(hidden).match(/<clipPath [^>]+><path d="([^"]+)/)?.[1]);
  assert.match(svg,/#bc0033/);assert.doesNotMatch(svg,/#00ee77/);
  const tight=createVectorSvgFile(selected,{mode:'tight',background:'transparent',longEdge:512});
  assert.deepEqual(tight.frame,{x:220,y:250,width:200,height:100});
 }
 const whole=createVectorSvgFile(hidden,{mode:'tight',background:'transparent',longEdge:512});
 assert.deepEqual(whole.frame,{x:220,y:250,width:200,height:100}); // mask stroke cannot enlarge crop
 assert.throws(()=>selectedVectorExportGraphic(hidden,1),/Show the selected path/);
});
