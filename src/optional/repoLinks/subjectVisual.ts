import type { CanvasElement, Scene } from '../../types/studio';

/**
 * Script-matched subject visual (owner 2026-12-24: "Now it's
 * changed but not matching with script").
 *
 * Colour variety alone does not make a scene about its line.
 * When a generated scene is text-only (the engine gave it no
 * image, icon or graphic of its own), the bridge reads the
 * caption, finds the subject the line is actually about, and
 * draws that subject as a flat illustration panel beside the
 * text. Subjects are matched in English, Bengali and Hindi,
 * most specific first, so "bottom trawling destroys the sea
 * floor" draws the sea, not a generic chart.
 */
export type SubjectKind =
  | 'sea' | 'forest' | 'factory' | 'solar' | 'money' | 'city'
  | 'village' | 'people' | 'school' | 'health' | 'technology'
  | 'space' | 'rain' | 'mountain' | 'farm' | 'food' | 'transport'
  | 'time' | 'chart' | 'warning' | 'heart' | 'music' | 'climate'
  | 'sport' | 'animal' | 'winter' | 'everest' | 'depth' | 'redlight' | 'diver' | 'glowfish'
  | 'titanic' | 'submarine' | 'snailfish' | 'trench' | 'pressure' | 'marsmap' | 'home' | 'lighthouse' | 'cafe' | 'volcano' | 'bee' | 'library' | 'market';

