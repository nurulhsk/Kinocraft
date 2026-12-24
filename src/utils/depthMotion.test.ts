import test from 'node:test';import assert from 'node:assert/strict';
import {depthFactor,depthCamera,applyDepthMotion,layerDepthFactor} from './depthMotion';
import {makeLink} from './layerLink';
import type {CanvasElement,Scene} from '../types/studio';
const camera={x:65,y:40,zoom:2};
test('legacy plane stays identical',()=>{assert.equal(depthFactor(),1);assert.deepEqual(depthCamera(camera,1),camera);});
test('screen fixed plane cancels camera',()=>assert.deepEqual(depthCamera(camera,0),{x:50,y:50,zoom:1}));
test('foreground exaggerates motion',()=>{const p=depthCamera(camera,2);assert.equal(p.zoom,4);assert.equal(p.x,65);assert.equal(p.y,40);});
test('far plane attenuates motion',()=>{const p=depthCamera(camera,.5);assert.ok(Math.abs(p.zoom-Math.SQRT2)<1e-12);assert.ok(Math.abs(p.x-(50+7.5*Math.SQRT2))<1e-12);assert.ok(Math.abs(p.y-(50-5*Math.SQRT2))<1e-12);});
test('perceived pan and zoom rate scale by exactly the factor throughout a push-in',()=>{
  // Camera pushes 2->4 geometrically with a fixed scene focus; sample
  // (starting at zoom 1 with an off-centre focus is itself an
  // over-pan that exposes empty background, so full-bleed clamping
  // rightly breaks exact rate there — tested separately below).
  // the whole move. Screen offset (50-x)*zoom and ln(zoom) for each
  // plane must stay at factor times the camera's at every sample —
  // the old linear depth drifted (foreground offset grew 3x while
  // the camera's grew 2x, far plane accelerated).
  for(const f of [0,.25,.5,1.5,2]){
    for(let i=0;i<=60;i++){
      const zoom=Math.pow(2,1+i/60);
      const cam={x:65,y:40,zoom};
      const plane=depthCamera(cam,f);
      const camOffset=(50-cam.x)*zoom, planeOffset=(50-plane.x)*plane.zoom;
      assert.ok(Math.abs(planeOffset-f*camOffset)<1e-9,`f=${f} i=${i} offset ${planeOffset} vs ${f*camOffset}`);
      assert.ok(Math.abs(Math.log(plane.zoom)-f*Math.log(zoom))<1e-12,`f=${f} i=${i} lnZoom`);
    }
  }
});
test('invalid and extreme factors are sanitized',()=>{assert.equal(depthFactor({factor:NaN}),1);assert.equal(depthFactor({factor:99}),2);assert.equal(depthFactor({factor:-1}),0);});
test('inverse camera transform maps to desired plane',()=>{const calls:unknown[]=[];applyDepthMotion({translate:(...v)=>{calls.push(['translate',...v]);},scale:(...v)=>{calls.push(['scale',...v]);}},camera,0,1000,500);assert.deepEqual(calls,[['translate',650,200],['scale',.5,.5],['translate',-500,-250]]);});
test('normal plane requires no transform',()=>{applyDepthMotion({translate:()=>assert.fail(),scale:()=>assert.fail()},camera,1,100,100);});
test('nested links inherit root plane',()=>{const a={id:'a',x:0,y:0,width:10,height:10,depthMotion:{factor:.3}} as CanvasElement;const b={...a,id:'b',depthMotion:{factor:2},layerLink:makeLink(a)};const c={...b,id:'c',layerLink:makeLink(b)};const s={elements:[a,b,c]} as Scene;assert.equal(layerDepthFactor(s,c),.3);assert.equal(layerDepthFactor(s,b),.3);});
test('full-bleed on every plane: sub-1 zoom and over-pan never expose empty background',()=>{
  // Owner 2026-12-24: frame may move, background behind must not
  // show. A whole-frame layer under plane pose (x,y,zoom) covers
  // the frame iff zoom>=1 and |focus-50| <= 50-50/zoom.
  for(const f of [0,.25,.5,1,1.5,2]){
    for(const cam of [{x:50,y:50,zoom:.8},{x:90,y:5,zoom:.5},{x:95,y:95,zoom:1.2},{x:-20,y:120,zoom:3},{x:50,y:50,zoom:NaN}]){
      const p=depthCamera(cam,f);
      assert.ok(p.zoom>=1,`f=${f} zoom ${p.zoom}`);
      const margin=50-50/p.zoom;
      assert.ok(Math.abs(p.x-50)<=margin+1e-9,`f=${f} x ${p.x} margin ${margin}`);
      assert.ok(Math.abs(p.y-50)<=margin+1e-9,`f=${f} y ${p.y} margin ${margin}`);
    }
  }
  // Valid normal-plane pose still passes through identical.
  assert.deepEqual(depthCamera(camera,1),camera);
});
