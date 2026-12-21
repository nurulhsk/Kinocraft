import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorPath} from './vectorForge';
import {createVectorSprite} from './vectorSpriteExport';

const box=(name:string,fill:string,x:number,y:number,w:number,h:number):VectorPath=>({name,fill,stroke:'none',width:0,closed:true,
 nodes:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]});
const options={mode:'tight' as const,longEdge:600,background:'#110000',padding:0};

test('sprite stacks independent position-aware viewBoxes, safe unique IDs and transparent templates',()=>{
 const source={title:'Not exported',paths:[box('Switch / On','#bb4466',20,40,80,120),
  box('Switch On','#5544aa',110,210,180,60),box('Unused','#112233',700,700,100,100)]};
 const before=JSON.stringify(source);
 const file=createVectorSprite(source,[1,0],options);
 assert.deepEqual(file.symbols,[{id:'icon-switch-on',name:'Switch / On',viewBox:'20 40 80 120'},
  {id:'icon-switch-on-2',name:'Switch On',viewBox:'110 210 180 60'}]);
 assert.doesNotMatch(file.svg,/Unused|Not exported|#110000|<rect/);
 assert.equal(JSON.stringify(source),before);
 for(const selected of [[],[1,1],[4],[-1],[1.5]])assert.throws(()=>createVectorSprite(source,selected,options));
});

test('canonical clips use independent id spaces and keep unselected mask paint out',()=>{
 const mask={...box('Not painted','#abffae',200,240,460,500),fillRule:'evenodd' as const,
  contours:[box('hole','none',360,400,130,170).nodes]};
 const source={title:'Clip draft',paths:[mask,box('Primary','#a000aa',0,0,870,840),box('Second','#aa1166',0,0,850,780)],
  clips:[{source:0,target:1,rule:'evenodd' as const},{source:0,target:2,rule:'evenodd' as const}]};
 const file=createVectorSprite(source,[2,1],options);
 for(const prefix of ['vf-0-','vf-1-']){
  assert.match(file.svg,new RegExp('id="'+prefix+'forge-clip-0"'));
  assert.match(file.svg,new RegExp('url\\(#'+prefix+'forge-clip-0\\)'));
 }
 assert.doesNotMatch(file.svg,/#abffae|Not painted/);
});

test('gradient, paint stack and filter references stay local to each reusable symbol',()=>{
 const gradient={from:'#552211',to:'#bbccdd',angle:45};
 const shadow={color:'#223344',offsetX:8,offsetY:10,blur:12,opacity:.7};
 const source={title:'Effects',paths:[
  {...box('Gradient','#aa1122',80,80,100,100),gradient,shadow},
  {...box('Stack','none',200,80,100,100),paintStack:[{kind:'gradient' as const,gradient,opacity:1}],shadow},
 ]};
 const file=createVectorSprite(source,[0,1],options);
 assert.match(file.svg,/id="vf-0-g0"/);
 assert.match(file.svg,/fill="url\(#vf-0-g0\)"/);
 const ids=[...file.svg.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
 const refs=[...file.svg.matchAll(/url\(#([^)]*)\)/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.ok(refs.length>=4);
 assert.ok(refs.every(ref=>ids.includes(ref)));
 assert.ok(refs.some(ref=>ref.startsWith('vf-1-g0-stack')));
});