const SUBJECTS: [SubjectKind, string, RegExp][] = [
  ['library', 'Old library', /\b(?:library|libraries|bookshelf|bookshelves|reading room)\b/i],
  ['volcano', 'Volcano', /\b(?:volcano|lava|eruption|erupts?)\b/i],
  ['bee', 'Bee', /\b(?:bees?|honey|hive|pollinat\w*)\b/i],
  ['lighthouse', 'Lighthouse', /\b(?:lighthouse|harbou?r wall|keeper climbed)\b/i],
  ['everest', 'Everest underwater', /\b(?:everest|mount everest)\b|এভারেস্ট/i],
  ['titanic', 'Titanic', /\b(?:titanic|shipwreck|wreck)\b|টাইটানিক|ধ্বংসাবশেষ/i],
  ['snailfish', 'Snailfish', /\b(?:snailfish|deepest fish)\b|স্নেইলফিশ/i],
  ['marsmap', 'Maps of Mars', /\b(?:mars|red planet)\b/i],
  ['trench', 'Deep ocean floor', /\b(?:challenger deep|trench|touch the bottom|ocean floor|sea floor|deepest part)\b|চ্যালেঞ্জার|গভীরতম খাদ/i],
  ['submarine', 'Submarine', /\b(?:submarine|abyss|soda can)\b/i],
  ['diver', 'Deep diver', /\b(?:dive|diver|diving|tank on)\b/i],
  ['glowfish', 'Own light', /\b(?:own light|bioluminescen\w*|make its own|sunlight is gone)\b|জ্বলজ্বলে মাছ|অদ্ভুত আলো/i],
  ['redlight', 'Red light gone', /\b(?:red light|bleed green|blood.*green)\b|লাল আলো/i],
  ['pressure', 'Crushing pressure', /\b(?:pressure|weight of a car|thumbnail|crush\w*)\b/i],
  ['depth', 'Depth', /\b\d[\d,]*\s*(?:meters|metres)\b|\b\d[\d,]*\s*(?:kilometers|kilometres|km)\b(?!\s*(?:an hour|per hour|\/h))(?=[^.]*\b(?:deep|down|underwater|below|depth)\b)|\bhow deep\b|\blet'?s sink\b|\bsinking\b|[০-৯0-9][০-৯0-9,]*\s*(?:মিটার|কিলোমিটার)|গভীর/i],
  ['music', 'Music', /\b(?:music|songs?|sing(?:s|ing)?|melody|voice|sound|piano|concert|guitar|violin|drums?)\b|গান|সুর|রেডিও|कণ্ঠ|गाना|आवाज़|रेडियो/i],
  ['cafe', 'Café', /\b(?:cafe|café|coffee|tea stall|bakery)\b/i],
  ['home', 'Home object', /\b(?:house|home|key|keys|door|window|table|chair|lamp|bed|room|kitchen table|lock)\b|চাবি|দরজা|জানালা|টেবিল|চেয়ার|বিছানা|ঘর|चाबी|दरवाज़ा|खिड़की/i],
  ['sport', 'Sport', /\b(?:cricket|football|soccer|match|goal|goalkeeper|penalty|stadium|player|bat|ball|wicket)\b|ক্রিকেট|ফুটবল|খেলোয়াড়|মাঠ|বল|गेंद|मैच/i],
  ['animal', 'Animal', /\b(?:cats?|dogs?|birds?|bees?|goats?|cows?|hens?|butterfl\w*|elephant|tiger|lion|horse|monkey)\b|বিড়াল|কুকুর|হাতি|বাঘ|ঘোড়া|बिल्ली|कुत्ता/i],
  ['winter', 'Winter', /\b(?:winter|snow|fog|frost|cold morning)\b|শীত|কুয়াশা|বরফ|ঠান্ডা|सर्दी|कोहरा/i],
  ['sea', 'Sea', /\b(?:sea|ocean|trawl\w*|fish\w*|boats?|ships?|waves?|lake|pond|coast|beach|underwater|harbou?r|lighthouse|port|sail\w*|coral)\b|সমুদ্র|মাছ|নৌকা|সমুদ্রতল|समुद्र|मछली|नाव/i],
  ['forest', 'Forest', /\b(?:forests?|trees?|jungle|leaf|leaves|deforestation|woodland)\b|বন|গাছ|জঙ্গল|जंगल|पेड़/i],
  ['factory', 'Factory', /\b(?:factory|factories|industrial|industry|manufactur\w*|smoke|chimney|plant)\b|কারখানা|ধোঁয়া|कारखाना|धुआँ/i],
  ['solar', 'Energy', /\b(?:solar|energy|electricity|power|fuel|battery|wind turbine)\b|বিদ্যুৎ|শক্তি|ऊर्जा|बिजली/i],
  ['climate', 'Climate', /\b(?:climate|carbon|emission\w*|pollution|warming|greenhouse|environment)\b|জলবায়ু|দূষণ|जलवायु|प्रदूषण/i],
  ['money', 'Money', /\b(?:money|profit|cost|price|wealth|income|salary|bank|rupee|dollar|crore|lakh|trillion|billion)\b|টাকা|লাভ|কোটি|पैसा|लाभ|करोड़/i],
  ['market', 'Market celebration', /\b(?:market|celebrat\w*|festival|fair|bazaar|parade|crowd cheered)\b/i],
  ['city', 'City', /\b(?:city|cities|building|buildings|street|urban|traffic|apartment)\b|শহর|शहर/i],
  ['rain', 'Rain & river', /\b(?:rain|river|water|flood|drought|cloud|monsoon)\b|বৃষ্টি|নদী|পানি|জল|बारिश|नदी|पानी/i],
  ['village', 'Village', /\b(?:village|hut|courtyard|neighbour|neighbor)\b|গ্রাম|উঠান|गाँव/i],
  ['school', 'Learning', /\b(?:school|students?|teachers?|books?|learn\w*|education|exams?|study|library|readers?|fractions?)\b|স্কুল|বই|পড়া|পরীক্ষা|स्कूल|किताब|पढ़ाई|परीक्षा/i],
  ['health', 'Health', /\b(?:health|doctor|hospital|disease|medicine|patient|body|brain|heart attack)\b|স্বাস্থ্য|ডাক্তার|হাসপাতাল|स्वास्थ्य|डॉक्टर/i],
  ['technology', 'Technology', /\b(?:technology|computer|phone|internet|software|app|apps|data|digital|network|robot|artificial intelligence|workspace|telemetry|dashboard)\b|প্রযুক্তি|ফোন|কম্পিউটার|तकनीक|फोन/i],
  ['space', 'Space', /\b(?:space|star|stars|moon|mars|planet|galaxy|rocket|universe|night sky)\b|আকাশ|তারা|চাঁদ|आकाश|तारा|चाँद/i],
  ['mountain', 'Mountain', /\b(?:mountain|hill|peak|valley|rock|stone)\b|পাহাড়|पहाड़/i],
  ['farm', 'Farm', /\b(?:farm\w*|fields?|crops?|harvest\w*|seeds?|garden|wheat|tomato\w*|planted|planting)\b|খেত|কৃষক|ছাগল|गोat|खेत|किसान|बकरी/i],
  ['food', 'Food', /\b(?:food|eat|eating|rice|meal|hungry|hunger|kitchen|cook|chef|soup|salt|tasted?|bread|mangoes|oranges)\b|খাবার|ভাত|রান্না|চাল|মাংস|বিরিয়ানি|মসলা|ঘি|खाना|भूख|रसोई/i],
  ['transport', 'Journey', /\b(?:cars?|bus|trains?|roads?|journey|travel\w*|flights?|airport|station|bicycle|bridge|boat)\b|গাড়ি|বাস|রেল|यात्रा|गाड़ी/i],
  ['time', 'Time', /\b(?:time|clock|hour|hours|minute|minutes|second|seconds|day|days|year|years|morning|night)\b|সময়|ঘড়ি|समय|घड़ी/i],
  ['chart', 'Growth', /\b(?:growth|grow|growing|increase|rise|rising|chart|graph|percent|engagement|retention|analytics|performance|weekly)\b|বৃদ্ধি|शতাংশ|बढ़|प्रतिशत/i],
  ['warning', 'Warning', /\b(?:danger|warning|risk|problem|crisis|destroy\w*|damage|death|dead|gone|disappear\w*|threat)\b|বিপদ|সমস্যা|মৃত্যু|खतरा|समस्या|मौत/i],
  ['heart', 'Heart', /\b(?:love|heart|feel\w*|emotion|happy|sad|lonely|miss|attention)\b|ভালোবাসা|মন|ভালো|प्यार|दिल|मन/i],
  ['people', 'People', /\b(?:people|person|man|woman|girl|boy|child|children|family|mother|father|friend|human|humans|worker|workers|team|teams|user|users)\b|মানুষ|মেয়ে|ছেলে|শিশু|পরিবার|মা|বন্ধু|लोग|लड़की|बच्चे|परिवार|माँ|दोस्त/i],
];

/**
 * Bengali substring traps (owner 2026-12-24, holdout audit): খেলাম
 * (I ate) contains খেলা (play), কোম্পানি contains পানি (water), বন্ধু
 * contains বন (forest). A Bengali cue only counts as a whole word,
 * allowing common noun suffixes (গাছের, নদীতে, টাকাগুলো) — never as a
 * substring inside a different word. General rule, every script.
 */
const BN_CHAR = /[\u0980-\u09FF]/;
const BN_SUFFIX = /^(?:ের|গুলো|গুলি|খানা|টা|টি|তে|য়|কে|র|ে|ও|ই)?(?![\u0980-\u09FF])/;
export function bnSafeMatch(rx: RegExp, text: string): RegExpMatchArray | null {
  const global = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g');
  for (const m of text.matchAll(global)) {
    const at = m.index ?? 0;
    const before = at > 0 ? text[at - 1] : '';
    const matched = m[0];
    const startsBn = BN_CHAR.test(matched[0] ?? '');
    const endsBn = BN_CHAR.test(matched[matched.length - 1] ?? '');
    if (startsBn && BN_CHAR.test(before)) continue;
    if (endsBn && !BN_SUFFIX.test(text.slice(at + matched.length))) continue;
    return m;
  }
  return null;
}
export const bnSafeTest = (rx: RegExp, text: string): boolean => bnSafeMatch(rx, text) !== null;

/** Meaning composition, not first keyword: every subject the line
 * names is scored — specificity (list order), how early it is named,
 * and how many of its cues appear. Primary = what the line is about;
 * secondary = the relation object it happens with/in (music IN a
 * café, boat BY a lighthouse), composited into the same scene. */
export function subjectsForCaption(caption: string): { kind: SubjectKind; label: string; cue: string; cueIndex: number }[] {
  const scored = SUBJECTS.map(([kind, label, rx], order) => {
    const m = bnSafeMatch(rx, caption);
    if (!m) return null;
    const cues = caption.match(new RegExp(rx.source, 'gi'))?.length ?? 1;
    const early = 1 - Math.min(1, (m.index ?? 0) / Math.max(1, caption.length));
    return { kind, label, cue: m[0], cueIndex: m.index ?? 0, score: (SUBJECTS.length - order) + early * 3 + Math.min(3, cues - 1) * 2 };
  }).filter(Boolean) as { kind: SubjectKind; label: string; cue: string; cueIndex: number; score: number }[];
  return scored.sort((a, b) => b.score - a.score).slice(0, 2)
    .map(({ kind, label, cue, cueIndex }) => ({ kind, label, cue, cueIndex }));
}
export function subjectForCaption(caption: string): { kind: SubjectKind; label: string } | null {
  return subjectsForCaption(caption)[0] ?? null;
}

/** Flat illustration per subject, drawn in the scene palette. */
function art(kind: SubjectKind, accent: string, soft: string): string {
  const g = '#F4F6F8';
  switch (kind) {
    case 'everest': return `<rect width="480" height="300" fill="#BFE8F5"/><path d="M0 92 Q40 74 80 92 T160 92 T240 92 T320 92 T400 92 T480 92 V300 H0Z" fill="#14708F"/><path d="M0 130 Q40 114 80 130 T160 130 T240 130 T320 130 T400 130 T480 130 V300 H0Z" fill="#0E5A78" opacity=".85"/><path d="M30 300 L240 105 L450 300Z" fill="#4A657C"/><path d="M240 105 L450 300 H310 L240 185Z" fill="#38506A"/><path d="M120 300 L240 170 L360 300Z" fill="#2E4359" opacity=".8"/><path d="M182 168 L240 105 L300 168 L266 150 L240 180 L214 150Z" fill="${g}"/><path d="M150 232 l34-44 26 30M300 238 l-30-40" stroke="#5B7A90" stroke-width="8" fill="none" stroke-linecap="round"/><g fill="#DFF6FF" opacity=".9"><circle cx="92" cy="150" r="7"/><circle cx="112" cy="122" r="5"/><circle cx="368" cy="205" r="6"/><circle cx="388" cy="178" r="4"/></g><path d="M58 212 q20-15 40 0 q-20 13-40 0Z" fill="${accent}"/><circle cx="88" cy="209" r="3.5" fill="#10222B"/><path d="M382 252 q17-12 34 0 q-17 11-34 0Z" fill="${soft}"/>`;
    case 'depth': return `<path d="M0 60 Q60 42 120 60 T240 60 T360 60 T480 60 V300 H0Z" fill="#0E3A52"/><path d="M0 150 Q60 132 120 150 T240 150 T360 150 T480 150 V300 H0Z" fill="#0A2A3E"/><path d="M0 240 Q60 222 120 240 T240 240 T360 240 T480 240 V300 H0Z" fill="#061C2B"/><path d="M240 55 V245" stroke="${accent}" stroke-width="7" stroke-dasharray="4 14" stroke-linecap="round"/><path d="M222 228 l18 30 18-30Z" fill="${accent}"/>`;
    case 'redlight': return `<path d="M0 90 Q60 72 120 90 T240 90 T360 90 T480 90 V300 H0Z" fill="#0E3A52"/><circle cx="150" cy="170" r="58" fill="#E5484D" opacity=".28"/><circle cx="150" cy="170" r="34" fill="#E5484D" opacity=".45"/><path d="M118 138 L182 202M182 138 L118 202" stroke="${g}" stroke-width="13" stroke-linecap="round"/><path d="M330 118 C344 146 362 166 362 192 a32 32 0 1 1-64 0 c0-26 18-46 32-74Z" fill="#57E389"/><ellipse cx="317" cy="196" rx="8" ry="14" fill="#D8FFE4" opacity=".75" transform="rotate(-18 317 196)"/><path d="M282 272 q48-34 96 0 l-8 28 H290Z" fill="#C98A5E"/><ellipse cx="330" cy="252" rx="17" ry="10" fill="#E8B48C"/>`;
    case 'diver': return `<path d="M0 70 Q60 52 120 70 T240 70 T360 70 T480 70 V300 H0Z" fill="#0E3A52"/><circle cx="300" cy="120" r="27" fill="#E8B48C"/><rect x="262" y="140" width="30" height="78" rx="14" fill="${soft}"/><path d="M300 148 q-52 30-58 92M300 155 q48 22 84 6M285 215 l-42 58M305 218 l30 60" stroke="${g}" stroke-width="19" fill="none" stroke-linecap="round"/><path d="M232 278 l-34 12 40 8ZM338 282 l36 6-34 14Z" fill="${accent}"/><g fill="${soft}" opacity=".8"><circle cx="345" cy="88" r="8"/><circle cx="365" cy="64" r="6"/><circle cx="330" cy="52" r="5"/></g>`;
    case 'glowfish': return `<rect width="480" height="300" fill="#04121F"/><path d="M90 165 q85-72 190-38 q62 20 92 38 q-30 20-92 40 q-105 32-190-40Z" fill="#2A6B8F"/><path d="M372 165 l62-42 v84Z" fill="#2A6B8F"/><circle cx="150" cy="152" r="9" fill="${accent}"/><path d="M185 118 q-14-44 34-58" stroke="${accent}" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="226" cy="58" r="15" fill="${accent}"/><circle cx="226" cy="58" r="27" fill="${accent}" opacity=".25"/><g fill="${soft}"><circle cx="240" cy="185" r="7"/><circle cx="285" cy="195" r="6"/><circle cx="325" cy="182" r="7"/><circle cx="205" cy="198" r="5"/></g>`;
    case 'titanic': return `<rect width="480" height="300" fill="#061C2B"/><path d="M40 238 L120 168 H360 L425 205 L400 238Z" fill="#2A3644"/><rect x="150" y="128" width="170" height="42" fill="#33465A"/><g fill="${accent}">${[0,1,2,3,4,5].map(i=>`<circle cx="${168+i*27}" cy="149" r="6"/>`).join('')}</g><path d="M205 128 V82M300 128 V82" stroke="#46586B" stroke-width="17"/><path d="M120 168 L62 112" stroke="#46586B" stroke-width="11" stroke-linecap="round"/><path d="M0 248 Q120 230 240 248 T480 248 V300 H0Z" fill="#0A2A3E"/><path d="M385 60 l-70 92" stroke="${soft}" stroke-width="26" opacity=".16" stroke-linecap="round"/>`;
    case 'submarine': return `<rect width="480" height="300" fill="#061C2B"/><ellipse cx="225" cy="165" rx="150" ry="52" fill="#E8B33C"/><rect x="195" y="98" width="72" height="34" rx="12" fill="#C9932B"/><path d="M368 165 l58-44 v88Z" fill="#C9932B"/><g fill="#10222B"><circle cx="150" cy="162" r="13"/><circle cx="205" cy="162" r="13"/><circle cx="260" cy="162" r="13"/></g><path d="M95 165 h-42M70 128 v74" stroke="${soft}" stroke-width="11" stroke-linecap="round"/><rect x="408" y="196" width="42" height="66" rx="8" fill="#B9C4CE"/><path d="M408 214 h42M408 244 h42" stroke="#7C8A96" stroke-width="6"/><path d="M395 178 l22 14M455 178 l-20 14" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>`;
    case 'snailfish': return `<rect width="480" height="300" fill="#04121F"/><path d="M70 168 q70-58 168-44 q88 12 128 44 q-40 34-128 46 q-98 12-168-46Z" fill="#F2D7D9"/><path d="M366 168 q52-30 66 0 q-14 32-66 0Z" fill="#E8BFC4"/><circle cx="138" cy="154" r="9" fill="#16202C"/><path d="M185 205 q26 30 62 26" stroke="#E8BFC4" stroke-width="13" fill="none" stroke-linecap="round"/><g fill="${soft}" opacity=".75"><circle cx="110" cy="80" r="5"/><circle cx="300" cy="62" r="6"/><circle cx="405" cy="95" r="5"/><circle cx="240" cy="258" r="6"/></g>`;
    case 'trench': return `<rect width="480" height="300" fill="#030D17"/><path d="M0 40 L185 300 H295 L480 40 V300 H0Z" fill="#0A2438"/><path d="M185 300 L240 120 L295 300Z" fill="#04121F"/><ellipse cx="240" cy="288" rx="46" ry="8" fill="${soft}" opacity=".35"/><path d="M240 40 V250" stroke="${soft}" stroke-width="6" stroke-dasharray="3 13" stroke-linecap="round"/>`;
    case 'pressure': return `<rect width="480" height="300" fill="#061C2B"/><path d="M120 118 q10-42 58-46 h104 q44 4 62 46Z" fill="#1D6F8E"/><rect x="100" y="112" width="268" height="52" rx="16" fill="#155A75"/><circle cx="160" cy="168" r="27" fill="#10161D"/><circle cx="160" cy="168" r="12" fill="#B9C4CE"/><circle cx="308" cy="168" r="27" fill="#10161D"/><circle cx="308" cy="168" r="12" fill="#B9C4CE"/><path d="M234 185 v42" stroke="${accent}" stroke-width="13" stroke-linecap="round"/><path d="M212 212 l22 30 22-30Z" fill="${accent}"/><ellipse cx="234" cy="268" rx="72" ry="24" fill="#E8B48C"/><ellipse cx="234" cy="262" rx="42" ry="16" fill="#F6D9C3"/>`;
    case 'marsmap': return `<rect width="480" height="300" fill="#140B1E"/><circle cx="165" cy="140" r="88" fill="#C65A35"/><circle cx="132" cy="112" r="20" fill="#A84A2B"/><circle cx="198" cy="168" r="26" fill="#A84A2B"/><circle cx="178" cy="92" r="12" fill="#A84A2B"/><path d="M88 140 q77-34 154 0M165 52 q-30 88 0 176" stroke="#E8A37C" stroke-width="5" fill="none" opacity=".7"/><path d="M300 205 q45-58 92-40 q30 12 22 48 q-8 40-58 44 q-52 2-56-52Z" fill="#0E3A52"/><path d="M322 196 q30-26 62-14" stroke="${soft}" stroke-width="6" fill="none" stroke-dasharray="3 10" stroke-linecap="round"/><text x="358" y="238" font-size="30" font-weight="800" text-anchor="middle" fill="${soft}" font-family="sans-serif">?</text>`;
    case 'library': return `<rect width="480" height="300" fill="#2A1D12"/><g>${[0,1,2].map(r=>`<rect x="40" y="${52+r*78}" width="400" height="12" fill="#6E4A28"/>`+[0,1,2,3,4,5,6,7].map(i=>`<rect x="${58+i*48}" y="${14+r*78}" width="30" height="40" rx="3" fill="${[accent,soft,'#C65A35','#3E7CB1'][ (i+r)%4]}"/>`).join('')).join('')}</g><circle cx="240" cy="150" r="120" fill="${accent}" opacity=".08"/>`;
    case 'volcano': return `<rect width="480" height="300" fill="#2A1410"/><path d="M60 300 L205 110 H275 L420 300Z" fill="#4A3226"/><path d="M205 110 q35 22 70 0 l-14 34 q-21-14-42 0Z" fill="#E4572E"/><path d="M232 128 q-8 60-30 96M252 128 q10 54 34 88" stroke="#F28C28" stroke-width="13" fill="none" stroke-linecap="round"/><g fill="#FFD35C"><circle cx="215" cy="72" r="7"/><circle cx="248" cy="48" r="9"/><circle cx="282" cy="76" r="6"/></g><path d="M190 96 q50-38 100 0" stroke="#8A6A52" stroke-width="16" fill="none" stroke-linecap="round" opacity=".7"/>`;
    case 'bee': return `<rect width="480" height="300" fill="#FFF3D6"/><ellipse cx="240" cy="175" rx="82" ry="58" fill="#F2C14E"/><path d="M205 122 q-14 53 0 106M252 118 q-14 57 0 114" stroke="#2A2118" stroke-width="20" fill="none"/><circle cx="322" cy="165" r="34" fill="#2A2118"/><circle cx="334" cy="156" r="7" fill="#FFF"/><ellipse cx="215" cy="95" rx="58" ry="26" fill="#DFF6FF" opacity=".85" transform="rotate(-18 215 95)"/><ellipse cx="285" cy="88" rx="48" ry="22" fill="#DFF6FF" opacity=".7" transform="rotate(14 285 88)"/><path d="M158 175 l-34 12 34 12Z" fill="#2A2118"/><g fill="#E88CA0"><circle cx="90" cy="255" r="16"/><circle cx="120" cy="242" r="13"/><circle cx="390" cy="255" r="16"/></g><path d="M105 268 v22M390 268 v22" stroke="#2E7D4F" stroke-width="8"/>`;
    case 'home': return `<rect width="480" height="300" fill="#F6E8D8"/><rect x="52" y="28" width="150" height="244" rx="10" fill="#8A5A3B"/><rect x="72" y="48" width="110" height="92" rx="8" fill="none" stroke="#6E452B" stroke-width="8"/><rect x="72" y="158" width="110" height="92" rx="8" fill="none" stroke="#6E452B" stroke-width="8"/><circle cx="182" cy="152" r="10" fill="${accent}"/><rect x="300" y="42" width="128" height="128" rx="8" fill="#BFE8F5"/><path d="M364 42 V170M300 106 H428" stroke="#8A5A3B" stroke-width="9"/><circle cx="392" cy="74" r="17" fill="#F2C14E"/><g transform="rotate(-24 300 225)"><circle cx="248" cy="225" r="34" fill="none" stroke="${accent}" stroke-width="17"/><rect x="276" y="216" width="118" height="18" rx="9" fill="${accent}"/><rect x="356" y="232" width="17" height="34" fill="${accent}"/><rect x="322" y="232" width="15" height="26" fill="${accent}"/></g><path d="M250 120 l8 22 22 8-22 8-8 22-8-22-22-8 22-8Z" fill="${accent}"/>`;
    case 'lighthouse': return `<circle cx="400" cy="62" r="30" fill="${accent}"/><path d="M205 300 L228 92 H272 L295 300Z" fill="${g}"/><path d="M218 210 L282 210 L288 252 L212 252Z" fill="#E5484D"/><path d="M224 140 L276 140 L280 176 L220 176Z" fill="#E5484D"/><rect x="222" y="58" width="56" height="38" rx="6" fill="#16202C"/><circle cx="250" cy="77" r="14" fill="${accent}"/><path d="M214 58 L250 34 L286 58Z" fill="#16202C"/><path d="M278 70 L452 26 L452 118Z" fill="${accent}" opacity=".32"/><path d="M0 272 Q60 252 120 272 T240 272 T360 272 T480 272 V300 H0Z" fill="#1D6F8E"/><path d="M120 300 L185 248 H315 L375 300Z" fill="#46586B"/>`;
    case 'cafe': return `<path d="M70 118 L240 52 L410 118 L388 150 Q355 128 322 150 Q288 128 255 150 Q222 128 188 150 Q155 128 122 150 Q92 128 70 118Z" fill="#E4572E"/><rect x="105" y="150" width="270" height="118" fill="#F6E8D8"/><rect x="150" y="182" width="82" height="86" fill="#8A5A3B"/><rect x="262" y="182" width="92" height="58" fill="#BFE8F5"/><path d="M262 211 H354" stroke="#8A5A3B" stroke-width="7"/><g><path d="M330 96 h62 v34 a31 31 0 0 1-62 0Z" fill="${g}"/><path d="M392 104 q30 4 0 30" stroke="${g}" stroke-width="9" fill="none"/><path d="M348 78 q-10-16 0-30M372 78 q-10-16 0-30" stroke="${soft}" stroke-width="7" fill="none" stroke-linecap="round"/></g>`;
    case 'sport': return `<rect width="480" height="300" fill="#2E7D4F"/><path d="M0 210 H480" stroke="${g}" stroke-width="7"/><ellipse cx="240" cy="255" rx="150" ry="34" fill="none" stroke="${g}" stroke-width="6"/><rect x="205" y="120" width="70" height="120" rx="8" fill="#E8D9A8"/><g stroke="${accent}" stroke-width="7"><path d="M222 120 V240M240 120 V240M258 120 V240"/></g><circle cx="345" cy="105" r="30" fill="#E5484D"/><path d="M322 88 q23 17 46 0M322 122 q23-17 46 0" stroke="${g}" stroke-width="5" fill="none" stroke-dasharray="6 6"/><path d="M120 240 L175 120" stroke="#C98A5E" stroke-width="22" stroke-linecap="round"/><path d="M95 70 q60-34 130-18" stroke="${soft}" stroke-width="7" fill="none" stroke-dasharray="3 12" stroke-linecap="round"/>`;
    case 'animal': return `<circle cx="240" cy="165" r="88" fill="#F2A65A"/><path d="M172 105 L150 38 L218 72ZM308 105 L330 38 L262 72Z" fill="#F2A65A"/><path d="M178 92 L166 58 L200 76ZM302 92 L314 58 L280 76Z" fill="#E88CA0"/><circle cx="205" cy="155" r="11" fill="#16202C"/><circle cx="275" cy="155" r="11" fill="#16202C"/><path d="M228 190 h24 l-12 14Z" fill="#E88CA0"/><path d="M240 204 q0 16-20 16M240 204 q0 16 20 16" stroke="#16202C" stroke-width="6" fill="none" stroke-linecap="round"/><g stroke="#16202C" stroke-width="5" stroke-linecap="round"><path d="M120 180 H70M125 205 l-48 14M360 180 h50M355 205 l48 14"/></g><g stroke="#D97F35" stroke-width="9" stroke-linecap="round"><path d="M205 82 v26M240 76 v28M275 82 v26"/></g>`;
    case 'winter': return `<rect width="480" height="300" fill="#DCEBF2"/><circle cx="92" cy="62" r="30" fill="${accent}" opacity=".75"/><path d="M0 235 Q240 205 480 235 V300 H0Z" fill="#FFFFFF"/><g stroke="${soft}" stroke-width="7" stroke-linecap="round"><path d="M150 60 v64M118 92 h64M128 70 l44 44M172 70 l-44 44"/><path d="M345 45 v52M319 71 h52M327 53 l36 36M363 53 l-36 36"/></g><path d="M60 235 L105 140 L150 235Z" fill="#33586B"/><path d="M330 235 L380 125 L430 235Z" fill="#33586B"/><g fill="#FFFFFF" opacity=".85"><ellipse cx="240" cy="205" rx="190" ry="26"/><ellipse cx="150" cy="165" rx="150" ry="20"/><ellipse cx="340" cy="150" rx="140" ry="18"/></g>`;
    case 'market': return `<rect width="480" height="300" fill="#FFF1D6"/><path d="M20 58 Q240 118 460 58" stroke="${accent}" stroke-width="6" fill="none"/><g>${[0,1,2,3,4,5,6,7].map(i=>`<path d="M${48+i*54} ${72+Math.sin(i)*8} l16 26 l16-26Z" fill="${[accent,soft,'#E5484D','#57A773'][i%4]}"/>`).join('')}</g><g>${[0,1,2].map(i=>`<path d="M${45+i*150} 168 L${120+i*150} 118 L${195+i*150} 168Z" fill="${[accent,'#E4572E',soft][i]}"/><rect x="${62+i*150}" y="168" width="116" height="72" fill="#F6E8D8"/><rect x="${62+i*150}" y="196" width="116" height="14" fill="#8A5A3B"/>`).join('')}</g><g fill="#E5484D"><circle cx="95" cy="188" r="10"/><circle cx="125" cy="188" r="10"/><circle cx="245" cy="188" r="10"/></g><g fill="#F2C14E"><circle cx="395" cy="188" r="10"/><circle cx="425" cy="188" r="10"/></g><g fill="#33586B"><circle cx="150" cy="262" r="15"/><circle cx="240" cy="268" r="15"/><circle cx="330" cy="262" r="15"/></g><path d="M0 285 H480" stroke="#8A6A42" stroke-width="10"/>`;
    case 'sea': return `<circle cx="380" cy="70" r="34" fill="${accent}"/><path d="M0 190 Q60 165 120 190 T240 190 T360 190 T480 190 V300 H0Z" fill="#1D6F8E"/><path d="M0 225 Q60 205 120 225 T240 225 T360 225 T480 225 V300 H0Z" fill="#144E68"/><path d="M150 178 L330 178 L300 205 L180 205Z" fill="${g}"/><rect x="232" y="105" width="8" height="75" fill="${g}"/><path d="M240 108 L240 172 L305 172Z" fill="${accent}"/><path d="M232 118 L232 172 L182 172Z" fill="${soft}"/><path d="M90 255 q18-14 36 0 q-18 12-36 0Z" fill="${accent}"/><circle cx="118" cy="252" r="3" fill="#10222B"/>`;
    case 'forest': return `<rect width="480" height="300" fill="#DFF3E4"/><circle cx="82" cy="58" r="34" fill="${accent}"/><g stroke="#1B1B2F" stroke-width="5" fill="none" stroke-linecap="round"><path d="M330 62 q12-12 24 0 q12-12 24 0"/><path d="M382 92 q10-10 20 0 q10-10 20 0"/></g><path d="M0 248 Q240 222 480 248 V300 H0Z" fill="#2E7D4F"/><rect x="228" y="168" width="24" height="82" rx="9" fill="#6B4A2F"/><path d="M240 185 q-44-26-70-18M240 172 q40-30 68-24" stroke="#6B4A2F" stroke-width="13" fill="none" stroke-linecap="round"/><g fill="#2E9E5B"><circle cx="240" cy="105" r="72"/><circle cx="172" cy="140" r="48"/><circle cx="310" cy="138" r="50"/></g><g fill="#57C47E"><circle cx="212" cy="82" r="34"/><circle cx="282" cy="98" r="30"/><circle cx="160" cy="128" r="24"/></g><g fill="#E5484D"><circle cx="205" cy="120" r="8"/><circle cx="268" cy="78" r="8"/><circle cx="315" cy="140" r="8"/><circle cx="170" cy="158" r="7"/></g><path d="M92 250 L128 168 L164 250Z" fill="#1E6B40"/><path d="M330 250 L362 182 L394 250Z" fill="#1E6B40"/><g fill="${g}"><circle cx="70" cy="262" r="6"/><circle cx="420" cy="266" r="6"/><circle cx="150" cy="272" r="5"/></g>`;
    case 'factory': return `<path d="M0 255 H480 V300 H0Z" fill="#2A2F38"/><path d="M60 255 V150 L150 195 V150 L240 195 V120 H330 V255Z" fill="#5B6B7C"/><rect x="285" y="55" width="26" height="95" fill="#46525F"/><rect x="345" y="80" width="22" height="75" fill="#46525F"/><g fill="${soft}" opacity=".75"><circle cx="300" cy="42" r="17"/><circle cx="330" cy="30" r="22"/><circle cx="360" cy="66" r="14"/></g><g fill="${accent}"><rect x="85" y="215" width="34" height="24"/><rect x="140" y="215" width="34" height="24"/><rect x="195" y="215" width="34" height="24"/><rect x="255" y="170" width="50" height="30"/></g>`;
    case 'solar': return `<circle cx="375" cy="68" r="42" fill="${accent}"/><g stroke="${accent}" stroke-width="6" stroke-linecap="round"><path d="M375 8v-2M320 25l-12-12M430 25l12-12M300 68h-18M450 68h18"/></g><path d="M70 150 H320 L375 250 H25Z" fill="#1D4E79" stroke="${soft}" stroke-width="5"/><g stroke="${soft}" stroke-width="3"><path d="M55 195 H345M130 150 L105 250M200 150 L195 250M270 150 L290 250"/></g><path d="M165 250v28M255 250v28" stroke="#53636B" stroke-width="13"/><path d="M0 282 H480" stroke="#2E7D4F" stroke-width="10"/>`;
    case 'climate': return `<circle cx="240" cy="150" r="95" fill="#1D6F8E"/><path d="M175 95 q40-25 70 5 q-15 35-55 30 q-35-8-15-35Z" fill="#57A773"/><path d="M255 175 q45-10 60 25 q-25 35-65 18 q-20-25 5-43Z" fill="#57A773"/><path d="M150 200 q25-5 35 18 q-20 22-42 8 q-8-20 7-26Z" fill="#57A773"/><path d="M120 60 q120-45 240 0" stroke="${accent}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M355 42 l14 20-24 2Z" fill="${accent}"/>`;
    case 'money': return `<circle cx="240" cy="140" r="88" fill="${accent}"/><circle cx="240" cy="140" r="70" fill="none" stroke="#8A5A10" stroke-width="6"/><text x="240" y="172" font-size="92" font-weight="800" text-anchor="middle" fill="#5C3D08" font-family="sans-serif">₹</text><g fill="${soft}"><circle cx="105" cy="225" r="30"/><circle cx="375" cy="225" r="30"/><circle cx="140" cy="75" r="20"/><circle cx="345" cy="70" r="16"/></g>`;
    case 'city': return `<circle cx="405" cy="60" r="30" fill="${accent}"/><g fill="#334155"><rect x="40" y="130" width="75" height="150"/><rect x="130" y="80" width="90" height="200"/><rect x="235" y="115" width="70" height="165"/><rect x="320" y="60" width="85" height="220"/></g><g fill="${accent}">${[0,1,2,3].map(r=>[58,150,255,340].map(x=>`<rect x="${x}" y="${105+r*42}" width="16" height="20"/>`).join('')).join('')}</g><path d="M0 280 H480" stroke="${soft}" stroke-width="8"/>`;
    case 'village': return `<circle cx="85" cy="62" r="32" fill="${accent}"/><path d="M0 245 Q240 215 480 245 V300 H0Z" fill="#2E5C3A"/><path d="M140 245 V165 H320 V245Z" fill="#E8DCC8"/><path d="M115 168 L230 95 L345 168Z" fill="#A85B3A"/><rect x="205" y="195" width="50" height="50" fill="#6B4A2F"/><rect x="155" y="185" width="34" height="34" fill="${accent}"/><rect x="272" y="185" width="34" height="34" fill="${accent}"/><path d="M390 245 L425 150 L460 245Z" fill="#2E7D4F"/><rect x="418" y="242" width="13" height="26" fill="#6B4A2F"/>`;
    case 'school': return `<path d="M240 85 C190 55 110 50 55 70 V240 C110 220 190 225 240 255 C290 225 370 220 425 240 V70 C370 50 290 55 240 85Z" fill="${g}"/><path d="M240 85 V255" stroke="#B9C4CE" stroke-width="6"/><g stroke="${soft}" stroke-width="7" stroke-linecap="round"><path d="M90 105 H205M90 140 H205M90 175 H180M275 105 H390M275 140 H390M275 175 H365"/></g><path d="M355 205 l55-55 22 22-55 55-30 8Z" fill="${accent}"/>`;
    case 'health': return `<rect x="150" y="60" width="180" height="180" rx="28" fill="${g}"/><path d="M215 105 h50 v45 h45 v50 h-45 v45 h-50 v-45 h-45 v-50 h45Z" fill="#E5484D"/><path d="M60 262 H150 l22-38 30 62 24-24 h194" stroke="${accent}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'technology': return `<rect x="150" y="45" width="180" height="215" rx="24" fill="#16202C" stroke="${soft}" stroke-width="6"/><rect x="168" y="72" width="144" height="150" rx="10" fill="#1D3A52"/><circle cx="240" cy="238" r="9" fill="${soft}"/><path d="M240 95 l14 30 32 4-24 22 7 32-29-17-29 17 7-32-24-22 32-4Z" fill="${accent}"/><g stroke="${accent}" stroke-width="6" stroke-linecap="round"><path d="M95 105 q-28 45 0 90M385 105 q28 45 0 90"/></g>`;
    case 'space': return `<circle cx="345" cy="105" r="62" fill="${soft}"/><circle cx="322" cy="88" r="13" fill="#B9C4CE"/><circle cx="362" cy="128" r="10" fill="#B9C4CE"/><ellipse cx="345" cy="112" rx="105" ry="24" fill="none" stroke="${accent}" stroke-width="9" transform="rotate(-14 345 112)"/><g fill="${g}"><path d="M90 60 l6 16 16 6-16 6-6 16-6-16-16-6 16-6Z"/><path d="M150 180 l5 13 13 5-13 5-5 13-5-13-13-5 13-5Z"/><circle cx="70" cy="240" r="5"/><circle cx="200" cy="70" r="5"/><circle cx="430" cy="230" r="6"/></g><path d="M105 265 q60-70 130-78" stroke="${accent}" stroke-width="6" fill="none" stroke-dasharray="3 12" stroke-linecap="round"/>`;
    case 'rain': return `<g fill="${soft}"><ellipse cx="205" cy="105" rx="95" ry="42"/><circle cx="165" cy="82" r="42"/><circle cx="235" cy="75" r="50"/></g><g stroke="#5CD6FF" stroke-width="8" stroke-linecap="round"><path d="M120 165 l-16 42M195 165 l-16 42M270 165 l-16 42M345 165 l-16 42"/></g><path d="M0 258 Q60 238 120 258 T240 258 T360 258 T480 258 V300 H0Z" fill="#1D6F8E"/><circle cx="410" cy="70" r="30" fill="${accent}"/>`;
    case 'mountain': return `<circle cx="90" cy="62" r="32" fill="${accent}"/><path d="M-10 285 L150 90 L255 210 L330 115 L490 285Z" fill="#46586B"/><path d="M118 132 L150 90 L184 132 L164 122 L150 138 L136 122Z" fill="${g}"/><path d="M302 152 L330 115 L360 152 L343 143 L330 157 L317 143Z" fill="${g}"/><path d="M0 285 H480" stroke="#2E7D4F" stroke-width="12"/>`;
    case 'farm': return `<circle cx="405" cy="62" r="32" fill="${accent}"/><path d="M0 218 H480 V300 H0Z" fill="#8A6A42"/><g stroke="#6E5230" stroke-width="7"><path d="M0 246 H480M0 274 H480"/></g><g stroke="${accent}" stroke-width="8" fill="none" stroke-linecap="round">${[70,130,190,250,310,370].map(x=>`<path d="M${x} 232 V128M${x} 150 q-26-8-34-34M${x} 150 q26-8 34-34M${x} 182 q-26-8-34-34M${x} 182 q26-8 34-34"/>`).join('')}</g><g fill="${accent}">${[70,130,190,310,370].map(x=>`<ellipse cx="${x}" cy="112" rx="13" ry="24"/>`).join('')}</g><circle cx="240" cy="128" r="24" fill="#C98A5E"/><path d="M202 122 q38-26 76 0 l6 12 h-88Z" fill="#E8C86A"/><path d="M240 152 v62M240 168 l-38 30M240 168 l42-24M240 214 l-26 52M240 214 l28 52" stroke="#33586B" stroke-width="17" fill="none" stroke-linecap="round"/><path d="M282 144 l34-44" stroke="${accent}" stroke-width="9" stroke-linecap="round"/><ellipse cx="322" cy="92" rx="12" ry="22" fill="${accent}"/>`;
    case 'food': return `<path d="M90 175 H390 a150 95 0 0 1-300 0Z" fill="${soft}"/><path d="M105 168 a135 62 0 0 1 270 0Z" fill="${g}"/><circle cx="185" cy="128" r="17" fill="${accent}"/><circle cx="245" cy="112" r="20" fill="#E5484D"/><circle cx="305" cy="128" r="17" fill="#57A773"/><g stroke="${soft}" stroke-width="8" fill="none" stroke-linecap="round"><path d="M175 78 q-16-24 0-44M240 72 q-16-24 0-44M305 78 q-16-24 0-44"/></g><path d="M150 282 H330" stroke="${accent}" stroke-width="10" stroke-linecap="round"/>`;
    case 'transport': return `<path d="M0 255 H480 V300 H0Z" fill="#2A2F38"/><path d="M0 277 H480" stroke="${accent}" stroke-width="7" stroke-dasharray="42 30"/><path d="M85 240 v-55 q0-18 22-22 l38-48 q8-12 26-12 h105 q20 0 34 14 l42 46 q42 6 42 38 v39Z" fill="#1D6F8E"/><path d="M160 160 l30-38 h78 v38ZM282 122 h28 l34 38 h-62Z" fill="${soft}"/><circle cx="155" cy="242" r="30" fill="#10161D"/><circle cx="155" cy="242" r="14" fill="#B9C4CE"/><circle cx="330" cy="242" r="30" fill="#10161D"/><circle cx="330" cy="242" r="14" fill="#B9C4CE"/>`;
    case 'time': return `<circle cx="240" cy="150" r="108" fill="${g}"/><circle cx="240" cy="150" r="108" fill="none" stroke="${accent}" stroke-width="13"/><path d="M240 150 V82M240 150 L292 178" stroke="#16202C" stroke-width="14" stroke-linecap="round"/><circle cx="240" cy="150" r="13" fill="${accent}"/><g fill="#16202C"><circle cx="240" cy="64" r="7"/><circle cx="240" cy="236" r="7"/><circle cx="154" cy="150" r="7"/><circle cx="326" cy="150" r="7"/></g>`;
    case 'chart': return `<path d="M70 40 V255 H430" stroke="${soft}" stroke-width="8" fill="none"/><g><rect x="110" y="185" width="52" height="70" fill="#5B6B7C"/><rect x="185" y="150" width="52" height="105" fill="#5B6B7C"/><rect x="260" y="112" width="52" height="143" fill="${soft}"/><rect x="335" y="66" width="52" height="189" fill="${accent}"/></g><path d="M105 175 L210 138 L285 100 L385 48" stroke="${g}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M352 42 h38 v38" stroke="${g}" stroke-width="8" fill="none" stroke-linecap="round"/>`;
    case 'warning': return `<path d="M240 38 L445 262 H35Z" fill="${accent}"/><path d="M240 78 L405 245 H75Z" fill="#3A2A08"/><rect x="228" y="128" width="24" height="72" rx="10" fill="${accent}"/><circle cx="240" cy="224" r="14" fill="${accent}"/>`;
    case 'heart': return `<path d="M240 258 C120 185 72 128 72 82 a58 58 0 0 1 112-22 a58 58 0 0 1 112 22 c0 46-48 103-168 176Z" fill="#E5484D" transform="translate(28 8)"/><path d="M105 150 H185 l20-34 30 58 22-24 h118" stroke="${g}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'music': return `<circle cx="165" cy="228" r="42" fill="${accent}"/><circle cx="345" cy="205" r="42" fill="${soft}"/><path d="M205 228 V78 l180-34 v161" stroke="${g}" stroke-width="15" fill="none" stroke-linejoin="round"/><path d="M205 78 l180-34 v48 l-180 34Z" fill="${accent}"/><g fill="${soft}"><circle cx="90" cy="90" r="9"/><circle cx="425" cy="105" r="11"/><circle cx="395" cy="60" r="7"/></g>`;
    case 'people': return `<circle cx="165" cy="105" r="42" fill="#E8B48C"/><path d="M165 152 q-62 8-68 108 h136 q-6-100-68-108Z" fill="${accent}"/><circle cx="315" cy="105" r="42" fill="#C98A5E"/><path d="M315 152 q-62 8-68 108 h136 q-6-100-68-108Z" fill="${soft}"/><path d="M218 205 q22 18 44 0" stroke="${g}" stroke-width="11" fill="none" stroke-linecap="round"/>`;
  }
}


/**
 * Object variants (owner 2026-12-24: "still creating the same same
 * thing, not even a single object is different"). One fixed icon per
 * subject everywhere was the failure. The same subject now renders
 * differently per design world (treatment: chalk sketch, blueprint
 * wireframe, sepia editorial, poster, sticker, neon, duotone…) and
 * per occurrence/run (variant: different crop, mirror, detail layer),
 * so scene 1 and scene 3 — and run 1 and run 2 — never show the
 * identical object.
 */
export type ArtTreatment = 'flat' | 'duotone' | 'chalk' | 'blueprint' | 'poster' | 'sticker' | 'sepia' | 'neon' | 'soft';
const TREATMENT_PALETTES: Partial<Record<ArtTreatment, string[]>> = {
  // darkest -> lightest; every hardcoded colour is remapped by luminance
  chalk: ['#16301F', '#2A4A37', '#7FA88C', '#D8E4C8', '#F5F0DF'],
  blueprint: ['#081E3D', '#123B6D', '#2E6FB5', '#7FD4FF', '#EAF2FF'],
  sepia: ['#2E1B0E', '#6B4226', '#A9743F', '#D9B380', '#F7EBD4'],
  poster: ['#14101E', '#7A1E2B', '#E4572E', '#F2C94C', '#FFF6E5'],
  neon: ['#050510', '#1B1B4D', '#5B2EE5', '#00D4FF', '#E8FBFF'],
  soft: ['#4A3B32', '#8A6A52', '#C4A484', '#EAD9C2', '#FFF9EF'],
};
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function remapPalette(inner: string, palette: string[]): string {
  return inner.replace(/#[0-9A-Fa-f]{6}\b/g, hex => {
    const l = luminance(hex);
    return palette[Math.min(palette.length - 1, Math.floor(l * palette.length))];
  });
}
function detailLayer(variant: number, accent: string, soft: string, light: 'surface'|'dim'|'dark' = 'surface'): string {
  if (variant % 5 === 3 && light !== 'surface') variant = 4; // sun disc only in sunlight
  switch (variant % 5) {
    case 1: return `<g stroke="#1B1B2F" stroke-width="5" fill="none" stroke-linecap="round" opacity=".75"><path d="M70 62 q13-13 26 0 q13-13 26 0"/><path d="M350 48 q11-11 22 0 q11-11 22 0"/></g>`;
    case 2: return `<g fill="${accent}"><path d="M70 52 l5 14 14 5-14 5-5 14-5-14-14-5 14-5Z"/><path d="M410 70 l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"/><circle cx="150" cy="40" r="5"/><circle cx="330" cy="36" r="4"/></g>`;
    case 3: return `<circle cx="414" cy="58" r="30" fill="${accent}" opacity=".9"/><circle cx="414" cy="58" r="42" fill="${accent}" opacity=".18"/>`;
    case 4: return `<g fill="${soft}" opacity=".8"><circle cx="80" cy="240" r="7"/><circle cx="118" cy="262" r="5"/><circle cx="392" cy="248" r="7"/><circle cx="356" cy="266" r="5"/><circle cx="240" cy="272" r="6"/></g><ellipse cx="240" cy="286" rx="170" ry="12" fill="#000" opacity=".16"/>`;
    default: return '';
  }
}
export interface SubjectArtOptions {
  /** Full-frame environment: art bleeds to every edge (slice crop per
   * aspect), background kept, living motion inside the scene. */
  fullFrame?: boolean;
  aspect?: '16:9' | '9:16' | '1:1' | '4:5';
  treatment?: ArtTreatment;
  /** 0..n — occurrence/run variant: crop, mirror and detail change. */
  variant?: number;
  /** A second subject the line names (relation object), composited in. */
  secondary?: SubjectKind | null;
  /** Environment lighting from the line's meaning/depth: no sun disc
   * or light rays at depth unless the line says sunlight is present. */
  light?: 'surface' | 'dim' | 'dark';
  /** Composition focus: crop window shifts/scales per scene meaning
   * so framing visibly changes, never same static frame swapped. */
  focus?: { x: number; y: number; scale: number };
}

