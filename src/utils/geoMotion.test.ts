import test from 'node:test';import assert from 'node:assert/strict';import {readGeo,routePoints,routeHead,routeMarkAlpha,routeArrivalAlpha,routeArrow,defaultGeo,GEO_GRAPHICS,drawGeoMotion} from './geoMotion';import {GEO_BOUNDARIES} from '../data/geoBoundaries';
test('bundled geography and default datasets validate',()=>{assert.equal(GEO_BOUNDARIES.length,177);for(const [kind] of GEO_GRAPHICS)assert.ok(readGeo(kind,defaultGeo(kind).csv).entries.length);});
test('country names and codes resolve; ambiguous codes rejected',()=>{assert.deepEqual(readGeo('gm-highlight','country\nIND\nJapan').entries,['India','Japan']);assert.throws(()=>readGeo('gm-highlight','country\n-99'));assert.throws(()=>readGeo('gm-highlight','country\nAtlantis'));});
test('coordinate validation rejects malformed locations',()=>{assert.throws(()=>readGeo('gm-markers','label,longitude,latitude\nA,181,0'));assert.throws(()=>readGeo('gm-route','label,fromLon,fromLat,toLon,toLat\nA,0,0,1,91'));});
test('route crosses antimeridian by short longitude span',()=>{const p=routePoints([170,20],[-170,30]);assert.deepEqual(p[0],[170,20]);assert.deepEqual(p[40],[190,30]);assert.ok(Math.abs(p[20][0]-179.59)<.1&&Math.abs(p[20][1]-25.34)<.1,`unwrapped great-circle midpoint ${p[20]}`);for(let i=1;i<p.length;i++)assert.ok(Math.abs(p[i][0]-p[i-1][0])<2,'no longitude jump');});
test('long routes follow the great circle, not a straight lat/lon line',()=>{
 // New York -> London: linear lat/lon midpoint sits at latitude 46.1
 // mid-Atlantic; the shortest path arcs north to about 52.4.
 const p=routePoints([-74.01,40.71],[-0.13,51.51]);
 assert.deepEqual(p[0],[-74.01,40.71]);assert.deepEqual(p[40],[-0.13,51.51]);
 assert.ok(p[20][1]>51.5,`midpoint latitude ${p[20][1]} arcs north`);
 assert.ok(Math.abs(p[20][0]+41.3)<.5,`midpoint longitude ${p[20][0]}`);
 // Every sample stays on the sphere path: equal angular steps.
 const rad=Math.PI/180,vec=([lon,lat]:number[])=>[Math.cos(lat*rad)*Math.cos(lon*rad),Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad)];
 const steps=p.slice(1).map((q,i)=>{const a=vec(p[i]),b=vec(q);return Math.acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2])));});
 assert.ok(Math.max(...steps)/Math.min(...steps)<1.01,'even angular steps, head speed constant');
 // Short routes barely change: Kolkata -> Singapore stays near-linear.
 const s=routePoints([88.36,22.57],[103.82,1.35]);
 assert.ok(Math.abs(s[20][1]-(22.57+1.35)/2)<1.5);
});
test('country comparisons resolve codes and reject duplicates and invalid values',()=>{assert.deepEqual(readGeo('gm-choropleth','country,value\nIND,10\nJapan,0').entries,[{country:'India',value:10},{country:'Japan',value:0}]);assert.throws(()=>readGeo('gm-choropleth','country,value\nIND,1\nIndia,2'));assert.throws(()=>readGeo('gm-choropleth','country,value\nIND,-1'));});
test('weighted flows preserve supplied values and validate coordinates',()=>{const d=readGeo('gm-flow','label,fromLon,fromLat,toLon,toLat,value\nA,170,20,-170,30,55');assert.equal(d.type==='route'&&d.entries[0].value,55);assert.throws(()=>readGeo('gm-flow','label,fromLon,fromLat,toLon,toLat,value\nA,0,0,0,0,NaN'));});
test('route head glides continuously instead of jumping between 41 samples',()=>{
 // Kolkata -> London: flooring to sample points jumped ~2.2 degrees of
 // longitude at once, then held for several 60fps frames.
 const points=routePoints([88.36,22.57],[-0.13,51.51]);
 assert.deepEqual(routeHead(points,0),points[0]);
 assert.deepEqual(routeHead(points,1),points[40]);
 assert.deepEqual(routeHead(points,NaN),points[0]);
 // One 60fps frame of a 2s reveal moves the head a small, even step.
 let prev=routeHead(points,0),maxStep=0;
 for(let frame=1;frame<=120;frame++){
  const head=routeHead(points,frame/120);
  maxStep=Math.max(maxStep,Math.hypot(head[0]-prev[0],head[1]-prev[1]));
  prev=head;
 }
 const total=points.slice(1).reduce((sum,q,i)=>sum+Math.hypot(q[0]-points[i][0],q[1]-points[i][1]),0);
 // Mean frame step is total/120; the great-circle arc's projected
 // speed varies a little along its length, but never jumps.
 assert.ok(maxStep<total/120*1.3,`even glide, max frame step ${maxStep} of ${total}`);
 // Mid-segment head sits between its sample neighbours, not on one.
 const mid=routeHead(points,.5125);
 assert.ok(mid[0]<points[20][0]&&mid[0]>points[21][0]);
});

