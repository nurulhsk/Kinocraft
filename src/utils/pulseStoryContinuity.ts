import type { LibraryAsset } from '../types/studio';
// Resolve only explicit singular demonstrative references to a previously named subject.
// Never infer an antecedent from an ambiguous pronoun or a multi-subject scene.
export function pulseStoryReference(text:string, previous:readonly LibraryAsset[], sameChapter:boolean):LibraryAsset|undefined {
 if(!sameChapter||previous.length!==1||/[?]|\b(?:not|never|without|no|may|might|could|if|but|however)\b/i.test(text))return;
 const asset=previous[0];
 if(!['image','vector-icon'].includes(asset.elementTemplate.type))return;
 const match=/^\s*(?:this|that|the same)\s+([\p{L}\p{M}]+)\b/iu.exec(text);
 if(!match)return;
 const name=asset.name.toLowerCase().normalize('NFKC');
 return name===match[1].toLowerCase().normalize('NFKC')?asset:undefined;
}