/** Living motion inside the scene (owner 2026-12-24: visuals must be
 * animated meaningfully — water, bubbles, fish, light moving — not a
 * static picture; smooth and earned, no jitter/random). SMIL inside
 * the SVG: gentle spline-eased loops matched to the environment. */
const UNDERWATER: SubjectKind[] = ['everest','depth','redlight','diver','glowfish','titanic','submarine','snailfish','trench','pressure','sea'];
function livingLayer(kind: SubjectKind, accent: string, soft: string, light: 'surface'|'dim'|'dark' = 'surface'): string {
  const ease = 'calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" keyTimes="0;0.5;1"';
  if (UNDERWATER.includes(kind)) {
    const bubbles = [90,330,405].map((x,i)=>
      `<circle cx="${x}" cy="${265-(i%2)*40}" r="${4+(i%3)*2}" fill="#DFF6FF" opacity=".75"><animate attributeName="cy" values="${265-(i%2)*40};${120-(i%2)*30};${265-(i%2)*40}" dur="${6+i*1.7}s" repeatCount="indefinite" ${ease}/><animate attributeName="opacity" values=".15;.8;.15" dur="${6+i*1.7}s" repeatCount="indefinite" ${ease}/></circle>`).join('');
    const fish = `<g><animateTransform attributeName="transform" type="translate" values="-30 0;36 0;-30 0" dur="11s" repeatCount="indefinite" ${ease}/><path d="M96 196 q15-11 30 0 q-15 10-30 0Z" fill="${accent}" opacity=".85"/><circle cx="119" cy="194" r="2.5" fill="#10222B"/><path d="M352 232 q13-9 26 0 q-13 8-26 0Z" fill="${soft}" opacity=".8"/></g>`;
    // Jitter root cause (owner 2026-12-24): full-frame SMIL repaints
    // (wave translate, rays opacity) stacked on camera transform +
    // dissolve + entrances. Large layers are static now; only small
    // fish/bubbles animate inside the scene.
    const rays = light === 'dark' ? '' : `<g opacity="${light === 'dim' ? '.05' : '.12'}" fill="#BFE8F5"><path d="M90 0 L150 0 L95 300 L35 300Z"/><path d="M300 0 L345 0 L300 300 L255 300Z"/></g>`;
    const wave = `<path d="M-60 84 Q0 66 60 84 T180 84 T300 84 T420 84 T540 84" stroke="#DFF6FF" stroke-width="4" fill="none" opacity=".45"/>`;
    return rays + (light === 'dark' ? '' : wave) + fish + bubbles;
  }
  if (['forest','farm','village','winter','rain','climate'].includes(kind)) {
    return `<g fill="${soft}"><animateTransform attributeName="transform" type="translate" values="0 0;14 10;0 0" dur="8s" repeatCount="indefinite" ${ease}/><circle cx="90" cy="70" r="5" opacity=".8"/><circle cx="180" cy="45" r="4" opacity=".7"/><circle cx="360" cy="80" r="5" opacity=".8"/><circle cx="420" cy="50" r="4" opacity=".7"/></g>`
      + `<g stroke="${accent}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"><animateTransform attributeName="transform" type="translate" values="0 0;10 -4;0 0" dur="6s" repeatCount="indefinite" ${ease}/><path d="M330 58 q12-12 24 0 q12-12 24 0"/></g>`;
  }
  if (['space','marsmap','technology','music','heart','glowfish'].includes(kind)) {
    return `<g fill="${accent}"><animate attributeName="opacity" values=".35;1;.35" dur="4.5s" repeatCount="indefinite" ${ease}/><path d="M80 60 l5 14 14 5-14 5-5 14-5-14-14-5 14-5Z"/><path d="M405 85 l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"/><circle cx="180" cy="42" r="4"/><circle cx="320" cy="52" r="3.5"/></g>`;
  }
  // Gentle ambient drift for every other environment: never static.
  return `<g fill="${soft}" opacity=".55"><animateTransform attributeName="transform" type="translate" values="0 0;16 -8;0 0" dur="10s" repeatCount="indefinite" ${ease}/><circle cx="80" cy="240" r="6"/><circle cx="400" cy="225" r="7"/><circle cx="240" cy="262" r="5"/></g>`;
}
const FULL_VIEWS: Record<string,string> = {
  '16:9': '0 15 480 270', '9:16': '155 0 170 300', '1:1': '90 0 300 300', '4:5': '120 0 240 300',
};
const VARIANT_VIEWS = ['0 0 480 300', '36 14 408 255', '0 0 480 300', '72 30 360 225', '-24 6 480 300'];
export function subjectArtSvg(kind: SubjectKind, accent: string, soft: string, opts: SubjectArtOptions = {}): string {
  const variant = Math.abs(opts.variant ?? 0);
  const treatment = opts.treatment ?? 'flat';
  // Frameless: strip the art's full-canvas background rect so the
  // object sits in the one whole frame, not in a rectangular card.
  let inner = opts.fullFrame ? art(kind, accent, soft)
    : art(kind, accent, soft).replace(/<rect width="480" height="300"[^>]*\/>/, '');
  if (opts.secondary && opts.secondary !== kind && !['sea','time','people','chart','depth'].includes(opts.secondary) && !UNDERWATER.includes(kind)) {
    inner += `<g transform="translate(318 178) scale(.34)">${art(opts.secondary, accent, soft).replace(/<rect width="480" height="300"[^>]*\/>/, '')}</g>`;
  }
  if (!UNDERWATER.includes(kind)) inner += detailLayer(variant, accent, soft, opts.light ?? 'surface');
  inner += livingLayer(kind, accent, soft, opts.light ?? 'surface');
  const palette = opts.fullFrame ? undefined : TREATMENT_PALETTES[treatment];
  if (palette) inner = remapPalette(inner, palette);
  else if (!opts.fullFrame && treatment === 'duotone') inner = remapPalette(inner, ['#191924', soft, accent, '#E8E4DA', '#FFFFFF']);
  const mirror = !opts.fullFrame && variant % 5 === 2;
  const filter = treatment === 'sticker'
    ? `<defs><filter id="stk" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/><feFlood flood-color="#FFFFFF"/><feComposite in2="d" operator="in" result="o"/><feMerge><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
    : treatment === 'neon'
      ? `<defs><filter id="stk" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="${accent}" flood-opacity=".8"/></filter></defs>`
      : '';
  const wrap = (filter ? `<g filter="url(#stk)">` : '<g>') + inner + '</g>';
  const body = mirror ? `<g transform="translate(480 0) scale(-1 1)">${wrap}</g>` : wrap;
  let view = opts.fullFrame ? FULL_VIEWS[opts.aspect ?? '16:9'] : VARIANT_VIEWS[variant % 5];
  if (opts.fullFrame && opts.focus) {
    const [bx, by, bw, bh] = view.split(' ').map(Number);
    const scale = Math.max(1, Math.min(1.3, opts.focus.scale));
    const w = bw / scale, h = bh / scale;
    const x = Math.max(0, Math.min(480 - w, bx + (bw - w) * Math.max(0, Math.min(1, opts.focus.x))));
    const y = Math.max(0, Math.min(300 - h, by + (bh - h) * Math.max(0, Math.min(1, opts.focus.y))));
    view = `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }
  const par = opts.fullFrame ? 'xMidYMid slice' : 'xMidYMid meet';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" preserveAspectRatio="${par}">${filter}${body}</svg>`;
}

