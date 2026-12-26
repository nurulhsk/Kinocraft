import {validateVectorPointTexts,vectorPointTextSvg,type VectorPointText} from './vectorPointTextModel';
import {checkLiveCompoundPath,type VectorLiveCompound} from './vectorLiveCompound';
import {MAX_VECTOR_PATHS,MAX_VECTOR_PATH_NODES} from './vectorLimits';
import {validateVectorArtboards,type VectorNamedArtboard} from './vectorNamedArtboards';
import {vectorSvgPortableGradient} from './vectorSvgNativeGradient';
import {encodeNativeSvgGroups} from './vectorSvgGroups';
import {hiddenNativeClipAttributes,vectorSvgNativeClipStack} from './vectorSvgNativeClipStack';
import {vectorDesignBriefInstruction,type VectorDesignBrief} from './vectorDesignBrief';
import {validateVectorInnerShadow,type VectorInnerShadow} from './vectorInnerShadow';
import {VECTOR_COMPOSITION_BRIEF,assertGeneratedArtwork,generatedArtworkFootprint,VectorCompositionError,vectorCompositionRetry} from './vectorComposition';
import {MAX_VECTOR_CORNER_RADIUS,supportsVectorCornerRadius,validateVectorCornerRadius,vectorRoundedPathData} from './vectorCornerRadius';
import {MAX_VECTOR_PAINTS,validateVectorPaintStack,vectorPaintStackSvg,type VectorPaintEntry} from './vectorPaintStack';
import {readPathOutlineFields,stripPathOutline,visibleOutlineRows,type OutlineFields} from './vectorPathOutline';
import {validateVectorGroups,type VectorGroup} from './vectorGroup';
import {validateVectorPathAppearance,vectorPathAppearanceAttributes,VECTOR_BLEND_ISOLATION_ATTRIBUTES,VECTOR_BLEND_MODES,type VectorPathAppearance} from './vectorPathAppearance';
import {MAX_VECTOR_SHADOW_BLUR,MAX_VECTOR_SHADOW_OFFSET,validateVectorShadow,type VectorShadow} from './vectorShadow';
import {MAX_VECTOR_GLOW_RADIUS,validateVectorGlow,type VectorGlow} from './vectorGlow';
import {vectorPathEffect,vectorPathEffectSvg} from './vectorPathEffects';
import {visibleVectorPaint} from './vectorPaintExtent';
import {validateVectorClips,vectorClipPlan,vectorClipDefsSvg,vectorNativeClipSourceId,remapVectorClips,type VectorClip} from './vectorClip';
import {VECTOR_DESCRIPTION_MAX,VECTOR_TITLE_MAX,vectorEncodeSvgText,vectorMetadataText} from './vectorSvgMetadata';
import { MAX_DASH_VALUES,VECTOR_STROKE_CAPS,VECTOR_STROKE_JOINS,validateVectorStroke, vectorStrokeAttributes, type VectorStrokeStyle } from './vectorStroke';
import {VECTOR_PATTERN_TYPES} from './vectorPattern';
import { MAX_GRADIENT_STOPS, validateVectorGradient, type VectorGradient } from './vectorGradient';
export type { VectorGradient } from './vectorGradient';
export { MAX_VECTOR_PATHS } from './vectorLimits';
export { gradientBounds } from './vectorGradient';
export type VectorNode = { x:number; y:number; in?:[number,number]; out?:[number,number] };
export type VectorFillRule='evenodd'|'nonzero';
export const MAX_VECTOR_CONTOURS=8;
export const MAX_VECTOR_COMPOUND_NODES=240;
export type VectorPath = OutlineFields & { name:string; nodes:VectorNode[]; contours?:VectorNode[][]; fillRule?:VectorFillRule; closed:boolean; fill:string; stroke:string; width:number; gradient?:VectorGradient; strokeStyle?:VectorStrokeStyle; appearance?:VectorPathAppearance; shadow?:VectorShadow; glow?:VectorGlow; paintStack?:VectorPaintEntry[]; cornerRadius?:number; innerShadow?:VectorInnerShadow; liveCompound?:VectorLiveCompound };
export type VectorGraphic = { title:string; description?:string; paths:VectorPath[]; clips?:VectorClip[]; groups?:VectorGroup[]; texts?:VectorPointText[]; artboards?:VectorNamedArtboard[] };

