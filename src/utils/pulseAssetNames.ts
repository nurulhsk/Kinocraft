import type {LibraryAsset} from '../types/studio';
import {isRealPulsePhoto} from './pulseVisualRetention';
export const words = (s:string): string[] => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
export const stop = new Set('visual artwork procedural backdrop graphic shape vector svg editorial studio icon image photo illustration the a an of to in is are was were and or but it this that for with from on as by be have has had not at we you they he she icon image photo graphic vector illustration'.split(' '));
export const terms = (s:string) => [...new Set(words(s).filter(w=>w.length>1&&!stop.has(w)))];
const aliases: Record<string,string> = {'পানি':'water','জল':'water','নদী':'river','গাছ':'tree','বন':'forest','টাকা':'money','কারখানা':'factory','বিদ্যুৎ':'electricity','पानी':'water','नदी':'river','पेड़':'tree','जंगल':'forest','पैसा':'money','कारखाना':'factory','बिजली':'electricity'};
Object.assign(aliases, {'মানুষ':'human','জীবন':'life','মৃত্যু':'death','ভালোবাসা':'love','সময়':'time','পৃথিবী':'earth','সূর্য':'sun','চাঁদ':'moon','বাড়ি':'home','খাবার':'food','मनुष्य':'human','जीवन':'life','मृत्यु':'death','प्यार':'love','समय':'time','पृथ्वी':'earth','सूरज':'sun','चाँद':'moon','घर':'home','भोजन':'food'});
const normalizedAliases=new Map(Object.entries(aliases).map(([word,value])=>[word.normalize('NFKC'),value]));
export const canonical=(word:string)=>normalizedAliases.get(word)??word;
export const canonicalTerms=(text:string)=>[...new Set(terms(text).map(canonical))];
export function exactAsset(index:readonly {asset:LibraryAsset;name:Set<string>;canonicalName:Set<string>}[],phrase:string,used:Set<string>,visualKey:(asset:LibraryAsset)=>string,photosOnly=false):LibraryAsset|undefined {
 const raw=terms(phrase),key=canonicalTerms(phrase);
 if(!key.length)return undefined;
 return index.filter(v=>!used.has(visualKey(v.asset))&&(!photosOnly||isRealPulsePhoto(v.asset.elementTemplate))&&v.canonicalName.size===key.length&&key.every(w=>v.canonicalName.has(w)))
 .sort((a,b)=>Number(isRealPulsePhoto(b.asset.elementTemplate))-Number(isRealPulsePhoto(a.asset.elementTemplate))
  ||Number(!!b.asset.isCustom)-Number(!!a.asset.isCustom)
  ||Number(raw.every(w=>b.name.has(w))&&b.name.size===raw.length)-Number(raw.every(w=>a.name.has(w))&&a.name.size===raw.length)
  ||a.asset.id.localeCompare(b.asset.id))[0]?.asset;
}
