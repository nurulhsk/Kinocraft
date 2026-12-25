/** Deterministic, local data graphics. Values are never inferred from narration. */
export const DATA_GRAPHICS = [
 ['dm-race','DataMotion · Bar race','Education','Ranked bars with interpolated time-series values'],
 ['dm-line','DataMotion · Line chart','Education','Progressive time-series line reveal'],
 ['dm-area','DataMotion · Area chart','Education','Progressive filled time-series chart'],
 ['dm-tree','DataMotion · Treemap','Education','Proportional rectangles with progressive reveal'],
 ['dm-compare','DataMotion · Proportional bars','Education','Compare quantities on a shared zero baseline'],
 ['dm-circles','DataMotion · Area comparison','Education','Circle areas proportional to quantities'],
 ['dm-scale','DataMotion · Length comparison','Education','Compare lengths and distances using a common scale'],
 ['dm-share','DataMotion · Share of total','Education','Proportional stacked composition with percentages'],
 ['dm-ratio','DataMotion · Ratio comparison','Education','Compare each quantity to a positive reference'],
 ['dm-flow','DataMotion · Sankey flow','Education','Weighted source-to-target ribbons'],
] as const;
export type DataKind=typeof DATA_GRAPHICS[number][0];
export const isComparison=(kind:string)=>['dm-compare','dm-circles','dm-scale','dm-share','dm-ratio'].includes(kind);
export interface DataMotionData { title:string; unit:string; csv:string; duration:number; labels:boolean; textColor:string }
export const defaultData=(kind?:string):DataMotionData=>({title:'Sample data — replace with your own',unit:'',duration:5,labels:true,textColor:'#cbd5e1',csv:kind==='dm-flow'?'source,target,value\nInput,Process,40\nInput,Storage,20\nOther,Process,15':(kind==='dm-tree'||isComparison(kind??''))?'label,value\nA,40\nB,25\nC,20\nD,15':'time,A,B,C\n2020,12,20,8\n2021,18,18,11\n2022,25,15,20\n2023,32,21,26'});
export function parseCSV(csv:string):string[][]{
 if(csv.length>200000)throw Error('CSV exceeds 200 KB');
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false,closed=false;
 const field=()=>{row.push(cell.trim());cell='';closed=false;};const end=()=>{field();if(row.some(Boolean))rows.push(row);row=[];};
 csv=csv.replace(/^\uFEFF/,'');
 for(let i=0;i<csv.length;i++){const c=csv[i];if(quoted){if(c==='"'){if(csv[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}if(c==='"'){if(cell.trim()||closed)throw Error('Invalid quote in CSV');cell='';quoted=true;}else if(c===',')field();else if(c==='\n'||c==='\r'){if(c==='\r'&&csv[i+1]==='\n')i++;end();}else{if(closed&&!/\s/.test(c))throw Error('Unexpected text after quoted field');cell+=c;}}
 if(quoted)throw Error('Unclosed CSV quote');end();if(rows.length<2)throw Error('CSV needs a header and data');if(rows.length>201||rows[0].length>13)throw Error('Maximum 200 rows and 12 series');if(rows.some(r=>r.length!==rows[0].length))throw Error('All CSV rows must have the same number of columns');return rows;
}
export function readData(kind:DataKind,csv:string){const [header,...rows]=parseCSV(csv);const number=(v:string)=>{const n=Number(v);if(!v||!Number.isFinite(n)||Math.abs(n)>1e15)throw Error('Invalid numeric value: '+v);if(!['dm-line','dm-area'].includes(kind)&&n<0)throw Error('This chart requires nonnegative values');return n;};
 if(kind==='dm-flow'){if(header.length!==3)throw Error('Expected source,target,value');if(rows.length>40)throw Error('Maximum 40 flows');const edges=rows.map(([source,target,v])=>{if(!source||!target)throw Error('Missing flow label');return {source,target,value:number(v)};}).filter(e=>e.value>0);if(!edges.length)throw Error('At least one positive flow is required');if(new Set(edges.map(e=>e.source)).size>8||new Set(edges.map(e=>e.target)).size>8)throw Error('Maximum eight sources and eight targets');return {type:'flow' as const,edges};}
 if(isComparison(kind)){if(header.length!==2)throw Error('Expected label,value');const limit=kind==='dm-circles'?4:6;if(rows.length>limit)throw Error('Maximum '+limit+' comparison items');const items=rows.map(([label,v])=>{if(!label)throw Error('Missing comparison label');return {label,value:number(v)};});if(new Set(items.map(i=>i.label)).size!==items.length)throw Error('Labels must be unique');if(!items.some(i=>i.value>0))throw Error('At least one positive value is required');if(kind==='dm-ratio'&&items[0].value<=0)throw Error('First reference value must be positive');return {type:'comparison' as const,items};}
 if(kind==='dm-tree'){if(header.length!==2)throw Error('Expected label,value');if(rows.length>30)throw Error('Maximum 30 rectangles');const items=rows.map(([label,v])=>{if(!label)throw Error('Missing label');return {label,value:number(v)};}).filter(e=>e.value>0);if(!items.length)throw Error('At least one positive value is required');return {type:'tree' as const,items};}
 if(header.length<2||header.slice(1).some(v=>!v)||new Set(header.slice(1)).size!==header.length-1)throw Error('Expected time and unique named series');if(rows.some(r=>!r[0]))throw Error('Missing time label');if(kind==='dm-race'&&header.length>7)throw Error('Bar race supports up to six series');return {type:'series' as const,names:header.slice(1),times:rows.map(r=>r[0]),values:rows.map(r=>r.slice(1).map(number))};}
export function sampleSeries(values:number[][],progress:number){const position=Math.max(0,Math.min(1,progress))*(values.length-1),i=Math.floor(position),j=Math.min(i+1,values.length-1);return values[i].map((v,k)=>v+(values[j][k]-v)*(position-i));}
/** Reveal easing for data/geo graphics: raised-cosine (sine family,
 * peak velocity ~1.57x average, zero velocity at both ends) so bars,
 * shares, flows and map highlights arrive and settle instead of
 * starting and stopping at full constant rate. Applied ONLY to
 * reveal, never to data-time: race/line/area progress maps to the
 * series clock and must stay linear or values would show at the
 * wrong time. Endpoints exact, so final proportions stay truthful. */
export function dataRevealEase(progress:number){const p=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0));return .5-.5*Math.cos(Math.PI*p);}
/** Fractional row (0 = top) for each series in a bar race.
 * Keep the monotone cubic rank travel, but align its crossovers with
 * the TRUE linear data crossover, not a fixed midpoint. At an exact
 * sample ranks are exact; between samples a monotone time warp retains
 * smooth velocity through ordinary sample boundaries. If multiple
 * crossover paths cannot share one time warp, a pairwise glide provides
 * a safe fallback; isotonic projection prevents any displayed ordering
 * from contradicting the current data. Values themselves stay linear.
 */
export function raceRowPositions(values:number[][],progress:number):number[]{
 const n=values[0]?.length??0;if(!n)return[];
 const rankAt=(row:number[])=>{const order=row.map((value,i)=>({value,i})).sort((a,b)=>b.value-a.value||a.i-b.i);const rank=new Array<number>(n);order.forEach((r,j)=>rank[r.i]=j);return rank;};
 if(values.length<2)return rankAt(values[0]);
 const ranks=values.map(rankAt);
 const position=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0))*(values.length-1);
 const i=Math.min(values.length-2,Math.floor(position)),f=position-i;
 if(f<=0)return ranks[i];if(f>=1)return ranks[i+1];
 const tangent=(s:number,k:number)=>{
  if(s<=0||s>=ranks.length-1)return 0;
  const before=ranks[s][k]-ranks[s-1][k],after=ranks[s+1][k]-ranks[s][k];
  return before*after<=0?0:2/(1/before+1/after);
 };
 const hermite=(a:number,b:number,m0:number,m1:number,t:number)=>{
  const t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*a+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b+(t3-t2)*m1;
 };
 const base=(t:number,k:number)=>hermite(ranks[i][k],ranks[i+1][k],tangent(i,k),tangent(i+1,k),t);
 const anchors:Array<[number,number]>=[[0,0],[1,1]];
 const crossings:Array<{a:number;b:number;at:number}>=[];
 const movingPairs:Array<{a:number;b:number;at:number;start:number;end:number}>=[];
 for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){
  const start=ranks[i][a]<ranks[i][b]?0:1,end=ranks[i+1][a]<ranks[i+1][b]?0:1;
  if(start===end)continue;
  const d0=values[i][a]-values[i][b],d1=values[i+1][a]-values[i+1][b];
  const at=d0/(d0-d1);
  movingPairs.push({a,b,at,start,end});
  if(!(at>0&&at<1))continue;
  let lo=0,hi=1;
  for(let j=0;j<45;j++){const middle=(lo+hi)/2;if((base(middle,a)-base(middle,b))*(ranks[i][a]-ranks[i][b])>0)lo=middle;else hi=middle;}
  anchors.push([at,(lo+hi)/2]);crossings.push({a,b,at});
 }
 anchors.sort((a,b)=>a[0]-b[0]);
 const warpPossible=movingPairs.length===crossings.length&&anchors.every((a,k)=>!k||
  (a[0]>anchors[k-1][0]+1e-9&&a[1]>anchors[k-1][1]+1e-9));
 let rows:number[];
 if(warpPossible){
  const slopes=anchors.slice(1).map((p,j)=>(p[1]-anchors[j][1])/(p[0]-anchors[j][0]));
  // At the outer race endpoints base travel has zero velocity; at
  // internal samples use slope one to preserve its continuity.
  const m=anchors.map((_,j)=>j===0?Math.min(i===0?slopes[0]:1,3*slopes[0]):
   j===anchors.length-1?Math.min(i===values.length-2?slopes[j-1]:1,3*slopes[j-1]):
   2/(1/slopes[j-1]+1/slopes[j]));
  let k=0;while(k+1<anchors.length-1&&f>anchors[k+1][0])k++;
  const [x0,y0]=anchors[k],[x1,y1]=anchors[k+1],span=x1-x0;
  const warped=hermite(y0,y1,m[k]*span,m[k+1]*span,(f-x0)/span);
  rows=ranks[i].map((_,k)=>base(Math.max(0,Math.min(1,warped)),k));
 }else{
  rows=new Array(n).fill(0);
  for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){
   const start=ranks[i][a]<ranks[i][b]?0:1;
   const change=movingPairs.find(p=>p.a===a&&p.b===b);
   let weight=start;
   if(change){
    const c=change.at;let t=f*f*(3-2*f);
    if(c>0&&c<1){const v=Math.min(.5/c,.5/(1-c));
      t=f<=c?hermite(0,.5,0,v*c,f/c):hermite(.5,1,v*(1-c),0,(f-c)/(1-c));}
    weight=start+(change.end-start)*t;
   }
   rows[a]+=weight;rows[b]+=1-weight;
  }
 }
 // Truth invariant: larger values must never be below smaller values.
 // Pool adjacent violations rather than causing an abrupt row jump.
 const current=sampleSeries(values,position/(values.length-1));
 const ordered=current.map((value,k)=>({value,k})).sort((a,b)=>b.value-a.value||a.k-b.k);
 const blocks:Array<{sum:number;members:number[]}>=[];
 for(const {k} of ordered){
   blocks.push({sum:rows[k],members:[k]});
   while(blocks.length>1){
    const a=blocks[blocks.length-2],b=blocks[blocks.length-1];
    const coincident=crossings.some(c=>Math.abs(f-c.at)<1e-10&&
      ((a.members.includes(c.a)&&b.members.includes(c.b))||(a.members.includes(c.b)&&b.members.includes(c.a))));
    if(!coincident&&a.sum/a.members.length<=b.sum/b.members.length)break;
    blocks.pop();blocks.pop();blocks.push({sum:a.sum+b.sum,members:[...a.members,...b.members]});
   }
 }
 for(const block of blocks)for(const k of block.members)rows[k]=block.sum/block.members.length;
 return rows;
}
export function treemap(items:{label:string;value:number}[],x:number,y:number,w:number,h:number):{label:string;value:number;x:number;y:number;w:number;h:number}[]{if(items.length===1)return [{...items[0],x,y,w,h}];const sum=items.reduce((s,r)=>s+r.value,0);let i=1,a=items[0].value;while(i<items.length-1&&a+items[i].value/2<sum/2)a+=items[i++].value;const f=a/sum;return w>=h?[...treemap(items.slice(0,i),x,y,w*f,h),...treemap(items.slice(i),x+w*f,y,w*(1-f),h)]:[...treemap(items.slice(0,i),x,y,w,h*f),...treemap(items.slice(i),x,y+h*f,w,h*(1-f))];}
export function comparisonMetrics(values:number[]){const max=Math.max(...values),total=values.reduce((a,b)=>a+b,0);return values.map(v=>({linear:v/max,areaRadius:Math.sqrt(v/max),share:v/total,ratio:values[0]>0?v/values[0]:null}));}
/** Fit a label into a width by shrinking the font, never clipping.
 * measure is injected so this stays pure/testable. */
