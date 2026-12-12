export interface ColorGrade { enabled:boolean; exposure:number; contrast:number; saturation:number; warmth:number; hue:number; fade:number }
export const NEUTRAL_GRADE:ColorGrade={enabled:false,exposure:0,contrast:100,saturation:100,warmth:0,hue:0,fade:0};
const clamp=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export function normalizeGrade(g?:Partial<ColorGrade>):ColorGrade{return {enabled:g?.enabled===true,exposure:clamp(g?.exposure,-1,1,0),contrast:clamp(g?.contrast,50,150,100),saturation:clamp(g?.saturation,0,200,100),warmth:clamp(g?.warmth,-100,100,0),hue:clamp(g?.hue,-180,180,0),fade:clamp(g?.fade,0,40,0)}}
export const COLOR_LOOKS:Record<string,ColorGrade>=Object.fromEntries(Object.entries({Neutral:{},Documentary:{contrast:108,saturation:82,warmth:-8},Cinema:{contrast:118,saturation:88,warmth:20},Archive:{contrast:90,saturation:36,warmth:38,fade:15},Monochrome:{saturation:0,contrast:115},Cool:{warmth:-40,contrast:108},Vivid:{saturation:145,contrast:110},Soft:{contrast:85,saturation:88,fade:8},Night:{exposure:-.35,warmth:-30,saturation:75}}).map(([name,v])=>[name,normalizeGrade({...v,enabled:true})]));
export function gradeFilter(g?:ColorGrade):string{const c=normalizeGrade(g);if(!c.enabled)return 'none';return `brightness(${2**c.exposure}) contrast(${c.contrast/100}) saturate(${c.saturation/100}) sepia(${Math.max(0,c.warmth)/250}) hue-rotate(${c.hue+Math.min(0,c.warmth)*.6}deg) contrast(${1-c.fade/100})`;}
export function effectiveGrade(project?:ColorGrade,scene?:ColorGrade){return normalizeGrade(scene??project)}
function hex(h:number,s:number,l:number){const a=s*Math.min(l,1-l);const f=(n:number)=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return `#${f(0)}${f(8)}${f(4)}`;}
export function makePalette(hue:number,kind:'analogous'|'complementary'|'triadic'):string[]{const h=clamp(hue,0,360,180);const offsets=kind==='triadic'?[0,120,240]:kind==='complementary'?[0,180,180]:[0,30,-30];return [hex(h,.22,.12),hex(h,.12,.94),...offsets.map((v,i)=>hex((h+v+360)%360,i===0?.55:.45,i===0?.55:i===2?.76:.65))];}
// Grade the composited scene, not its source assets. The scratch surface is reused.
const buffers=new WeakMap<CanvasRenderingContext2D,HTMLCanvasElement>();
export function drawGraded(ctx:CanvasRenderingContext2D,width:number,height:number,grade:ColorGrade|undefined,draw:(ctx:CanvasRenderingContext2D)=>void){if(!grade?.enabled){draw(ctx);return;}const filter=gradeFilter(grade);let buffer=buffers.get(ctx);if(!buffer){buffer=document.createElement('canvas');buffers.set(ctx,buffer);}if(buffer.width!==width)buffer.width=width;if(buffer.height!==height)buffer.height=height;const target=buffer.getContext('2d');if(!target)throw new Error('Color grade canvas unavailable');target.clearRect(0,0,width,height);draw(target);ctx.save();try{ctx.clearRect(0,0,width,height);ctx.filter=filter;ctx.drawImage(buffer,0,0);}finally{ctx.restore();}}

/** Coordinated, reusable design tokens; independent of composited color grading. */
export interface VisualStyle { name:string; background:string; foreground:string; accent:string; secondary:string; headingFont:'display'|'sans'|'mono'|'serif'; bodyFont:'display'|'sans'|'mono'|'serif' }
export const VISUAL_STYLES:VisualStyle[]=[
 {name:'Investigative',background:'#111820',foreground:'#F1F5F9',accent:'#F4B860',secondary:'#68C5BD',headingFont:'display',bodyFont:'sans'},
 {name:'Natural world',background:'#17251F',foreground:'#F1F4E9',accent:'#B9D58B',secondary:'#E0BA83',headingFont:'serif',bodyFont:'sans'},
 {name:'Scientific',background:'#101E30',foreground:'#EDF5FF',accent:'#65D9EB',secondary:'#A6B9FF',headingFont:'sans',bodyFont:'sans'},
 {name:'Editorial paper',background:'#F4F0E7',foreground:'#202A35',accent:'#9C3425',secondary:'#245A70',headingFont:'serif',bodyFont:'sans'},
 {name:'Monochrome',background:'#171717',foreground:'#FAFAFA',accent:'#D4D4D4',secondary:'#A3A3A3',headingFont:'display',bodyFont:'sans'},
 {name:'Data journal',background:'#18202D',foreground:'#F2F5F8',accent:'#87DDBD',secondary:'#F0BE82',headingFont:'mono',bodyFont:'sans'}
];
