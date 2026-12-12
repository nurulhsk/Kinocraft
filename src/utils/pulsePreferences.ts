import type {CanvasElement} from '../types/studio';
type Animation=CanvasElement['animation'];
const key='kinocraft.pulse.preferences.v1';
const allowed=['zoom-in','slide-up','slide-down','slide-left','slide-right','pop'];
export type PulsePreferences={enabled:boolean;counts:Record<string,number>};
const empty=():PulsePreferences=>({enabled:false,counts:{}});
export function readPulsePreferences():PulsePreferences {
 try {const raw=JSON.parse(localStorage.getItem(key)??'null');if(!raw||typeof raw!=='object')return empty();const counts:Record<string,number>={};for(const [k,v] of Object.entries(raw.counts??{}).slice(0,100)){if(/^(image|vector-icon|pattern-visual|graphic-shape):/.test(k)&&allowed.includes(k.split(':')[1])&&typeof v==='number'&&Number.isInteger(v)&&v>0)counts[k]=Math.min(20,v);}return {enabled:raw.enabled===true,counts};}catch{return empty();}
}
function save(p:PulsePreferences):boolean {try{localStorage.setItem(key,JSON.stringify(p));return true;}catch{return false;}}
export function enablePulsePreferences(enabled:boolean){return save({...readPulsePreferences(),enabled});}
export function resetPulsePreferences(){return save({...empty(),enabled:readPulsePreferences().enabled});}
export function learnPulseCorrection(p:PulsePreferences,target:CanvasElement,patch:Partial<CanvasElement>):PulsePreferences {
 if(!p.enabled||!target.label.startsWith('AssetVault · ')||!/-directed-\d+$/.test(target.id)||!['image','vector-icon','pattern-visual','graphic-shape'].includes(target.type)||!patch.animation||patch.animation===target.animation||!allowed.includes(patch.animation))return p;
 const k=`${target.type}:${patch.animation}`, old=`${target.type}:${target.animation}`;
 const counts={...p.counts,[k]:Math.min(20,(p.counts[k]??0)+1)};
 if(counts[old]>0){counts[old]--;if(!counts[old])delete counts[old];}
 return {...p,counts};
}
export function recordPulseCorrection(target:CanvasElement,patch:Partial<CanvasElement>){const p=readPulsePreferences(),next=learnPulseCorrection(p,target,patch);if(next!==p)save(next);}
export function preferredPulseEntrance(p:PulsePreferences,type:CanvasElement['type'],ordered:Animation[],used:Animation[],protectedMotion:boolean):Animation {
 const available=ordered.filter(a=>!used.includes(a));const baseline=available[0]??ordered[0];if(!p.enabled||protectedMotion)return baseline;
 const ranked=available.map(a=>({a,n:p.counts[`${type}:${a}`]??0})).sort((a,b)=>b.n-a.n);return ranked[0]&&ranked[0].n>=3&&ranked[0].n>(ranked[1]?.n??0)&&ranked[0].n>(p.counts[`${type}:${baseline}`]??0)?ranked[0].a:baseline;
}
