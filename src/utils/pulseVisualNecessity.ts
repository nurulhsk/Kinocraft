// Conservative discourse filtering: do not mistake narration scaffolding for subjects.
// Preserve explicit lists, relationships, and protected semantic/engine selections.
const scaffolding = /^(?:actually|basically|essentially|obviously|interestingly|fortunately|unfortunately|simply|indeed|perhaps|however|therefore|moreover|furthermore|firstly|secondly|finally|now|well)$/i;
export function isPulseScaffolding(query:string, at:number, tokens:readonly string[]):boolean {
 return at===0 && tokens.length>1 && scaffolding.test(query);
}
const equivalents:readonly (readonly string[])[]=[['car','automobile'],['bike','bicycle'],['tv','television'],['phone','telephone'],['airplane','aeroplane']];
export function isPulseRestatement(previous:string,current:string,between:readonly string[]):boolean {
 if(!/^(?:also known as|in other words|or simply|that is)$/.test(between.join(' ')))return false;
 return equivalents.some(group=>group.includes(previous)&&group.includes(current));
}
