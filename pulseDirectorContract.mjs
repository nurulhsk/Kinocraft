// Data-only director contract. No HTML, JavaScript or remote asset URLs are executed.
export const compositionSchema = {type:'object',properties:{background:{type:'string'},camera:{type:'object',properties:{fromX:{type:'number'},fromY:{type:'number'},fromZoom:{type:'number'},toX:{type:'number'},toY:{type:'number'},toZoom:{type:'number'}}},grade:{type:'object',properties:{exposure:{type:'number'},contrast:{type:'number'},saturation:{type:'number'},warmth:{type:'number'}}},layers:{type:'array',items:{type:'object',properties:{label:{type:'string'},kind:{type:'string',enum:['vector','text','media']},x:{type:'number'},y:{type:'number'},width:{type:'number'},height:{type:'number'},color:{type:'string'},text:{type:'string'},mediaId:{type:'string'},fontSize:{type:'number'},viewBox:{type:'array',items:{type:'number'}},paths:{type:'array',items:{type:'object',properties:{d:{type:'string'},fill:{type:'string'},stroke:{type:'string'},strokeWidth:{type:'number'},opacity:{type:'number'}},required:['d','fill','stroke','strokeWidth','opacity']}},motion:{type:'array',items:{type:'object',properties:{property:{type:'string',enum:['x','y','scale','rotation','opacity']},at:{type:'number'},value:{type:'number'}},required:['property','at','value']}}},required:['label','kind','x','y','width','height','color']}}},required:['background','layers']};
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const paint=v=>v==='none'||hex(v);
// Match the actual motion renderer; offscreen entry/exit is intentional.
const motionLimits={x:[-200,200],y:[-200,200],scale:[0.01,8],rotation:[-3600,3600],opacity:[0,1]};
const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())&&Number.isFinite(Number(v))?Number(v):null;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function repairDirectorMotion(raw){
 const warnings=[];
 if(!Array.isArray(raw?.scenes))return warnings;
 for(const scene of raw.scenes){if(!Array.isArray(scene?.composition?.layers))continue;
  for(const [i,l] of scene.composition.layers.entries()){
   if(!l||l.motion===undefined)continue;
   const prefix=`Scene ${scene.sceneIndex+1}, layer ${i+1}`;
   if(!Array.isArray(l.motion)){delete l.motion;warnings.push(`${prefix}: ignored malformed motion list`);continue;}
   const keys=new Map();let corrected=0;
   for(const k of l.motion.slice(0,200)){
    if(!k||typeof k.property!=='string'){corrected++;continue;}
    const p=k.property.trim().toLowerCase();const property=({translatex:'x',translatey:'y',positionx:'x',positiony:'y',rotate:'rotation',alpha:'opacity'})[p]??p;
    if(!Object.hasOwn(motionLimits,property)){corrected++;continue;}
    let at=numeric(k.at),value=numeric(k.value);
    if(at===null&&typeof k.at==='string'&&/^\s*\d+(?:\.\d+)?%\s*$/.test(k.at))at=parseFloat(k.at)/100;
    if(value===null&&property==='opacity'&&typeof k.value==='string'&&/^\s*\d+(?:\.\d+)?%\s*$/.test(k.value))value=parseFloat(k.value)/100;
    if(at===null||value===null){corrected++;continue;}
    const clean={property,at:clamp(at,0,1),value:clamp(value,...motionLimits[property])};
    const id=`${property}:${clean.at}`;
    if(k.property!==clean.property||k.at!==clean.at||k.value!==clean.value||keys.has(id))corrected++;
    keys.set(id,clean);
   }
   const ordered=[...keys.values()].sort((a,b)=>a.at-b.at);
   // Keep endpoints for each property when reducing excessive keys.
   const keep=new Set();for(const p of Object.keys(motionLimits)){const track=ordered.filter(k=>k.property===p);if(track.length){keep.add(track[0]);keep.add(track[track.length-1]);}}
   for(const k of ordered)if(keep.size<30)keep.add(k);
   l.motion=ordered.filter(k=>keep.has(k));
   if(corrected||l.motion.length!==keys.size||l.motion.length===0||l.motion.length<ordered.length)warnings.push(`${prefix}: normalized motion keys; ${l.motion.length} retained`);
  }
 }
 return warnings;
}
// Repair optional artwork labels only; never modify narration or locked captions.
export function repairDirectorText(raw){
 const warnings=[];
 if(!Array.isArray(raw?.scenes))return warnings;
 for(const scene of raw.scenes){
  const layers=scene?.composition?.layers;if(!Array.isArray(layers))continue;
  scene.composition.layers=layers.filter((l,i)=>{
   if(l?.kind!=='text')return true;
   const prefix=`Scene ${scene.sceneIndex+1}, text layer ${i+1}`;
   let text=l.text;
   if(typeof text==='number'&&Number.isFinite(text))text=String(text);
   if(typeof text!=='string'&&typeof l.content==='string')text=l.content;
   if(typeof text!=='string'||!text.trim()){warnings.push(`${prefix}: omitted empty or malformed optional label`);return false;}
   text=text.trim();
   if(text.length>180){let cut=text.slice(0,179);if(/[\uD800-\uDBFF]$/.test(cut))cut=cut.slice(0,-1);text=cut.trimEnd()+'…';}
   let size=numeric(l.fontSize);
   if(size===null&&typeof l.fontSize==='string'&&/^\s*\d+(?:\.\d+)?px\s*$/i.test(l.fontSize))size=parseFloat(l.fontSize);
   size=clamp(size??20,12,96);
   if(text!==l.text||size!==l.fontSize)warnings.push(`${prefix}: normalized label text or font size`);
   l.text=text;l.fontSize=size;return true;
  });
 }
 return warnings;
}
export function validateComposition(c, mediaIds=[]){
 if(!c||!hex(c.background)||!Array.isArray(c.layers)||c.layers.length<1||c.layers.length>24)throw Error('Invalid composition background or layer count');
 let visual=false;
 for(const l of c.layers){
  if(!l||typeof l.label!=='string'||l.label.length>100||!['vector','text','media'].includes(l.kind)||!num(l.x,0,100)||!num(l.y,0,100)||!num(l.width,1,100)||!num(l.height,1,100)||l.x+l.width>100.001||l.y+l.height>100.001||!hex(l.color))throw Error('Invalid layer bounds or color');
  if(l.kind==='text'&&(typeof l.text!=='string'||!l.text.trim()||l.text.length>180||!num(l.fontSize,12,96)))throw Error('Invalid text layer');
  if(l.kind==='media'){if(!mediaIds.includes(l.mediaId))throw Error('Unknown media asset');visual=true;}
  if(l.kind==='vector'){
   if(l.viewBox!==undefined&&(!Array.isArray(l.viewBox)||l.viewBox.length!==4||!l.viewBox.every(v=>num(v,-10000,10000))||l.viewBox[2]<=0||l.viewBox[3]<=0))throw Error('Invalid vector viewBox');
   if(!Array.isArray(l.paths)||l.paths.length<1||l.paths.length>50)throw Error('Invalid vector path count');
   for(const p of l.paths){if(!p||typeof p.d!=='string'||p.d.length>4000||!/^\s*[Mm][\d\s.,+eE\-MmLlHhVvCcSsQqTtAaZz]+$/.test(p.d)||!paint(p.fill)||!paint(p.stroke)||!num(p.strokeWidth,0,30)||!num(p.opacity,0,1))throw Error('Invalid vector geometry');if(p.opacity>0&&(p.fill!=='none'||(p.stroke!=='none'&&p.strokeWidth>0)))visual=true;}
  }
  if(l.motion!==undefined){if(!Array.isArray(l.motion)||l.motion.length>30)throw Error('Invalid motion count');const limits=motionLimits;for(const k of l.motion){if(!k||!Object.hasOwn(limits,k.property)||!num(k.at,0,1)||!num(k.value,...limits[k.property]))throw Error('Invalid motion key');}}
 }
 if(!visual)throw Error('Composition needs a visible illustration or media');
 if(c.camera!==undefined){const v=c.camera;if(!v||!['fromX','fromY','toX','toY'].every(k=>num(v[k],0,100))||!['fromZoom','toZoom'].every(k=>num(v[k],1,2)))throw Error('Invalid camera direction');}
 if(c.grade!==undefined){const v=c.grade;if(!v||!num(v.exposure,-1,1)||!num(v.contrast,50,150)||!num(v.saturation,0,200)||!num(v.warmth,-100,100))throw Error('Invalid color grade');}
 const text=c.layers.filter(l=>l.kind==='text');for(let i=0;i<text.length;i++)for(let j=i+1;j<text.length;j++){const a=text[i],b=text[j];if(a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height)throw Error('Overlapping text bounds; redesign these text layers');}
 return c;
}
export function validateDirectorResponse(raw,segments,mediaIds,schema){
 if(!raw||typeof raw.creativeSummary!=='string'||!Array.isArray(raw.mediaSummaries)||!Array.isArray(raw.scenes)||raw.scenes.length!==segments.length)throw Error('Director output: incomplete scene plan');
 const seen=new Set();
 for(const s of raw.scenes){if(!s||!Number.isInteger(s.sceneIndex)||s.sceneIndex<0||s.sceneIndex>=segments.length||seen.has(s.sceneIndex))throw Error('Director output: invalid scene index');seen.add(s.sceneIndex);
  for(const k of schema.required){const spec=schema.properties[k];if(spec.type==='string'&&(typeof s[k]!=='string'||(spec.enum&&!spec.enum.includes(s[k]))))throw Error('Director output: invalid scene '+k);}
  if(s.visualSource==='uploaded-media'&&!mediaIds.includes(s.matchedMediaId))throw Error('Director output: invalid media selection');
  if(s.composition===undefined)throw Error('Director output: original composition missing');
  if(s.composition!==undefined){try{validateComposition(s.composition,mediaIds);}catch(e){throw Error('Director output: '+e.message);}}
  if(segments[s.sceneIndex].lockedCaption!==undefined)s.caption=segments[s.sceneIndex].lockedCaption;
 }
 return raw;
}
export function validateStoryPlan(raw,count){if(!raw||typeof raw.creativeSummary!=='string'||!Array.isArray(raw.groups)||!raw.groups.length)throw Error('Invalid story plan');let next=0;for(const g of raw.groups){if(!g||g.start!==next||!Number.isInteger(g.end)||g.end<g.start||g.end>=count||typeof g.intent!=='string')throw Error('Invalid story grouping');next=g.end+1;}if(next!==count)throw Error('Incomplete story grouping');return raw;}

// Retry with concrete validation feedback, never substitute offline art.
export async function requestValidatedComposition(request, parts, validate, attempts=2){
 let feedback='';
 for(let i=0;i<attempts;i++){
  const result=await request(feedback?[...parts,{text:feedback}]:parts);
  try{return validate(result);}catch(e){
   if(i===attempts-1)throw e;
   feedback='Your previous JSON was rejected: '+String(e.message).slice(0,300)+'. Return a complete corrected JSON response for the same narration and timing. Every scene MUST include a substantive visible vector illustration or a relevant inventory media layer. Text alone is insufficient. For vectors use explicit filled or stroked SVG paths with opacity 1, hex colors, valid bounds and numeric values. Example of one valid editable vector layer (geometry is illustrative only; design actual narration-specific artwork): '+JSON.stringify({label:'example object',kind:'vector',x:15,y:15,width:60,height:60,color:'#447799',paths:[{d:'M 10 80 L 50 10 L 90 80 Z',fill:'#447799',stroke:'none',strokeWidth:0,opacity:1}]})+'. Preserve the original intended story and all locked captions. Do not copy the example shape unless relevant.';
  }
 }
}