const ILLUSTRATION_SUBJECT: [RegExp, SubjectKind][] = [
  [/\b(?:ocean|sea|wave|fish|boat|ship|coral)\b/i, 'sea'],
  [/\b(?:forest|tree|jungle|leaf)\b/i, 'forest'],
  [/\b(?:factory|smoke|industrial)\b/i, 'factory'],
  [/\b(?:solar|energy|turbine|battery)\b/i, 'solar'],
  [/\b(?:climate|carbon|pollution|planet-earth)\b/i, 'climate'],
  [/\b(?:money|coin|bank|market)\b/i, 'money'],
  [/\b(?:city|building|street)\b/i, 'city'],
  [/\b(?:village|house|home)\b/i, 'village'],
  [/\b(?:school|book|student)\b/i, 'school'],
  [/\b(?:health|doctor|hospital|heart-beat|dna)\b/i, 'health'],
  [/\b(?:computer|phone|network|robot|circuit|data)\b/i, 'technology'],
  [/\b(?:space|star|moon|planet|orbit|rocket)\b/i, 'space'],
  [/\b(?:rain|river|water-cycle|cloud)\b/i, 'rain'],
  [/\b(?:mountain|hill)\b/i, 'mountain'],
  [/\b(?:goat|cow|farm|field|animal|hen)\b/i, 'farm'],
  [/\b(?:food|rice|kitchen)\b/i, 'food'],
  [/\b(?:car|bus|train|road|traffic)\b/i, 'transport'],
  [/\b(?:clock|time)\b/i, 'time'],
  [/\b(?:chart|graph|growth)\b/i, 'chart'],
  [/\b(?:fire|flame|warning|danger)\b/i, 'warning'],
  [/\b(?:heart|love)\b/i, 'heart'],
  [/\b(?:music|song)\b/i, 'music'],
  [/\b(?:people|person|family|worker)\b/i, 'people'],
];