export function fitDataFont(label:string,measure:(text:string,fontSize:number)=>number,maxWidth:number,start=10,min=7){let fontSize=start;while(fontSize>min&&measure(label,fontSize)>maxWidth)fontSize-=.5;return fontSize;}
/** Horizontal comparison-bar geometry on a shared zero baseline:
 * both/all values get a bar proportional to value, capped width so
 * a dominant value is a bar, not a blob filling the panel. Each
 * bar centres in its row slot: bars used to sit at the slot top,
 * so two bars ended at y=100 of the 26..142 plot with the bottom
 * third empty (one bar ended at 42), while six nearly filled it —
 * the same chart floated or filled depending only on item count. */
export function comparisonBarGeometry(values:number[],box={x:70,y:26,w:104,h:116}){const max=Math.max(...values,0)||1;const step=box.h/Math.max(1,values.length);const h=Math.min(16,Math.max(7,step-6));return values.map((value,i)=>({x:box.x,y:box.y+i*step+(step-h)/2,w:Math.min(box.w,box.w*value/max),h,value}));}
/** Bar-race row geometry: same slot-centring as comparison bars.
 * Race bars sat at the slot top too (two racers ended at y=97 of
 * the 25..141 plot), so a small race huddled at the top. Row is
 * fractional while gliding; centring is a constant offset, so
 * glide velocity and overtake timing are unchanged. */
