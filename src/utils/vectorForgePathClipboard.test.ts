import {MAX_VECTOR_PATHS} from './vectorLimits';
import {vectorSvg} from './vectorForge';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {downloadKinoVectorDocument} from './vectorForgeDocument';
import {
 appendVectorPathClipboard,parseVectorPathClipboard,serializeVectorPathClipboard,
 VECTOR_PATH_CLIPBOARD_FORMAT,VECTOR_PATH_CLIPBOARD_MAX_BYTES,VECTOR_PATH_CLIPBOARD_VERSION,
} from './vectorForgePathClipboard';

const body:VectorPath={name:'Body',closed:true,fill:'#006699',stroke:'#ffffff',width:3,
 gradient:{kind:'linear',angle:37,stops:[{offset:0,color:'#334466'},{offset:.42,color:'#112244',opacity:.6},{offset:1,color:'#447788'}]},
 nodes:[{x:100,y:100,out:[120,150]},{x:300,y:400,in:[230,320]},{x:600,y:200}]};
const outline:VectorPath={name:'Outline',closed:false,fill:'none',stroke:'#112233',width:4,
 nodes:[{x:50,y:50},{x:100,y:500}]};
const drawing:VectorGraphic={title:'Fixture',paths:[body,outline]};
const payload=(paths:unknown)=>JSON.stringify({format:VECTOR_PATH_CLIPBOARD_FORMAT,version:VECTOR_PATH_CLIPBOARD_VERSION,paths});
test('copies selected paths in original stacking order, preserving editable shapes and paint',()=>{
 const text=serializeVectorPathClipboard(drawing,[1,0]);
 const parsed=parseVectorPathClipboard(text);
 assert.deepEqual(parsed.paths.map(p=>p.name),['Body','Outline']);
 assert.deepEqual(parsed.paths[0].gradient,body.gradient);
 assert.deepEqual(parsed.paths[0].nodes[0].out,[120,150]);
 const one=parseVectorPathClipboard(serializeVectorPathClipboard(drawing,[1]));
 assert.deepEqual(one.paths.map(p=>p.name),['Outline']);
 assert.equal(Object.hasOwn(parsed,'graphic'),false);
});
test('append builds an independent editable copy, keeps existing artwork and identifies first new path',()=>{
 const target={title:'New drawing',paths:[outline]};
 const original=structuredClone(target);
 const text=serializeVectorPathClipboard(drawing,[0,1]);
 const result=appendVectorPathClipboard(target,text);
 assert.equal(result.firstNewIndex,1);assert.equal(result.added,2);
 assert.equal(result.graphic.title,'New drawing');
 assert.deepEqual(result.graphic.paths.map(p=>p.name),['Outline','Body','Outline']);
 assert.equal(result.graphic.paths[0],target.paths[0]);
 result.graphic.paths[1].nodes[0].out![0]=601;
 assert.equal(drawing.paths[0].nodes[0].out![0],120);
 assert.deepEqual(target,original);
 const fresh=appendVectorPathClipboard(undefined,serializeVectorPathClipboard(drawing,[0]));
 assert.equal(fresh.firstNewIndex,0);assert.equal(fresh.graphic.paths.length,1);
});
test('reject out-of-range selection, duplicate indices, unreadable input, unknown payload and media',()=>{
 for(const entries of [[],[1,1],[2],[-1],[1.2]])assert.throws(()=>serializeVectorPathClipboard(drawing,entries));
 for(const text of ['<svg/>',downloadKinoVectorDocument(drawing).json,'{}','null',
  payload([{...body,media:'https://invalid.example'}]),
  payload([{...body,nodes:[{x:30,y:30,src:'https://invalid.example'},{x:50,y:50},{x:80,y:90}]}]),
  JSON.stringify({format:VECTOR_PATH_CLIPBOARD_FORMAT,version:99,paths:[body]}),
  JSON.stringify({format:VECTOR_PATH_CLIPBOARD_FORMAT,version:1,paths:[body],backgroundImage:'data:unsafe'}),
  payload([{...body,stroke:'url(https://invalid.example)'}])]){
  assert.throws(()=>parseVectorPathClipboard(text));
 }
});
test('caps at 20 paths per fragment, current drawing limit, and 256 KiB including UTF-8',()=>{
 assert.throws(()=>parseVectorPathClipboard(payload(Array(21).fill(body))),/1–20/);
 assert.throws(()=>parseVectorPathClipboard('a'.repeat(VECTOR_PATH_CLIPBOARD_MAX_BYTES+1)),/256 KiB/);
 assert.throws(()=>parseVectorPathClipboard('ব'.repeat(VECTOR_PATH_CLIPBOARD_MAX_BYTES/2)),/256 KiB/);
 const atCapacity={title:'Full',paths:Array(MAX_VECTOR_PATHS).fill(body)};
 const below={title:'Almost full',paths:Array(MAX_VECTOR_PATHS-1).fill(body)};
 assert.equal(appendVectorPathClipboard(below,serializeVectorPathClipboard(drawing,[0])).graphic.paths.length,MAX_VECTOR_PATHS);
 assert.throws(()=>appendVectorPathClipboard(atCapacity,serializeVectorPathClipboard(drawing,[0])),new RegExp(`${MAX_VECTOR_PATHS} paths`));
 assert.equal(atCapacity.paths.length,MAX_VECTOR_PATHS);
});

