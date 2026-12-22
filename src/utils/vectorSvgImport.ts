import {MAX_VECTOR_PATHS} from './vectorLimits';
import {unpackNativeSvgGradients} from './vectorSvgNativeGradient';
import {decodeNativeSvgGroups} from './vectorSvgGroups';
import {unpackNativeSvgClipStacks} from './vectorSvgNativeClipStack';
import {isVectorNativeClipSourceId} from './vectorClip';
import {validateVectorPathAppearance} from './vectorPathAppearance';
import {visibleVectorPaint} from './vectorPaintExtent';
import {promoteVectorPaintStack} from './vectorPaintStack';
import {resolveSvgClips,svgClipId,svgClipRule,svgNativeClipSourceRef,validateSvgClipDeclaration,type SvgClipShape} from './vectorSvgClipImport';
import {expandVectorSvgLocalUses} from './vectorSvgLocalUse';
import {vectorSvgRootViewport, needsVectorSvgViewportClip, type VectorSvgViewportFrame} from './vectorSvgViewport';
import {vectorGeometryBounds} from './vectorLayout';
import {readVectorSvgInlineStyle} from './vectorSvgInlineStyle';
import {MAX_VECTOR_CONTOURS,validateVectorGraphic,type VectorFillRule,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {MAX_GRADIENT_STOPS,validateVectorGradient,type VectorGradient,type VectorGradientStop} from './vectorGradient';

import {applyVectorSvgMatrix,identityVectorSvgMatrix,multiplyVectorSvgMatrix,parseVectorSvgTransform,
 preservesVectorSvgGradient,vectorSvgStrokeScale,type VectorSvgMatrix} from './vectorSvgTransform';

import {validateVectorStroke,vectorStrokeVisible,type VectorStrokeStyle} from './vectorStroke';

import {VECTOR_DESCRIPTION_MAX,VECTOR_TITLE_MAX,vectorDecodeSvgText} from './vectorSvgMetadata';

type Attributes=Record<string,string>;
type Paint={currentColor:string;fill:string;fillOpacity?:number;strokeBelowFill?:boolean;gradientId?:string;stroke:string;width:number;style:VectorStrokeStyle;fillRule?:VectorFillRule};
type KnownGradient={tag:'linearGradient'|'radialGradient';attributes:Attributes;stops:VectorGradientStop[]};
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
 return fail('Expected a solid color or none.');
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
   if(paths.length>MAX_VECTOR_PATHS)return fail('Too many contours.');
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

const inheritPaint=(raw:string|undefined)=>raw?.trim().toLowerCase()==='inherit'?undefined:raw;
const relativeColor=(raw:string|undefined,fallback:string)=>raw?.trim().toLowerCase()==='currentcolor'?'currentColor':color(inheritPaint(raw),fallback);
const resolveCurrentColor=(value:string,currentColor:string)=>value==='currentColor'?currentColor:value;

const palette=['color','fill','fill-opacity','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-dasharray','stroke-dashoffset','stroke-miterlimit','stroke-opacity','paint-order','fill-rule'];
const idPattern='[A-Za-z_][A-Za-z_0-9-]{0,99}';
const gradientRef=new RegExp('^url\\(\\s*#('+idPattern+')\\s*\\)$');
const gradientIdPattern=new RegExp('^'+idPattern+'$');
function gradientNumber(raw:string|undefined,fallback:number){
 if(raw===undefined)return fallback;
 const value=raw.trim(),percent=value.endsWith('%');
 return number(percent?value.slice(0,-1):value)/(percent?100:1);
}
const gradientPercent=(raw:string|undefined,fallback:number)=>raw?.trim().endsWith('%')?number(raw.trim().slice(0,-1)):gradientNumber(raw,fallback)*100;
const SVG_PAINT_PHASES=['fill','stroke','markers'] as const;
function strokeBelowFill(raw:string|undefined,inherited=false):boolean{
 if(raw===undefined)return inherited;
 const value=raw.trim();
 if(value==='normal')return false;
 const tokens=value.split(/[\t\n\r ]+/);
 if(tokens.length>3||tokens.some(token=>!SVG_PAINT_PHASES.some(phase=>phase===token))||new Set(tokens).size!==tokens.length)
  return fail('Use normal or an ordered list of fill, stroke and markers for SVG paint-order.');
 // SVG completes abbreviated lists with the remaining phases in normal order.
 const phases=[...tokens,...SVG_PAINT_PHASES.filter(phase=>!tokens.includes(phase))];
 return phases.indexOf('stroke')<phases.indexOf('fill');
}
const svgUnitToPx:Record<string,number>={px:1,in:96,cm:96/2.54,mm:96/25.4,q:96/101.6,pt:96/72,pc:16};
const svgLengthPattern=new RegExp('^('+numeric+')(px|in|cm|mm|q|pt|pc)?$','i');
function svgLength(raw:string,feature='stroke'):number{
 const parsed=svgLengthPattern.exec(raw.trim());
 if(!parsed)return fail('Use absolute SVG '+feature+' lengths (unitless, px, in, cm, mm, Q, pt or pc).');
 const px=number(parsed[1])*svgUnitToPx[parsed[2]?.toLowerCase()??'px'];
 if(Math.abs(px)>1e8)return fail('SVG '+feature+' length is outside the supported range.');
 return px;
}
function readStroke(a:Attributes,parent:VectorStrokeStyle):VectorStrokeStyle{
 const dash=a['stroke-dasharray']?.trim(),offset=a['stroke-dashoffset']?.trim();
 let values=parent.dash;
 if(dash!==undefined){
  values=dash==='none'?undefined:dash.split(/[ \t\r\n]*,[ \t\r\n]*|[ \t\r\n]+/).map(length=>svgLength(length));
  if(values&&(values.some(n=>n<0)||!values.length))return fail('Invalid stroke dash array.');
  if(values?.every(n=>n===0))values=undefined; // SVG treats an all-zero pattern as a solid line.
 }
 return {
  cap:(a['stroke-linecap']??parent.cap) as VectorStrokeStyle['cap'],
  join:(a['stroke-linejoin']??parent.join) as VectorStrokeStyle['join'],
  ...(values?{dash:values}:{}),
  dashOffset:offset===undefined?parent.dashOffset:svgLength(offset),
  miterLimit:a['stroke-miterlimit']===undefined?parent.miterLimit:number(a['stroke-miterlimit'].trim()),
  opacity:a['stroke-opacity']===undefined?parent.opacity:gradientNumber(a['stroke-opacity'],1),
 };
}
function readGradient(spec:KnownGradient):VectorGradient{
 const a=spec.attributes,stops=spec.stops;
 if(a.gradientUnits&&a.gradientUnits!=='objectBoundingBox')return fail('Only object-bounding-box gradients are editable.');
 if(a.spreadMethod&&a.spreadMethod!=='pad')return fail('Repeating and reflecting gradients are unsupported.');
 if(spec.tag==='radialGradient'){
  const x=gradientNumber(a.cx,.5),y=gradientNumber(a.cy,.5);
  const fx=gradientNumber(a.fx,x),fy=gradientNumber(a.fy,y);
  if(Math.abs(x-fx)>1e-8||Math.abs(y-fy)>1e-8||gradientNumber(a.fr,0)!==0)return fail('Only centered radial gradient focal points are editable.');
  return validateVectorGradient({kind:'radial',centerX:gradientPercent(a.cx,.5),centerY:gradientPercent(a.cy,.5),radius:gradientPercent(a.r,.5),stops});
 }
 const x1=gradientNumber(a.x1,0),x2=gradientNumber(a.x2,1),y1=gradientNumber(a.y1,0),y2=gradientNumber(a.y2,0);
 // Linear ramps in the editor use an angle, centered in the box with unit-length vector.
 // A translation perpendicular to that vector has no effect (e.g. SVG defaults to y=0).
 const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);
 const projection=(x1-.5)*dx+(y1-.5)*dy;
 if(Math.abs(length-1)>1e-7||Math.abs(projection+.5)>1e-7)return fail('This linear gradient has custom endpoints; Vector Forge supports centered, full-length gradients.');
 let angle=(Math.atan2(dy,dx)*180/Math.PI+360)%360;
 const nearest=Math.round(angle*1e10)/1e10;
 if(Math.abs(angle-nearest)<1e-9)angle=nearest%360;
 return validateVectorGradient({kind:'linear',angle,stops});
}
const clipShapeAttrs=['clip-path','clip-rule'];
const attributes:Record<string,string[]>={
 svg:['data-kinocraft-groups','xmlns','viewBox','width','height','preserveAspectRatio','overflow','version','id',...palette],
 g:['data-kinocraft-symbol-viewport','transform','id',...palette],
 path:['data-kinocraft-path-id','opacity','data-kinocraft-mask-blend','data-kinocraft-stack-key',...clipShapeAttrs,'transform','d','id',...palette],
 rect:[...clipShapeAttrs,'transform','x','y','width','height','rx','ry','id',...palette],
 circle:[...clipShapeAttrs,'transform','cx','cy','r','id',...palette],
 ellipse:[...clipShapeAttrs,'transform','cx','cy','rx','ry','id',...palette],
 line:[...clipShapeAttrs,'transform','x1','y1','x2','y2','id',...palette],
 polygon:[...clipShapeAttrs,'transform','points','id',...palette],
 polyline:[...clipShapeAttrs,'transform','points','id',...palette],
 defs:['color'],
 clipPath:['id','clipPathUnits','clip-rule','data-kinocraft-source'],
 linearGradient:['color','id','x1','y1','x2','y2','gradientUnits','spreadMethod'],
 radialGradient:['color','id','cx','cy','r','fx','fy','fr','gradientUnits','spreadMethod'],
 stop:['color','offset','stop-color','stop-opacity'],
};
function readAttributes(tag:string,input:string):Attributes{
 const attrs:Attributes=Object.create(null);
 const spec=attributes[tag];
 const styleEnabled=spec.some(name=>name==='color'||name==='fill'||name==='stop-color');
 const attribute=/\s+([A-Za-z][-A-Za-z0-9]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
 let i=0;
 while(i<input.length){
  if(/^\s*$/.test(input.slice(i)))break;
  attribute.lastIndex=i;const m=attribute.exec(input);
  if(!m)return fail('Malformed or unsafe SVG attribute.');
  if((!spec.includes(m[1])&&!(m[1]==='style'&&styleEnabled))||Object.hasOwn(attrs,m[1]))return fail('Unsupported or duplicate attribute '+m[1]+'.');
  attrs[m[1]]=m[2]??m[3];i=attribute.lastIndex;
 }
 if(attrs.style!==undefined){
  const style=readVectorSvgInlineStyle(attrs.style,spec);
  delete attrs.style;
  return Object.assign(attrs,style);
 }
 return attrs;
}

const QUARTER_CUBIC_K=0.5522847498307936; // 4/3 · tan(π/8), also used by circles.

function svgRoundedRectangle(x:number,y:number,w:number,h:number,a:Attributes):VectorNode[]{
 const axis=(raw:string|undefined)=>raw===undefined||raw.trim()==='auto'?undefined:svgLength(raw,'rect radius');
 const authoredX=axis(a.rx),authoredY=axis(a.ry);
 if((authoredX??0)<0||(authoredY??0)<0)return fail('Rounded SVG rectangle radii cannot be negative.');
 const rx=Math.min(authoredX??authoredY??0,w/2),ry=Math.min(authoredY??authoredX??0,h/2);
 const right=x+w,bottom=y+h;
 if(!rx||!ry)return [{x,y},{x:right,y},{x:right,y:bottom},{x,y:bottom}];
 const hx=QUARTER_CUBIC_K*rx,hy=QUARTER_CUBIC_K*ry;
 const leftTangent=x+rx,topTangent=y+ry;
 const rightTangent=rx===w/2?leftTangent:right-rx,bottomTangent=ry===h/2?topTangent:bottom-ry;
 // Follow the SVG rect path's top-edge start and clockwise order, including
 // when a radius consumes the entire edge and adjacent tangent points coincide.
 const nodes:VectorNode[]=[
  {x:leftTangent,y,in:[leftTangent-hx,y]},
  {x:rightTangent,y,out:[rightTangent+hx,y]},
  {x:right,y:topTangent,in:[right,topTangent-hy]},
  {x:right,y:bottomTangent,out:[right,bottomTangent+hy]},
  {x:rightTangent,y:bottom,in:[rightTangent+hx,bottom]},
  {x:leftTangent,y:bottom,out:[leftTangent-hx,bottom]},
  {x,y:bottomTangent,in:[x,bottomTangent+hy]},
  {x,y:topTangent,out:[x,topTangent-hy]},
 ];
 const editable:VectorNode[]=[];
 for(const n of nodes){
  const previous=editable.at(-1);
  if(previous?.x===n.x&&previous.y===n.y)Object.assign(previous,n);
  else editable.push(n);
 }
 return editable;
}
function shape(tag:string,a:Attributes):Subpath[]{
 if(tag==='path')return pathNodes(a.d??'');
 const get=(key:string,base=0)=>number(a[key],base);
 if(tag==='rect'){
  const x=get('x'),y=get('y'),w=get('width'),h=get('height');
  if(w<=0||h<=0)return fail('A rectangle needs positive dimensions.');
  return [{closed:true,nodes:svgRoundedRectangle(x,y,w,h,a)}];
 }
 if(tag==='line')return [{closed:false,nodes:[{x:get('x1'),y:get('y1')},{x:get('x2'),y:get('y2')}]}];
 if(tag==='polygon'||tag==='polyline'){
  const points=tokenList(a.points??'');
  if(points.length<4||points.length%2||points.length>96)return fail('Invalid polygon or polyline coordinates.');
  const nodes=points.filter((_,i)=>i%2===0).map((p,i)=>({x:number(p),y:number(points[2*i+1])}));
  return [{nodes,closed:tag==='polygon'}];
 }
 const x=get('cx'),y=get('cy'),rx=get(tag==='circle'?'r':'rx'),ry=get(tag==='circle'?'r':'ry'),k=QUARTER_CUBIC_K;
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
 if(/<\?|<!/.test(source))return fail('Declarations and executable markup are not accepted.');
 const native=unpackNativeSvgClipStacks(source);
 if(/<pattern(?:[\s/>])|\sdata-kinocraft-uneditable-paint\s*=\s*["']pattern["']/.test(native.source)){
  return fail('Only exact native Vector Forge patterns can reopen as editable SVG. Use the editable .kinovector.json file for other paint styles.');
 }
 const symbolViewports:[number,number][]=[];
 const nativeGradients=unpackNativeSvgGradients(native.source);
 source=expandVectorSvgLocalUses(nativeGradients.source,readAttributes,(w,h)=>symbolViewports.push([w,h])-1);
 type ImportedPath=VectorPath&{gradientId?:string;fillOpacity?:number;strokeBelowFill?:boolean;clipId?:string;elementId?:string;kind:string;symbolFrames?:VectorSvgViewportFrame[]};
 const clipDefinitions=new Map<string,SvgClipShape>();
 const stack:{tag:string;paint:Paint;matrix:VectorSvgMatrix;gradient?:KnownGradient;parts?:ImportedPath[];hasTitle?:boolean;symbolFrames?:VectorSvgViewportFrame[];clip?:{id:string;rule:VectorFillRule;sourceRef?:string}}[]=[],paths:ImportedPath[]=[];
 let embeddedTitle:string|undefined,description:string|undefined,nativeGroups:string|undefined;
 const gradients=new Map<string,KnownGradient>(),ids=new Set<string>();
 let started=false,tagCount=0,viewportMatrix=identityVectorSvgMatrix;
 let viewport:VectorSvgViewportFrame={left:0,top:0,right:1000,bottom:1000};
 const anchor=(value:number)=>{
  if(value<-.00001||value>1000.00001)return fail('A path extends outside its viewBox.');
  return Math.max(0,Math.min(1000,value));
 };
 const attrNumber=(v:string|undefined)=>v===undefined?undefined:number(v.replace(/px$/,''));
 while((source=source.trimStart()).length){
  const metadata=/^<(title|desc)\s*>([^<]*)<\/\1\s*>/.exec(source);
  if(metadata){
   if(++tagCount>4096)return fail('Too many SVG elements.');
   const [,tag,raw]=metadata,parent=stack.at(-1);
   if(tag==='desc'){
    if(parent?.tag!=='svg'||description!==undefined)return fail('Only one document description is supported.');
    description=vectorDecodeSvgText(raw,VECTOR_DESCRIPTION_MAX,'description');
   } else {
    if(!parent||parent.hasTitle||(!parent.parts&&parent.tag!=='svg'))return fail('Only one title per document or shape is supported.');
    parent.hasTitle=true;
    const label=vectorDecodeSvgText(raw,VECTOR_TITLE_MAX,'title');
    if(parent.tag==='svg')embeddedTitle=label;
    else parent.parts!.forEach((p,i)=>p.name=(i?label.slice(0,VECTOR_TITLE_MAX-4)+' '+(i+1):label));
   }
   source=source.slice(metadata[0].length);continue;
  }
  const m=/^<(\/?)([A-Za-z][A-Za-z0-9]*)(\s[^<>]*?)?(\/?)>/.exec(source);
  if(!m||!Object.hasOwn(attributes,m[2])||++tagCount>4096)return fail('Only SVG, groups, local gradients, paths and basic shapes are supported.');
  source=source.slice(m[0].length);
  const [,closing,tag,attrText='',selfClosing]=m;
  if(closing){
   const open=stack.pop();
   if(attrText.trim()||selfClosing||open?.tag!==tag)return fail('Mismatched closing tag.');
   if(open.clip&&!clipDefinitions.has(open.clip.id))return fail('Clip path needs exactly one closed shape.');
   continue;
  }
  if(!stack.length&&(started||tag!=='svg'))return fail('Expected one SVG root.');
  if(stack.length&&tag==='svg')return fail('Nested SVG is unsupported.');
  const parent=stack.at(-1);
  const gradientTag=tag==='linearGradient'||tag==='radialGradient';
  if(tag==='defs'?parent?.tag!=='svg':
    gradientTag||tag==='clipPath'?parent?.tag!=='defs':
    tag==='stop'?!parent?.gradient:
    tag!=='svg'&&parent?.tag!=='svg'&&parent?.tag!=='g'&&parent?.tag!=='clipPath')return fail('Unsupported SVG element hierarchy.');
  const a=readAttributes(tag,attrText);
  const matrix=multiplyVectorSvgMatrix(parent?.matrix??identityVectorSvgMatrix,parseVectorSvgTransform(a.transform));
  const effective=multiplyVectorSvgMatrix(viewportMatrix,matrix);
  const fitHere=(x:number,y:number)=>applyVectorSvgMatrix(effective,x,y);
  let symbolFrames=parent?.symbolFrames;
  if(a['data-kinocraft-symbol-viewport']!==undefined){
   const frame=symbolViewports[Number(a['data-kinocraft-symbol-viewport'])];
   if(!frame||Math.abs(effective[1])>1e-8||Math.abs(effective[2])>1e-8)return fail('A rotated, skewed or unrecognized SVG symbol viewport cannot be preserved.');
   const [x1,y1]=fitHere(0,0),[x2,y2]=fitHere(...frame);
   symbolFrames=[...(symbolFrames??[]),{left:Math.min(x1,x2),top:Math.min(y1,y2),right:Math.max(x1,x2),bottom:Math.max(y1,y2)}];
  }
  if(a.id!==undefined){
   if(ids.has(a.id))return fail('Duplicate SVG identifier.');
   ids.add(a.id);
  }
  let clip:{id:string;rule:VectorFillRule;sourceRef?:string}|undefined;
  if(tag==='clipPath'){
   if(selfClosing)return fail('Empty clip path.');
   clip={id:validateSvgClipDeclaration(a.id,a.clipPathUnits),rule:svgClipRule(a['clip-rule']),sourceRef:svgNativeClipSourceRef(a['data-kinocraft-source'])};
  }
  if(parent?.clip){
   if(!['path','rect','circle','ellipse','polygon','polyline'].includes(tag)||clipDefinitions.has(parent.clip.id)||
     Object.keys(a).some(k=>k==='transform'||k==='clip-path'||k==='opacity'||k.startsWith('data-kinocraft-')||palette.includes(k))){
    return fail('Clip path needs one untransformed closed shape, not paint or nested references.');
   }
   const rings=shape(tag,a);
   if(rings.length<1||rings.length>MAX_VECTOR_CONTOURS||rings.some(c=>!c.closed))return fail('Every clip contour must be explicitly closed.');
   const nodes=rings.map(c=>{
    const raw=c.nodes.length===2&&c.nodes.some(n=>n.in||n.out)?splitTwoNodeLoop(c.nodes):c.nodes;
    return raw.map(n=>{
     const [x,y]=fitHere(n.x,n.y);
     return {x:anchor(x),y:anchor(y),...(n.in?{in:fitHere(...n.in)}:{}),...(n.out?{out:fitHere(...n.out)}:{})};
    });
   });
   const rule=svgClipRule(a['clip-rule'],parent.clip.rule);
   const path={name:('Clip · '+parent.clip.id).slice(0,VECTOR_TITLE_MAX),nodes:nodes[0],...(nodes.length>1?{contours:nodes.slice(1)}:{}),
    closed:true,fill:'none',stroke:'none',width:0};
   if(nodes.some(r=>r.length<3))return fail('Clip contours need at least three editable anchors.');
   clipDefinitions.set(parent.clip.id,{rule,path,sourceRef:parent.clip.sourceRef});
   if(!selfClosing)stack.push({tag,paint:parent.paint,matrix});
   continue;
  }
  const clipId=svgClipId(a['clip-path']);
  if(clipId&&matrix.some((n,i)=>Math.abs(n-identityVectorSvgMatrix[i])>1e-10)){
   return fail('Clipping transformed SVG targets is unsupported.');
  }
  const previous:Paint=parent?.paint??{currentColor:'#000000',fill:'#000000',stroke:'none',width:1,style:{cap:'butt',join:'miter'} as VectorStrokeStyle};
  const fillValue=inheritPaint(a.fill);
  const ref=fillValue===undefined?previous.gradientId:gradientRef.exec(fillValue.trim())?.[1];
  const currentToken=relativeColor(a.color,previous.currentColor);
  // CSS color:currentColor behaves as inherit. Keep a symbolic token for fill/stroke until a shape consumes it.
  const currentColor=resolveCurrentColor(currentToken,previous.currentColor);
  if(currentColor==='none')return fail('SVG color needs a solid color or inheritance.');
  const fillRule=a['fill-rule']??previous.fillRule;
  if(fillRule!==undefined&&fillRule!=='evenodd'&&fillRule!=='nonzero')return fail('Invalid SVG fill rule.');
  const fillOpacity=a['fill-opacity']===undefined?previous.fillOpacity:gradientNumber(a['fill-opacity'],1);
  if(fillOpacity!==undefined&&(fillOpacity<0||fillOpacity>1))return fail('SVG fill opacity must be between 0 and 1 (0–100%).');
  const paint:Paint={currentColor,fillOpacity,strokeBelowFill:strokeBelowFill(a['paint-order'],previous.strokeBelowFill),fill:ref?'none':relativeColor(fillValue,previous.fill),gradientId:ref,fillRule,
   stroke:relativeColor(a.stroke,previous.stroke),width:a['stroke-width']===undefined?previous.width:svgLength(a['stroke-width']),style:readStroke(a,previous.style)};
  let gradient:KnownGradient|undefined,parts:ImportedPath[]|undefined;
  if(gradientTag){
   if(!a.id||!gradientIdPattern.test(a.id)||gradients.size>=MAX_VECTOR_PATHS*6)return fail('Invalid or excessive gradient identifiers.');
   gradient={tag,attributes:a,stops:[]};gradients.set(a.id,gradient);
  }
  if(tag==='stop'){
   const stops=parent!.gradient!.stops;
   if(stops.length>=MAX_GRADIENT_STOPS)return fail('A gradient has too many stops.');
   const next=gradientNumber(a.offset,0),opacity=gradientNumber(a['stop-opacity'],1);
   const stopColor=resolveCurrentColor(relativeColor(a['stop-color'],'#000000'),currentColor);
   if(stopColor==='none'||next<0||next>1||opacity<0||opacity>1)return fail('Gradient stops need a valid color, offset and opacity.');
   // SVG clamps out-of-order stops to the previous offset; do not sort authored input.
   const offset=Math.max(stops.at(-1)?.offset??0,next);
   stops.push({offset,color:stopColor,...(opacity===1?{}:{opacity})});
  }
  if(paint.width<0)return fail('Stroke width cannot be negative.');
  if(tag==='svg'){
   started=true;
   nativeGroups=a['data-kinocraft-groups'];
   if(a.xmlns&&a.xmlns!=='http://www.w3.org/2000/svg')return fail('Invalid SVG namespace.');
   if(a.overflow!==undefined&&a.overflow!=='hidden')return fail('Only the default clipped SVG viewport is supported.');
   const box=a.viewBox===undefined?undefined:tokenList(a.viewBox).map(v=>number(v));
   const root=vectorSvgRootViewport(attrNumber(a.width),attrNumber(a.height),box,a.preserveAspectRatio);
   viewportMatrix=root.matrix;viewport=root.frame;
  } else if(tag!=='g'&&tag!=='defs'&&!gradientTag&&tag!=='stop'&&tag!=='clipPath'){
   const packed=a['data-kinocraft-stack-key'];
   const stack=packed===undefined?undefined:native.descriptors.get(packed);
   if(packed!==undefined&&(!stack||effective.some((n,i)=>Math.abs(n-identityVectorSvgMatrix[i])>1e-8))){
    return fail('Native clipped paint stacks require the full, untransformed drawing viewport.');
   }
   const blend=a['data-kinocraft-mask-blend'];
   let appearance:VectorPath['appearance'];
   if(a.opacity!==undefined||blend!==undefined){
    if(a.opacity!=='0'||!a.id||!isVectorNativeClipSourceId(a.id))return fail('Only an explicitly hidden native mask can carry SVG path opacity.');
    appearance=validateVectorPathAppearance({opacity:0,...(blend===undefined?{}:{blendMode:blend})});
   }
   const contours=shape(tag,a),filled=(paint.fillOpacity??1)>0&&(paint.fill!=='none'||Boolean(paint.gradientId));
   if(stack&&(contours.some(c=>c.closed!==stack.closed)||a['fill-rule']!==stack.rule))return fail('Native stacked path geometry does not match its paint data.');
   parts=[];
   const compound=contours.length>1&&contours.every(c=>c.closed);
   if(clipId&&contours.length>1&&!compound)return fail('Mixed open contours on clipped targets are unsupported.');
   if(compound&&contours.length>MAX_VECTOR_CONTOURS)return fail('A compound path cannot exceed 8 editable contours.');
   if(contours.length>1&&filled&&!compound)return fail('Every contour in a filled compound path must be explicitly closed.');
   const rings:VectorNode[][]=[];
   for(const c of contours){
    // SVG applies fill to an open non-collinear contour; this cannot be represented
    // without also closing its editable stroke. Do not silently change such geometry.
    if(!c.closed&&c.nodes.length>2&&filled){
     if(paint.stroke!=='none')return fail('Open paths with both fill and stroke are unsupported.');
     c.closed=true;
    }
    if(!c.closed&&c.nodes.length===2&&filled&&tag!=='line'&&(c.nodes[0].out||c.nodes[1].in)){
     return fail('A filled open curve cannot be imported faithfully.');
    }
    if(c.closed&&c.nodes.length===2){
     if(!c.nodes.some(n=>n.in||n.out))return fail('A closed path must enclose a shape.');
     c.nodes=splitTwoNodeLoop(c.nodes);
    }
    if(c.closed&&paint.gradientId&&!preservesVectorSvgGradient(effective)){
     return fail('A rotated, reflected or skewed object-bounding-box gradient cannot be preserved.');
    }
    const hasStroke=paint.stroke!=='none'&&paint.width>0&&(paint.style.opacity??1)>0;
    const strokeScale=hasStroke?vectorSvgStrokeScale(effective):Math.max(viewportMatrix[0],viewportMatrix[3]);
    const strokeWidth=paint.stroke==='none'?0:paint.width*strokeScale;
    const style=paint.style;
    const strokeStyle=validateVectorStroke({
     cap:style.cap??'butt',join:style.join??'miter',
     ...(style.dash?{dash:style.dash.map(n=>n*strokeScale),
      ...(style.dashOffset===undefined?{}:{dashOffset:style.dashOffset*strokeScale})}:{}),
     ...(style.join==='miter'&&style.miterLimit!==undefined?{miterLimit:style.miterLimit}:{}),
     ...(style.opacity===undefined?{}:{opacity:style.opacity}),
    });
    if(strokeWidth>80)return fail('The normalized stroke exceeds the editor limit.');
    const nodes=c.nodes.map(n=>{
     const [x,y]=fitHere(n.x,n.y);
     return {x:anchor(x),y:anchor(y),...(n.in?{in:fitHere(...n.in)}:{}),...(n.out?{out:fitHere(...n.out)}:{})};
    });
    const nativePathId=a['data-kinocraft-path-id']??stack?.pathId;
    if(nativePathId!==undefined&&(!nativeGroups||(!compound&&contours.length!==1)))return fail('Native SVG group members need one editable path.');
    const attrs:ImportedPath={name:a.id?.trim().slice(0,VECTOR_TITLE_MAX)||'',kind:tag,symbolFrames,closed:c.closed,...(nativePathId===undefined?{}:{pathId:nativePathId}),
     fill:c.closed?resolveCurrentColor(paint.fill,currentColor):'none',gradientId:c.closed?paint.gradientId:undefined,...(c.closed&&paint.fillOpacity!==undefined?{fillOpacity:paint.fillOpacity}:{}),...(c.closed&&paint.strokeBelowFill?{strokeBelowFill:true}:{}),stroke:resolveCurrentColor(paint.stroke,currentColor),
     width:strokeWidth,strokeStyle,nodes,clipId,elementId:a.id,...(appearance?{appearance}:{}),...(stack?{paintStack:stack.paints}:{}),...(paint.fillRule?{fillRule:paint.fillRule}:{})};
    if(compound&&parts.length){rings.push(nodes);continue;}
    if(paths.length>=MAX_VECTOR_PATHS)return fail(`A drawing cannot exceed ${MAX_VECTOR_PATHS} editable paths.`);
    paths.push(attrs);parts.push(attrs);
   }
   if(compound&&parts.length)parts[0].contours=rings;
  }
  if(!selfClosing)stack.push({tag,paint,matrix,gradient,parts,clip,symbolFrames});
  if(stack.length>16)return fail('SVG groups are nested too deeply.');
 }
 if(stack.length)return fail('Unclosed SVG element.');
 const definitions=new Map([...gradients].map(([id,g])=>[id,nativeGradients.descriptors.get(id)??readGradient(g)]));
 const names=new Set(paths.map(p=>p.name).filter(Boolean)),next=new Map<string,number>();
 const resolved=paths.map(({gradientId,clipId:_clipId,elementId:_id,kind,symbolFrames:_symbolFrames,...p})=>{
  if(!p.name){
   const friendly=kind[0].toUpperCase()+kind.slice(1);
   let n=next.get(kind)??1;
   while(names.has(friendly+' '+n))n++;
   p.name=friendly+' '+n;next.set(kind,n+1);names.add(p.name);
  }
  if(!gradientId)return p;
  const gradient=definitions.get(gradientId);
  if(!gradient)return fail('A referenced local gradient was not found.');
  return {...p,gradient};
 });
 for(const [index,p] of resolved.entries()){
  const box=vectorGeometryBounds(p);
  const visibleStroke=vectorStrokeVisible(p),visibleFill=p.closed&&(p.fill!=='none'||Boolean(p.gradient));
  if(!box||(!visibleStroke&&!visibleFill))continue;
  const style=p.strokeStyle;
  const strokePadding=visibleStroke?p.width/2*Math.max(style?.cap==='square'?Math.SQRT2:1,
   style?.join==='miter'?(style.miterLimit??4):1):0;
  if(paths[index].symbolFrames?.some(frame=>box.left-strokePadding<frame.left-1e-6||box.top-strokePadding<frame.top-1e-6||
    box.right+strokePadding>frame.right+1e-6||box.bottom+strokePadding>frame.bottom+1e-6)){
   return fail('Artwork needs clipping at an SVG symbol viewport, which cannot be preserved as editable paths.');
  }
  if(needsVectorSvgViewportClip(viewport,box,strokePadding))return fail('Artwork needs clipping at an inset SVG viewport, which cannot be preserved as editable paths.');
 }
 const editable=resolved.map(({fillOpacity,strokeBelowFill,...p}):VectorPath=>{
  const translucent=fillOpacity!==undefined&&fillOpacity!==1;
  const reversed=strokeBelowFill&&vectorStrokeVisible(p)&&(fillOpacity??1)>0;
  if(p.paintStack||(!translucent&&!reversed)||!p.closed||(p.fill==='none'&&!p.gradient))return p;
  const paintStack=promoteVectorPaintStack(p).paintStack.map(paint=>translucent&&(paint.kind==='fill'||paint.kind==='gradient')?{...paint,opacity:fillOpacity}:paint);
  if(reversed)paintStack.reverse();
  return {...p,fill:'none',gradient:undefined,stroke:'none',width:0,strokeStyle:undefined,paintStack};
 });
 if(!editable.some(visibleVectorPaint))return fail('There is no visible geometry to import.');
 const clips=resolveSvgClips(editable,paths.map(p=>p.clipId),clipDefinitions,paths.map(p=>p.elementId));
 if(paths.some((p,i)=>p.appearance?.opacity===0&&!clips?.some(c=>c.source===i)))return fail('An explicitly hidden SVG mask must be linked to editable artwork.');
 return validateVectorGraphic({title:embeddedTitle??title,description,paths:editable,clips,groups:decodeNativeSvgGroups(nativeGroups,editable)});
}
