import type {VectorGraphic,VectorPath} from './vectorForge';

export const VECTOR_FORGE_PRESETS_KEY='kinocraft.vectorForgePresets.v1';
const MAX_PER_KIND=20;
export const MAX_PALETTE_COLORS=12;
const MAX_RECORD_LENGTH=64_000;
type Store=Pick<Storage,'getItem'|'setItem'>;
export type PalettePreset={id:string;name:string;colors:string[]};
export type ArtboardPreset={id:string;name:string;width:number;height:number;margin:number};
export type ArtboardSpec=Omit<ArtboardPreset,'id'>;
export type PaletteTarget='fill'|'stroke'|`stop:${number}`|`stack:${number}`|`stack-stop:${number}:${number}`|`stack-pattern:${number}:${'foreground'|'background'}`;
type RecordV1={version:1;palettes:PalettePreset[];artboards:ArtboardPreset[]};

const HEX=/^#[a-f\d]{6}$/i;
function color(value:unknown):string{
 if(typeof value!=='string'||!HEX.test(value))throw Error('Use a six-digit hex color.');
 return value.toLowerCase();
}
function obj(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid preset.');
 return value as Record<string,unknown>;
}
function integer(value:unknown,min:number,max:number,label:string){
 if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)throw Error(`${label} must be ${min}–${max}.`);
 return value;
}
function name(value:unknown){
 if(typeof value!=='string'||!value.trim()||value.length>60||/[\x00-\x1f\x7f]/.test(value))throw Error('Enter a preset name (up to 60 characters).');
 return value.trim();
}
function id(value:unknown){
 if(typeof value!=='string'||!/^[\w-]{1,80}$/i.test(value))throw Error('Invalid preset ID.');
 return value;
}
function paletteColors(value:unknown){
 if(!Array.isArray(value)||value.length<1||value.length>MAX_PALETTE_COLORS)throw Error(`Choose 1–${MAX_PALETTE_COLORS} different colors.`);
 const colors=value.map(color);
 if(new Set(colors).size!==colors.length)throw Error('Palette colors must be unique.');
 return colors;
}
function artboard(value:unknown):ArtboardSpec{
 const a=obj(value);
 return {name:name(a.name),width:integer(a.width,64,8192,'Width'),height:integer(a.height,64,8192,'Height'),margin:integer(a.margin,0,25,'Safe margin')};
}
export function loadVectorForgePresets(storage:Store):RecordV1{
 const raw=storage.getItem(VECTOR_FORGE_PRESETS_KEY);
 if(raw===null)return {version:1,palettes:[],artboards:[]};
 try{
  if(raw.length>MAX_RECORD_LENGTH)throw Error('Preset storage is oversized.');
  const record=obj(JSON.parse(raw));
  if(record.version!==1||!Array.isArray(record.palettes)||!Array.isArray(record.artboards)||
     record.palettes.length>MAX_PER_KIND||record.artboards.length>MAX_PER_KIND)throw Error('Unknown preset format.');
  const ids=new Set<string>();
  const key=(value:unknown)=>{
   const k=id(value);if(ids.has(k))throw Error('Duplicate preset ID.');ids.add(k);return k;
  };
  return {version:1,palettes:record.palettes.map(raw=>{
   const p=obj(raw);return {id:key(p.id),name:name(p.name),colors:paletteColors(p.colors)};
  }),artboards:record.artboards.map(raw=>({...artboard(raw),id:key(obj(raw).id)}))};
 }catch{throw Error('Could not safely read the saved presets. Existing data was left unchanged.');}
}
function save(storage:Store,data:RecordV1){
 const raw=JSON.stringify(data);
 if(raw.length>MAX_RECORD_LENGTH)throw Error('The local preset library is full.');
 try{storage.setItem(VECTOR_FORGE_PRESETS_KEY,raw);}
 catch{throw Error('Could not save presets in this browser. Existing presets were left unchanged.');}
}
function nextId(data:RecordV1){
 const key=globalThis.crypto?.randomUUID?.()??`preset-${Date.now()}-${Math.random().toString(36).slice(2)}`;
 if([...data.palettes,...data.artboards].some(x=>x.id===key))throw Error('Could not create a unique preset. Try again.');
 return key;
}
export function addPalettePreset(storage:Store,title:string,colors:readonly string[]):PalettePreset{
 const data=loadVectorForgePresets(storage);
 if(data.palettes.length>=MAX_PER_KIND)throw Error(`Save up to ${MAX_PER_KIND} palettes per browser.`);
 const entry={id:nextId(data),name:name(title),colors:paletteColors(colors)};
 save(storage,{...data,palettes:[...data.palettes,entry]});return entry;
}
export function addArtboardPreset(storage:Store,value:ArtboardSpec):ArtboardPreset{
 const data=loadVectorForgePresets(storage);
 if(data.artboards.length>=MAX_PER_KIND)throw Error(`Save up to ${MAX_PER_KIND} artboards per browser.`);
 const entry={id:nextId(data),...artboard(value)};
 save(storage,{...data,artboards:[...data.artboards,entry]});return entry;
}
export function removeForgePreset(storage:Store,kind:'palettes'|'artboards',key:string){
 const data=loadVectorForgePresets(storage);
 if(!data[kind].some(p=>p.id===key))throw Error('This preset is no longer available.');
 if(kind==='palettes')save(storage,{...data,palettes:data.palettes.filter(p=>p.id!==key)});
 else save(storage,{...data,artboards:data.artboards.filter(p=>p.id!==key)});
}

