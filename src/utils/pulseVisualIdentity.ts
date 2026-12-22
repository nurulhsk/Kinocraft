import type {Scene,CanvasElement,LibraryAsset} from '../types/studio';
import {contrastRatio} from './designSense';
/** Retain a previously corrected icon color only across compatible adjacent scenes. */
export function preservePulseIdentity(scene:Scene,elements:readonly CanvasElement[],assets:readonly LibraryAsset[],previous:Scene|undefined,previousAssets:readonly LibraryAsset[],sameChapter:boolean,protectedLayout:boolean):CanvasElement[]{
 if(!sameChapter||protectedLayout||!previous||scene.backgroundType!=='solid'||previous.backgroundType!=='solid'||scene.backgroundColor!==previous.backgroundColor||scene.colorGrade||previous.colorGrade||elements.length!==assets.length||previous.elements.length!==previousAssets.length)return [...elements];
 return elements.map((e,i)=>{
  const a=assets[i];
  if(!a||a.isCustom||a.elementTemplate.type!=='vector-icon'||e.type!=='vector-icon'||e.hidden||e.locked||e.layerLink||e.bgColor||e.opacity!==1||e.badgeStyle!=='minimal'||e.label!==`AssetVault · ${a.name}`||!e.id.startsWith(`${scene.id}-directed-`))return e;
  const matches=previousAssets.map((p,j)=>p.id===a.id&&!p.isCustom?j:-1).filter(j=>j>=0);
  if(matches.length!==1)return e;
  const old=previous.elements[matches[0]];
  if(!old||old.type!=='vector-icon'||old.hidden||old.locked||old.layerLink||old.bgColor||old.opacity!==1||old.badgeStyle!=='minimal'||old.label!==e.label||!old.id.startsWith(`${previous.id}-directed-`)||old.color===e.color||old.color===a.elementTemplate.color||e.color===a.elementTemplate.color)return e;
  if((contrastRatio(old.color,scene.backgroundColor)??0)<4.5)return e;
  return {...e,color:old.color};
 });
}
