import type {Scene,LibraryAsset} from '../types/studio';
import {VISUAL_STYLES} from './chromaCraft';
import {contrastRatio} from './designSense';
/** Only repair low-contrast, generated, built-in minimal icons on solid backgrounds. */
export function directPulseColors(scenes:readonly Scene[],catalog:readonly LibraryAsset[]):Scene[]{
 const byName=new Map<string,LibraryAsset[]>();
 for(const a of catalog){const list=byName.get(a.name)??[];list.push(a);byName.set(a.name,list);}
 return scenes.map(s=>{
  if(s.backgroundType!=='solid'||s.colorGrade||s.elements.some(e=>!e.hidden&&e.type!=='vector-icon'))return s;
  const text=s.caption.toLowerCase();
  const styles= /\b(?:forest|wildlife|ecosystem|nature)\b/.test(text)?'Natural world':/\b(?:science|laboratory|experiment|research)\b/.test(text)?'Scientific':/\b(?:investigation|evidence)\b/.test(text)?'Investigative':'Monochrome';
  const style=VISUAL_STYLES.find(v=>v.name===styles)!;
  let changed=false;
  const elements=s.elements.map(e=>{
   if(e.hidden||e.locked||e.opacity!==1||e.badgeStyle!=='minimal'||e.layerLink||!e.label.startsWith('AssetVault · ')||!e.id.startsWith(`${s.id}-directed-`))return e;
   const matches=byName.get(e.label.slice('AssetVault · '.length));
   if(matches?.length!==1||matches[0].isCustom||matches[0].elementTemplate.type!=='vector-icon'||matches[0].elementTemplate.color!==e.color)return e;
   const ratio=contrastRatio(e.color,s.backgroundColor);
   if(ratio===null||ratio>=4.5)return e;
   const color=[style.accent,style.foreground,style.secondary,'#FFFFFF','#111111','#000000'].find(c=>(contrastRatio(c,s.backgroundColor)??0)>=4.5);
   if(!color)return e;
   changed=true;return {...e,color};
  });
  return changed?{...s,elements}:s;
 });
}
