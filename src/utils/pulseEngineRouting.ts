import {literalLocalizedMapCountries} from './evidenceIntelligence';
import type {LibraryAsset} from '../types/studio';
import {defaultData,readData} from './dataMotion';
import {defaultGeo,readGeo} from './geoMotion';
import {defaultDocumentary} from './documentaryStudio';
import {VECTOR_GRAPHICS} from './vectorMotion';
import {SCENE_GRAPHICS,defaultParts} from './sceneBuilder';

// Select approved templates only. Never use sample datasets or invent evidence.
export function routePulseEngine(text:string,catalog:readonly LibraryAsset[],duration:number):LibraryAsset|undefined {
 if(!Number.isFinite(duration)||duration<2||/\b(?:not|never|no|without|if|might|could|hypothetical|fictional)\b/i.test(text))return;
 const reveal=Math.max(.25,Math.min(60,duration*.5));
 const template=(kind:NonNullable<LibraryAsset['elementTemplate']['graphicKind']>,patch:Partial<LibraryAsset['elementTemplate']>)=>{
  const a=catalog.find(a=>a.elementTemplate.type==='animated-graphic'&&a.elementTemplate.graphicKind===kind&&!a.elementTemplate.hidden&&!a.elementTemplate.layerLink);
  return a?{...a,elementTemplate:{...a.elementTemplate,...patch,graphicSpeed:1}}:undefined;
 };
 // This authored mechanism supports explicit blood-flow narration,
 // not a mere heart mention. Recognize bounded literal process forms.
 const mechanism=text.trim().replace(/[.?!।？]$/u,'').trim();
 const bloodFlow=/^(?:how (?:does )?)?blood (?:circulates?|flows?|moves?|travels?|is pumped)(?: (?:through|around|between|from|to) (?:the )?(?:heart|lungs|body|blood vessels|arteries|veins)(?: (?:and|to|through|back to|from) (?:the )?(?:heart|lungs|body|blood vessels|arteries|veins))*)?$/i.test(mechanism)
   ||/^(?:how )?(?:the )?heart pumps blood(?: (?:through|around|to|into) (?:the )?(?:body|lungs|arteries|blood vessels))?$/i.test(mechanism)
   ||/^(?:(?:কীভাবে|কিভাবে) )?(?:(?:হৃদপিণ্ড|হৃৎপিণ্ড|হৃদয়|ফুসফুস|শরীর)(?:ের|ের|ের মধ্য|ে|ের মধ্যে)? (?:দিয়ে|মধ্যে|মাধ্যমে) )?রক্ত (?:কীভাবে |কিভাবে )?(?:সঞ্চালিত হয়|প্রবাহিত হয়|চলাচল করে)(?: (?:হৃদপিণ্ড|হৃৎপিণ্ড|হৃদয়|ফুসফুস|শরীর)(?:ের|ে)? (?:মধ্যে|দিয়ে))?$/u.test(mechanism)
   ||/^(?:हृदय|दिल|फेफड़ों|शरीर) (?:से|में|के माध्यम से) रक्त (?:कैसे )?(?:संचारित होता है|प्रवाहित होता है|बहता है)$/u.test(mechanism)
   ||/^रक्त (?:का संचार|संचार|प्रवाह) (?:कैसे होता है|होता है)$/u.test(mechanism);
 if(bloodFlow)return template('vm-blood-circulation',{});
 if(/[?？]/.test(text))return;
 const m=text.trim().match(/^([\p{L}][\p{L} ]{0,35}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)\s+(?:versus|vs\.?)\s+([\p{L}][\p{L} ]{0,35}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)[.]?$/iu);
 if(m&&m[3].toLowerCase()===m[6].toLowerCase()&&m[1].trim().toLowerCase()!==m[4].trim().toLowerCase()&&(m[3]!=='%'||Math.max(+m[2],+m[5])<=100)){
  const csv=`label,value\n${m[1].trim()},${m[2]}\n${m[4].trim()},${m[5]}`;
  try{readData('dm-compare',csv);return template('dm-compare',{dataMotion:{...defaultData('dm-compare'),title:'Narrated comparison',unit:m[3],csv,duration:reveal}});}catch{return;}
 }
 // Explicit, equally spaced annual observations; no inferred dates or units.
 const trend=text.trim().match(/^trend of ([\p{L}][\p{L} ]{0,35}):\s*(.+?)[.]?$/iu);
 if(trend){
  const rows=trend[2].split(',').map(v=>v.trim().match(/^(\d{4}):\s*(-?\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)$/i));
  if(rows.length<3||rows.length>8||rows.some(r=>!r))return;
  const points=rows.map(r=>({year:+r![1],value:+r![2],raw:r![2],unit:r![3].toLowerCase()}));
  if(points.some((p,i)=>p.unit!==points[0].unit||(i>0&&p.year!==points[i-1].year+1)||(p.unit==='%'&&(p.value<0||p.value>100))))return;
  const csv='year,'+trend[1].trim()+'\n'+points.map(p=>`${p.year},${p.raw}`).join('\n');
  try{readData('dm-line',csv);return template('dm-line',{dataMotion:{...defaultData('dm-line'),title:trend[1].trim()+' — narrated trend',unit:points[0].unit,csv,duration:reveal}});}catch{return;}
 }
 const countryData=text.trim().match(/^country data:\s*(.+?)[.]?$/iu);
 if(countryData){
  const rows=countryData[1].split(',').map(v=>v.trim().match(/^([\p{L}][\p{L} ]{0,60}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)$/iu));
  if(rows.length<2||rows.length>6||rows.some(r=>!r))return;
  const points=rows.map(r=>({name:r![1].trim(),raw:r![2],unit:r![3].toLowerCase()}));
  if(points.some(p=>p.unit!==points[0].unit||(p.unit==='%'&&+p.raw>100))||!points.some(p=>+p.raw>0))return;
  const csv='country,value\n'+points.map(p=>`${p.name},${p.raw}`).join('\n');
  try{readGeo('gm-choropleth',csv);return template('gm-choropleth',{geoMotion:{...defaultGeo('gm-choropleth'),title:'Narrated country data',unit:points[0].unit,csv,duration:reveal,simultaneous:true}});}catch{return;}
 }
 const localizedMap=literalLocalizedMapCountries(text);
 if(localizedMap.length){
  const csv='country\n'+localizedMap.join('\n');
  try{readGeo('gm-highlight',csv);return template('gm-highlight',{geoMotion:{...defaultGeo('gm-highlight'),title:'Countries mentioned',csv,duration:reveal,simultaneous:true}});}catch{return;}
 }
 const map=text.trim().match(/^(?:map of|countries:)\s+([\p{L} ,]+?)[.]?$/iu);
 if(map){const names=map[1].split(/,|\band\b/i).map(s=>s.trim()).filter(Boolean);if(names.length&&names.length<=6){const csv='country\n'+names.join('\n');try{const parsed=readGeo('gm-highlight',csv);if(parsed.type!=='highlight'||new Set(parsed.entries).size!==parsed.entries.length)return;return template('gm-highlight',{geoMotion:{...defaultGeo('gm-highlight'),title:'Countries mentioned',csv,duration:reveal,simultaneous:true}});}catch{return;}}}
 // Explicit editorial directions only; never populate sample evidence or imply verification.
 const chapter=text.trim().match(/^chapter ([1-9]\d?):\s*([^;:\r\n]{3,55})(?:;\s*([^;\r\n]{3,65}))?$/iu);
 if(chapter)return template('ds-chapter',{documentary:{...defaultDocumentary('ds-chapter'),title:chapter[2].trim(),body:chapter[3]?.trim()??'',date:chapter[1],source:'',entries:'',duration:reveal}});
 const quote=text.trim().match(/^quotation:\s*[“"]([^“”"\r\n]{5,90})[”"]\s*—\s*([\p{L}\p{N} .'-]{2,50})$/iu);
 if(quote)return template('ds-quote',{documentary:{...defaultDocumentary('ds-quote'),title:quote[2].trim(),body:quote[1],source:'Narrated attribution — unverified',date:'',entries:'',duration:reveal}});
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
 const normalized=text.trim().replace(/[.!]$/,'').toLowerCase();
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
 return undefined;
}

// Explicit independent clauses only: avoid splitting attributed evidence or inventing data.
export function routePulseEngines(text:string,catalog:readonly LibraryAsset[],duration:number):LibraryAsset[]{
 const single=routePulseEngine(text,catalog,duration);
 if(single)return [single];
 if(duration<4||/[?？]|\b(?:not|never|no|without|if|might|could|hypothetical|fictional|according to|chapter|quotation|historical timeline)\b/i.test(text))return [];
 const clauses=text.split(/;|\s+\band then\b\s+/i).map(s=>s.trim()).filter(Boolean);
 if(clauses.length!==2)return [];
 const routes=clauses.map(c=>routePulseEngine(c,catalog,duration));
 if(!routes[0]||!routes[1])return [];
 const family=(a:LibraryAsset)=>a.elementTemplate.graphicKind?.split('-')[0];
 if(family(routes[0])===family(routes[1]))return [];
 return [routes[0],routes[1]];
}
