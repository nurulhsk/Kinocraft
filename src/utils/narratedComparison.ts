import { editorialDigits, editorialIsNegated, editorialQuantities } from './editorialLanguage';

export interface NarratedComparison {
 csv:string;
 unit:string;
 items:readonly {label:string;value:number;literal:string}[];
}
const unitAliases:Readonly<Record<string,string>>={
 '%':'%',percent:'%',শতাংশ:'%',प्रतिशत:'%',
 kg:'kg',কেজি:'kg',किलो:'kg',
 km:'km',kilometer:'km',kilometers:'km',kilometre:'km',kilometres:'km',কিলোমিটার:'km',কিমি:'km',किलोमीटर:'km',
 m:'m',meter:'m',meters:'m',metre:'m',metres:'m',মিটার:'m',मीटर:'m',
 tonnes:'tonnes',million:'million',billion:'billion',
};
/** An explicit two-row dataset only. Shared number parser handles grouping,
 * Unicode digits and written units; no inferred labels, totals, units or
 * conversions. The original caption remains unchanged. */
export function parseNarratedComparison(caption:string):NarratedComparison|undefined{
 if(/[?？]|\b(?:if|might|could|hypothetical|fictional|suppose|estimated)\b|(?:যদি|হয়তো|হয়তো|সম্ভবত|अगर|यदि|शायद)/iu.test(caption)||editorialIsNegated(caption))return;
 const clean=caption.trim().replace(/[.।]$/u,'');
 // Accept complete, parallel spoken quantitative clauses as well as the
 // previous colon form. Repeated predicates (or explicit contrast) keep
 // the two values attached to their literal labels, never inferred.
 const parts=clean.split(/\s*(?:,\s*)?\s+(?:versus|vs\.?|while|whereas|বনাম|তুলনায়|তুলনায়|অন্যদিকে|बनाम|के मुकाबले|जबकि)\s+/iu);
 if(parts.length!==2)return;
 const rows=parts.map(part=>{
  const m=part.trim().match(/^([\p{L}][\p{L}\p{M} ]{0,35})\s*[:：]\s*(.+)$/u)
   ??part.trim().match(/^([\p{L}][\p{L}\p{M} ]{0,35}?)\s+(?:accounts? for|makes? up|represents?|has|is|was|reaches?|এর হার|হল|হয়|रहा|है|था)\s+(.+)$/iu);
  if(!m)return;
  const quantity=editorialDigits(m[2].trim()).toLowerCase();
  // These three legacy explicit units are supported by existing routing.
  // The shared quantity parser does not list them; isolate only their suffix
  // without duplicating the numerical grammar and require total coverage.
  const legacy=quantity.match(/\s*(tonnes|million|billion)$/u);
  const numericSource=legacy?quantity.slice(0,legacy.index).trim():quantity;
  const qs=editorialQuantities(numericSource);
  if(qs.length!==1||qs[0].literal.toLowerCase()!==numericSource||legacy&&qs[0].unit)return;
  const unit=unitAliases[legacy?.[1]??qs[0].unit];
  if(!unit||qs[0].value<0||qs[0].value>1e15||(unit==='%'&&qs[0].value>100))return;
  return {label:m[1].trim().normalize('NFC'),literal:m[2].trim(),value:qs[0].value,unit};
 });
 const [a,b]=rows;
 if(!a||!b||a.unit!==b.unit||a.label.toLowerCase().replace(/\s+/g,' ')===b.label.toLowerCase().replace(/\s+/g,' ')||(!a.value&&!b.value))return;
 const items=[a,b].map(({unit,...item})=>item);
 return {csv:'label,value\n'+items.map(({label,value})=>label+','+value).join('\n'),unit:a.unit,items};
}