/** Lexically canonical hex only: raster photos, gradients' geometry and no-paint never become swatches. */
export function drawingSwatches(graphic?:Pick<VectorGraphic,'paths'>):string[]{
 const result=new Set<string>();
 const use=(value:unknown)=>{if(typeof value==='string'&&HEX.test(value))result.add(value.toLowerCase());};
 for(const path of graphic?.paths??[]){
  if(path.paintStack){
   for(const entry of path.paintStack){
    if(entry.enabled===false)continue;
    if(entry.kind==='stroke'){if(entry.width>0&&(entry.strokeStyle?.opacity??1)>0)use(entry.stroke);}
    else if(path.closed&&(entry.opacity??1)>0){
     if(entry.kind==='fill')use(entry.color);
     else if(entry.kind==='pattern'){use(entry.pattern.foreground);use(entry.pattern.background);}
     else if(entry.gradient.kind){for(const stop of entry.gradient.stops)if((stop.opacity??1)>0)use(stop.color);}
     else{use(entry.gradient.from);use(entry.gradient.to);}
    }
   }
   continue;
  }
  if(path.closed&&path.gradient){
   const g=path.gradient;
   if(g.kind){for(const stop of g.stops)use(stop.color);}
   else {use(g.from);use(g.to);}
  }else if(path.closed)use(path.fill);
  if(path.width>0)use(path.stroke);
 }
 return Array.from(result);
}
export function paletteTargets(path?:VectorPath):{value:PaletteTarget;label:string}[]{
 if(!path)return [];
 if(path.paintStack){
  const result:{value:PaletteTarget;label:string}[]=[];
  path.paintStack.forEach((entry,index)=>{
   if(entry.kind==='stroke'||(path.closed&&entry.kind==='fill'))result.push({value:`stack:${index}`,label:`Paint ${index+1} · ${entry.kind}`});
   else if(path.closed&&entry.kind==='pattern'){
    result.push({value:`stack-pattern:${index}:foreground`,label:`Paint ${index+1} · Pattern foreground`});
    if(entry.pattern.background!=='none')result.push({value:`stack-pattern:${index}:background`,label:`Paint ${index+1} · Pattern background`});
   }
   else if(path.closed&&entry.kind==='gradient'){
    const count=entry.gradient.kind?entry.gradient.stops.length:2;
    for(let i=0;i<count;i++)result.push({value:`stack-stop:${index}:${i}`,label:`Paint ${index+1} · Stop ${i+1}`});
   }
  });
  return result;
 }
 const result:{value:PaletteTarget;label:string}[]=[{value:'stroke',label:'Selected path stroke'}];
 if(path.closed){
  if(path.gradient){
   const count=path.gradient.kind?path.gradient.stops.length:2;
   for(let i=0;i<count;i++)result.push({value:`stop:${i}`,label:`Selected path gradient stop ${i+1}`});
  }else result.unshift({value:'fill',label:'Selected path fill'});
 }
 return result;
}
export function applyPaletteSwatch(path:VectorPath,target:PaletteTarget,input:string):VectorPath{
 const swatch=color(input);
 if(!paletteTargets(path).some(candidate=>candidate.value===target))throw Error('That swatch target is not available on the selected path.');
 if(path.paintStack){
  const [kind,indexRaw,stopRaw]=target.split(':'),index=Number(indexRaw),stop=Number(stopRaw);
  return {...path,paintStack:path.paintStack.map((entry,i)=>{
   if(i!==index)return entry;
   if(kind==='stack'){
    if(entry.kind==='fill')return {...entry,color:swatch};
    if(entry.kind==='stroke')return {...entry,stroke:swatch,width:entry.width||4};
   }
   if(kind==='stack-pattern'&&entry.kind==='pattern'&&(stopRaw==='foreground'||stopRaw==='background'))return {...entry,pattern:{...entry.pattern,[stopRaw]:swatch}};
   if(kind==='stack-stop'&&entry.kind==='gradient'){
    const g=entry.gradient;
    return {...entry,gradient:g.kind?{...g,stops:g.stops.map((s,j)=>j===stop?{...s,color:swatch}:s)}:{...g,[stop===0?'from':'to']:swatch}};
   }
   return entry;
  })};
 }
 if(target==='fill')return {...path,fill:swatch};
 if(target==='stroke')return {...path,stroke:swatch,width:path.width||4};
 const gradient=path.gradient!;
 const index=Number(target.slice(5));
 return {...path,gradient:gradient.kind
  ? {...gradient,stops:gradient.stops.map((stop,i)=>i===index?{...stop,color:swatch}:stop)}
  : {...gradient,[index===0?'from':'to']:swatch}};
}

function luminance(hex:string){
 const input=color(hex);
 const component=(i:number)=>{
  const c=parseInt(input.slice(i,i+2),16)/255;
  return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
 };
 return .2126*component(1)+.7152*component(3)+.0722*component(5);
}
/** WCAG relative luminance, comparing only two opaque sRGB swatches. */
export function swatchContrast(foreground:string,background:string){
 const a=luminance(foreground),b=luminance(background);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}

/** A preview-only centered rectangle inside Vector Forge's fixed 1000×1000 coordinates. */
export function artboardGuide(value:ArtboardSpec){
 const {width,height,margin}=artboard(value);
 const longest=Math.max(width,height),w=(width/longest)*1000,h=(height/longest)*1000;
 const x=(1000-w)/2,y=(1000-h)/2,dx=w*margin/100,dy=h*margin/100;
 return {frame:{x,y,width:w,height:h},safe:{x:x+dx,y:y+dy,width:w-2*dx,height:h-2*dy}};
}
