import type {Scene,CanvasElement,LibraryAsset} from '../types/studio';
import {VISUAL_STYLES} from './chromaCraft';
import {contrastRatio} from './designSense';
/** Subtle contextual backgrounds only for the offline director's own theme surfaces. */
export function pulseBackground(scene:Scene,elements:readonly CanvasElement[],assets:readonly LibraryAsset[],protectedLayout:boolean):string {
 const original=scene.backgroundColor;
 if(protectedLayout||!scene.id.startsWith('offline-')||scene.backgroundType!=='solid'||scene.backgroundImage||scene.backgroundGradient||scene.colorGrade||!elements.length||elements.length!==assets.length)return original;
 const text=scene.caption;
 const style=original==='#14241D'&&/\b(?:forest|wildlife|ecosystem|nature)\b/i.test(text)?'Natural world':original==='#102237'&&/\b(?:science|laboratory|experiment|research)\b/i.test(text)?'Scientific':original==='#101820'&&/\b(?:investigation|evidence)\b/i.test(text)?'Investigative':undefined;
 if(!style)return original;
 const candidate=VISUAL_STYLES.find(v=>v.name===style)?.background;
 if(!candidate)return original;
 if(!elements.every((e,i)=>e.type==='vector-icon'&&e.badgeStyle==='minimal'&&!e.hidden&&!e.locked&&!e.layerLink&&!e.bgColor&&e.opacity===1&&e.id.startsWith(`${scene.id}-directed-`)&&e.label===`AssetVault · ${assets[i].name}`&&!assets[i].isCustom&&(contrastRatio(e.color,candidate)??0)>=4.5&&(contrastRatio(e.color,candidate)??0)>=(contrastRatio(e.color,original)??Infinity)))return original;
 return candidate;
}
