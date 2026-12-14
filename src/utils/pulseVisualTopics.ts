// Unicode boundaries prevent incidental substring matches (capacity, serverless, etc.).
// Explicit subject phrases outrank broad contextual words. Ties retain the existing topic order.
const boundary=(pattern:string)=>new RegExp('(?<![\\p{L}\\p{M}\\p{N}])(?:'+pattern+')(?![\\p{L}\\p{M}\\p{N}])','iu');
const rules=[
 ['subsidence','land\\s+subsidence|groundwater(?:\\s+extraction)?|aquifers?|भूजल|ভূগর্ভস্থ\\s+জল','subsidence'],
 ['forest','deforestation|habitat\\s+loss|forest\\s+loss|वनों\\s+की\\s+कटाई|বনভূমি','forests?|logging|जंगल'],
 ['industry','assembly\\s+lines?|industrial\\s+factories|manufacturing|manufactures?|कारखाना|কারখানা','factor(?:y|ies)|industrial|industry|industries'],
 ['energy','wind\\s+(?:turbines?|power|energy|farms?)|पवन\\s+(?:ऊर्जा|टरबाइन)|বায়ু\\s+শক্তি|solar\\s+panels?|solar\\s+energy|power\\s+grids?|सौर\\s+ऊर्जा|সৌর\\s+শক্তি','solar|renewables?|renewable\\s+energy|सौर|সৌর'],
 ['ocean','plastic\\s+waste|sea\\s+levels?|coral\\s+reefs?|marine\\s+pollution','oceans?|marine|corals?|समुद्र|সমুদ্র'],
 ['city','urban\\s+traffic|urban\\s+housing|city\\s+planning','urban|cit(?:y|ies)|housing|traffic|नगर|শহর'],
 ['orbit','space\\s+debris|orbiting\\s+satellites?|satellites?|उपग्रह|উপগ্রহ','orbits?|orbital'],
 ['soil','soil\\s+erosion|topsoil|desertification|मृदा|মাটি\\s+ক্ষয়','sediments?'],
 ['water','water\\s+treatment|water\\s+purification|wastewater','sewage'],
 ['health','hospitals?|medical\\s+treatment|अस्पताल|হাসপাতাল','doctors?|medical|hearts?|blood|patients?|health'],
 ['computing','microchips?|processors?|semiconductors?|data\\s+cent(?:er|re)s?|computers?|कंप्यूटर|কম্পিউটার','servers?|digital'],
 ['agriculture','agricultur(?:e|al)|farming|crop\\s+harvesting|irrigation|कृषि|কৃষি','crops?|harvest(?:ing)?'],
 ['economy','supply\\s+chains?|container\\s+ports?|logistics','trade|shipping']
] as const;
export type VisualTopic=typeof rules[number][0];
const compiled=rules.map(([name,specific,broad])=>({name,specific:boundary(specific),broad:boundary(broad)}));
export const visualTopics=rules.map(([name,specific,broad])=>[name,boundary(specific+'|'+broad)] as const);
export function matchVisualTopic(text:string):VisualTopic|undefined {
 const normalized=text.normalize('NFKC');
 return compiled.find(rule=>rule.specific.test(normalized))?.name ?? compiled.find(rule=>rule.broad.test(normalized))?.name;
}
const wind=boundary('wind\\s+(?:turbines?|power|energy|farms?)|पवन\\s+(?:ऊर्जा|टरबाइन)|বায়ু\\s+শক্তি');
const solar=boundary('solar|सौर|সৌর');
export function energySubject(text:string):'wind'|'solar'|'grid' {
 const normalized=text.normalize('NFKC');
 if(wind.test(normalized))return 'wind';
 if(solar.test(normalized))return 'solar';
 return 'grid';
}
