import type {LibraryAsset} from '../types/studio';
// Only classify known visual families; imported images have no inferred style.
export function pulseVisualFamily(asset:LibraryAsset):string|undefined {
 if(asset.isCustom)return undefined;
 if(asset.elementTemplate.type==='vector-icon'&&asset.elementTemplate.lucideIconName)return 'outline-icon';
 if(asset.elementTemplate.type==='image'&&['water-cycle','solar-power','plant-growth','industrial-manufacturing'].some(key=>asset.id===`concept-illustration-${key}`))return 'editorial-flat';
 return undefined;
}
export function pulseCompatibilityBonus(asset:LibraryAsset,selected:readonly LibraryAsset[]):number {
 const family=pulseVisualFamily(asset);
 if(!family||!selected.length)return 0;
 const families=selected.map(pulseVisualFamily);
 // Mixed or unknown groups are not a reliable style reference.
 return families.every(f=>f===family)?1.5:0;
}