const color = /^(?:#[\da-f]{6}|none)$/i;
const number = (v: unknown, min:number, max:number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('Invalid vector coordinate or stroke width.');
  return v;
};
const record = (v: unknown): Record<string,unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid vector object.');
  return v as Record<string,unknown>;
};
const name = (v:unknown) => vectorMetadataText(v,VECTOR_TITLE_MAX,'name');
const point = (v:unknown): [number,number] => {
  if (!Array.isArray(v) || v.length!==2) throw new Error('Invalid curve handle.');
  return [number(v[0],-1000,2000),number(v[1],-1000,2000)];
};
const paint = (v:unknown) => {
  if (typeof v !== 'string' || !color.test(v)) throw new Error('Use #rrggbb or none for paint.');
  return v;
};

const readNode=(raw:unknown):VectorNode=>{
 const n=record(raw);
 return {x:number(n.x,0,1000),y:number(n.y,0,1000),...(n.in===undefined?{}:{in:point(n.in)}),...(n.out===undefined?{}:{out:point(n.out)})};
};
export const vectorContours=(path:VectorPath):readonly VectorNode[][]=>[path.nodes,...(path.contours??[])];
export function replaceVectorContour(path:VectorPath,index:number,nodes:VectorNode[]):VectorPath{
 if(index===0)return {...path,nodes};
 if(!path.contours||!Number.isInteger(index)||index<1||index>path.contours.length)return path;
 return {...path,contours:path.contours.map((n,i)=>i===index-1?nodes:n)};
}
export function validateVectorGraphic(value:unknown):VectorGraphic {
  return validateDrawing(value,false);
}

function validateDrawing(value:unknown,reportPath:boolean):VectorGraphic {
  const doc=record(value);
  if(reportPath&&doc.texts!==undefined)throw Error('Generated artwork must contain paths.');
  const texts=doc.texts===undefined?undefined:validateVectorPointTexts(doc.texts);
  if(!Array.isArray(doc.paths)||(!doc.paths.length&&!texts?.length)||doc.paths.length>MAX_VECTOR_PATHS) throw new Error('A drawing must contain paths or point text.');
  const paths=doc.paths.map((raw,index):VectorPath=>{
    try{
      const p=record(raw);
      if(typeof p.closed!=='boolean'||!Array.isArray(p.nodes)||p.nodes.length<(p.closed?3:2)||p.nodes.length>MAX_VECTOR_PATH_NODES) throw new Error('Invalid path length.');
      const paintStack=p.paintStack===undefined?undefined:validateVectorPaintStack(p.paintStack);
      const gradient=!paintStack&&p.closed&&p.gradient!==undefined?validateVectorGradient(p.gradient):undefined;
      const strokeStyle=paintStack||p.strokeStyle===undefined?undefined:validateVectorStroke(p.strokeStyle);
      const appearance=validateVectorPathAppearance(p.appearance);
      const shadow=validateVectorShadow(p.shadow);
      const glow=validateVectorGlow(p.glow);
      const innerShadow=validateVectorInnerShadow(p.innerShadow);
      const cornerRadius=validateVectorCornerRadius(p.cornerRadius);
      if(cornerRadius!==undefined&&p.contours!==undefined)throw new Error('Live corner rounding does not support compound paths.');
      if(p.fillRule!==undefined&&p.fillRule!=='evenodd'&&p.fillRule!=='nonzero')throw new Error('Invalid path fill rule.');
      let contours:VectorNode[][]|undefined;
      if(p.contours!==undefined){
       if(!p.closed||!Array.isArray(p.contours)||p.contours.length<1||p.contours.length>=MAX_VECTOR_CONTOURS)
        throw new Error('A compound path needs 2–8 closed contours.');
       let total=p.nodes.length;
       contours=p.contours.map(nodes=>{
        if(!Array.isArray(nodes)||nodes.length<3||nodes.length>MAX_VECTOR_PATH_NODES)throw new Error('Invalid closed contour length.');
        total+=nodes.length;
        return nodes.map(readNode);
       });
       if(total>MAX_VECTOR_COMPOUND_NODES)throw new Error('Compound path has too many editable anchors.');
      }
      const parsed:VectorPath={...readPathOutlineFields(p),name:name(p.name),closed:p.closed,gradient,...(strokeStyle?{strokeStyle}:{}),fill:!paintStack&&p.closed?paint(p.fill):'none',
        stroke:paintStack?'none':paint(p.stroke),width:paintStack?0:number(p.width,0,80),nodes:p.nodes.map(readNode),...(contours?{contours}:{}),
        ...(p.fillRule?{fillRule:p.fillRule}:{}),...(appearance?{appearance}:{}),...(shadow?{shadow}:{}),...(glow?{glow}:{}),...(paintStack?{paintStack}:{}),...(innerShadow?{innerShadow}:{}),...(cornerRadius===undefined?{}:{cornerRadius})};
      if(p.liveCompound!==undefined)parsed.liveCompound=checkLiveCompoundPath(parsed,p.liveCompound);
      return parsed;
    }catch(error){
      if(reportPath)throw new VectorCompositionError('geometry','A path contains invalid vector geometry or paint.',index+1);
      throw error;
    }
  });
  const clips=validateVectorClips(doc.clips,paths);
  const groups=validateVectorGroups(paths,doc.groups);
  const artboards=validateVectorArtboards(doc.artboards);
  return {title:name(doc.title),...(doc.description===undefined?{}:{description:vectorMetadataText(doc.description,VECTOR_DESCRIPTION_MAX,'description')}),
   paths,...(clips?{clips}:{}),...(groups?{groups}:{}),...(texts?.length?{texts}:{}),...(artboards?{artboards}:{})};
}

