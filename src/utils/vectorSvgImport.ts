import {validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';

type Attributes=Record<string,string>;
type Paint={fill:string;stroke:string;width:number};
type Point=[number,number];

const numeric='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
const numPattern=new RegExp('^'+numeric+'$');
const fail=(detail:string):never=>{throw new Error('SVG import: '+detail);};
function number(raw:string|undefined,fallback?:number){
 if(raw===undefined&&fallback!==undefined)return fallback;
 if(raw===undefined||!numPattern.test(raw)||!Number.isFinite(+raw)||Math.abs(+raw)>1e8)return fail('Expected a bounded number.');
 return +raw;
}
const names:Record<string,string>={black:'#000000',white:'#ffffff',red:'#ff0000',blue:'#0000ff',green:'#008000',
 yellow:'#ffff00',orange:'#ffa500',purple:'#800080',gray:'#808080',grey:'#808080',silver:'#c0c0c0',navy:'#000080',
 aqua:'#00ffff',cyan:'#00ffff',magenta:'#ff00ff',fuchsia:'#ff00ff',lime:'#00ff00',maroon:'#800000',
 olive:'#808000',teal:'#008080',rebeccapurple:'#663399'};
function color(raw:string|undefined,fallback:string){
 if(raw===undefined)return fallback;
 const normalized=raw.trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(normalized)||normalized==='none')return normalized;
 if(/^#[0-9a-f]{3}$/.test(normalized))return '#'+normalized.slice(1).split('').map(x=>x+x).join('');
 if(Object.hasOwn(names,normalized))return names[normalized];
 const rgb=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(normalized);
 if(rgb&&rgb.slice(1).every(x=>+x<=255))return '#'+rgb.slice(1).map(x=>(+x).toString(16).padStart(2,'0')).join('');
 return fail('Only solid colors and none are supported; gradients, URLs and opacity are not imported.');
}

function tokenList(raw:string,commands=false){
 const pattern=new RegExp((commands?'[A-Za-z]|':'')+numeric+'|[\\t\\n\\r ]+|,','gy');
 const values:string[]=[];
 let index=0,comma=false;
 while(index<raw.length){
  pattern.lastIndex=index;const m=pattern.exec(raw);
  if(!m)return fail('Invalid path or number-list syntax.');
  const part=m[0];index=pattern.lastIndex;
  if(/^\s+$/.test(part))continue;
  if(part===','){
   if(comma||!values.length||!numPattern.test(values.at(-1)!))return fail('Misplaced comma.');
   comma=true;continue;
  }
  if(comma&&!numPattern.test(part))return fail('Misplaced comma.');
  comma=false;values.push(part);
  if(values.length>2000)return fail('Too many path coordinates.');
 }
 if(comma)return fail('Misplaced comma.');
 return values;
}

/** SVG endpoint ellipse to one or more cubic segments of at most a quarter turn. */
function arc(from:Point,to:Point,rx:number,ry:number,degrees:number,large:boolean,sweep:boolean){
 const [x,y]=from,[X,Y]=to;
 if(x===X&&y===Y)return [];
 if(rx===0||ry===0)return [{x:X,y:Y} satisfies VectorNode];
 const phi=degrees*Math.PI/180, cos=Math.cos(phi),sin=Math.sin(phi);
 const dx=(x-X)/2,dy=(y-Y)/2, px=cos*dx+sin*dy,py=-sin*dx+cos*dy;
 const ratio=(px/rx)**2+(py/ry)**2;
 if(!Number.isFinite(ratio)||ratio===0)return fail('Numerically unstable arc geometry.');
 if(ratio>1){const f=Math.sqrt(ratio);rx*=f;ry*=f;}
 const u=px/rx,v=py/ry, magnitude=u*u+v*v;
 const k=(large===sweep?-1:1)*Math.sqrt(Math.max(0,(1-magnitude)/magnitude));
 const cx1=k*rx*v,cy1=-k*ry*u;
 const cx=cos*cx1-sin*cy1+(x+X)/2,cy=sin*cx1+cos*cy1+(y+Y)/2;
 const theta=Math.atan2((py-cy1)/ry,(px-cx1)/rx);
 const end=Math.atan2((-py-cy1)/ry,(-px-cx1)/rx);
 let angle=end-theta;
 if(sweep&&angle<0)angle+=Math.PI*2;
 if(!sweep&&angle>0)angle-=Math.PI*2;
 const n=Math.max(1,Math.ceil(Math.abs(angle)/(Math.PI/2))),turn=angle/n;
 const segment:VectorNode[]=[];
 const point=(t:number):Point=>[cx+cos*rx*Math.cos(t)-sin*ry*Math.sin(t),cy+sin*rx*Math.cos(t)+cos*ry*Math.sin(t)];
 const slope=(t:number):Point=>[-cos*rx*Math.sin(t)-sin*ry*Math.cos(t),-sin*rx*Math.sin(t)+cos*ry*Math.cos(t)];
 for(let j=0;j<n;j++){
  const t=theta+j*turn,next=t+turn,h=4*Math.tan(turn/4)/3;
  const [ax,ay]=j?point(t):from,[bx,by]=j===n-1?to:point(next),[asx,asy]=slope(t),[bsx,bsy]=slope(next);
  if(j)segment.at(-1)!.out=[ax+h*asx,ay+h*asy];
  else segment.push({x:ax,y:ay,out:[ax+h*asx,ay+h*asy]});
  segment.push({x:bx,y:by,in:[bx-h*bsx,by-h*bsy]});
 }
 return segment;
}

type Subpath={nodes:VectorNode[];closed:boolean};
function splitTwoNodeLoop(nodes:VectorNode[]){
 const [a,b]=nodes;
 const mix=([x,y]:Point,[X,Y]:Point):Point=>[(x+X)/2,(y+Y)/2];
 const start:Point=[a.x,a.y],end:Point=[b.x,b.y];
 const ac=mix(start,a.out??start),bc=mix(a.out??start,b.in??end),dc=mix(b.in??end,end);
 const left=mix(ac,bc),right=mix(bc,dc),middle=mix(left,right);
 return [{...a,out:ac},{x:middle[0],y:middle[1],in:left,out:right},{...b,in:dc}];
}
/** Absolute cubic handles, including reflected shorthand and degree elevation of quadratics. */
function pathNodes(d:string):Subpath[]{
 const tokens=tokenList(d,true), paths:Subpath[]=[];
 let i=0,command='',prev='',x=0,y=0,lastQ:Point|undefined,p:Subpath|undefined;
 const take=()=>number(tokens[i++]);
 while(i<tokens.length){
  if(/^[a-z]$/i.test(tokens[i]))command=tokens[i++];
  if(!command)return fail('Expected a path command.');
  const op=command.toUpperCase(), relative=command!==op;
  const position=():Point=>[take()+(relative?x:0),take()+(relative?y:0)];
  if(op==='M'){
   [x,y]=position();p={nodes:[{x,y}],closed:false};paths.push(p);
   command=relative?'l':'L';prev='M';lastQ=undefined;
   if(paths.length>40)return fail('Too many contours.');
   continue;
  }
  if(!p||p.closed)return fail('Start each contour with M.');
  const a=p.nodes.at(-1)!;
  if(op==='Z'){
   const first=p.nodes[0];
   if(p.nodes.length>2&&x===first.x&&y===first.y){
    if(a.in)first.in=a.in;
    p.nodes.pop();
   }
   [x,y]=[first.x,first.y];p.closed=true;command='';prev='Z';lastQ=undefined;continue;
  }
  let target:Point, c1:Point|undefined, c2:Point|undefined, q:Point|undefined;
  switch(op){
   case 'A':{
    const rx=take(),ry=take(),angle=take(),large=tokens[i++],sweep=tokens[i++];
    if(rx<0||ry<0||!['0','1'].includes(large)||!['0','1'].includes(sweep))return fail('Invalid arc radii or flags.');
    const dest=position(),segments=arc([x,y],dest,rx,ry,angle,large==='1',sweep==='1');
    if(segments.length===1)p.nodes.push(segments[0]);
    if(segments.length>1){a.out=segments[0].out;p.nodes.push(...segments.slice(1));}
    if(p.nodes.length>49)return fail('A contour cannot exceed 48 editable nodes.');
    [x,y]=dest;prev='A';lastQ=undefined;continue;
   }
   case 'L':target=position();break;
   case 'H':target=[take()+(relative?x:0),y];break;
   case 'V':target=[x,take()+(relative?y:0)];break;
   case 'C':c1=position();c2=position();target=position();break;
   case 'S':{
    const h=(prev==='C'||prev==='S')?a.in:undefined;
    c1=h?[2*x-h[0],2*y-h[1]]:[x,y];c2=position();target=position();break;
   }
   case 'Q':q=position();target=position();break;
   case 'T':q=(prev==='Q'||prev==='T')&&lastQ?[2*x-lastQ[0],2*y-lastQ[1]]:[x,y];target=position();break;
   default:return fail('Unsupported path command '+op+'.');
  }
  if(q){
   c1=[x+(q[0]-x)*2/3,y+(q[1]-y)*2/3];
   c2=[target[0]+(q[0]-target[0])*2/3,target[1]+(q[1]-target[1])*2/3];
  }
  if(c1)a.out=c1;
  [x,y]=target;p.nodes.push({x,y,...(c2?{in:c2}:{})});
  if(p.nodes.length>49)return fail('A contour cannot exceed 48 editable nodes.');
  prev=op;lastQ=q;
 }
 if(!paths.length)return fail('A path needs geometry.');
 return paths;
}

const palette=['fill','stroke','stroke-width'];
const attributes:Record<string,string[]>={
 svg:['xmlns','viewBox','width','height','version','id',...palette],
 g:['id',...palette],
 path:['d','id',...palette],
 rect:['x','y','width','height','id',...palette],
 circle:['cx','cy','r','id',...palette],
 ellipse:['cx','cy','rx','ry','id',...palette],
 line:['x1','y1','x2','y2','id',...palette],
 polygon:['points','id',...palette],
 polyline:['points','id',...palette],
};
function readAttributes(tag:string,input:string):Attributes{
 const attrs:Attributes=Object.create(null);
 const spec=attributes[tag];
 const attribute=/\s+([A-Za-z][-A-Za-z0-9]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
 let i=0;
 while(i<input.length){
  if(/^\s*$/.test(input.slice(i)))break;
  attribute.lastIndex=i;const m=attribute.exec(input);
  if(!m)return fail('Malformed or unsafe SVG attribute.');
  if(!spec.includes(m[1])||Object.hasOwn(attrs,m[1]))return fail('Unsupported or duplicate attribute '+m[1]+'.');
  attrs[m[1]]=m[2]??m[3];i=attribute.lastIndex;
 }
 return attrs;
}

function shape(tag:string,a:Attributes):Subpath[]{
 if(tag==='path')return pathNodes(a.d??'');
 const get=(key:string,base=0)=>number(a[key],base);
 if(tag==='rect'){
  const x=get('x'),y=get('y'),w=get('width'),h=get('height');
  if(w<=0||h<=0)return fail('A rectangle needs positive dimensions.');
  return [{closed:true,nodes:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]}];
 }
 if(tag==='line')return [{closed:false,nodes:[{x:get('x1'),y:get('y1')},{x:get('x2'),y:get('y2')}]}];
 if(tag==='polygon'||tag==='polyline'){
  const points=tokenList(a.points??'');
  if(points.length<4||points.length%2||points.length>96)return fail('Invalid polygon or polyline coordinates.');
  const nodes=points.filter((_,i)=>i%2===0).map((p,i)=>({x:number(p),y:number(points[2*i+1])}));
  return [{nodes,closed:tag==='polygon'}];
 }
 const x=get('cx'),y=get('cy'),rx=get(tag==='circle'?'r':'rx'),ry=get(tag==='circle'?'r':'ry'),k=0.5522847498307936;
 if(rx<=0||ry<=0)return fail('A circle or ellipse needs positive radii.');
 return [{closed:true,nodes:[
  {x:x+rx,y,in:[x+rx,y-k*ry],out:[x+rx,y+k*ry]},
  {x,y:y+ry,in:[x+k*rx,y+ry],out:[x-k*rx,y+ry]},
  {x:x-rx,y,in:[x-rx,y+k*ry],out:[x-rx,y-k*ry]},
  {x,y:y-ry,in:[x-k*rx,y-ry],out:[x+k*rx,y-ry]},
 ]}];
}

/** Parse a bounded SVG subset as data; original markup never enters the DOM or generated SVG. */
export function importSvgToVectorGraphic(svg:string,title='Imported SVG'):VectorGraphic{
 if(typeof svg!=='string'||svg.length>250000)return fail('Choose an SVG smaller than 250 KB.');
 let source=svg.replace(/^\uFEFF/,'').trim().replace(/^<\?xml\s+version\s*=\s*['"]1\.[01]['"](?:\s+encoding\s*=\s*['"]UTF-8['"])?\s*\?>/i,'').trim();
 source=source.replace(/<!--(?:[^-]|-(?!-))*-->/g,'').trim();
 if(/[&]|<\?|<!/.test(source))return fail('Entities, declarations and executable markup are not accepted.');
 const stack:{tag:string;paint:Paint}[]=[],paths:VectorPath[]=[];
 let started=false,tagCount=0,scale=1,offsetX=0,offsetY=0;
 const fit=(x:number,y:number):Point=>[x*scale+offsetX,y*scale+offsetY];
 const anchor=(value:number)=>{
  if(value<-.00001||value>1000.00001)return fail('A path extends outside its viewBox.');
  return Math.max(0,Math.min(1000,value));
 };
 const attrNumber=(v:string|undefined)=>v===undefined?undefined:number(v.replace(/px$/,''));
 while((source=source.trimStart()).length){
  const m=/^<(\/?)([A-Za-z][A-Za-z0-9]*)(\s[^<>]*?)?(\/?)>/.exec(source);
  if(!m||!Object.hasOwn(attributes,m[2])||++tagCount>512)return fail('Only SVG, groups, paths and basic shapes are supported.');
  source=source.slice(m[0].length);
  const [,closing,tag,attrText='',selfClosing]=m;
  if(closing){
   if(attrText.trim()||selfClosing||stack.pop()?.tag!==tag)return fail('Mismatched closing tag.');
   continue;
  }
  if(!stack.length&&(started||tag!=='svg'))return fail('Expected one SVG root.');
  if(stack.length&&tag==='svg')return fail('Nested SVG is unsupported.');
  if(stack.length&&!['svg','g'].includes(stack.at(-1)!.tag))return fail('Shapes cannot have descendants.');
  const a=readAttributes(tag,attrText);
  const previous=stack.at(-1)?.paint??{fill:'#000000',stroke:'none',width:1};
  const paint={fill:color(a.fill,previous.fill),stroke:color(a.stroke,previous.stroke),width:attrNumber(a['stroke-width'])??previous.width};
  if(paint.width<0)return fail('Stroke width cannot be negative.');
  if(tag==='svg'){
   started=true;
   if(a.xmlns&&a.xmlns!=='http://www.w3.org/2000/svg')return fail('Invalid SVG namespace.');
   const box=a.viewBox?tokenList(a.viewBox).map(v=>number(v)):[0,0,attrNumber(a.width)??300,attrNumber(a.height)??150];
   if(box.length!==4||box[2]<=0||box[3]<=0)return fail('The viewBox needs positive dimensions.');
   scale=1000/Math.max(box[2],box[3]);
   offsetX=(1000-box[2]*scale)/2-box[0]*scale;offsetY=(1000-box[3]*scale)/2-box[1]*scale;
  } else if(tag!=='g'){
   const contours=shape(tag,a);
   if(contours.length>1&&paint.fill!=='none')return fail('Filled paths with multiple contours are unsupported (holes must be preserved).');
   for(const c of contours){
    // SVG applies fill to an open non-collinear contour; this cannot be represented
    // without also closing its editable stroke. Do not silently change such geometry.
    if(!c.closed&&c.nodes.length>2&&paint.fill!=='none'){
     if(paint.stroke!=='none')return fail('Open paths with both fill and stroke are unsupported.');
     c.closed=true;
    }
    if(!c.closed&&c.nodes.length===2&&paint.fill!=='none'&&tag!=='line'&&(c.nodes[0].out||c.nodes[1].in)){
     return fail('A filled open curve cannot be imported faithfully.');
    }
    if(c.closed&&c.nodes.length===2){
     if(!c.nodes.some(n=>n.in||n.out))return fail('A closed path must enclose a shape.');
     c.nodes=splitTwoNodeLoop(c.nodes);
    }
    const strokeWidth=paint.stroke==='none'?0:paint.width*scale;
    if(strokeWidth>80)return fail('The normalized stroke exceeds the editor limit.');
    if(paths.length>=40)return fail('A drawing cannot exceed 40 editable paths.');
    paths.push({name:a.id?.trim().slice(0,100)||tag+' '+(paths.length+1),closed:c.closed,
     fill:c.closed?paint.fill:'none',stroke:paint.stroke,width:strokeWidth,nodes:c.nodes.map(n=>{
      const [x,y]=fit(n.x,n.y);
      return {x:anchor(x),y:anchor(y),...(n.in?{in:fit(...n.in)}:{}),...(n.out?{out:fit(...n.out)}:{})};
     })});
   }
  }
  if(!selfClosing)stack.push({tag,paint});
  if(stack.length>16)return fail('SVG groups are nested too deeply.');
 }
 if(stack.length)return fail('Unclosed SVG element.');
 if(!paths.some(p=>(p.closed&&p.fill!=='none')||(p.stroke!=='none'&&p.width>0)))return fail('There is no visible geometry to import.');
 return validateVectorGraphic({title,paths});
}