test('map mark alphas multiply layer opacity instead of replacing it (export fade parity)',()=>{
 // Highlight/choropleth/marker used to assign absolute alpha, so a
 // layer fading in at 0.1 opacity drew its marks at up to 1.0 in
 // export while the preview CSS fade held them at 0.1.
 const drawn=(kind:'gm-highlight'|'gm-choropleth'|'gm-markers'|'gm-route',base:number)=>{
  const alphas:number[]=[];const stack:number[]=[];
  const ctx:any={globalAlpha:base,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
   save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??base;},
   beginPath(){},closePath(){},moveTo(){},lineTo(){},arc(){},rect(){},clip(){},
   fill(){alphas.push(this.globalAlpha);},stroke(){alphas.push(this.globalAlpha);},
   fillRect(){alphas.push(this.globalAlpha);},fillText(){alphas.push(this.globalAlpha);}};
  drawGeoMotion(ctx,kind,2,{geoMotion:defaultGeo(kind)});
  return alphas;
 };
 for(const kind of ['gm-highlight','gm-choropleth','gm-markers','gm-route'] as const){
  const full=drawn(kind,1),faded=drawn(kind,.1);
  assert.equal(faded.length,full.length,kind+' same draws at any layer opacity');
  assert.ok(faded.every(a=>a<=.1+1e-9),kind+' nothing draws above layer opacity');
  // Every single draw alpha scales with the layer: local reveal /
  // ribbon / mark alphas included, not just the base-alpha parts.
  assert.ok(full.every((a,i)=>Math.abs(faded[i]-a/10)<1e-9),kind+' every alpha scales with the layer');
 }
});

test('route head label ignites instead of popping at full alpha when a sequential route starts',()=>{
 // Head marker/label, flow arrow and origin marker drew at alpha 1 on
 // the first frame a route's reveal turned positive — for the second
 // sequential route that is mid-layer, label whole while the line is
 // still a stub.
 assert.equal(routeMarkAlpha(0),0);
 assert.equal(routeMarkAlpha(NaN),0);
 assert.equal(routeMarkAlpha(.3),1);
 assert.equal(routeMarkAlpha(1),1);
 let prev=0,maxStep=0;
 // 60fps frames across a 2s route slot, raw slot progress.
 for(let frame=1;frame<=120;frame++){
  const a=routeMarkAlpha(frame/120);
  assert.ok(a>=prev,'monotone ignition');
  maxStep=Math.max(maxStep,a-prev);prev=a;
 }
 assert.ok(maxStep<.05,`bounded alpha step ${maxStep}, was a 1.0 pop`);
 // Wiring: just after the second default route starts (t=2s of 4s)
 // its head label is near-invisible; at the end it is full.
 const labelAlpha=(t:number)=>{
  const seen:[string,number][]=[];const stack:number[]=[];
  const ctx:any={globalAlpha:1,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
   save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
   beginPath(){},closePath(){},moveTo(){},lineTo(){},arc(){},rect(){},clip(){},
   fill(){},stroke(){},fillRect(){},
   fillText(v:string){seen.push([v,this.globalAlpha]);}};
  drawGeoMotion(ctx,'gm-route',t,{geoMotion:{...defaultGeo('gm-route'),csv:'label,fromLon,fromLat,toLon,toLat\nFirst,88.36,22.57,103.82,1.35\nSecond,-74.01,40.71,-0.13,51.51'}});
  return Math.max(0,...seen.filter(([v])=>v==='Second').map(([,a])=>a));
 };
 assert.ok(labelAlpha(2+1/60)<.01,`second route label ignites, alpha ${labelAlpha(2+1/60)}`);
 assert.equal(labelAlpha(4),1);
});

