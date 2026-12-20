import { validateVectorStroke, vectorStrokeAttributes, vectorStrokeVisible, type VectorStrokeStyle } from './vectorStroke';
import { validateVectorGradient, vectorGradientSvg, type VectorGradient } from './vectorGradient';
export type { VectorGradient } from './vectorGradient';
export { gradientBounds } from './vectorGradient';
export type VectorNode = { x:number; y:number; in?:[number,number]; out?:[number,number] };
export type VectorPath = { name:string; nodes:VectorNode[]; closed:boolean; fill:string; stroke:string; width:number; gradient?:VectorGradient; strokeStyle?:VectorStrokeStyle };
export type VectorGraphic = { title:string; paths:VectorPath[] };

const color = /^(?:#[\da-f]{6}|none)$/i;
const number = (v: unknown, min:number, max:number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('Invalid vector coordinate or stroke width.');
  return v;
};
const record = (v: unknown): Record<string,unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid vector object.');
  return v as Record<string,unknown>;
};
const name = (v:unknown) => {
  if (typeof v !== 'string' || !v.trim() || v.length>100) throw new Error('Invalid vector name.');
  return v.trim();
};
const point = (v:unknown): [number,number] => {
  if (!Array.isArray(v) || v.length!==2) throw new Error('Invalid curve handle.');
  return [number(v[0],-1000,2000),number(v[1],-1000,2000)];
};
const paint = (v:unknown) => {
  if (typeof v !== 'string' || !color.test(v)) throw new Error('Use #rrggbb or none for paint.');
  return v;
};

export function validateVectorGraphic(value:unknown):VectorGraphic {
  const doc=record(value);
  if(!Array.isArray(doc.paths)||doc.paths.length<1||doc.paths.length>40) throw new Error('A drawing must have 1 to 40 paths.');
  return {title:name(doc.title),paths:doc.paths.map(raw=>{
    const p=record(raw);
    if(typeof p.closed!=='boolean'||!Array.isArray(p.nodes)||p.nodes.length<(p.closed?3:2)||p.nodes.length>48) throw new Error('Invalid path length.');
    const gradient=p.closed&&p.gradient!==undefined?validateVectorGradient(p.gradient):undefined;
    return {name:name(p.name),closed:p.closed,gradient,...(p.strokeStyle===undefined?{}:{strokeStyle:validateVectorStroke(p.strokeStyle)}),fill:p.closed?paint(p.fill):'none',stroke:paint(p.stroke),width:number(p.width,0,80),nodes:p.nodes.map(raw=>{
      const n=record(raw);
      return {x:number(n.x,0,1000),y:number(n.y,0,1000),...(n.in===undefined?{}:{in:point(n.in)}),...(n.out===undefined?{}:{out:point(n.out)})};
    })};
  })};
}

export function pathData({nodes,closed}:VectorPath):string {
  if (!nodes.length) return '';
  const first=nodes[0];
  let d=`M ${first.x} ${first.y}`;
  for(let i=1;i<nodes.length+Number(closed);i++){
    const a=nodes[i-1], b=nodes[i%nodes.length];
    d+=a.out||b.in?` C ${(a.out??[a.x,a.y]).join(' ')} ${(b.in??[b.x,b.y]).join(' ')} ${b.x} ${b.y}`:` L ${b.x} ${b.y}`;
  }
  return d+(closed?' Z':'');
}

export function vectorSvg(graphic:VectorGraphic):string {
  const doc=validateVectorGraphic(graphic);
  const defs=doc.paths.map((p,i)=>p.gradient?vectorGradientSvg(p.gradient,`g${i}`):'').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000"><defs>'+defs+'</defs>'+doc.paths.map((p,i)=>`<path d="${pathData(p)}" fill="${p.gradient?`url(#g${i})`:p.fill}" ${vectorStrokeAttributes(p)}/>`).join('')+'</svg>';
}

export const vectorDataUrl = (graphic:VectorGraphic) => 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vectorSvg(graphic));

export function moveVectorPoint(graphic:VectorGraphic, p:number, i:number, kind:'node'|'in'|'out', x:number,y:number):VectorGraphic {
  return {...graphic,paths:graphic.paths.map((path,pi)=>pi!==p?path:{...path,nodes:path.nodes.map((node,ni)=>{
    if(ni!==i)return node;
    if(kind!=='node')return {...node,[kind]:[Math.max(-1000,Math.min(2000,x)),Math.max(-1000,Math.min(2000,y))]};
    const nx=Math.max(0,Math.min(1000,x)),ny=Math.max(0,Math.min(1000,y));
    const shift=(pt?:[number,number]):[number,number]|undefined => pt&&[Math.max(-1000,Math.min(2000,pt[0]+nx-node.x)),Math.max(-1000,Math.min(2000,pt[1]+ny-node.y))];
    return {x:nx,y:ny,in:shift(node.in),out:shift(node.out)};
  })})};
}

