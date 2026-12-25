import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,readData,defaultData,sampleSeries,treemap,comparisonMetrics,DATA_GRAPHICS,comparisonBarGeometry,raceBarGeometry,fitDataFont,dataRevealEase,raceRowPositions,drawDataMotion,flowLayout,FLOW_PLOT_TOP,FLOW_PLOT_HEIGHT} from './dataMotion';
test('CSV accepts BOM, quoted commas, escaped quotes, CRLF and embedded newlines',()=>{assert.deepEqual(parseCSV('\uFEFFtime,"A, B",C\r\n"first\nperiod",2,3\r\n'),[['time','A, B','C'],['first\nperiod','2','3']]);assert.equal(parseCSV('x,y\n"a""b",2')[1][0],'a"b');});
test('CSV rejects malformed, nonnumeric, negative and ragged data',()=>{for(const csv of ['x,y\n"bad,2','x,y\na,','x,y\na,NaN','x,y\na,2,3','x,y\na,-2'])assert.throws(()=>readData('dm-race',csv));assert.doesNotThrow(()=>readData('dm-line','time,A\n2020,-2'));});
test('linear interpolation preserves endpoints and series values',()=>{assert.deepEqual(sampleSeries([[10,20],[30,0]],.25),[15,15]);assert.deepEqual(sampleSeries([[10,20],[30,0]],1),[30,0]);assert.deepEqual(sampleSeries([[10,20]],.5),[10,20]);});
test('treemap areas proportional to input',()=>{const items=[{label:'a',value:40},{label:'b',value:30},{label:'c',value:20},{label:'d',value:10}];const boxes=treemap(items,0,0,200,100);for(const b of boxes)assert.ok(Math.abs(b.w*b.h/20000-b.value/100)<1e-9);});
test('default data valid and serializable for each graphic',()=>{for(const [kind] of DATA_GRAPHICS){const d=defaultData(kind);assert.deepEqual(d,JSON.parse(JSON.stringify(d)));assert.doesNotThrow(()=>readData(kind,d.csv));}});

test('comparison metrics preserve linear, area and share proportions',()=>{const m=comparisonMetrics([100,25,0]);assert.equal(m[1].linear,.25);assert.equal(m[1].areaRadius,.5);assert.equal(m[1].share,.2);assert.equal(m[1].ratio,.25);assert.equal(m[2].linear,0);});
test('comparison validates labels, nonnegative values, limits and reference',()=>{for(const csv of ['label,value\na,-1','label,value\na,0','label,value\na,2\na,3'])assert.throws(()=>readData('dm-compare',csv));assert.throws(()=>readData('dm-ratio','label,value\na,0\nb,1'));assert.throws(()=>readData('dm-circles','label,value\na,1\nb,2\nc,3\nd,4\ne,5'));assert.doesNotThrow(()=>readData('dm-share','label,value\na,0\nb,2'));});

test('comparison bars: both values proportional, capped, labels fitted not clipped',()=>{
 const bars=comparisonBarGeometry([40,85]);
 assert.equal(bars.length,2); assert.ok(Math.abs(bars[0].w/bars[1].w-40/85)<1e-9);
 assert.ok(bars.every(b=>b.w<=104&&b.h>=7));
 const measure=(t:string,fs:number)=>t.length*fs*.6;
 assert.ok(measure('85 percent',fitDataFont('85 percent',measure,54,10,7))<=54);
});