test('compound contour, gradient alpha and stroke settings survive an editable fragment and paste',()=>{
 const compound:VectorPath={...body,name:'Compound gate',fillRule:'evenodd',
  contours:[[{x:250,y:220,out:[260,225]},{x:310,y:230,in:[300,225]},{x:260,y:280}]],
  strokeStyle:{cap:'square',join:'miter',dash:[5,9],dashOffset:4,miterLimit:6,opacity:.65}};
 const src={title:'Source',paths:[compound]};
 const target={title:'Target',paths:[outline]};
 const serialized=serializeVectorPathClipboard(src,[0]);
 const fragment=parseVectorPathClipboard(serialized);
 assert.deepEqual(fragment.paths[0].contours,compound.contours);
 assert.equal(fragment.paths[0].fillRule,'evenodd');
 assert.deepEqual(fragment.paths[0].gradient,compound.gradient);
 assert.deepEqual(fragment.paths[0].strokeStyle,compound.strokeStyle);
 const next=appendVectorPathClipboard(target,serialized);
 assert.equal(next.graphic.paths[0],outline);
 assert.equal(next.graphic.paths[1].contours?.[0][0].out?.[0],260);
 next.graphic.paths[1].contours![0][0].out![0]=270;
 assert.equal(compound.contours?.[0][0].out?.[0],260);
});

test('compound fragments keep current opacity/blend, editable lighting and native SVG appearance',()=>{
 const compound:VectorPath={...body,fillRule:'evenodd',
  contours:[[{x:250,y:220,out:[260,225]},{x:310,y:230,in:[300,225]},{x:260,y:280}]],
  appearance:{opacity:.73,blendMode:'multiply'},
  shadow:{color:'#214455',offsetX:15,offsetY:-8,blur:12,opacity:.45},
  glow:{mode:'outer',color:'#11bbee',radius:20,opacity:.68},
 };
 const input={title:'Source',paths:[compound,outline]};
 const target={title:'Destination',paths:[outline]};
 const text=serializeVectorPathClipboard(input,[0]);
 const paste=appendVectorPathClipboard(target,text).graphic;
 assert.equal(paste.paths[0],outline);
 for(const field of ['appearance','shadow','glow','contours','fillRule'] as const)
  assert.deepEqual(paste.paths[1][field],compound[field]);
 const rendered=vectorSvg({title:'Paint check',paths:[paste.paths[1]]});
 assert.equal(rendered,vectorSvg({title:'Paint check',paths:[compound]}));
 assert.match(rendered,/feGaussianBlur/);
 assert.match(rendered,/mix-blend-mode:\s*multiply/);
 const unsafe=text.replace('#11bbee','url(https://invalid.example)');
 assert.throws(()=>appendVectorPathClipboard(target,unsafe));
});
test('clipboard retains and offsets incoming clips without overwriting destination clips or metadata',()=>{
 const mask:VectorPath={...body,name:'Window',fill:'none',stroke:'none',width:0,gradient:undefined};
 const clipped:VectorGraphic={title:'Shared',description:'Keep native info',paths:[body,outline,mask],
  clips:[{target:0,source:2,rule:'evenodd'},{target:1,source:2}]};
 assert.throws(()=>serializeVectorPathClipboard(clipped,[0]),/together/);
 assert.throws(()=>serializeVectorPathClipboard(clipped,[2]),/at least one path/);
 const copy=serializeVectorPathClipboard(clipped,[2,0]);
 assert.deepEqual(parseVectorPathClipboard(copy).clips,[{target:0,source:1,rule:'evenodd'}]);
 const result=appendVectorPathClipboard(clipped,copy);
 assert.equal(result.graphic.description,clipped.description);
 assert.deepEqual(result.graphic.clips,[...clipped.clips!,{target:3,source:4,rule:'evenodd'}]);
 assert.equal(result.graphic.paths[0],body);
 const plain=appendVectorPathClipboard(clipped,serializeVectorPathClipboard(drawing,[0]));
 assert.deepEqual(plain.graphic.clips,clipped.clips);
 const bad=JSON.parse(copy);bad.clips[0].source=999;
 assert.throws(()=>appendVectorPathClipboard(clipped,JSON.stringify(bad)),/another path/);
 const badRef=JSON.parse(copy);badRef.clips[0].href='https://unauthorized.example/';
 assert.throws(()=>parseVectorPathClipboard(JSON.stringify(badRef)),/Unsupported field/);
});