export const VECTOR_SYSTEM_PROMPT = `Draw an original professional vector illustration from the user's description. Return JSON only, schema {title:string,paths:[{name:string,closed:boolean,fill:"#rrggbb"|"none",stroke:"#rrggbb"|"none",width:number,gradient?:{from:"#rrggbb",to:"#rrggbb",angle:number},nodes:[{x:number,y:number,in?:[number,number],out?:[number,number]}]}]}. Draw on 1000x1000. Each path is an independent editable part. Nodes are anchors; in/out are absolute cubic handles. Paths are ordered back to front. Use a coherent limited palette, balanced whitespace, intentional highlights, gradients and shadows, and actual distinct geometry specific to the request. No text, SVG markup, images, URLs, or templates. Keep all anchors in frame and leave margins; at most 40 paths, 48 nodes per path. Do not describe the picture; draw it using the coordinates.`;

const finiteNumber=(minimum:number,maximum:number)=>({type:'number',minimum,maximum});
const vectorName={type:'string',minLength:1,maxLength:100};
const strokePaint={type:'string',pattern:'^(#[0-9a-fA-F]{6}|none)$'};
const handle={type:'array',items:finiteNumber(-1000,2000),minItems:2,maxItems:2};
export const VECTOR_OUTPUT_SCHEMA={
  type:'object',additionalProperties:false,required:['title','paths'],properties:{
    title:vectorName,paths:{type:'array',minItems:1,maxItems:40,items:{
      type:'object',additionalProperties:false,required:['name','closed','nodes','fill','stroke','width'],
      properties:{name:vectorName,closed:{type:'boolean'},fill:strokePaint,stroke:strokePaint,width:finiteNumber(0,80),
        gradient:{type:'object',additionalProperties:false,required:['from','to','angle'],properties:{
          from:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},to:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},angle:finiteNumber(0,360),
        }},
        nodes:{type:'array',minItems:2,maxItems:48,items:{
          type:'object',additionalProperties:false,required:['x','y'],
          properties:{x:finiteNumber(0,1000),y:finiteNumber(0,1000),in:handle,out:handle},
        }},
      },
    }},
  },
};

export function readGeneratedDrawing(raw:unknown,minimumSpan=18):VectorGraphic{
  if(typeof raw!=='string'||raw.length>250000)throw new Error('Return one bounded JSON drawing.');
  const doc=validateVectorGraphic(JSON.parse(raw));
  if(!doc.paths.some(p=>(p.closed&&(p.fill!=='none'||p.gradient))||vectorStrokeVisible(p))){
    throw new Error('At least one path must have visible paint.');
  }
  const anchors=doc.paths.flatMap(p=>p.nodes);
  const box=(key:'x'|'y')=>Math.max(...anchors.map(n=>n[key]))-Math.min(...anchors.map(n=>n[key]));
  if(Math.max(box('x'),box('y'))<minimumSpan)throw new Error('The graphic must occupy a meaningful area of the canvas.');
  return doc;
}

type VectorRevision={graphic:VectorGraphic; index:number};

export function replaceVectorPath(document:VectorGraphic,index:number,output:VectorGraphic):VectorGraphic {
  const original=document.paths[index];
  if(!Number.isInteger(index)||!original||output.paths.length!==1) throw new Error('A revision must replace exactly the selected path.');
  const replacement=validateVectorGraphic(output).paths[0];
  return {...document,paths:document.paths.map((path,i)=>i===index?{...replacement,name:original.name}:path)};
}