test('destination marker ignites on arrival instead of ghosting through the journey',()=>{
 // Destination alpha used to equal the reveal, so the dot sat at the
 // destination half-opaque mid-journey, claiming arrival early.
 assert.equal(routeArrivalAlpha(0),0);
 assert.equal(routeArrivalAlpha(.5),0);
 assert.equal(routeArrivalAlpha(.7),0);
 assert.equal(routeArrivalAlpha(NaN),0);
 assert.equal(routeArrivalAlpha(1),1);
 let prev=0,maxStep=0;
 for(let frame=1;frame<=120;frame++){
  const a=routeArrivalAlpha(frame/120);
  assert.ok(a>=prev,'monotone arrival ignition');
  maxStep=Math.max(maxStep,a-prev);prev=a;
 }
 assert.ok(maxStep<.05,`bounded alpha step ${maxStep}`);
 // Wiring: first default route Kolkata -> Singapore, destination
 // projects to (185.4, 83.15) at offset 0. Mid-journey (t=1s of 4s,
 // raw slot .5) no marker is drawn there; on arrival (t=2s) it is
 // full; closing in (t=1.8s, raw .9) it is part-lit.
 const destAlpha=(t:number)=>{
  const seen:[number,number,number][]=[];const stack:number[]=[];let pending:[number,number]|null=null;
  const ctx:any={globalAlpha:1,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
   save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
   beginPath(){},closePath(){},moveTo(){},lineTo(){},rect(){},clip(){},
   arc(x:number,y:number){pending=[x,y];},
   fill(){if(pending)seen.push([pending[0],pending[1],this.globalAlpha]);pending=null;},
   stroke(){},fillRect(){},fillText(){}};
  drawGeoMotion(ctx,'gm-route',t,{geoMotion:defaultGeo('gm-route')});
  const hits=seen.filter(([x,y])=>Math.abs(x-185.4066)<.01&&Math.abs(y-83.1495)<.01);
  return hits.length?Math.max(...hits.map(([, ,a])=>a)):0;
 };
 assert.equal(destAlpha(1),0,'no ghost destination mid-journey');
 assert.ok(Math.abs(destAlpha(1.8)-.75)<1e-9,`closing in part-lit, alpha ${destAlpha(1.8)}`);
 assert.equal(destAlpha(2),1,'full on arrival');
});

test('flow arrow tail sits a fixed canvas distance behind the head, arrow grows with the stub',()=>{
 // Old tail was 2.5% of route behind head: 0.41 canvas units on
 // Kolkata-Singapore, 1.26 on New York-London, directing a fixed
 // 5-unit arrowhead that overshot the origin on a stub and dwarfed
 // short routes entirely.
 const px=.63;
 const dist=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])*px;
 for(const [from,to] of [[[88.36,22.57],[103.82,1.35]],[[-74.01,40.71],[-0.13,51.51]]] as const){
  const points=routePoints(from as any,to as any);
  for(const f of [.5,1]){
   const arrow=routeArrow(points,f,px);
   assert.equal(arrow.scale,1);
   // Tail is 5 units back along the route; chord is near that on
   // these gently curving arcs, never the old sub-unit chord.
   assert.ok(dist(routeHead(points,f),arrow.tail)>4.5,`tail chord ${dist(routeHead(points,f),arrow.tail)}`);
  }
  // Early stub: arrow scales with drawn length, tail pinned at origin.
  const early=routeArrow(points,.05,px);
  assert.deepEqual(early.tail,points[0]);
  assert.ok(early.scale>0&&early.scale<1,`stub scale ${early.scale}`);
  assert.ok(5*early.scale<=dist(routeHead(points,.05),points[0])+.01,'arrow never past origin');
 }
 // Short route (whole route ~1.4 units): arrow stays a fraction of
 // it instead of 3.5x the route.
 const short=routePoints([0,0],[2,1]);
 const done=routeArrow(short,1,px);
 assert.deepEqual(done.tail,[0,0]);
 assert.ok(done.scale<.35,`short-route scale ${done.scale}`);
 assert.equal(routeArrow(short,0,px).scale,0);
 assert.equal(routeArrow(short,NaN,px).scale,0);
});