export function raceBarGeometry(count:number,row:number){const step=116/Math.max(1,count);const h=Math.min(14,step-3);return {y:25+row*step+(step-h)/2,h,step};}
/** Sankey node stacks fill the plot height at any node count.
 * Node height used to be value/total*(118-7*7) with a 7-unit gap
 * after every node, whatever the count: the default two-source
 * chart stacked only 26..109 of the 26..144 plot (ribbons drawn
 * at 62% of the height the plot allows, the bottom third empty),
 * while eight sources stacked to y=151, past the plot bottom.
 * The scale now derives from the fuller side: available height
 * is the plot minus that side's gaps, so its stack fills
 * 26..144 exactly, and the sparser side — same ribbon scale, so
 * ribbon heights still match both node segments — centres in
 * the plot. Eight-and-eight keeps the old scale (69) exactly. */
export const FLOW_PLOT_TOP=26;
export const FLOW_PLOT_HEIGHT=118;
export const FLOW_NODE_GAP=7;
export function flowLayout(edges:{source:string;target:string;value:number}[]){
 const total=edges.reduce((s,e)=>s+e.value,0)||1;
 const side=(key:'source'|'target')=>[...new Set(edges.map(e=>e[key]))].map(name=>({name,value:edges.filter(e=>e[key]===name).reduce((s,e)=>s+e.value,0)}));
 const sources=side('source'),targets=side('target');
 const available=FLOW_PLOT_HEIGHT-FLOW_NODE_GAP*(Math.max(sources.length,targets.length)-1);
 const scale=available/total;
 const place=(nodes:{name:string;value:number}[])=>{
  const stack=available+FLOW_NODE_GAP*(nodes.length-1);
  let y=FLOW_PLOT_TOP+(FLOW_PLOT_HEIGHT-stack)/2;
  return nodes.map((n,i)=>{const placed={name:n.name,y,h:n.value*scale,i};y+=placed.h+FLOW_NODE_GAP;return placed;});
 };
 return {scale,sources:place(sources),targets:place(targets)};
}
/** Layer-alpha truth: every local alpha below MULTIPLIES the caller's
 * ctx.globalAlpha, never replaces it. Preview fades the whole graphic
 * canvas by CSS, but export sets ctx.globalAlpha to the layer's
 * entrance/exit opacity — the treemap boxes, Sankey ribbons and area
 * fill used to assign absolute alpha, so at 10% layer opacity they
 * still drew at up to full strength in the export while the preview
 * showed them faded. Same *= family animated/vector/scene/particle
 * graphics already use; at full layer opacity nothing changes. */
