export const VECTOR_PATTERN_TYPES=['stripes','dots','grid'] as const;
export type VectorPatternType=typeof VECTOR_PATTERN_TYPES[number];
export type VectorPattern={
 type:VectorPatternType;size:number;angle:number;weight:number;foreground:string;background:string;
};
export type VectorPatternOrigin={x:number;y:number};
export const DEFAULT_VECTOR_PATTERN:VectorPattern={type:'stripes',size:40,angle:0,weight:44,foreground:'#73e3ca',background:'none'};

const HEX=/^#[\da-f]{6}$/i;
const keys=['type','size','angle','weight','foreground','background'];
const range=(value:unknown,min:number,max:number,name:string):number=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error(`Pattern ${name} must be between ${min} and ${max}.`);
 return value;
};
export function validateVectorPattern(input:unknown):VectorPattern{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid vector pattern.');
 const p=input as Record<string,unknown>;
 if(Object.keys(p).some(key=>!keys.includes(key)))throw Error('Unsupported vector pattern property.');
 if(p.type!=='stripes'&&p.type!=='dots'&&p.type!=='grid')throw Error('Choose stripes, dots or grid.');
 if(typeof p.foreground!=='string'||!HEX.test(p.foreground))throw Error('Pattern foreground must be a six-digit hex color.');
 if(typeof p.background!=='string'||(p.background!=='none'&&!HEX.test(p.background)))throw Error('Pattern background must be a six-digit hex color or transparent.');
 return {type:p.type,size:range(p.size,12,240,'tile size'),angle:range(p.angle,0,360,'angle'),weight:range(p.weight,5,95,'weight'),
  foreground:p.foreground,background:p.background};
}
type Rect={tag:'rect';props:{x:number;y:number;width:number;height:number;fill:string}};
type Circle={tag:'circle';props:{cx:number;cy:number;r:number;fill:string}};
export function vectorPatternDefinition(value:VectorPattern,id:string,origin:VectorPatternOrigin={x:0,y:0}){
 if(!/^[A-Za-z_][\w-]{0,100}$/.test(id))throw Error('Invalid pattern ID.');
 const p=validateVectorPattern(value), size=p.size, mark=size*p.weight/100;
 const x=range(origin.x,0,1000,'origin X'),y=range(origin.y,0,1000,'origin Y');
 const tiles:Array<Rect|Circle>=[];
 const rect=(w:number,h:number,fill:string):Rect=>({tag:'rect',props:{x:0,y:0,width:w,height:h,fill}});
 if(p.background!=='none')tiles.push(rect(size,size,p.background));
 if(p.type==='stripes')tiles.push(rect(mark,size,p.foreground));
 if(p.type==='dots')tiles.push({tag:'circle',props:{cx:size/2,cy:size/2,r:mark/2,fill:p.foreground}});
 if(p.type==='grid')tiles.push(rect(mark,size,p.foreground),rect(size,mark,p.foreground));
 return {attrs:{id,width:size,height:size,patternUnits:'userSpaceOnUse' as const,patternContentUnits:'userSpaceOnUse' as const,
  patternTransform:`translate(${x} ${y}) rotate(${p.angle})`},tiles};
}
const attrs=(values:Record<string,string|number>)=>Object.entries(values).map(([name,value])=>`${name}="${value}"`).join(' ');
export function vectorPatternSvg(value:VectorPattern,id:string,origin?:VectorPatternOrigin){
 const spec=vectorPatternDefinition(value,id,origin);
 return `<pattern ${attrs(spec.attrs)}>${spec.tiles.map(tile=>`<${tile.tag} ${attrs(tile.props)}/>`).join('')}</pattern>`;
}
