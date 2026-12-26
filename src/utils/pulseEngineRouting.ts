import { parseNarratedComparison } from './narratedComparison';
import type {LibraryAsset} from '../types/studio';
import {defaultData,readData} from './dataMotion';
import {defaultGeo,readGeo} from './geoMotion';
import {defaultDocumentary} from './documentaryStudio';
import {VECTOR_GRAPHICS} from './vectorMotion';
import {SCENE_GRAPHICS,defaultParts} from './sceneBuilder';
import {countriesInCaption,literalLocalizedMapCountries} from './evidenceIntelligence';
import {editorialIsNegated,editorialQuantities} from './editorialLanguage';

// Select approved templates only. Never use sample datasets or invent evidence.
export function routePulseOperation(text:string,catalog:readonly LibraryAsset[],duration:number):LibraryAsset|undefined {
 if(!Number.isFinite(duration)||duration<2||editorialIsNegated(text)||/\b(?:if|might|could|hypothetical|fictional|imagine|suppose|pretend)\b|যদি|হয়তো|শায়দ|अगर|शायद/iu.test(text))return;
 const reveal=Math.max(.25,Math.min(60,duration*.5));
 const template=(kind:NonNullable<LibraryAsset['elementTemplate']['graphicKind']>,patch:Partial<LibraryAsset['elementTemplate']>)=>{
  const a=catalog.find(a=>a.elementTemplate.type==='animated-graphic'&&a.elementTemplate.graphicKind===kind&&!a.elementTemplate.hidden&&!a.elementTemplate.layerLink);
  return a?{...a,elementTemplate:{...a.elementTemplate,...patch,graphicSpeed:1}}:undefined;
 };
 const question=/[?？]/u.test(text);
 if(!question||/^\s*how\b/iu.test(text)){
 // Explicit documentary commands and attribution are whole-source evidence.
 // Give them precedence over incidental maps, quantities or quoted keywords;
 // do not turn an attributed claim into seemingly independent verified data.
 const chapter=text.trim().match(/^chapter ([1-9]\d?):\s*([^;:\r\n]{3,55})(?:;\s*([^;\r\n]{3,65}))?$/iu);
 if(chapter)return template('ds-chapter',{documentary:{...defaultDocumentary('ds-chapter'),title:chapter[2].trim(),body:chapter[3]?.trim()??'',date:chapter[1],source:'',entries:'',duration:reveal}});
 const quote=text.trim().match(/^quotation:\s*[“"]([^“”"\r\n]{5,90})[”"]\s*—\s*([\p{L}\p{N} .'-]{2,50})$/iu);
 if(quote)return template('ds-quote',{documentary:{...defaultDocumentary('ds-quote'),title:quote[2].trim(),body:quote[1],source:'Narrated attribution — unverified',date:'',entries:'',duration:reveal}});
 const spokenQuote=text.trim().match(/^([\p{L}][\p{L}\p{M} .'-]{1,65}?)\s+(?:said|wrote|stated|বললেন|বলেছেন|कहा)\s*[:,]?\s*[“"]([^“”"\r\n]{3,130})[”"]\.?$/iu);
 if(spokenQuote)return template('ds-quote',{documentary:{...defaultDocumentary('ds-quote'),title:spokenQuote[1].trim(),body:spokenQuote[2],source:'Narrated attribution — unverified',date:'',entries:'',duration:reveal}});
 const timeline=text.trim().match(/^historical timeline:\s*(.+)$/iu);
 if(timeline){
  const rows=timeline[1].split(';').map(v=>v.trim().match(/^(\d{4}):\s*([^|;\r\n]{3,24})$/u));
  if(rows.length<2||rows.length>4||rows.some(r=>!r))return;
  const points=rows.map(r=>({year:+r![1],detail:r![2].trim()}));
  if(points.some((p,i)=>p.year<1||!p.detail||(i>0&&p.year<=points[i-1].year)))return;
  return template('ds-timeline',{documentary:{...defaultDocumentary('ds-timeline'),title:'Narrated timeline',body:'',source:'Narrated dates — unverified',date:'',entries:points.map(p=>`${p.year} | ${p.detail}`).join('\n'),duration:reveal}});
 }
 const claim=text.trim().match(/^according to ([\p{L}\p{N} .'-]{2,80}),\s*(.{5,180})$/iu);
 if(claim)return template('ds-excerpt',{documentary:{...defaultDocumentary('ds-excerpt'),title:'Narrated claim',body:claim[2],source:`Narration attributes to ${claim[1]} — unverified`,date:'',entries:'',duration:reveal}});
 }
 const comparison=parseNarratedComparison(text);
 if(comparison){
  const {csv,unit}=comparison;
  try{readData('dm-compare',csv);return template('dm-compare',{dataMotion:{...defaultData('dm-compare'),title:'Narrated comparison',unit,csv,duration:reveal}});}catch{return;}
 }
 // Explicit, equally spaced annual observations; no inferred dates or units.
 const trend=!question&&text.trim().match(/^trend of ([\p{L}][\p{L} ]{0,35}):\s*(.+?)[.]?$/iu);
 if(trend){
  const rows=trend[2].split(',').map(v=>v.trim().match(/^(\d{4}):\s*(-?\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)$/i));
  if(rows.length<3||rows.length>8||rows.some(r=>!r))return;
  const points=rows.map(r=>({year:+r![1],value:+r![2],raw:r![2],unit:r![3].toLowerCase()}));
  if(points.some((p,i)=>p.unit!==points[0].unit||(i>0&&p.year!==points[i-1].year+1)||(p.unit==='%'&&(p.value<0||p.value>100))))return;
  const csv='year,'+trend[1].trim()+'\n'+points.map(p=>`${p.year},${p.raw}`).join('\n');
  try{readData('dm-line',csv);return template('dm-line',{dataMotion:{...defaultData('dm-line'),title:trend[1].trim()+' — narrated trend',unit:points[0].unit,csv,duration:reveal}});}catch{return;}
 }
 const countryData=!question&&text.trim().match(/^country data:\s*(.+?)[.]?$/iu);
 if(countryData){
  const rows=countryData[1].split(',').map(v=>v.trim().match(/^([\p{L}][\p{L} ]{0,60}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)$/iu));
  if(rows.length<2||rows.length>6||rows.some(r=>!r))return;
  const points=rows.map(r=>({name:r![1].trim(),raw:r![2],unit:r![3].toLowerCase()}));
  if(points.some(p=>p.unit!==points[0].unit||(p.unit==='%'&&+p.raw>100))||!points.some(p=>+p.raw>0))return;
  const csv='country,value\n'+points.map(p=>`${p.name},${p.raw}`).join('\n');
  try{readGeo('gm-choropleth',csv);return template('gm-choropleth',{geoMotion:{...defaultGeo('gm-choropleth'),title:'Narrated country data',unit:points[0].unit,csv,duration:reveal,simultaneous:true}});}catch{return;}
 }
 const map=!question&&text.trim().match(/^(?:map of|countries:)\s+([\p{L} ,]+?)[.]?$/iu);
 if(map){const names=map[1].split(/,|\band\b/i).map(s=>s.trim()).filter(Boolean);if(names.length&&names.length<=6){const csv='country\n'+names.join('\n');try{const parsed=readGeo('gm-highlight',csv);if(parsed.type!=='highlight'||new Set(parsed.entries).size!==parsed.entries.length)return;return template('gm-highlight',{geoMotion:{...defaultGeo('gm-highlight'),title:'Countries mentioned',csv,duration:reveal,simultaneous:true}});}catch{return;}}}
 // Natural geographic narration: require literal recognized countries,
 // a meaningful geographic relation and no numeric or speculative claim.
 const localized=literalLocalizedMapCountries(text);
 const places=localized.length?localized:countriesInCaption(text);
 if(!question&&places.length>=1&&places.length<=6&&!editorialQuantities(text).length&&
    (localized.length||/\b(?:map|border|countries|geography|geographic|trade|across|between|route|located|neighbouring|neighboring)\b/iu.test(text))&&
    (places.length>=2||localized.length||/\b(?:map|geography|geographic|located)\b/iu.test(text))){
  const csv='country\n'+places.join('\n');
  try{readGeo('gm-highlight',csv);return template('gm-highlight',{geoMotion:{...defaultGeo('gm-highlight'),title:'Countries mentioned',csv,duration:reveal,simultaneous:true}});}catch{}
 }
 if(question&&!/^\s*how\b/iu.test(text))return;
 const normalized=text.trim().replace(/[.!?।]$/u,'').toLowerCase();
 const visualAliases: Readonly<Record<string,string>> = {
  'how water is treated':'vm-water-treatment', 'how a water treatment plant works':'vm-water-treatment',
  'how a thermal power station works':'vm-power-station', 'how blood circulates':'vm-blood-circulation',
  'how a container terminal works':'vm-container-port', 'how soil erosion occurs':'vm-soil-erosion',
  'how a robotic assembly cell works':'vm-assembly-robot',
  'a schematic industrial landscape':'sb-industry', 'a schematic rural settlement':'sb-village',
  'a schematic renewable energy landscape':'sb-energy',
 };
 const exact=[...VECTOR_GRAPHICS,...SCENE_GRAPHICS].find(([kind,name])=>name.toLowerCase()===normalized||kind===visualAliases[normalized]);
 if(exact)return template(exact[0],exact[0].startsWith('sb-')?{sceneParts:defaultParts(exact[0])}:{});
 // Actual mechanism templates need a named process AND a process verb;
 // a mere object noun is not a reason to replace the requested scene.
 if (/\b(?:in (?:this|that|one) example|for illustration only)\b/iu.test(text)) return;
 const mechanisms=[
  ['vm-blood-circulation',/\b(?:blood circulat(?:es|ion|ing)|heart pumps blood|blood flows through (?:the )?(?:body|heart|vessels))\b|রক্ত সঞ্চালন|হৃদপিণ্ড রক্ত পাম্প|रक्त संचार|खून का संचार/iu],
  ['vm-water-treatment',/\bwater treatment (?:plant|process|system)\b[^.!?]{0,85}\b(?:filter\w*|purif\w*|treat\w*|remov\w*|clean\w*|works?)\b|জল পরিশোধন প্রক্রিয়া|জল শোধনাগার[^।]{0,60}পরিশোধন|जल शोधन प्रक्रिया/iu],
  ['vm-assembly-robot',/\b(?:robotic assembly (?:cell|line)|assembly robot)\b[^.!?]{0,85}\b(?:assembl\w*|weld\w*|works?)\b|\brobot assembles\b[^.!?]{0,65}\brobotic assembly (?:cell|line)\b/iu],
  ['vm-power-station',/\bthermal power (?:station|plant)\b[^.!?]{0,85}\b(?:generat\w*|produc\w*|works?|turbine|steam)\b/iu],
  ['vm-soil-erosion',/\bsoil erosion\b[^.!?]{0,85}\b(?:occurs?|removes?|carries?|washes?|process|causes?)\b/iu],
  ['vm-container-port',/\bcontainer (?:terminal|port)\b[^.!?]{0,85}\b(?:loads?|unloads?|handles?|works?|cranes?)\b/iu],
 ] as const;
 const matches=mechanisms.filter(([,rx])=>rx.test(text));
 if(matches.length===1)return template(matches[0][0],{});
 return undefined;
}

// Explicit independent clauses only: avoid splitting attributed evidence or inventing data.
export function routePulseOperations(text:string,catalog:readonly LibraryAsset[],duration:number):LibraryAsset[]{
 const single=routePulseOperation(text,catalog,duration);
 if(single)return [single];
 if(duration<4||/[?？]|\b(?:not|never|no|without|if|might|could|hypothetical|fictional|according to|chapter|quotation|historical timeline)\b/i.test(text))return [];
 const clauses=text.split(/;|\s+\band then\b\s+/i).map(s=>s.trim()).filter(Boolean);
 if(clauses.length!==2)return [];
 const routes=clauses.map(c=>routePulseOperation(c,catalog,duration));
 if(!routes[0]||!routes[1])return [];
 const family=(a:LibraryAsset)=>a.elementTemplate.graphicKind?.split('-')[0];
 if(family(routes[0])===family(routes[1]))return [];
 return [routes[0],routes[1]];
}

/** Compatibility names: both refer to the same PulseCut operation selector. */
export const routePulseEngine=routePulseOperation;
export const routePulseEngines=routePulseOperations;