test('data reveal ease: exact endpoints, zero end velocity, bounded peak, monotonic',()=>{
 assert.equal(dataRevealEase(0),0);assert.equal(dataRevealEase(1),1);assert.equal(dataRevealEase(-2),0);assert.equal(dataRevealEase(3),1);assert.equal(dataRevealEase(NaN),0);
 const N=600;let peak=0,prev=0;
 for(let i=1;i<=N;i++){const v=dataRevealEase(i/N);assert.ok(v>=prev,'monotonic');peak=Math.max(peak,(v-prev)*N);prev=v;}
 assert.ok(peak<1.65,'peak velocity '+peak+'x average, sine family');
 // first/last 60fps frame of a 1s reveal moves far less than linear (arrive-settle, no hard start/stop)
 assert.ok(dataRevealEase(1/60)<.001);assert.ok(1-dataRevealEase(59/60)<.001);
 // midpoint symmetric: half the reveal at half the time
 assert.ok(Math.abs(dataRevealEase(.5)-.5)<1e-12);
});
test('data-time stays linear: series sampling is not eased',()=>{
 // race/line/area progress is the series clock; easing it would show values at the wrong time
 assert.deepEqual(sampleSeries([[0],[100]],.25),[25]);
 assert.ok(Math.abs(dataRevealEase(.25)-.25)>.1,'reveal ease differs from clock, by design');
});
test('bar race rows glide through an overtake, never teleport a whole row',()=>{
 // A overtakes B inside the only interval; ranking interpolated
 // values directly swapped both rows in one frame at the crossing.
 const values=[[10,20],[30,0]];
 assert.deepEqual(raceRowPositions(values,0),[1,0]);
 assert.deepEqual(raceRowPositions(values,1),[0,1]);
 assert.ok(raceRowPositions(values,.25).every(r=>Math.abs(r-.5)<1e-9),'the bars pass at the real value crossover (15 = 15)');
 // per-60fps-frame row movement bounded (5s race, one interval):
 // old behaviour moved a full row (1.0) in a single frame
 let prev=raceRowPositions(values,0),maxStep=0;
 for(let f=1;f<=300;f++){const rows=raceRowPositions(values,f/300);maxStep=Math.max(maxStep,Math.abs(rows[0]-prev[0]),Math.abs(rows[1]-prev[1]));prev=rows;}
 assert.ok(maxStep<.01,'max row step per frame '+maxStep);
 // exact ranks at exact samples in a longer race, ties keep order
 const longer=[[5,9,9],[12,9,4],[12,20,4]];
 assert.deepEqual(raceRowPositions(longer,0),[2,0,1]);
 assert.deepEqual(raceRowPositions(longer,.5),[0,1,2]);
 assert.deepEqual(raceRowPositions(longer,1),[1,0,2]);
 // a series that never changes rank never moves
 assert.deepEqual(raceRowPositions([[1,9],[2,8]],.37),[1,0]);
 assert.deepEqual(raceRowPositions([[7,3]],.5),[0,1]);
});
test('bar race rows keep velocity through a sample they pass in one direction',()=>{
 // A climbs 2 -> 1 -> 0 across three samples. Per-interval easing
 // collapsed row velocity to ~0 at the middle sample (dead stop
 // mid-journey, then restart); the monotone cubic carries it through.
 const climb=[[10,30,20],[20,10,30],[30,20,10]];
 assert.deepEqual(raceRowPositions(climb,0),[2,0,1]);
 assert.deepEqual(raceRowPositions(climb,.5),[1,2,0]);
 assert.deepEqual(raceRowPositions(climb,1),[0,1,2]);
 const vel=(p:number)=> (raceRowPositions(climb,p+.001)[0]-raceRowPositions(climb,p-.001)[0])/.002;
 assert.ok(vel(.5)<-1.5,'velocity through middle sample stays near the -2 average, got '+vel(.5));
 assert.ok(Math.abs(vel(.499)-vel(.501))<.05,'velocity continuous across the sample');
 // rest at race start/end, and at a genuine reversal (B: 0 -> 2 -> 1
 // turns at the middle sample, so it arrives there at rest)
 assert.ok(Math.abs(vel(.001))<.05,'starts at rest');
 const velB=(p:number)=> (raceRowPositions(climb,p+.001)[1]-raceRowPositions(climb,p-.001)[1])/.002;
 assert.ok(Math.abs(velB(.5))<.05,'reversal sample is a rest point, got '+velB(.5));
 // monotone segments never overshoot the ranks they connect
 for(let f=0;f<=600;f++){
  const rows=raceRowPositions(climb,f/600);
  rows.forEach(r=>assert.ok(r>=-1e-9&&r<=2+1e-9,'row within held ranks: '+r));
 }
 const a=Array.from({length:601},(_,f)=>raceRowPositions(climb,f/600)[0]);
 for(let f=1;f<a.length;f++)assert.ok(a[f]<=a[f-1]+1e-9,'steady climb never moves back down');
});

