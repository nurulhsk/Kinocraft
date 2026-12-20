import test from 'node:test';
import assert from 'node:assert/strict';
import {previewVectorRecolor,vectorArtworkSwatches,vectorColorDistance,type RecolorArtwork} from './vectorRecolor';

const art={
 title:'Sample',paths:[
  {nodes:[{x:1,y:2}],fill:'#AA4433',stroke:'#2266dd',gradient:{from:'#aa4433',to:'#ab4534',angle:74}},
  {fill:'none',stroke:'none',paintStack:[
    {kind:'fill' as const,color:'#aa4433',opacity:.4,enabled:false as const},
    {kind:'stroke' as const,stroke:'#2266dd',width:12,strokeStyle:{opacity:.7,dash:[7,2]}},
    {kind:'gradient' as const,gradient:{kind:'radial' as const,centerX:25,centerY:65,radius:99,
      stops:[{offset:0,color:'#aa4433',opacity:0},{offset:.7,color:'#ab4534',opacity:.3},{offset:1,color:'#008822'}]}},
  ]},
  {fill:'#008822',stroke:'none',name:'Always keep'},
 ],
} satisfies RecolorArtwork & {title:string;paths:Array<RecolorArtwork['paths'][number]&{nodes?:Array<{x:number;y:number}>;name?:string}>};
test('collects normalized editable fill, stroke and gradient swatches across legacy and canonical stacks',()=>{
 assert.deepEqual(vectorArtworkSwatches(art),[
  {color:'#aa4433',count:4},{color:'#008822',count:2},{color:'#2266dd',count:2},{color:'#ab4534',count:2}]);
});
test('exact replacement preserves geometry, layers, alpha, offsets and every unaffected reference',()=>{
 const initial=JSON.stringify(art);
 const result=previewVectorRecolor(art,{from:'#aa4433',to:'#ee8811'});
 assert.equal(JSON.stringify(art),initial);
 assert.equal(result.changeCount,4);assert.equal(result.pathCount,2);
 assert.deepEqual(result.swatches,[{from:'#aa4433',to:'#ee8811',count:4}]);
 assert.equal(result.artwork.paths[0].nodes,art.paths[0].nodes);
 assert.equal(result.artwork.paths[0].stroke,'#2266dd');
 assert.deepEqual(result.artwork.paths[0].gradient,{from:'#ee8811',to:'#ab4534',angle:74});
 assert.equal(result.artwork.paths[2],art.paths[2]);
 assert.equal(result.artwork.paths[1].paintStack![1],art.paths[1].paintStack![1]);
 assert.deepEqual(result.artwork.paths[1].paintStack![0],{kind:'fill',enabled:false,color:'#ee8811',opacity:.4});
 const gradient=result.artwork.paths[1].paintStack![2];
 if(gradient.kind!=='gradient'||gradient.gradient?.kind!=='radial')throw new Error('Expected radial paint');
 const original=art.paths[1].paintStack![2];
 if(original.kind!=='gradient'||original.gradient?.kind!=='radial')throw new Error('Expected original radial paint');
 assert.equal(gradient.gradient.radius,99);assert.equal(gradient.gradient.centerX,25);
 assert.deepEqual(gradient.gradient.stops[0],{offset:0,color:'#ee8811',opacity:0});
 assert.equal(gradient.gradient.stops[1],original.gradient.stops[1]);
});
test('OKLab similarity catches nearby shades, keeps distant colors, and deterministic shift preserves differentiation',()=>{
 assert.ok(vectorColorDistance('#aa4433','#ab4534')<1);
 assert.ok(vectorColorDistance('#aa4433','#2266dd')>20);
 const replace=previewVectorRecolor(art,{from:'#aa4433',to:'#ee8811',threshold:3});
 assert.equal(replace.changeCount,6);
 assert.equal(replace.swatches[1].to,'#ee8811');
 const options={from:'#aa4433',to:'#cc7744',threshold:3,mode:'shift' as const};
 const shift=previewVectorRecolor(art,options);
 assert.equal(shift.changeCount,6);
 assert.equal(shift.swatches[0].to,'#cc7744');
 assert.notEqual(shift.swatches[1].to,'#cc7744');
 assert.deepEqual(shift,previewVectorRecolor(art,options));
});
test('returns the original object for no-op and rejects invalid input',()=>{
 assert.equal(previewVectorRecolor(art,{from:'#aa4433',to:'#AA4433',threshold:30}).artwork,art);
 assert.equal(previewVectorRecolor(art,{from:'#010101',to:'#ccccee'}).artwork,art);
 assert.throws(()=>previewVectorRecolor(art,{from:'none',to:'#aabbcc'}),/swatches/);
 assert.throws(()=>previewVectorRecolor(art,{from:'#aabbcc',to:'#aabbcc',threshold:Infinity}),/similarity/);
});

test('Recolor on a shared color changes editable members and never previews locked or hidden paths',()=>{
 const color='#bb5500';
 const unlocked={fill:color,stroke:'none'};
 const locked={fill:color,stroke:'#777777',locked:true};
 const hidden={fill:color,stroke:'#88aa11',hidden:true};
 const groups=[{id:'members',name:'One mixed group',members:['u','l','h']}];
 const art={paths:[unlocked,locked,hidden],groups};
 assert.deepEqual(vectorArtworkSwatches(art,true),[{color,count:1}]);
 const next=previewVectorRecolor(art,{from:color,to:'#4455bb'});
 assert.equal(next.changeCount,1);
 assert.equal(next.pathCount,1);
 assert.deepEqual(next.swatches,[{from:color,to:'#4455bb',count:1}]);
 assert.equal(next.artwork.paths[0].fill,'#4455bb');
 assert.equal(next.artwork.paths[1],locked);
 assert.equal(next.artwork.paths[2],hidden);
 assert.equal(next.artwork.groups,groups);
 assert.equal(previewVectorRecolor({paths:[locked,hidden]},{from:color,to:'#4455bb'}).changeCount,0);
});
