/** Small, conservative multilingual lexical safeguards. They are not a
 * general parser or trained model. Keep the authored caption unchanged. */
export function editorialDigits(text:string):string{
 return text.normalize('NFC').replace(/[০-৯०-९０-９]/g,ch=>{const c=ch.codePointAt(0)!;return String(c-(c>=0xff10?0xff10:c>=0x09e6?0x09e6:0x0966))}).replace(/[−－]/g,'-').replace(/％/g,'%').replace(/，/g,',').replace(/．/g,'.').replace(/＋/g,'+');
}
export function editorialWords(text:string):string[]{
 return text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu)??[];
}
const bnNeg=new Set('না নেই নয় নয় নই নন বিনা আসেনি যায়নি যায়নি হয়নি হয়নি করেনি বলেনি ঘটেনি দেখেনি পায়নি পায়নি পারেনি বসেনি চলেনি পড়েনি পড়েনি ভাসেনি উড়েনি উড়েনি নড়েনি নড়েনি ডোবেনি উঠেনি ওঠেনি নামেনি চলেনি ঘোরেনি'.normalize('NFC').split(' '));
const hiNeg=new Set('नहीं नही न मत बिना'.split(' '));
export function editorialIsNegated(text:string):boolean{
 // Inclusive/affirmative English idioms and numbered labels are not
 // absence claims. Removing just these phrases retains other negatives.
 const en=text.normalize('NFC').toLowerCase().replace(/\b(?:not only|no doubt|no wonder)\b|\bno\.\s*(?=\d)/g,'');
 if(/\b(?:not|never|no|no longer|without|failed to|cannot|isn['’]t|aren['’]t|doesn['’]t|don['’]t|didn['’]t|can['’]t|won['’]t)\b/.test(en))return true;
 return editorialWords(text).some(w=>bnNeg.has(w)||hiNeg.has(w));
}
export function editorialClauses(text:string):string[]{
 return text.normalize('NFC').toLowerCase().split(/[;।!?]|\b(?:but|however|then|yet)\b|(?<![\p{L}\p{M}])(?:কিন্তু|তারপর|বরং|लेकिन|फिर|बल्कि)(?![\p{L}\p{M}])/gu).filter(s=>s.trim());
}
export interface EditorialQuantity {literal:string;value:number;unit:string}
/** A single literal may contain Western or Indian grouping. Reject malformed
 * comma groups (do not invent fragments or infer an ambiguous decimal comma).
 * ASCII, Bengali and Devanagari numerals use the same exact value. */
export function editorialQuantities(text:string):EditorialQuantity[]{
 const normalized=editorialDigits(text);
 const matches=normalized.matchAll(/(?<![\p{L}\p{M}\p{N}])((?:(?<!\d)[+-])?\d+(?:,\d+)*(?:\.\d+)?)(?:\s*((?:%|percent|kilometers?|kilometres?|km|meters?|metres?|m|hours?|minutes?|seconds?|years?|times|kg|কিলোমিটার|কিমি|মিটার|শতাংশ|ঘণ্টা|ঘন্টা|মিনিট|সেকেন্ড|বছর|গুণ|কেজি|किलोमीटर|मीटर|प्रतिशत|घंटे|घंटा|मिनट|सेकंड|सेकण्ड|वर्ष|साल|गुना|किलो))(?:(?<=%)|(?![\p{L}\p{M}])))?/giu);
 const out:EditorialQuantity[]=[];
 for(const m of matches){
  const token=m[1], integer=token.replace(/^[+-]/,'').split('.')[0];
  if(integer.includes(',')&&!/^\d{1,3}(?:,\d{3})+$/.test(integer)&&!/^\d{1,2}(?:,\d{2})+,\d{3}$/.test(integer))continue;
  const value=Number(token.replace(/,/g,''));
  if(Number.isFinite(value))out.push({literal:m[0].trim(),value,unit:(m[2]??'').toLowerCase()});
 }
 return out;
}
