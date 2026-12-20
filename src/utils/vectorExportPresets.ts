import type {VectorExportFrame,VectorExportOptions} from './vectorForgeSvgExport';

export const EXPORT_PRESET_STORE='kinocraft.vector-export-presets.v1';
export const EXPORT_PRESET_LIMIT=20;
export const EXPORT_PRESET_BYTES=8192;
const FORMAT='kinocraft.vector-export-preset';
export type ExportPreset={name:string;options:VectorExportOptions};

const object=(v:unknown,keys:string[]):v is Record<string,unknown>=>Boolean(
 v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(key=>keys.includes(key))
);
const number=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;

function validateFrame(v:unknown):VectorExportFrame{
 if(!object(v,['x','y','width','height'])||!number(v.x,0,999)||!number(v.y,0,999)||
   !number(v.width,1,1000)||!number(v.height,1,1000)||v.x+v.width>1000+1e-9||v.y+v.height>1000+1e-9)
  throw Error('Choose a valid artboard frame before saving this preset.');
 return {x:v.x,y:v.y,width:v.width,height:v.height};
}

export function makeExportPreset(name:unknown,options:unknown):ExportPreset{
 if(typeof name!=='string'||!name.trim()||name.trim().length>48||/[\x00-\x1f\x7f]/.test(name))throw Error('Use a name of 1–48 characters.');
 if(!object(options,['mode','longEdge','padding','artboard','background']))throw Error('Invalid export settings.');
 const {mode,longEdge,padding,artboard,background}=options;
 if(mode!=='drawing'&&mode!=='tight'&&mode!=='artboard')throw Error('Invalid export framing.');
 if(!number(longEdge,64,8192)||!Number.isInteger(longEdge))throw Error('Long edge must be 64–8192 px.');
 if(typeof background!=='string'||!/^(?:#[0-9a-f]{6}|transparent)$/i.test(background))throw Error('Invalid export background.');
 if(mode==='tight'&&!number(padding,0,250))throw Error('Tight crop needs padding of 0–250 drawing units.');
 if((mode!=='tight'&&padding!==undefined)||(mode!=='artboard'&&artboard!==undefined))throw Error('Export settings do not match the framing mode.');
 return {name:name.trim(),options:{mode,longEdge,background:background.toLowerCase(),
  ...(mode==='tight'?{padding:padding as number}:{}),...(mode==='artboard'?{artboard:validateFrame(artboard)}:{})}};
}

export function writeExportPreset(preset:ExportPreset):string{
 return JSON.stringify({format:FORMAT,version:1,...makeExportPreset(preset.name,preset.options)},null,2)+'\n';
}

export function readExportPreset(source:string):ExportPreset{
 if(source.length>EXPORT_PRESET_BYTES)throw Error('This export preset file is too large.');
 const parsed:unknown=JSON.parse(source);
 if(!object(parsed,['format','version','name','options'])||parsed.format!==FORMAT||parsed.version!==1)
  throw Error('Unsupported export preset file.');
 return makeExportPreset(parsed.name,parsed.options);
}

export function addExportPreset(known:readonly ExportPreset[],preset:ExportPreset):ExportPreset[]{
 const safe=makeExportPreset(preset.name,preset.options);
 if(known.length>=EXPORT_PRESET_LIMIT)throw Error('Save up to 20 export presets. Remove one first.');
 if(known.some(p=>p.name.toLowerCase()===safe.name.toLowerCase()))throw Error('An export preset with this name already exists.');
 return [...known,safe];
}

export function readExportPresetLibrary(source:string|null):ExportPreset[]{
 if(source===null)return [];
 if(source.length>EXPORT_PRESET_BYTES)throw Error('The saved export preset list is too large.');
 const list:unknown=JSON.parse(source);
 if(!Array.isArray(list)||list.length>EXPORT_PRESET_LIMIT)throw Error('Invalid saved export preset list.');
 return list.reduce<ExportPreset[]>((known,v)=>{
  if(!object(v,['name','options']))throw Error('Invalid saved export preset.');
  return addExportPreset(known,makeExportPreset(v.name,v.options));
 },[]);
}
