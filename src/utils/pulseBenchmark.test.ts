import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {directPulseLayers} from './pulseLayerDirector';
import {inspectPulseQuality} from './pulseQuality';
import type {LibraryAsset,Scene,AspectRatio} from '../types/studio';
const cases=[['Bank accepts a deposit','Banknote'],['Bank beside the river','River'],['Cell membrane','Microscope'],['Cell voltage','Battery'],['Interest on a loan','Percent'],['Interest in a hobby','Heart'],['Water scarcity','Sun'],['Photosynthesis','Leaf'],['পৃথিবী','Globe'],['पृथ्वी','Globe'],['Clean energy','Solar Panel'],['We are at a crossroads','Signpost'],['River','River'],['Tree','Tree'],['Moon','Moon'],['Earth rotates around its axis','Globe'],['Computer mouse click','Mouse'],['Mouse eats cheese','Rat'],['Electrical current voltage','Zap'],['Ocean current tide','Waves']] as const;
const asset=(name:string,i:number):LibraryAsset=>({id:`a${i}`,name,category:'Icons',industry:'Education',tags:[name],description:'',elementTemplate:{type:'vector-icon',label:name,lucideIconName:name,width:20,height:20,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}});
const catalog=[...new Set(cases.map(c=>c[1]))].map(asset);
const large=[...catalog,...Array.from({length:5000},(_,i)=>asset(`Distractor ${i}`,i+100))];
const scene=(caption:string,i:number):Scene=>({id:`s${i}`,title:caption,caption,duration:5,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',captionWindow:{startSec:.1,endSec:4.8},elements:[]});
test('R8 controlled semantic and geometry benchmark',()=>{
 let hits=0,total=0;const misses:string[]=[];const started=performance.now();
 for(const ratio of ['16:9','9:16','4:5','1:1'] as AspectRatio[])for(const [caption,expected] of cases){const input=scene(caption,total++);const result=inspectPulseQuality(directPulseLayers([input],catalog,[],[],ratio)).scenes[0];if(result.elements[0]?.label===`AssetVault · ${expected}`)hits++;else misses.push(`${ratio}: ${caption}: ${result.elements[0]?.label}`);assert.equal(result.duration,input.duration);assert.equal(result.caption,input.caption);assert.deepEqual(result.captionWindow,input.captionWindow);for(const e of result.elements){assert.ok([e.x,e.y,e.width,e.height].every(Number.isFinite));assert.ok(e.x>=0&&e.y>=0&&e.x+e.width<=100.001&&e.y+e.height<=100.001);}}
 console.log(JSON.stringify({hits,total,misses,elapsedMs:performance.now()-started}));assert.ok(hits>=total*.75,'controlled semantic regression floor');
});
test('R8 large synthetic catalog and 120-scene determinism',()=>{const input=Array.from({length:120},(_,i)=>scene(cases[i%cases.length][0],i));const before=JSON.stringify(input);const t=performance.now();const a=directPulseLayers(input,large,[],[],'16:9');const elapsedMs=performance.now()-t;const b=directPulseLayers(input,large,[],[],'16:9');assert.deepEqual(a,b);assert.equal(JSON.stringify(input),before);assert.equal(a.length,120);assert.ok(a.every((s,i)=>s.caption===input[i].caption&&s.duration===input[i].duration));console.log(JSON.stringify({scenes:a.length,catalog:large.length,elapsedMs,heapUsedMiB:process.memoryUsage().heapUsed/1048576}));});