function contourData(nodes:VectorNode[],closed:boolean):string {
  if (!nodes.length) return '';
  const first=nodes[0];
  let d=`M ${first.x} ${first.y}`;
  for(let i=1;i<nodes.length+Number(closed);i++){
    const a=nodes[i-1], b=nodes[i%nodes.length];
    d+=a.out||b.in?` C ${(a.out??[a.x,a.y]).join(' ')} ${(b.in??[b.x,b.y]).join(' ')} ${b.x} ${b.y}`:` L ${b.x} ${b.y}`;
  }
  return d+(closed?' Z':'');
}

export function pathData(path:VectorPath):string {
 const rounded=vectorRoundedPathData(path);
 if(rounded)return rounded;
 const first=contourData(path.nodes,path.closed);
 return path.contours?.length?[first,...path.contours.map(nodes=>contourData(nodes,true))].join(' '):first;
}
const fillRuleAttribute=(p:VectorPath)=>p.fillRule?' fill-rule="'+p.fillRule+'"':'';
export function vectorSvg(graphic:VectorGraphic):string {
  const doc=validateVectorGraphic(graphic);
  const visible=visibleOutlineRows(doc.paths);
  const visibleIndices=new Set(visible.map(({index})=>index));
  const visibleClips=doc.clips?.filter(clip=>visibleIndices.has(clip.target));
  const plan=vectorClipPlan({...doc,clips:visibleClips},'forge',pathData,true);
  const clipSources=new Set(visibleClips?.map(c=>c.source));
  // An implicit, geometry-only stencil needs only its definition. Keep authored
  // source paint, explicit opacity hiding, or native path identity editable.
  const exported=visible.filter(({path,index})=>!clipSources.has(index)||visibleVectorPaint(path)||
   path.appearance?.opacity===0||path.pathId!==undefined||path.paintStack!==undefined);
  const emittedSourceIds=new Set(exported.filter(({index})=>clipSources.has(index)).map(({index})=>vectorNativeClipSourceId(index)));
  for(const definition of plan.definitions)if(definition.sourceRef&&!emittedSourceIds.has(definition.sourceRef))delete definition.sourceRef;
  const defs=exported.map(({path:p,index:i})=>(p.gradient?vectorSvgPortableGradient(p.gradient,`g${i}`):'')+vectorPathEffectSvg(p,`effect-${i}`)).join('')+vectorClipDefsSvg(plan);
  const clipAttribute=(i:number)=>plan.references[i]?' clip-path="'+plan.references[i]+'"':'';
  const sourceId=(i:number)=>clipSources.has(i)?' id="'+vectorNativeClipSourceId(i)+'"':'';
  const title=(text:string)=>'<title>'+vectorEncodeSvgText(text,VECTOR_TITLE_MAX,'title')+'</title>';
  const description=doc.description===undefined?'':'<desc>'+vectorEncodeSvgText(doc.description,VECTOR_DESCRIPTION_MAX,'description')+'</desc>';
  const isolate=exported.some(({path:p,index:i})=>p.appearance?.blendMode!==undefined&&!(clipSources.has(i)&&p.appearance.opacity===0));
  const groupMetadata=encodeNativeSvgGroups(doc,exported.map(({path})=>path));
  const paths=exported.map(({path:p,index:i})=>{
   const hiddenMask=clipSources.has(i)&&p.appearance?.opacity===0;
   const source=clipSources.has(i)?vectorNativeClipSourceId(i):undefined;
   const target=plan.references[i]?.slice(5,-1);
   const pattern=p.paintStack?.some(entry=>entry.kind==='pattern')??false;
   const effect=vectorPathEffect(p,`effect-${i}`);
   if(p.paintStack&&(!pattern||p.cornerRadius===undefined)&&(!p.appearance||hiddenMask)&&!effect){
    const descriptor={id:`g${i}-stack`,d:pathData(p),closed:p.closed,name:p.name,paints:p.paintStack,
     sourceId:source,clipId:target,pathId:groupMetadata.pathId(p.pathId),rule:p.fillRule,hidden:hiddenMask?p.appearance:undefined};
    if(!pattern)return vectorSvgNativeClipStack(descriptor);
    const portable=vectorSvgNativeClipStack(descriptor,'fallback');
    if(portable!==undefined)return portable;
   }
   const patternMarker=pattern?' data-kinocraft-uneditable-paint="pattern"':'';
   const paint=p.paintStack?'<g'+sourceId(i)+clipAttribute(i)+(hiddenMask?' opacity="0"':'')+patternMarker+'>'+title(p.name)+vectorPaintStackSvg(p.paintStack,p.closed,`g${i}-stack`,pathData(p),p.fillRule,p.nodes[0])+'</g>':`<path${sourceId(i)} d="${pathData(p)}" fill="${p.gradient?`url(#g${i})`:p.fill}" ${vectorStrokeAttributes(p)}${fillRuleAttribute(p)}${clipAttribute(i)}${hiddenMask?hiddenNativeClipAttributes(p.appearance):''}${groupMetadata.pathAttribute(p.pathId)}>${title(p.name)}</path>`;
   const visual=effect?`<g filter="${effect.filter}">${paint}</g>`:paint;
   return p.appearance&&!hiddenMask?`<g${vectorPathAppearanceAttributes(p.appearance)}>${visual}</g>`:visual;
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000"'+groupMetadata.rootAttribute+'>'+
   title(doc.title)+description+'<defs>'+defs+'</defs>'+
   (isolate?'<g'+VECTOR_BLEND_ISOLATION_ATTRIBUTES+'>'+paths+'</g>':paths)+(doc.texts??[]).map(vectorPointTextSvg).join('')+'</svg>';
}

export const vectorDataUrl = (graphic:VectorGraphic) => 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vectorSvg(graphic));

export function moveVectorPoint(graphic:VectorGraphic, p:number, i:number, kind:'node'|'in'|'out', x:number,y:number,contour=0):VectorGraphic {
  return {...graphic,paths:graphic.paths.map((path,pi)=>pi!==p?path:replaceVectorContour(path,contour,(vectorContours(path)[contour]??[]).map((node,ni)=>{
    if(ni!==i)return node;
    if(kind!=='node')return {...node,[kind]:[Math.max(-1000,Math.min(2000,x)),Math.max(-1000,Math.min(2000,y))]};
    const nx=Math.max(0,Math.min(1000,x)),ny=Math.max(0,Math.min(1000,y));
    const shift=(pt?:[number,number]):[number,number]|undefined => pt&&[Math.max(-1000,Math.min(2000,pt[0]+nx-node.x)),Math.max(-1000,Math.min(2000,pt[1]+ny-node.y))];
    return {x:nx,y:ny,in:shift(node.in),out:shift(node.out)};
  })))};
}

export const VECTOR_SYSTEM_PROMPT = `Draw an original professional vector illustration from the user's description. Return JSON only: a title and paths as defined by the supplied response schema. Draw on 1000x1000. Each path is an independent editable part. Nodes are anchors; in/out are absolute cubic handles. Paths are ordered back to front. Use a coherent limited palette, balanced whitespace, intentional highlights, gradients and shadows, and distinct geometry specific to the request. No text, SVG markup, images, URLs, or templates. Keep anchors in frame and leave margins; at most 512 paths and 320 nodes per contour. Do not describe the picture; draw it using the coordinates.`;
const VECTOR_COMPOUND_GENERATION_PROMPT = `For an actual hole, ring, cutout, or opening that must stay transparent, use one closed compound path: put the outer loop in nodes and each inner loop in the contours array, with fillRule:"evenodd". Put each inner loop wholly inside its outer loop; do not simulate transparency with a white or background-colored cover. Use a simple path when no opening is needed. A compound path allows 2–8 closed contours total and at most 240 anchors combined. For editable shading, optionally use gradient {kind:"linear",angle,stops:[{offset,color,opacity?}]} with 2–12 stops and offsets from 0 to 1, or a legacy two-color gradient {from,to,angle}. When the design calls for rounded volume, a localized highlight or a vignette, use an editable radial gradient {kind:"radial",centerX,centerY,radius,stops}: center coordinates are percentages from 0 to 100 within the painted shape, and radius is 1 to 200 percent. Prefer directional linear shading for flat surfaces; the style or description can call for no gradient at all.`;
const VECTOR_APPEARANCE_GENERATION_PROMPT = `Honor explicitly requested colors, geometry, parts, quantities and spatial relationships before decorative styling. Use native editable appearance only when it helps fulfill the brief: strokeStyle controls cap, join, dash, dashOffset, miterLimit and stroke opacity; appearance controls whole-path opacity and blendMode. For a solid shape with straight edges, cornerRadius gives live editable rounded corners; do not use it on open, compound or already curved paths. Use shadow, innerShadow and glow for requested lighting instead of extra blurred or raster shapes. For complex surface treatments use paintStack, ordered back to front: one to six native fill, gradient, pattern or stroke paints on the same geometry. With paintStack set base fill and stroke to "none", width to 0, and omit legacy gradient and strokeStyle. Patterns support stripes, dots and grid. Open paths may only use stroke paints, never fills or gradients. Do not add effects that conflict with clean line art or the supplied design. Keep each requested meaningful object independently editable.`;

const finiteNumber=(minimum:number,maximum:number)=>({type:'number',minimum,maximum});
const vectorName={type:'string',minLength:1,maxLength:100};
const hexPaint={type:'string',pattern:'^#[0-9a-fA-F]{6}$'};
const strokePaint={type:'string',pattern:'^(#[0-9a-fA-F]{6}|none)$'};
const handle={type:'array',items:finiteNumber(-1000,2000),minItems:2,maxItems:2};
const anchorSchema={
  type:'object',additionalProperties:false,required:['x','y'],
  properties:{x:finiteNumber(0,1000),y:finiteNumber(0,1000),in:handle,out:handle},
};
const simpleGradient={
  type:'object',additionalProperties:false,required:['from','to','angle'],
  properties:{from:hexPaint,to:hexPaint,angle:finiteNumber(0,360)},
};
const generatedGradientStops={type:'array',minItems:2,maxItems:MAX_GRADIENT_STOPS,items:{
  type:'object',additionalProperties:false,required:['offset','color'],
  properties:{offset:finiteNumber(0,1),color:hexPaint,opacity:finiteNumber(0,1)},
}};
const linearGradient={
  type:'object',additionalProperties:false,required:['kind','angle','stops'],
  properties:{kind:{type:'string',enum:['linear']},angle:finiteNumber(0,360),stops:generatedGradientStops},
};
const radialGradient={
  type:'object',additionalProperties:false,required:['kind','centerX','centerY','radius','stops'],
  properties:{kind:{type:'string',enum:['radial']},centerX:finiteNumber(0,100),centerY:finiteNumber(0,100),
    radius:finiteNumber(1,200),stops:generatedGradientStops},
};
const fullGradient={anyOf:[simpleGradient,linearGradient,radialGradient]};
const strokeStyleSchema={type:'object',additionalProperties:false,properties:{
  cap:{type:'string',enum:VECTOR_STROKE_CAPS},join:{type:'string',enum:VECTOR_STROKE_JOINS},
  dash:{type:'array',minItems:1,maxItems:MAX_DASH_VALUES,items:finiteNumber(0,400)},
  dashOffset:finiteNumber(-1200,1200),miterLimit:finiteNumber(1,25),opacity:finiteNumber(0,1),
}};
const appearanceSchema={type:'object',additionalProperties:false,properties:{
  opacity:finiteNumber(0,1),blendMode:{type:'string',enum:VECTOR_BLEND_MODES},
}};
const shadowSchema={type:'object',additionalProperties:false,required:['color','offsetX','offsetY','blur','opacity'],properties:{
  color:hexPaint,offsetX:finiteNumber(-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET),offsetY:finiteNumber(-MAX_VECTOR_SHADOW_OFFSET,MAX_VECTOR_SHADOW_OFFSET),
  blur:finiteNumber(0,MAX_VECTOR_SHADOW_BLUR),opacity:finiteNumber(0,1),
}};
const glowSchema={type:'object',additionalProperties:false,required:['mode','color','radius','opacity'],properties:{
  mode:{type:'string',enum:['inner','outer']},color:hexPaint,radius:finiteNumber(0,MAX_VECTOR_GLOW_RADIUS),opacity:finiteNumber(0,1),
}};
const patternSchema={type:'object',additionalProperties:false,required:['type','size','angle','weight','foreground','background'],properties:{
  type:{type:'string',enum:VECTOR_PATTERN_TYPES},size:finiteNumber(12,240),angle:finiteNumber(0,360),
  weight:finiteNumber(5,95),foreground:hexPaint,background:strokePaint,
}};
const paintEntry=(kind:string,required:string[],properties:object)=>({
  type:'object',additionalProperties:false,required:['kind',...required],properties:{kind:{type:'string',enum:[kind]},...properties},
});
const paintStackSchema={type:'array',minItems:1,maxItems:MAX_VECTOR_PAINTS,items:{anyOf:[
  paintEntry('fill',['color'],{color:hexPaint,opacity:finiteNumber(0,1)}),
  paintEntry('gradient',['gradient'],{gradient:fullGradient,opacity:finiteNumber(0,1)}),
  paintEntry('pattern',['pattern'],{pattern:patternSchema,opacity:finiteNumber(0,1)}),
  paintEntry('stroke',['stroke','width'],{stroke:hexPaint,width:finiteNumber(0,80),strokeStyle:strokeStyleSchema}),
]}};
const advancedAppearanceProperties={
  strokeStyle:strokeStyleSchema,appearance:appearanceSchema,shadow:shadowSchema,innerShadow:shadowSchema,
  glow:glowSchema,cornerRadius:finiteNumber(0,MAX_VECTOR_CORNER_RADIUS),paintStack:paintStackSchema,
};
const basePathProperties={
  name:vectorName,closed:{type:'boolean'},fill:strokePaint,stroke:strokePaint,width:finiteNumber(0,80),
  gradient:simpleGradient,nodes:{type:'array',minItems:2,maxItems:220,items:anchorSchema},
};
const vectorOutput=(pathProperties:object,maxPaths:number)=>({
  type:'object',additionalProperties:false,required:['title','paths'],properties:{
    title:vectorName,paths:{type:'array',minItems:1,maxItems:maxPaths,items:{
      type:'object',additionalProperties:false,required:['name','closed','nodes','fill','stroke','width'],
      properties:pathProperties,
    }},
  },
});
export const VECTOR_OUTPUT_SCHEMA=vectorOutput({
  ...basePathProperties,
  ...advancedAppearanceProperties,
  fillRule:{type:'string',enum:['evenodd','nonzero']},
  contours:{type:'array',minItems:1,maxItems:MAX_VECTOR_CONTOURS-1,items:{...basePathProperties.nodes,minItems:3}},
  gradient:fullGradient,
},MAX_VECTOR_PATHS);
const SINGLE_VECTOR_REVISION_SCHEMA=vectorOutput(basePathProperties,1);
const SINGLE_VECTOR_REDRAW_SCHEMA=vectorOutput({...basePathProperties,...advancedAppearanceProperties,gradient:fullGradient},1);

export function readGeneratedDrawing(raw:unknown,minimumSpan=18):VectorGraphic{
  if(typeof raw!=='string'||raw.length>250000)throw new VectorCompositionError('format','Return one bounded JSON drawing.');
  let value:unknown,doc:VectorGraphic;
  try{value=JSON.parse(raw);}catch{throw new VectorCompositionError('format','Return one valid JSON drawing.');}
  try{doc=validateDrawing(value,true);}catch(error){
    if(error instanceof VectorCompositionError)throw error;
    throw new VectorCompositionError('geometry','The drawing contains invalid vector geometry or paint.');
  }
  // A valid manual document may contain legacy presentation fields that are ignored,
  // but a generated answer must never silently drop requested native appearances.
  const rawPaths=(value as {paths:Record<string,unknown>[]}).paths;
  for(const [index,path] of doc.paths.entries()){
    const rawPath=rawPaths[index];
    if((rawPath.gradient!==undefined&&!path.closed)||
      (path.cornerRadius!==undefined&&!supportsVectorCornerRadius(path))||
      (path.paintStack&&(rawPath.fill!=='none'||rawPath.stroke!=='none'||rawPath.width!==0||
        rawPath.gradient!==undefined||rawPath.strokeStyle!==undefined||
        (!path.closed&&path.paintStack.some(paint=>paint.kind!=='stroke')))))
      throw new VectorCompositionError('geometry','A path contains incompatible vector appearance fields.',index+1);
  }
  assertGeneratedArtwork(doc,minimumSpan);
  return doc;
}

export type VectorRevisionMode='shape'|'redraw';
type VectorRevision={graphic:VectorGraphic; index:number; mode?:VectorRevisionMode};

export function replaceVectorPath(document:VectorGraphic,index:number,output:VectorGraphic,mode:VectorRevisionMode='redraw'):VectorGraphic {
  const original=document.paths[index];
  if(!Number.isInteger(index)||!original||output.paths.length!==1) throw new Error('A revision must replace exactly the selected path.');
  const replacement=stripPathOutline(validateVectorGraphic(output).paths[0]);
  if(mode==='shape'){
    if(replacement.closed!==original.closed||original.contours||replacement.contours)
      throw new VectorCompositionError('revisionShape','Shape-only revision must keep the selected path open or closed as it was, as one contour.');
    const changed={...original,nodes:replacement.nodes};
    // The temporary paint used to validate a response may show geometry that
    // the actual retained paint cannot render (for example a stroked line).
    const painted=(path:VectorPath)=>generatedArtworkFootprint({title:document.title,paths:[path]});
    if(painted(original)&&!painted(changed))
      throw new VectorCompositionError('revisionPaint','The changed geometry would leave the original paint invisible.');
    return {...document,paths:document.paths.map((path,i)=>i===index?changed:path)};
  }
  // Geometry/paint come from the model; identity and visibility belong to the edited document.
  const {pathId,hidden,locked,name}=original;
  const changed={...replacement,name,...(pathId!==undefined?{pathId}:{}),
    ...(hidden!==undefined?{hidden}:{}),...(locked!==undefined?{locked}:{})};
  return {...document,paths:document.paths.map((path,i)=>i===index?changed:path)};
}

export type VectorGenerationPhase='connecting'|'drawing'|'validating'|'correcting';

// Chrome 142+ Local Network Access: a public HTTPS page fetching
// loopback must declare it, or Chrome can block the call outright
// instead of showing the one-time Allow prompt — the same shared
// Qwen the PulseCut path (qwenModel.ts) already declares for.
// Without this the illustration path fails on her machine even
// with Ollama running, the model pulled and OLLAMA_ORIGINS set.
const LOOPBACK={targetAddressSpace:'loopback'} as unknown as RequestInit;
const localModelListError='Local Ollama did not return a readable model list. Check that Ollama is running on port 11434.';
const localModelDrawingError='Local Ollama did not return a readable drawing response. No artwork was changed.';

async function readLocalModelResponse(response:Response,signal:AbortSignal,message:string):Promise<Record<string,unknown>>{
  let value:unknown;
  try{value=await response.json();}
  catch{signal.throwIfAborted();throw new Error(message);}
  signal.throwIfAborted();
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(message);
  return value as Record<string,unknown>;
}


export async function generateVectorGraphic(prompt:string, model:string, signal:AbortSignal, revision?:VectorRevision,
  designBrief?:VectorDesignBrief, onPhase?:(phase:VectorGenerationPhase)=>void):Promise<VectorGraphic>{
  const publish=(phase:VectorGenerationPhase)=>{
    signal.throwIfAborted();
    onPhase?.(phase);
    signal.throwIfAborted();
  };
  if(!prompt.trim()||prompt.length>3000||!model.trim()||model.length>120) throw new Error('Enter a drawing description and the name of an installed local model.');
  const normalized=model.trim();
  if (!/^[a-z0-9][a-z0-9_./:-]*$/i.test(normalized) || /(?:^|[/:_-])cloud(?:$|[/:_-])/i.test(normalized)) {
    throw new Error('Choose an installed offline model, not an Ollama cloud model.');
  }
  publish('connecting');
  const installed=await fetch('http://localhost:11434/api/tags',{
    credentials:'omit',redirect:'error',...LOOPBACK,signal,
  }).catch((e:unknown)=>{
    if(signal.aborted) throw e;
    throw new Error('Start local Ollama and allow this app origin in OLLAMA_ORIGINS. No cloud service was used.');
  });
  if(!installed.ok) throw new Error('Could not list local Ollama models.');
  const list=await readLocalModelResponse(installed,signal,localModelListError);
  if(!Array.isArray(list.models))throw new Error(localModelListError);
  const exact=normalized.split('/').at(-1)?.includes(':')?normalized:normalized+':latest';
  const local=Array.isArray(list.models)?list.models.find(m=>m?.name===exact):undefined;
  if(!local || typeof local.size!=='number' || !Number.isFinite(local.size) || local.size<10000000 || local.remote_model || local.remote_host){
    throw new Error('Install the model weights on this computer first. Cloud models are not used.');
  }
  const target=revision?.graphic.paths[revision.index];
  if(revision&&(!Number.isInteger(revision.index)||!target))throw new Error('Select a path to revise.');
  const layoutConstraints=!revision&&designBrief?'\n'+vectorDesignBriefInstruction(designBrief):'';
  const context=target&&revision?JSON.stringify({
    instruction:prompt.trim(),
    selectedPath:target,
    neighbors:revision.graphic.paths.flatMap((p,i)=>i===revision.index?[]:[{
      name:p.name, position:i<revision.index?'behind':'in front',
      bounds:[Math.min(...p.nodes.map(n=>n.x)),Math.min(...p.nodes.map(n=>n.y)),Math.max(...p.nodes.map(n=>n.x)),Math.max(...p.nodes.map(n=>n.y))],
    }]),
  }):prompt.trim();
  let correction="";
  for(let attempt=0;attempt<2;attempt++){
    publish(attempt===0?'drawing':'correcting');
    const response=await fetch('http://localhost:11434/api/chat',{method:'POST',credentials:'omit',redirect:'error',...LOOPBACK,signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({
      model:exact,format:target?(revision?.mode==='shape'?SINGLE_VECTOR_REVISION_SCHEMA:SINGLE_VECTOR_REDRAW_SCHEMA):VECTOR_OUTPUT_SCHEMA,stream:false,options:{temperature:attempt ? .15 : .35,num_predict:target?3200:8000},
      messages:[{role:'system',content:VECTOR_SYSTEM_PROMPT+
        (target?'\nRevise ONLY the selected path supplied in the user data. Return exactly one path. Keep unaffected connections, placement and style unless the instruction explicitly requests a change. Neighbors are context only; never redraw or emit them. Return a single, simple path; do not add contours.':'\n'+VECTOR_COMPOUND_GENERATION_PROMPT+'\n'+VECTOR_COMPOSITION_BRIEF)+
        (target&&revision?.mode==='shape'?'\nShape-only mode: change anchors and handles only. Keep exactly one contour and keep the selected path open or closed as supplied. The editor will retain its existing paint, effects and layer metadata. Return valid temporary visible paint to validate the replacement geometry.':'\n'+VECTOR_APPEARANCE_GENERATION_PROMPT)+
        layoutConstraints+
        (correction?'\nCorrection for this retry: '+correction:'')},{role:'user',content:context}],
    })}).catch((e:unknown)=>{
      if(signal.aborted) throw e;
      throw new Error('KinoCraft could not reach local Ollama. Start it and allow this app origin in OLLAMA_ORIGINS. No cloud service was used.');
    });
    if(!response.ok) throw new Error('Local model request failed (HTTP '+response.status+'). Check the installed model name.');
    const result=await readLocalModelResponse(response,signal,localModelDrawingError);
    if(!result.message||typeof result.message!=='object'||Array.isArray(result.message))throw new Error(localModelDrawingError);
    const {content}=result.message as Record<string,unknown>;
    publish('validating');
    try {
      const output=readGeneratedDrawing(content,revision?.index===undefined?18:.01);
      if(revision&&(output.paths.length!==1||output.paths[0].contours))throw new VectorCompositionError('revision','A revision must replace exactly the selected path.');
      return revision ? replaceVectorPath(revision.graphic,revision.index,output,revision.mode) : output;
    } catch(error) {
      correction=vectorCompositionRetry(error);
      if(attempt){
        if(error instanceof VectorCompositionError&&error.code==='revisionShape')throw new Error(
          'The revision still changed whether the path was open or closed, or added a contour. No artwork was changed.');
        if(error instanceof VectorCompositionError&&error.code==='revisionPaint')throw new Error(
          'The revised shape would make the original paint invisible. No artwork was changed.');
        const pathNumber=error instanceof VectorCompositionError?error.pathNumber:undefined;
        if(pathNumber!==undefined)throw new Error(`The response still has invalid geometry or paint in path ${pathNumber}. No artwork was changed.`);
        throw new Error('The model did not return a visible, editable drawing. Try a more specific description or another installed model.');
      }
    }
  }
  throw new Error('No drawing returned.');
}

type XY=[number,number];
const lerpPoint=(a:XY,b:XY,t:number):XY=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

/** Insert an anchor by splitting a segment without changing the visible curve. */
export function splitVectorSegment(path:VectorPath, index:number, t=.5, contour=0):VectorPath{
  const nodes=vectorContours(path)[contour],closed=contour>0||path.closed;
  if(!nodes||(path.contours&&vectorContours(path).reduce((n,c)=>n+c.length,0)>=MAX_VECTOR_COMPOUND_NODES))return path;
  if(!Number.isInteger(index)||index<0||index>=nodes.length-Number(!closed)||nodes.length>=220||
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
  return replaceVectorContour(path,contour,result);
}

export function moveVectorPath(graphic:VectorGraphic,index:number,direction:-1|1):VectorGraphic{
  const dest=index+direction;
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length||dest<0||dest>=graphic.paths.length)return graphic;
  const order=graphic.paths.map((_,i)=>i);
  [order[dest],order[index]]=[order[index],order[dest]];
  return remapVectorClips(graphic,order);
}

// Branch-preserved illustration/document model (vectorDocument.ts), exposed through
// Vector Forge so the engine registry entry point and existing imports keep working
// alongside the node-based VectorGraphic model above. Neither model replaces the other.
import { createIllustration as createDocumentIllustration } from './vectorDocument';
export const createIllustration = createDocumentIllustration;
export {
  createProceduralIllustration,
  drawVector,
  importVectorSvg,
  newVector,
  validateVector,
  vectorUrl,
  ILLUSTRATIONS,
  ILLUSTRATION_CATEGORIES,
  ILLUSTRATION_PALETTES,
  PROCEDURAL_ILLUSTRATIONS,
  VECTOR_SHAPES,
} from './vectorDocument';
export type { IllustrationCategory, IllustrationPalette, VectorDocument } from './vectorDocument';