test('local alphas multiply layer opacity instead of replacing it (export fade parity)',()=>{
 // Export sets ctx.globalAlpha to the layer entrance/exit opacity;
 // preview fades by CSS. Treemap/Sankey/area used to assign absolute
 // alpha, drawing at up to 1.0 while the layer sat at 0.1.
 const drawn=(kind:'dm-tree'|'dm-flow'|'dm-area',base:number)=>{
  const alphas:number[]=[];const stack:number[]=[];
  const ctx:any={globalAlpha:base,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
   save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??base;},
   beginPath(){},closePath(){},moveTo(){},lineTo(){},bezierCurveTo(){},arc(){},rect(){},clip(){},
   fill(){alphas.push(this.globalAlpha);},stroke(){alphas.push(this.globalAlpha);},
   fillRect(){alphas.push(this.globalAlpha);},fillText(){alphas.push(this.globalAlpha);},
   measureText:(t:string)=>({width:t.length*5})};
  drawDataMotion(ctx,kind,2.5,{dataMotion:defaultData(kind)});
  return alphas;
 };
 for(const kind of ['dm-tree','dm-flow','dm-area'] as const){
  const full=drawn(kind,1),faded=drawn(kind,.1);
  assert.equal(faded.length,full.length,kind+' same draws at any layer opacity');
  assert.ok(faded.every(a=>a<=.1+1e-9),kind+' nothing draws above layer opacity');
  // Every single draw alpha scales with the layer: local reveal /
  // ribbon / mark alphas included, not just the base-alpha parts.
  assert.ok(full.every((a,i)=>Math.abs(faded[i]-a/10)<1e-9),kind+' every alpha scales with the layer');
 }
});
test('sankey stacks fill the plot at any node count, ribbons match both segments',()=>{
 const bottom=FLOW_PLOT_TOP+FLOW_PLOT_HEIGHT;
 // Default 2x2: old stack ended at y=109, bottom third empty.
 const def=flowLayout([{source:'Input',target:'Process',value:40},{source:'Input',target:'Storage',value:20},{source:'Other',target:'Process',value:15}]);
 for(const side of [def.sources,def.targets]){
  assert.equal(side[0].y,FLOW_PLOT_TOP);
  assert.ok(Math.abs(side[side.length-1].y+side[side.length-1].h-bottom)<1e-9,'stack fills plot');
 }
 assert.ok(Math.abs(def.sources[0].h-60*def.scale)<1e-9);
 // Eight sources: old stack ran to y=151, past the plot bottom;
 // scale is the old 69/total exactly, stack now ends at 144.
 const eight=flowLayout(Array.from({length:8},(_,i)=>({source:'S'+i,target:'T'+(i%2),value:10})));
 assert.ok(Math.abs(eight.scale-69/80)<1e-9,'eight-node scale unchanged');
 assert.ok(Math.abs(eight.sources[7].y+eight.sources[7].h-bottom)<1e-9);
 // Sparser side centres on the same ribbon scale.
 const sparse=eight.targets;
 assert.ok(Math.abs((sparse[0].y-FLOW_PLOT_TOP)-(bottom-(sparse[1].y+sparse[1].h)))<1e-9,'sparse side centred');
 assert.ok(Math.abs(sparse[0].h-40*eight.scale)<1e-9,'ribbon height matches target segment');
 // Painter wiring: node rects are drawn at the layout positions.
 const rects:number[][]=[];
 const ctx:any={globalAlpha:1,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
  save(){},restore(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},bezierCurveTo(){},arc(){},
  rect(){},clip(){},fill(){},stroke(){},fillRect(...a:number[]){rects.push(a);},fillText(){},
  measureText:(t:string)=>({width:t.length*5})};
 drawDataMotion(ctx,'dm-flow',5,{dataMotion:defaultData('dm-flow')});
 const nodes=rects.filter(r=>r[2]===8);
 assert.equal(nodes.length,4);
 assert.ok(Math.abs(nodes[0][1]-FLOW_PLOT_TOP)<1e-9&&Math.abs(nodes[0][3]-def.sources[0].h)<1e-9,'first source node at layout y/h');
 assert.ok(Math.abs(nodes[1][1]+nodes[1][3]-bottom)<1e-9,'last source node ends at plot bottom');
});
test('comparison and race bars centre in their row slots at any count',()=>{
 // Bars used to sit at the slot top: two comparison bars ended at
 // y=100 of the 26..142 plot, two racers at 97 of 25..141.
 for(const n of [1,2,3,4,6]){
  const bars=comparisonBarGeometry(Array.from({length:n},(_,i)=>10+i));
  const step=116/n;
  bars.forEach((b,i)=>{
   assert.ok(Math.abs((b.y-(26+i*step))-((26+(i+1)*step)-(b.y+b.h)))<1e-9,'compare bar centred in slot n='+n);
  });
  assert.ok(Math.abs((bars[0].y-26)-(142-(bars[n-1].y+bars[n-1].h)))<1e-9,'compare stack centred in plot n='+n);
  const first=raceBarGeometry(n,0),last=raceBarGeometry(n,n-1);
  assert.ok(Math.abs((first.y-25)-(141-(last.y+last.h)))<1e-9,'race stack centred in plot n='+n);
  assert.ok(Math.abs(first.step-step)<1e-9);
 }
 // Fractional glide row: centring is a constant offset, spacing exact.
 assert.ok(Math.abs((raceBarGeometry(2,1).y-raceBarGeometry(2,0).y)-58)<1e-9);
 assert.ok(Math.abs(raceBarGeometry(2,.5).y-(raceBarGeometry(2,0).y+raceBarGeometry(2,1).y)/2)<1e-9,'mid-glide midway');
 // Painter wiring: race rects drawn at the centred geometry.
 const rects:number[][]=[];
 const ctx:any={globalAlpha:1,fillStyle:'',strokeStyle:'',font:'',textAlign:'left',lineWidth:1,
  save(){},restore(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},bezierCurveTo(){},arc(){},
  rect(){},clip(){},fill(){},stroke(){},fillRect(...a:number[]){rects.push(a);},fillText(){},
  measureText:(t:string)=>({width:t.length*5})};
 drawDataMotion(ctx,'dm-race',0,{dataMotion:{...defaultData('dm-race'),csv:'time,A,B\n2020,10,20\n2021,30,5'}});
 const bars=rects.filter(r=>r[0]===55);
 assert.equal(bars.length,2);
 assert.ok(Math.abs(bars[0][1]-raceBarGeometry(2,1).y)<1e-9,'trailing bar at centred row 1');
 assert.ok(Math.abs(bars[1][1]-raceBarGeometry(2,0).y)<1e-9,'leading bar at centred row 0');
});