export function drawDataMotion(ctx:CanvasRenderingContext2D,kind:DataKind,t:number,style:{color?:string;secondaryColor?:string;dataMotion?:DataMotionData}){
 const d=style.dataMotion??defaultData(kind),progress=Math.max(0,Math.min(1,t/Math.max(.1,Number.isFinite(d.duration)?d.duration:5))),colors=[style.color||'#80d4c7',style.secondaryColor||'#f3b866','#8da9e8','#dc95af','#a1bd78','#b6a1e5','#e58a64','#69b1d3','#c2c76d','#dc8dd7','#8bb9a5','#b8a095'];const color=(i:number)=>colors[i%colors.length];const ink=d.textColor||'#cbd5e1';
 const text=(s:string,x:number,y:number,size=9,align:CanvasTextAlign='left',max=220)=>{ctx.fillStyle=ink;ctx.font=`600 ${size}px sans-serif`;ctx.textAlign=align;ctx.fillText(s,x,y,max);};const measure=(s:string,size:number)=>{ctx.font=`600 ${size}px sans-serif`;return ctx.measureText(s).width;};const rect=(x:number,y:number,w:number,h:number,c:string)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};const line=(pts:number[][],c:string,width=1)=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();};const fmt=(v:number)=>Number(v.toPrecision(4)).toLocaleString('en-US')+(d.unit?' '+d.unit:'');
 text(d.title,120,14,fitDataFont(d.title,measure,224,11,8),'center');let data:ReturnType<typeof readData>;try{data=readData(kind,d.csv);}catch{ text('Invalid dataset — edit in Inspector',120,80,9,'center');return;}
 if(data.type==='comparison'){
 const items=data.items,metrics=comparisonMetrics(items.map(i=>i.value)),n=items.length;
 const exact=(v:number)=>v.toLocaleString('en-US',{maximumSignificantDigits:15})+(d.unit?' '+d.unit:'');
 const reveal=dataRevealEase(progress);
 if(kind==='dm-circles'){
 const cell=220/n,rMax=Math.min(39,cell/2-4);items.forEach((item,i)=>{const x=10+cell*(i+.5),r=rMax*metrics[i].areaRadius*Math.sqrt(reveal);ctx.beginPath();ctx.arc(x,76,r,0,Math.PI*2);ctx.fillStyle=color(i);ctx.fill();if(d.labels){text(item.label,x,127,fitDataFont(item.label,measure,cell-4,9,7),'center',cell-3);text(exact(item.value),x,140,fitDataFont(exact(item.value),measure,cell-4,10,7),'center',cell-3);}});text('Circle area represents value',120,153,6,'center');return;}
 if(kind==='dm-share'){
 let x=10;ctx.save();ctx.beginPath();ctx.rect(10,38,220*reveal,24);ctx.clip();items.forEach((item,i)=>{const w=220*metrics[i].share;rect(x,38,w,24,color(i));x+=w;});ctx.restore();if(d.labels)items.forEach((item,i)=>{const col=i%2,y=82+Math.floor(i/2)*23,lx=12+col*112;rect(lx,y-6,6,6,color(i));text(item.label,lx+10,y,7,'left',98);text(`${(metrics[i].share*100).toFixed(2)}% · ${exact(item.value)}`,lx+10,y+10,6,'left',98);});return;}
 const bars=comparisonBarGeometry(items.map(i=>i.value));items.forEach((item,i)=>{const bar=bars[i],y=bar.y,w=bar.w*reveal;if(d.labels)text(item.label,65,y+bar.h/2+3,fitDataFont(item.label,measure,58,9,7),'right',58);rect(bar.x,y,w,bar.h,color(i));if(kind==='dm-scale'&&w>0){line([[bar.x,y+bar.h+3],[bar.x+w,y+bar.h+3]],color(i),.7);line([[bar.x,y+bar.h],[bar.x,y+bar.h+6]],color(i),.7);line([[bar.x+w,y+bar.h],[bar.x+w,y+bar.h+6]],color(i),.7);}const shown=kind==='dm-ratio'?Number(metrics[i].ratio!.toPrecision(4))+'×':exact(item.value);text(shown,182,y+bar.h/2+3,fitDataFont(shown,measure,54,10,7),'left',54);});line([[70,22],[70,146]],ink,.7);if(kind==='dm-ratio')text('Reference: '+items[0].label+' = '+exact(items[0].value),120,155,8,'center');else text('Common zero baseline',120,155,8,'center');return;
 }
 if(data.type==='tree'){const boxes=treemap([...data.items].sort((a,b)=>b.value-a.value),10,24,220,126);boxes.forEach((b,i)=>{ctx.save();ctx.globalAlpha*=dataRevealEase(progress*boxes.length-i);rect(b.x+1,b.y+1,Math.max(0,b.w-2),Math.max(0,b.h-2),color(i));if(d.labels&&b.w>18&&b.h>17){ctx.save();ctx.beginPath();ctx.rect(b.x,b.y,b.w,b.h);ctx.clip();text(b.label,b.x+4,b.y+10,7,'left',b.w-7);text(fmt(b.value),b.x+4,b.y+20,7,'left',b.w-7);ctx.restore();}ctx.restore();});return;}
 if(data.type==='flow'){const layout=flowLayout(data.edges);const nodes=(placed:{name:string;y:number;h:number;i:number}[])=>new Map(placed.map(n=>[n.name,{...n,offset:0}]));const a=nodes(layout.sources),b=nodes(layout.targets);data.edges.forEach(e=>{const l=a.get(e.source)!,r=b.get(e.target)!,h=e.value*layout.scale,y=l.y+l.offset,z=r.y+r.offset;l.offset+=h;r.offset+=h;ctx.save();ctx.beginPath();ctx.rect(51,20,138*dataRevealEase(progress),140);ctx.clip();ctx.beginPath();ctx.moveTo(51,y);ctx.bezierCurveTo(110,y,130,z,189,z);ctx.lineTo(189,z+h);ctx.bezierCurveTo(130,z+h,110,y+h,51,y+h);ctx.closePath();ctx.globalAlpha*=.55;ctx.fillStyle=color(l.i);ctx.fill();ctx.restore();});for(const [name,n] of a){rect(43,n.y,8,n.h,color(n.i));if(d.labels)text(name,40,n.y+n.h/2+2,6,'right',38);}for(const [name,n] of b){rect(189,n.y,8,n.h,color(n.i));if(d.labels)text(name,200,n.y+n.h/2+2,6,'left',38);}return;}
 const {names,times,values}=data;
 if(kind==='dm-race'){const current=sampleSeries(values,progress),rows=raceRowPositions(values,progress),max=Math.max(0,...values.flat())||1;current.map((value,i)=>({value,i})).sort((a,b)=>a.value-b.value||a.i-b.i).forEach(r=>{const bar=raceBarGeometry(names.length,rows[r.i]);rect(55,bar.y,140*r.value/max,bar.h,color(r.i));if(d.labels){text(names[r.i],51,bar.y+bar.h/2+2.5,7,'right',45);text(fmt(r.value),Math.min(205,59+140*r.value/max),bar.y+bar.h/2+2.5,7,'left',33);}});text(times[Math.min(times.length-1,Math.floor(progress*(times.length-1)))],228,153,8,'right');return;}
 const min=Math.min(0,...values.flat()),max=Math.max(0,...values.flat()),range=max-min||1,X=(i:number)=>35+i/Math.max(1,times.length-1)*195,Y=(v:number)=>119-(v-min)/range*91;
 for(let i=0;i<=4;i++){const v=min+range*i/4,y=Y(v);line([[35,y],[230,y]],'#52606d',.4);if(d.labels)text(fmt(v),32,y+2,6,'right',30);}line([[35,Y(0)],[230,Y(0)]],ink,.6);
 const pos=progress*(times.length-1),last=Math.floor(pos),partial=sampleSeries(values,progress);
 names.forEach((name,k)=>{const points=values.slice(0,last+1).map((v,i)=>[X(i),Y(v[k])]);if(last<values.length-1)points.push([X(pos),Y(partial[k])]);if(kind==='dm-area'){ctx.save();ctx.globalAlpha*=.24;ctx.beginPath();ctx.moveTo(points[0][0],Y(0));points.forEach(([x,y])=>ctx.lineTo(x,y));ctx.lineTo(points[points.length-1][0],Y(0));ctx.closePath();ctx.fillStyle=color(k);ctx.fill();ctx.restore();}line(points,color(k),1.6);ctx.beginPath();ctx.arc(points[points.length-1][0],points[points.length-1][1],2,0,Math.PI*2);ctx.fillStyle=color(k);ctx.fill();if(d.labels){const lx=10+(k%4)*57,ly=140+Math.floor(k/4)*8;rect(lx,ly-4,5,5,color(k));text(name,lx+7,ly,6,'left',48);}});
 if(d.labels){text(times[0],35,129,6);text(times[times.length-1],230,129,6,'right');}
}