export async function generateVectorGraphic(prompt:string, model:string, signal:AbortSignal, revision?:VectorRevision):Promise<VectorGraphic>{
  if(!prompt.trim()||prompt.length>3000||!model.trim()||model.length>120) throw new Error('Enter a drawing description and the name of an installed local model.');
  const normalized=model.trim();
  if (!/^[a-z0-9][a-z0-9_./:-]*$/i.test(normalized) || /(?:^|[/:_-])cloud(?:$|[/:_-])/i.test(normalized)) {
    throw new Error('Choose an installed offline model, not an Ollama cloud model.');
  }
  const installed=await fetch('http://localhost:11434/api/tags',{
    credentials:'omit',redirect:'error',signal,
  }).catch((e:unknown)=>{
    if(signal.aborted) throw e;
    throw new Error('Start local Ollama and allow this app origin in OLLAMA_ORIGINS. No cloud service was used.');
  });
  if(!installed.ok) throw new Error('Could not list local Ollama models.');
  const list=await installed.json() as {models?: Array<{name?:string;size?:number;remote_model?:string;remote_host?:string}>};
  const exact=normalized.split('/').at(-1)?.includes(':')?normalized:normalized+':latest';
  const local=Array.isArray(list.models)?list.models.find(m=>m?.name===exact):undefined;
  if(!local || typeof local.size!=='number' || !Number.isFinite(local.size) || local.size<10000000 || local.remote_model || local.remote_host){
    throw new Error('Install the model weights on this computer first. Cloud models are not used.');
  }
  const target=revision?.graphic.paths[revision.index];
  if(revision&&(!Number.isInteger(revision.index)||!target))throw new Error('Select a path to revise.');
  const revisedSchema={...VECTOR_OUTPUT_SCHEMA,properties:{...VECTOR_OUTPUT_SCHEMA.properties,paths:{...VECTOR_OUTPUT_SCHEMA.properties.paths,maxItems:1}}};
  const context=target&&revision?JSON.stringify({
    instruction:prompt.trim(),
    selectedPath:target,
    neighbors:revision.graphic.paths.flatMap((p,i)=>i===revision.index?[]:[{
      name:p.name, position:i<revision.index?'behind':'in front',
      bounds:[Math.min(...p.nodes.map(n=>n.x)),Math.min(...p.nodes.map(n=>n.y)),Math.max(...p.nodes.map(n=>n.x)),Math.max(...p.nodes.map(n=>n.y))],
    }]),
  }):prompt.trim();
  for(let attempt=0;attempt<2;attempt++){
    const response=await fetch('http://localhost:11434/api/chat',{method:'POST',credentials:'omit',redirect:'error',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({
      model:exact,format:target?revisedSchema:VECTOR_OUTPUT_SCHEMA,stream:false,options:{temperature:attempt ? .15 : .35,num_predict:target?3200:8000},
      messages:[{role:'system',content:VECTOR_SYSTEM_PROMPT+
        (target?'\nRevise ONLY the selected path supplied in the user data. Return exactly one path. Keep unaffected connections, placement and style unless the instruction explicitly requests a change. Neighbors are context only; never redraw or emit them.':'')+
        (attempt?'\nYour last drawing was invalid. Return complete visible geometry and obey the path count.':'')},{role:'user',content:context}],
    })}).catch((e:unknown)=>{
      if(signal.aborted) throw e;
      throw new Error('KinoCraft could not reach local Ollama. Start it and allow this app origin in OLLAMA_ORIGINS. No cloud service was used.');
    });
    if(!response.ok) throw new Error('Local model request failed (HTTP '+response.status+'). Check the installed model name.');
    const result=await response.json() as {message?:{content?:string}};
    try {
      const output=readGeneratedDrawing(result.message?.content,revision?.index===undefined?18:.01);
      return revision ? replaceVectorPath(revision.graphic,revision.index,output) : output;
    } catch {
      if(attempt)throw new Error('The model did not return a visible, editable drawing. Try a more specific description or another installed model.');
    }
  }
  throw new Error('No drawing returned.');
}

type XY=[number,number];
const lerpPoint=(a:XY,b:XY,t:number):XY=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

/** Insert an anchor by splitting a segment without changing the visible curve. */
export function splitVectorSegment(path:VectorPath, index:number, t=.5):VectorPath{
  const {nodes,closed}=path;
  if(!Number.isInteger(index)||index<0||index>=nodes.length-Number(!closed)||nodes.length>=48||
    !Number.isFinite(t)||t<=0||t>=1)return path;
  const end=(index+1)%nodes.length,a=nodes[index],b=nodes[end];
  const aPos:XY=[a.x,a.y], bPos:XY=[b.x,b.y];
  const result=nodes.slice();
  if(!a.out&&!b.in){
    const [x,y]=lerpPoint(aPos,bPos,t);
    result.splice(index+1,0,{x,y});
  }else{
    const c=a.out??aPos,d=b.in??bPos;
    const p=lerpPoint(aPos,c,t),q=lerpPoint(c,d,t),r=lerpPoint(d,bPos,t);
    const left=lerpPoint(p,q,t),right=lerpPoint(q,r,t);
    const [x,y]=lerpPoint(left,right,t);
    if(x<0||x>1000||y<0||y>1000)return path;
    result[index]={...a,out:p};
    result[end]={...b,in:r};
    result.splice(index+1,0,{x,y,in:left,out:right});
  }
  return {...path,nodes:result};
}

export function moveVectorPath(graphic:VectorGraphic,index:number,direction:-1|1):VectorGraphic{
  const dest=index+direction;
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length||dest<0||dest>=graphic.paths.length)return graphic;
  const paths=graphic.paths.slice();
  [paths[dest],paths[index]]=[paths[index],paths[dest]];
  return {...graphic,paths};
}