/** Subject an engine illustration claims to show, from its label. */
export function illustrationSubject(label: string): SubjectKind | null {
  if (!label.startsWith('Sentence illustration')) return null;
  return ILLUSTRATION_SUBJECT.find(([rx]) => rx.test(label))?.[1] ?? null;
}

export interface SubjectFrameStyle {
  frameBg: string; frameStroke: string; radius: number; shadow: boolean; strokeWidth: number;
}
export function subjectArtElement(
  kind: SubjectKind, label: string, id: string, accent: string, soft: string,
  box: { x: number; y: number; width: number; height: number },
  frame: SubjectFrameStyle | null = { frameBg: '#FFFFFF', frameStroke: accent, radius: 30, shadow: true, strokeWidth: 7 },
  opts: SubjectArtOptions = {},
): CanvasElement {
  // ONE frame only (owner 2026-12-24): the whole frame is the video.
  // With frame=null the illustration itself is part of the scene — no
  // inner small card/frame shrinking it. Objects come and go within
  // the one whole frame.
  if (!frame) {
    const svg = subjectArtSvg(kind, accent, soft, opts);
    return {
      id, type: 'image', label: `Director subject visual: ${label}`,
      ...box, color: accent, fontSize: 16, opacity: 1,
      animation: 'fade', delay: 0.2, animDuration: 0.6, zIndex: 3, diagram: true,
      imageUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    };
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300" preserveAspectRatio="xMidYMid meet">`
    + (frame.shadow ? `<ellipse cx="240" cy="282" rx="185" ry="14" fill="#000" opacity=".28"/>` : '')
    + `<rect x="14" y="10" width="452" height="264" rx="${frame.radius}" fill="${frame.frameBg}"/>`
    + `<rect x="14" y="10" width="452" height="264" rx="${frame.radius}" fill="none" stroke="${frame.frameStroke}" stroke-width="${frame.strokeWidth}"/>`
    + `<clipPath id="card"><rect x="22" y="18" width="436" height="248" rx="${Math.max(2, frame.radius - 6)}"/></clipPath>`
    + `<g clip-path="url(#card)"><g transform="translate(24 20) scale(.9 .82)">${art(kind, accent, soft)}</g>`
    + `<path d="M-40 274 L300 -20 L390 -20 L50 274Z" fill="#FFF" opacity=".10"/></g></svg>`;
  return {
    id, type: 'image', label: `Director subject visual: ${label}`,
    ...box,
    color: accent, fontSize: 16, opacity: 1,
    animation: 'pop', delay: 0.2, animDuration: 0.55, zIndex: 3,
    imageUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
  };
}

export function subjectVisualElement(
  scene: Scene, accent: string, soft: string, fullFrame = false,
): CanvasElement | null {
  const subject = subjectForCaption(scene.caption);
  if (!subject) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300">${art(subject.kind, accent, soft)}</svg>`;
  return {
    id: `${scene.id}-repo-subject`,
    type: 'image',
    label: `Repo subject visual: ${subject.label}`,
    x: fullFrame ? 10 : 56, y: fullFrame ? 8 : 16,
    width: fullFrame ? 80 : 40, height: fullFrame ? 66 : 52,
    color: accent, fontSize: 16, opacity: 1,
    animation: 'fade', delay: 0.25, animDuration: 0.6, zIndex: 1,
    imageUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
  };
}
