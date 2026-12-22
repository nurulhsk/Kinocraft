import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHICS, drawAnimatedGraphic } from './animatedGraphics';
function commands(kind: typeof GRAPHICS[number][0], t: number, speed=1) {
 const log: unknown[][]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})}, {get(target,key){if(key in target)return (target as any)[key];return (...args: unknown[])=>{log.push([key,...args]);};},set(target,key,value){log.push([key,value]);(target as any)[key]=value;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:kind,color:'#80d4c7',secondaryColor:'#f3b866',graphicSpeed:speed},t,0,0,240,160);
 return JSON.stringify(log);
}
test('64 distinct graphic mechanisms animate deterministically and honor zero speed',()=>{
 assert.equal(GRAPHICS.length,64);assert.equal(new Set(GRAPHICS.map(g=>g[0])).size,64);
 const designs=new Set<string>();
 for(const [kind] of GRAPHICS){const a=commands(kind,0.15),b=commands(kind,2.7);assert.notEqual(a,b,kind);assert.equal(b,commands(kind,2.7),kind);assert.equal(commands(kind,0,0),commands(kind,2.7,0),kind);assert.ok(!a.includes('null'),kind);designs.add(a);}
 assert.equal(designs.size,64);
});

test('VectorMotion channels freeze independently and combined freeze is deterministic',()=>{
 for(const [kind] of GRAPHICS.filter(g=>g[0].startsWith('vm-'))){
  const render=(t:number,flow:number,mechanism:number)=>{const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){(o as any)[k]=v;log.push([k,v]);return true;}}) as unknown as CanvasRenderingContext2D;drawAnimatedGraphic(ctx,{color:'#80d4c7',graphicKind:kind,graphicFlowSpeed:flow,graphicMechanismSpeed:mechanism},t,0,0,240,160);return JSON.stringify(log);};
  assert.equal(render(0,0,0),render(3,0,0),kind);
  assert.notEqual(render(0,1,0),render(3,1,0),kind);
  if(kind!=='vm-soil-erosion')assert.notEqual(render(0,0,1),render(3,0,1),kind);
 }
});


